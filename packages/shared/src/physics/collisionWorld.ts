import RAPIER from '@dimforge/rapier3d-compat'
import { brushHull, collisionFaces } from '../maps/geometry.ts'
import type { Brush } from '../maps/types.ts'
import { addScaled, vec3, type Vec3 } from '../types/vec3.ts'
import { SweptHull, type SweepHit } from './sweptHull.ts'

/** Gap kept between the player capsule and the world, so casts never start in contact. */
export const SKIN_WIDTH = 0.01

export interface RayHit {
  distance: number
  normal: Vec3
}

let initialization: Promise<void> | undefined

/** Loads the Rapier WASM module. Must resolve before creating a CollisionWorld. */
export function initPhysics(): Promise<void> {
  return (initialization ??= RAPIER.init())
}

/**
 * Static collision geometry. Rapier answers ray queries; player capsule sweeps use SweptHull,
 * which is exact where Rapier shape casts are not.
 */
export class CollisionWorld {
  private readonly rays = new RAPIER.World({ x: 0, y: 0, z: 0 })
  private readonly hulls: SweptHull[]
  private readonly radius: number

  constructor(brushes: readonly Brush[], playerHeight: number, playerRadius: number) {
    this.radius = playerRadius
    this.hulls = brushes.map((b) => new SweptHull(collisionFaces(b), playerHeight - 2 * playerRadius))
    for (const brush of brushes) this.rays.createCollider(colliderFor(brush))
    // Scene queries only see colliders after the first step.
    this.rays.step()
  }

  get colliderCount(): number {
    return this.hulls.length
  }

  /**
   * Sweeps the player capsule (given by its feet position) along a unit direction. Surfaces the
   * capsule is already moving along or away from are ignored.
   */
  castCapsule(feet: Vec3, direction: Vec3, distance: number): SweepHit | null {
    const origin = this.lowerSphere(feet)
    const reach = this.radius + SKIN_WIDTH
    const end = addScaled({ ...origin }, direction, distance)
    let best: SweepHit | null = null
    for (const hull of this.near(origin, end, reach)) {
      const hit = hull.sweep(origin, direction, best ? best.distance : distance, reach)
      if (hit && (!best || hit.distance < best.distance)) best = hit
    }
    return best
  }

  overlapsCapsule(feet: Vec3): boolean {
    const origin = this.lowerSphere(feet)
    return this.near(origin, origin, this.radius).some((h) => h.closest(origin).distance < this.radius)
  }

  /** Restores the skin gap around a capsule touching or overlapping geometry. Returns false if stuck. */
  depenetrate(feet: Vec3): boolean {
    for (let iteration = 0; iteration < 8; iteration++) {
      const origin = this.lowerSphere(feet)
      let worst: SweepHit | null = null
      for (const hull of this.near(origin, origin, this.radius)) {
        const contact = hull.closest(origin)
        if (contact.distance < (worst?.distance ?? this.radius + SKIN_WIDTH / 2)) worst = contact
      }
      if (!worst) return true
      addScaled(feet, worst.normal, this.radius + SKIN_WIDTH - worst.distance)
    }
    return !this.overlapsCapsule(feet)
  }

  /** Normal of the first surface below `origin`, or null. */
  surfaceNormalBelow(origin: Vec3, distance: number): Vec3 | null {
    const ray = new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 })
    const hit = this.rays.castRayAndGetNormal(ray, distance, true)
    return hit && hit.timeOfImpact > 0 ? hit.normal : null
  }

  /** First surface along a unit direction, or null when nothing is hit. */
  castRay(from: Vec3, direction: Vec3, distance: number): RayHit | null {
    const hit = this.rays.castRayAndGetNormal(new RAPIER.Ray(from, direction), distance, true)
    return hit && { distance: hit.timeOfImpact, normal: { ...hit.normal } }
  }

  dispose(): void {
    this.rays.free()
  }

  private lowerSphere(feet: Vec3): Vec3 {
    return vec3(feet.x, feet.y + this.radius, feet.z)
  }

  // shortcut: linear AABB scan, fine for hundreds of brushes; add a grid when maps reach thousands.
  private near(a: Vec3, b: Vec3, margin: number): SweptHull[] {
    const pad = margin + SKIN_WIDTH
    const x0 = Math.min(a.x, b.x) - pad
    const x1 = Math.max(a.x, b.x) + pad
    const y0 = Math.min(a.y, b.y) - pad
    const y1 = Math.max(a.y, b.y) + pad
    const z0 = Math.min(a.z, b.z) - pad
    const z1 = Math.max(a.z, b.z) + pad
    return this.hulls.filter(
      ({ min, max }) =>
        max.x >= x0 && min.x <= x1 && max.y >= y0 && min.y <= y1 && max.z >= z0 && min.z <= z1,
    )
  }
}

function colliderFor(brush: Brush): RAPIER.ColliderDesc {
  if (brush.type === 'box') {
    const [x0, y0, z0] = brush.min
    const [x1, y1, z1] = brush.max
    return RAPIER.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2).setTranslation(
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
    )
  }
  const points = brushHull(brush)
  const desc = RAPIER.ColliderDesc.convexHull(new Float32Array(points.flatMap((p) => [p.x, p.y, p.z])))
  if (!desc) throw new Error(`Degenerate ${brush.type} brush: ${JSON.stringify(brush)}`)
  return desc
}
