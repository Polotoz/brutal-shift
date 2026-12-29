import { LIGHTMAP_RANGE, type MaterialId } from '@brutal-shift/shared'
import * as THREE from 'three'
import { castsShadowOnBakedLight } from './shadowedLight.ts'
import { createSurfaceTextures, type SurfaceTextures } from './textures.ts'

interface Finish {
  /** Meters covered by one texture repeat. */
  tile: number
  roughness: number
  metalness: number
  relief: number
}

type LitMaterialId = Exclude<MaterialId, `glow${string}`>

const FINISHES: Record<LitMaterialId, Finish> = {
  concrete: { tile: 4, roughness: 0.95, metalness: 0, relief: 1 },
  concreteDark: { tile: 4, roughness: 0.95, metalness: 0, relief: 1 },
  concreteFloor: { tile: 4, roughness: 0.62, metalness: 0, relief: 0.7 },
  steel: { tile: 2, roughness: 0.45, metalness: 0.6, relief: 1 },
  paintedSteel: { tile: 2, roughness: 0.55, metalness: 0.15, relief: 1 },
  rust: { tile: 2, roughness: 0.9, metalness: 0.2, relief: 1 },
  grate: { tile: 1.6, roughness: 0.5, metalness: 0.5, relief: 1 },
  tile: { tile: 1.2, roughness: 0.35, metalness: 0, relief: 0.9 },
  corrugated: { tile: 1.6, roughness: 0.6, metalness: 0.35, relief: 1.6 },
  hazard: { tile: 0.8, roughness: 0.75, metalness: 0, relief: 0.6 },
}

/** Emission above 1 is what the bloom pass picks up. */
const GLOWS: Record<Exclude<MaterialId, LitMaterialId>, readonly [string, number]> = {
  glowWhite: ['#fff0d2', 2.6],
  glowCold: ['#a8dcf2', 2.6],
  glowRed: ['#ff2a16', 3],
  glowOrange: ['#ff6a1c', 2.8],
}

export const tileSize = (id: MaterialId): number => (isGlow(id) ? 1 : FINISHES[id].tile)
const isGlow = (id: MaterialId): id is Exclude<MaterialId, LitMaterialId> => id.startsWith('glow')

export function createGlowMaterial(id: Exclude<MaterialId, LitMaterialId>): THREE.MeshBasicMaterial {
  const [color, strength] = GLOWS[id]
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) })
}

/** Drawing them takes seconds: every map uses the same ones, which are never freed. */
const surfaceTextures = new Map<LitMaterialId, SurfaceTextures>()

/** Creates and shares one material per MaterialId. */
export class MaterialLibrary {
  private readonly materials = new Map<MaterialId | 'decal', THREE.Material>()
  private readonly normalMaps = new Map<THREE.MeshStandardMaterial, THREE.Texture>()
  private readonly lightMap: THREE.Texture
  private readonly anisotropy: number

  constructor(lightMap: THREE.Texture, anisotropy: number) {
    this.lightMap = lightMap
    this.anisotropy = anisotropy
  }

  get(id: MaterialId): THREE.Material {
    let material = this.materials.get(id)
    if (!material) {
      material = isGlow(id) ? createGlowMaterial(id) : this.createLit(id)
      this.materials.set(id, material)
    }
    return material
  }

  createDecalMaterial(map: THREE.Texture): THREE.Material {
    const material = new THREE.MeshStandardMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness: 0.85,
      lightMap: this.lightMap,
      lightMapIntensity: LIGHTMAP_RANGE * Math.PI,
    })
    this.materials.set('decal', material)
    return material
  }

  setEnvironment(texture: THREE.Texture): void {
    for (const [id, material] of this.materials) {
      if (!(material instanceof THREE.MeshStandardMaterial) || id === 'decal') continue
      const { metalness } = material
      if (metalness === 0 && id !== 'concreteFloor' && id !== 'tile') continue
      material.envMap = texture
      material.envMapIntensity = metalness > 0 ? 0.55 : 0.18
      material.needsUpdate = true
    }
  }

  setSurfaceDetail(enabled: boolean): void {
    for (const [material, normalMap] of this.normalMaps) {
      if ((material.normalMap !== null) === enabled) continue
      material.normalMap = enabled ? normalMap : null
      material.needsUpdate = true
    }
  }

  /** The decals and every other user of these materials must be gone. */
  dispose(): void {
    for (const [id, material] of this.materials) {
      if (id === 'decal' && material instanceof THREE.MeshStandardMaterial) material.map?.dispose()
      material.dispose()
    }
    this.lightMap.dispose()
  }

  private createLit(id: LitMaterialId): THREE.MeshStandardMaterial {
    const { roughness, metalness, relief } = FINISHES[id]
    let textures = surfaceTextures.get(id)
    if (!textures) surfaceTextures.set(id, (textures = createSurfaceTextures(id, this.anisotropy)))
    const { map, normalMap } = textures
    const material = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(relief, relief),
      roughness,
      metalness,
      lightMap: this.lightMap,
      // Baked value 1 means "albedo at full strength": undo the 1/π of the Lambert term.
      lightMapIntensity: LIGHTMAP_RANGE * Math.PI,
    })
    castsShadowOnBakedLight(material)
    this.normalMaps.set(material, normalMap)
    return material
  }
}
