import { WEAPON_IDS, WEAPONS, type WeaponId } from '@brutal-shift/shared'
import * as THREE from 'three'
import { EmptyShells } from './emptyShells.ts'
import { createFlashTexture } from './textures.ts'
import type { Arsenal, WeaponModel } from './weaponModels.ts'

export interface ViewModelOptions {
  showWeapon: boolean
  /** Vertical, in degrees. Independent from the world camera. */
  weaponFov: number
  weaponBob: boolean
  weaponSway: boolean
}

interface Kick {
  /** Meters pushed back. */
  back: number
  /** Radians. */
  lift: number
  /** How fast it comes back, 1/s. */
  recovery: number
  flash: number
}

const KICKS: Record<WeaponId, Kick> = {
  riveter: { back: 0.018, lift: 0.012, recovery: 26, flash: 0.2 },
  demolisher: { back: 0.11, lift: 0.16, recovery: 8, flash: 0.42 },
  lancer: { back: 0.075, lift: 0.1, recovery: 5, flash: 0.36 },
  breacher: { back: 0.13, lift: 0.2, recovery: 6.5, flash: 0.5 },
  arc9: { back: 0.008, lift: 0.006, recovery: 30, flash: 0.17 },
  foundry: { back: 0.03, lift: 0.022, recovery: 20, flash: 0.22 },
}
export const FLASH_COLORS: Record<WeaponId, string> = {
  riveter: '#ffc070',
  demolisher: '#ff7a26',
  lancer: '#9fe4ff',
  breacher: '#ffb45c',
  arc9: '#a9b4ff',
  foundry: '#ffd04a',
}

/** The one used by the previews of art/blender/weapons.py. */
const REST = new THREE.Vector3(0.2, -0.215, -0.62)
const WHITE = new THREE.Color(1, 1, 1)
const FLASH_SECONDS = 0.045
const MAX_SWAY = 0.05
/** Pumped by the left hand: seconds after the shot, and meters. The shells fly out at `open`, from `port`. */
const PUMP = { from: 0.28, open: 0.44, to: 0.72, travel: 0.075, port: new THREE.Vector3(0.07, 0.01, -0.06) }
/** A new charge falls into the tube: seconds after the shot, and radians. */
const LOADING = { from: 0.3, to: 0.66, tilt: 0.075 }
/** Light of the floor, in the units of the lightmap, that gives the weapon its usual brightness. */
const USUAL_LIGHT = 0.7

/** There and back between two moments, 0 to 1. */
const swing = (seconds: number, { from, to }: { from: number; to: number }): number =>
  Math.sin(THREE.MathUtils.clamp((seconds - from) / (to - from), 0, 1) * Math.PI)

/** First-person weapon, drawn over the world with its own camera. Purely cosmetic. */
export class ViewModel {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.02, 4)
  options: ViewModelOptions = { showWeapon: true, weaponFov: 60, weaponBob: true, weaponSway: true }
  private models: Record<WeaponId, WeaponModel> | undefined
  private leftHand: THREE.Object3D | undefined
  private readonly holder = new THREE.Group()
  private readonly flash: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private readonly flashLight = new THREE.PointLight('#ffffff', 0, 3, 2)
  private readonly sky = new THREE.HemisphereLight('#c4d3da', '#55422f', 1.1)
  private readonly key = new THREE.DirectionalLight('#fff0dc', 1.5)
  private readonly place = new THREE.Color(USUAL_LIGHT, USUAL_LIGHT, USUAL_LIGHT)
  private shown: WeaponId = 'riveter'
  /** 0 when ready, 1 when completely out of view. */
  private lowered = 1
  private kick = 0
  /** No two shots push the weapon the same way, -1 to 1. */
  private kickSide = 0
  private readonly shells = new EmptyShells()
  private sinceShot = Infinity
  private flashLeft = 0
  private swayX = 0
  private swayY = 0
  private lastYaw = 0
  private lastPitch = 0
  private bobPhase = 0
  private bobWeight = 0
  /** Lags behind jumps and falls, meters and m/s. */
  private lag = 0
  private lagSpeed = 0

  constructor() {
    this.flash = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: createFlashTexture(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    this.flash.visible = false
    this.holder.add(this.flash, this.flashLight)
    this.key.position.set(-0.6, 1, 0.5)
    this.scene.add(this.holder, this.shells.group, this.sky, this.key)
  }

  /** Once the models are there. Nothing is shown before. */
  equip(arsenal: Arsenal): void {
    this.models = Object.fromEntries(WEAPON_IDS.map((id) => [id, arsenal.create(id, 'near')])) as Record<
      WeaponId,
      WeaponModel
    >
    const { right, left } = arsenal.createHands()
    this.leftHand = left
    this.holder.add(...WEAPON_IDS.map((id) => this.models![id].group), right, left)
  }

  /** Follows the light of the floor, gradually: the eye would notice every shadow otherwise. */
  light(floor: THREE.Color, dt: number): void {
    this.place.lerp(floor, 1 - Math.exp(-5 * dt))
    const { r, g, b } = this.place
    const level = Math.max(0.02, r * 0.3 + g * 0.6 + b * 0.1)
    // Never as dark as the place: the weapon must stay readable.
    const strength = THREE.MathUtils.clamp((level / USUAL_LIGHT) ** 0.45, 0.45, 1.5)
    const tint = new THREE.Color(r / level, g / level, b / level).lerp(WHITE, 0.45)
    this.key.color.copy(tint)
    this.key.intensity = 1.9 * strength
    this.sky.color.set('#c4d3da').multiply(tint)
    this.sky.intensity = 1.1 * strength
    this.scene.environmentIntensity = strength
  }

  /** Puts the weapon out of view, from where it will be drawn again. */
  reset(): void {
    this.shown = 'riveter'
    this.lowered = 1
    this.kick = 0
    this.lag = 0
    this.lagSpeed = 0
    this.sinceShot = Infinity
    this.flashLeft = 0
  }

  fire(weapon: WeaponId): void {
    if (!this.models) return
    this.kick = 1
    this.kickSide = Math.random() * 2 - 1
    this.sinceShot = 0
    this.flashLeft = FLASH_SECONDS
    const color = FLASH_COLORS[weapon]
    this.flash.position.copy(this.models[weapon].muzzle)
    this.flash.scale.setScalar(KICKS[weapon].flash)
    this.flash.rotation.z = Math.random() * Math.PI * 2
    this.flash.material.color.set(color).multiplyScalar(2)
    this.flashLight.position.copy(this.models[weapon].muzzle)
    this.flashLight.color.set(color)
  }

  /** `weapon` is the one to hold, or null to put everything away. */
  update(
    dt: number,
    weapon: WeaponId | null,
    { yaw, pitch }: { yaw: number; pitch: number },
    speed: number,
    grounded: boolean,
    rise = 0,
  ): void {
    if (!this.models) return
    // The old weapon drops during the first third of the switch, the new one rises during the rest.
    const seconds = WEAPONS[weapon ?? this.shown].switchSeconds
    if (this.shown === weapon) this.lowered = Math.max(0, this.lowered - (dt / seconds) * 1.6)
    else if ((this.lowered += (dt / seconds) * 3.2) >= 1) {
      this.lowered = 1
      this.shown = weapon ?? this.shown
    }
    const isAway = weapon === null && this.lowered === 1
    for (const id of WEAPON_IDS) this.models[id].group.visible = id === this.shown
    this.holder.visible = !isAway

    const { back, lift, recovery } = KICKS[this.shown]
    this.kick *= Math.exp(-recovery * dt)
    this.flashLeft -= dt
    this.flash.visible = this.flashLeft > 0
    this.flashLight.intensity = this.flash.visible ? 1.6 : 0

    const turn = Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw))
    const sway = this.options.weaponSway && dt > 0 ? 1 : 0
    const follow = 1 - Math.exp(-14 * dt)
    const limit = (value: number) => Math.max(-MAX_SWAY, Math.min(MAX_SWAY, value))
    this.swayX += (limit((turn / Math.max(dt, 1e-3)) * 0.01) * sway - this.swayX) * follow
    this.swayY += (limit(((pitch - this.lastPitch) / Math.max(dt, 1e-3)) * 0.01) * sway - this.swayY) * follow
    this.lastYaw = yaw
    this.lastPitch = pitch

    const bobbing = this.options.weaponBob && grounded ? Math.min(1, speed / 8.5) : 0
    this.bobWeight += (bobbing - this.bobWeight) * Math.min(1, dt * 8)
    this.bobPhase += Math.min(speed, 12) * dt * 1.35
    const bobX = Math.sin(this.bobPhase) * 0.007 * this.bobWeight
    const bobY = -Math.abs(Math.cos(this.bobPhase)) * 0.008 * this.bobWeight

    // A soft spring, stopped a little late: it swings once after landing.
    const pull = THREE.MathUtils.clamp(-rise * 0.0035, -0.03, 0.035) * sway
    const moment = Math.min(dt, 0.03)
    this.lagSpeed += ((pull - this.lag) * 260 - this.lagSpeed * 19) * moment
    this.lag += this.lagSpeed * moment

    const loading = this.shown === 'demolisher' ? swing(this.sinceShot, LOADING) : 0
    const drop = this.lowered * this.lowered
    this.holder.position.set(
      REST.x + bobX + this.swayX * 0.35,
      REST.y + bobY - this.swayY * 0.35 - drop * 0.32 + this.lag,
      REST.z + this.kick * back,
    )
    this.holder.rotation.set(
      this.kick * lift - drop * 0.9 - this.lag * 1.2 + loading * LOADING.tilt,
      0.035 + this.swayX + this.kick * lift * this.kickSide * 0.22,
      -this.swayX * 0.6 + this.kick * lift * this.kickSide * 0.7 - loading * LOADING.tilt * 0.8,
      'YXZ',
    )
    const { slide, support } = this.models[this.shown]
    const before = this.sinceShot
    this.sinceShot += dt
    slide.position.z = this.kick * Math.min(0.07, back * 1.4)
    this.leftHand!.position.copy(support)
    if (this.shown === 'breacher') {
      slide.position.z = swing(this.sinceShot, PUMP) * PUMP.travel
      this.leftHand!.position.z += slide.position.z
      if (before < PUMP.open && this.sinceShot >= PUMP.open && !isAway) {
        this.holder.updateMatrix()
        this.shells.throwFrom(PUMP.port.clone().applyMatrix4(this.holder.matrix))
      }
    }
    this.shells.update(dt)
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect
    this.applyFov()
  }

  applyFov(): void {
    this.camera.fov = this.options.weaponFov
    this.camera.updateProjectionMatrix()
  }

  /** Where the muzzle appears in the world seen by `worldCamera`. */
  muzzleIn(worldCamera: THREE.PerspectiveCamera): THREE.Vector3 {
    this.holder.updateWorldMatrix(true, false)
    const point = this.models![this.shown].muzzle.clone().applyMatrix4(this.holder.matrixWorld)
    // Keep the position on screen although both cameras have different fields of view.
    const ratio =
      Math.tan(THREE.MathUtils.degToRad(worldCamera.fov / 2)) /
      Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    point.x *= ratio
    point.y *= ratio
    return worldCamera.localToWorld(point)
  }
}
