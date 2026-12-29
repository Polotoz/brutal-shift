import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createWearTexture } from './textures.ts'

/** Colors of props that move, from docs/ART_DIRECTION.md. */
export const PAINT = {
  dark: '#26292b',
  steel: '#6d7275',
  concrete: '#8b887f',
  white: '#d1cdc0',
  red: '#c02c1d',
  orange: '#e05a12',
  yellow: '#d9a522',
  cold: '#7fb0c0',
} as const

/** Texture repeats per meter on props. */
const WEAR_REPEAT = 4

/** Colored piece of a model, already placed in model space. */
export type Part = THREE.BufferGeometry

/** Gives a geometry its color and world-scaled texture coordinates. Call it after every transform. */
export function part(geometry: THREE.BufferGeometry, color: string): Part {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry
  const positions = flat.getAttribute('position')
  const normals = flat.getAttribute('normal')
  const { r, g, b } = new THREE.Color(color)
  const colors = new Float32Array(positions.count * 3)
  const uvs = new Float32Array(positions.count * 2)
  for (let i = 0; i < positions.count; i++) {
    colors.set([r, g, b], i * 3)
    const nx = Math.abs(normals.getX(i))
    const ny = Math.abs(normals.getY(i))
    const nz = Math.abs(normals.getZ(i))
    const alongX = nx >= ny && nx >= nz
    const u = alongX ? positions.getZ(i) : positions.getX(i)
    const v = !alongX && ny >= nz ? positions.getZ(i) : positions.getY(i)
    uvs.set([u * WEAR_REPEAT, v * WEAR_REPEAT], i * 2)
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  flat.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  return flat
}

export const block = (color: string, x: Range, y: Range, z: Range): Part =>
  part(
    new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]).translate(
      (x[0] + x[1]) / 2,
      (y[0] + y[1]) / 2,
      (z[0] + z[1]) / 2,
    ),
    color,
  )
type Range = readonly [number, number]

/** Cylinder along Z, from `z0` to `z1`. */
export const rod = (
  color: string,
  [x, y]: readonly [number, number],
  [z0, z1]: Range,
  radius: number,
  segments = 12,
  endRadius = radius,
): Part =>
  part(
    new THREE.CylinderGeometry(radius, endRadius, z1 - z0, segments)
      .rotateX(Math.PI / 2)
      .translate(x, y, (z0 + z1) / 2),
    color,
  )

/** Upright cylinder, from `y0` to `y1`. */
export const post = (
  color: string,
  [x, z]: readonly [number, number],
  [y0, y1]: Range,
  radius: number,
  segments = 12,
  topRadius = radius,
): Part =>
  part(new THREE.CylinderGeometry(topRadius, radius, y1 - y0, segments).translate(x, (y0 + y1) / 2, z), color)

/** Beveled side profile, given as [z, y] points, `width` meters thick and centered on `x`. */
export function profile(color: string, points: readonly Range[], width: number, x = 0, bevel = 0.006): Part {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y)))
  const depth = width - bevel * 2
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: 1,
  })
  geometry.translate(0, 0, -depth / 2)
  // The shape was drawn in XY: turn it so that it points toward -Z.
  geometry.rotateY(Math.PI / 2)
  return part(geometry.translate(x, 0, 0), color)
}

/** Part of a moving thing: casts a shadow. */
export function solid(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  return mesh
}

export const assemble = (parts: Part[]): THREE.BufferGeometry => mergeGeometries(parts)

/** Materials shared by targets, items, players and flags. Every prop is one lit mesh plus one glowing mesh. */
export class PropMaterials {
  /** Bright: props are not in the lightmap and must stand out. */
  readonly worldBody: THREE.MeshStandardMaterial
  readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true })

  constructor(anisotropy: number) {
    // Glow colors go above 1 so that bloom picks them up.
    this.glow.color.setScalar(1.5)
    this.worldBody = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setScalar(2.4),
      vertexColors: true,
      map: createWearTexture(anisotropy),
      metalness: 0.35,
      roughness: 0.5,
    })
  }

  setEnvironment(texture: THREE.Texture): void {
    this.worldBody.envMap = texture
    this.worldBody.envMapIntensity = 0.9
    this.worldBody.needsUpdate = true
  }
}
