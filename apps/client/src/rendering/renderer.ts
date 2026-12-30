import {
  degreesToRadians,
  OPERATOR_IDS,
  vec3,
  WEAPON_IDS,
  WEAPONS,
  type Combat,
  type MapDefinition,
} from '@brutal-shift/shared'
import * as THREE from 'three'
import { AdaptiveResolution, GpuTimer } from './adaptiveResolution.ts'
import { createArena, type Arena } from './arena.ts'
import { CombatEffects } from './combatEffects.ts'
import { CombatProps } from './combatProps.ts'
import { ArenaEffects } from './effects.ts'
import { Flags } from './flags.ts'
import { PropMaterials } from './modelKit.ts'
import { Pipeline, type PipelineOptions } from './pipeline.ts'
import { RemotePlayers } from './remotePlayers.ts'
import { RoomTextures } from './roomMaterials.ts'
import { KeyLight } from './shadowedLight.ts'
import { setGrading } from './toneMapping.ts'
import { ViewModel, type ViewModelOptions } from './viewModel.ts'
import { Arsenal } from './weaponModels.ts'

const MAX_PIXEL_RATIO = 2
const FOG_COLOR = '#15181a'

const FOG_DENSITY = 0.0075
const EXPOSURE = 1.25
const SHADOW_SIZES = { off: 0, low: 1024, high: 2048 } as const

export interface GraphicsOptions extends ViewModelOptions, PipelineOptions {
  renderScale: number
  /** Lowers the resolution of the arena when it takes too long to draw. */
  adaptiveResolution: boolean
  brightness: number
  colorGrading: boolean
  shadows: keyof typeof SHADOW_SIZES
  textureQuality: 'low' | 'high'
  surfaceDetail: boolean
  particles: 'low' | 'high'
  fog: boolean
}

/** What belongs to the current map. */
interface Stage {
  group: THREE.Group
  arena: Arena
  effects: ArenaEffects
  props: CombatProps
  /** Reflections: of the map, then of each modelled room. */
  environments: THREE.WebGLRenderTarget[]
}

/** Owns every GPU resource and draws one frame on request. */
export class Renderer {
  readonly camera = new THREE.PerspectiveCamera(85, 1, 0.05, 160)
  readonly viewModel = new ViewModel()
  readonly combatEffects: CombatEffects
  readonly remotePlayers: RemotePlayers
  readonly flags: Flags
  /** The weapon in hand is only drawn while playing. */
  firstPerson = false
  private readonly gl: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly pipeline: Pipeline
  private readonly timer: GpuTimer | null
  private readonly resolution = new AdaptiveResolution()
  private lastRender = 0
  private readonly key: KeyLight
  private stage: Stage | undefined
  private readonly props: PropMaterials
  private readonly arsenal: Arsenal
  private readonly roomTextures = new RoomTextures()
  private readonly floorColor = new THREE.Color().setScalar(0.7)
  private options: GraphicsOptions

  constructor(canvas: HTMLCanvasElement, options: GraphicsOptions) {
    this.options = { ...options }
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    // Counters are reset once per frame so that they include every post-processing pass.
    this.gl.info.autoReset = false
    this.scene.background = new THREE.Color(FOG_COLOR)
    this.scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY)
    this.camera.rotation.order = 'YXZ'

    // The lightmap carries the lighting; these only reveal normal maps and light moving props.
    this.scene.add(new THREE.HemisphereLight('#a9bac4', '#4a3c32', 0.22))
    this.key = new KeyLight(this.scene)

    this.props = new PropMaterials(Math.min(8, this.gl.capabilities.getMaxAnisotropy()))
    this.arsenal = new Arsenal(this.props.glow)
    this.combatEffects = new CombatEffects(this.props)
    this.remotePlayers = new RemotePlayers(this.arsenal)
    this.flags = new Flags(this.props)
    this.scene.add(this.combatEffects.group, this.remotePlayers.group, this.flags.group)

    this.pipeline = new Pipeline(this.gl)
    this.timer = GpuTimer.create(this.gl.getContext() as WebGL2RenderingContext)
    window.addEventListener('resize', () => this.resize())
    this.configure(options)
  }

  /** Once, before the first map. */
  async loadWeapons(): Promise<void> {
    await this.arsenal.load(this.gl)
    this.viewModel.equip(this.arsenal)
  }

  /** Everything slow that can be done while another map is on the screen. */
  loadMap(map: MapDefinition): Promise<Arena> {
    return createArena(map, this.roomTextures, this.gl)
  }

  /** Replaces the map on the screen at once, then waits for its shaders. */
  async showMap(map: MapDefinition, arena: Arena, combat: Combat, debugView: THREE.Object3D): Promise<void> {
    const old = this.stage
    if (old) this.scene.remove(old.group)
    const effects = new ArenaEffects(map)
    effects.update(0, true)
    const group = new THREE.Group().add(arena.group, effects.group)
    this.scene.add(group)

    // Metals reflect the arena itself, captured once from the middle of the main room and of each modelled one.
    const generator = new THREE.PMREMGenerator(this.gl)
    // A map and its main room use the same place.
    const captures = new Map<string, THREE.WebGLRenderTarget>()
    const { rooms = [] } = map
    const [environment, ...ofRooms] = [map, ...rooms].map(({ reflections }) => {
      const place = reflections.join()
      const position = new THREE.Vector3(...reflections)
      let capture = captures.get(place)
      if (!capture) {
        const room = rooms.findIndex((each) => each.reflections.join() === place)
        if (room >= 0) arena.rooms.showAround(room)
        capture = generator.fromScene(this.scene, 0.02, 0.1, 100, { position })
        captures.set(place, capture)
      }
      return capture.texture
    })
    arena.materials.setEnvironment(environment!)
    arena.rooms.setEnvironments(ofRooms)
    this.props.setEnvironment(environment!)
    this.arsenal.setEnvironment(environment!)
    this.viewModel.scene.environment = environment!
    generator.dispose()
    const props = new CombatProps(combat, this.props, this.arsenal)
    group.add(props.group, debugView)
    this.stage = { group, arena, effects, props, environments: [...captures.values()] }
    this.applyToStage()

    await this.gl.compileAsync(this.scene, this.camera)
    await this.gl.compileAsync(this.viewModel.scene, this.viewModel.camera)
    this.warmUp(map, arena)
    if (!old) return
    // Only now: the shaders both maps use were kept alive.
    old.effects.dispose()
    old.props.dispose()
    for (const each of old.environments) each.dispose()
    old.arena.rooms.dispose()
    old.arena.rooms.group.removeFromParent()
    for (const mesh of old.arena.group.children) (mesh as THREE.Mesh).geometry.dispose()
    old.arena.materials.dispose()
    old.arena.lettering.dispose()
  }

  /**
   * Draws every transient effect and every weapon once. Drivers finish compiling shaders at the first
   * draw, which would otherwise freeze the game for 100 to 250 ms on the first shots.
   */
  private warmUp({ spawns }: MapDefinition, { group: arena }: Arena): void {
    const [x, y, z] = spawns[0]!.position
    const yaw = degreesToRadians(spawns[0]!.yaw)
    const direction = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) }
    const eye = this.camera.position.set(x, y + 1.6, z)
    this.camera.rotation.set(0, yaw, 0)
    const position = { x: x + direction.x * 4, y: y + 1.6, z: z + direction.z * 4 }
    const still = { yaw: 0, pitch: 0 }
    this.firstPerson = true
    const pose = { position: { ...position, y }, velocity: vec3(), yaw: 0, pitch: 0, grounded: true }
    this.remotePlayers.update(
      0,
      OPERATOR_IDS.map((id, seat) => ({
        id,
        name: id,
        seat,
        operator: id,
        team: null,
        connected: true,
        weapon: 'riveter',
        pose,
      })),
    )
    for (const weapon of WEAPON_IDS) {
      this.combatEffects.showEverything(new THREE.Vector3().copy(position))
      const projectile = { id: 0, weapon, position, direction, speed: 0, age: 1 }
      const flying = WEAPONS[weapon].fire.mode === 'projectile' ? [projectile] : []
      this.combatEffects.update(1e-3, this.camera, this.pixelHeight, flying, 0, eye)
      // Long enough for the previous weapon to leave and for this one to come up.
      for (let i = 0; i < 4; i++) this.viewModel.update(0.5, weapon, still, 0, true)
      this.viewModel.fire(weapon)
      this.viewModel.update(1e-3, weapon, still, 0, true)
      this.render(0, true)
      // Once is enough for the map itself.
      arena.visible = false
    }
    arena.visible = true
    this.firstPerson = false
    this.viewModel.reset()
    this.remotePlayers.update(0, [])
    this.combatEffects.update(10, this.camera, this.pixelHeight, [], 0, eye)
    this.combatEffects.clear()
  }

  get combatProps(): CombatProps | undefined {
    return this.stage?.props
  }

  configure(options: GraphicsOptions): void {
    this.options = { ...options }
    this.viewModel.options = options
    this.viewModel.applyFov()
    setGrading(this.gl, options.colorGrading)
    this.gl.toneMappingExposure = EXPOSURE * options.brightness
    this.gl.shadowMap.enabled = options.shadows !== 'off'
    this.key.setResolution(SHADOW_SIZES[options.shadows])
    ;(this.scene.fog as THREE.FogExp2).density = options.fog ? FOG_DENSITY : 0
    this.combatEffects.setQuality(options.particles)
    this.applyToStage()
    this.resize()
  }

  private applyToStage(): void {
    if (!this.stage) return
    const { arena, effects } = this.stage
    const { surfaceDetail, textureQuality, particles, fog } = this.options
    arena.materials.setSurfaceDetail(surfaceDetail)
    effects.setQuality(particles, fog)
    this.arsenal.setSurfaceDetail(surfaceDetail)
    this.arsenal.setTextureQuality(textureQuality === 'high')
    arena.rooms.setSurfaceDetail(surfaceDetail)
    arena.rooms.setTextureQuality(textureQuality === 'high')
  }

  render(seconds: number, steadyLights: boolean): void {
    this.gl.info.reset()
    this.stage?.effects.update(seconds, steadyLights)
    this.stage?.arena.rooms.update(this.camera)
    this.key.follow(this.camera.position)
    if (this.options.adaptiveResolution) {
      const now = performance.now()
      this.resolution.follow(now - this.lastRender)
      this.lastRender = now
      this.timer?.begin()
    }
    const hasWeapon = this.firstPerson && this.options.showWeapon
    this.pipeline.render(this.scene, this.camera, hasWeapon ? this.viewModel : null)
    this.timer?.end()
    const time = this.timer?.read() ?? null
    if (time !== null && this.resolution.add(time)) this.resizeArena()
  }

  /** Gives the weapon in hand the light of the place. */
  lightWeapon(dt: number): void {
    this.stage?.arena.floorLight.read(this.camera.position, this.floorColor)
    this.viewModel.light(this.floorColor, dt)
  }

  /** Height of the picture in physical pixels. */
  get pixelHeight(): number {
    return this.gl.domElement.height
  }

  get statistics() {
    const { render, memory } = this.gl.info
    const size = this.gl.getDrawingBufferSize(new THREE.Vector2())
    return {
      drawCalls: render.calls,
      triangles: render.triangles,
      geometries: memory.geometries,
      textures: memory.textures,
      textureMegabytes: textureBytes(this.scene) / 2 ** 20,
      resolution: `${size.x}x${size.y}`,
      arenaScale: this.resolution.scale,
    }
  }

  private resize(): void {
    const { innerWidth: width, innerHeight: height } = window
    const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio * this.options.renderScale)
    this.gl.setPixelRatio(ratio)
    this.gl.setSize(width, height, false)
    this.resolution.reset()
    this.resizeArena()
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.viewModel.setAspect(width / height)
  }

  /** What is written on the screen stays sharp. */
  private resizeArena(): void {
    const { x, y } = this.gl.getDrawingBufferSize(new THREE.Vector2())
    const { scale } = this.resolution
    this.pipeline.configure(this.options, Math.round(x * scale), Math.round(y * scale))
  }
}

/** Estimate, mipmaps included. Three.js does not say what the graphics card really uses. */
function textureBytes(scene: THREE.Scene): number {
  const textures = new Set<THREE.Texture>()
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Points)) return
    for (const value of Object.values((node as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material))
      if (value instanceof THREE.Texture) textures.add(value)
  })
  let sum = 0
  for (const texture of textures) {
    if (texture instanceof THREE.CompressedTexture) {
      for (const { data } of texture.mipmaps ?? []) sum += data.byteLength
    } else {
      const { width = 0, height = 0 } = (texture.image ?? {}) as { width?: number; height?: number }
      sum += width * height * 4 * (texture.generateMipmaps ? 4 / 3 : 1)
    }
  }
  return sum
}
