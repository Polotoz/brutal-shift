import type { MovementConfig } from '../configuration/movement.ts'
import type { CollisionWorld } from '../physics/collisionWorld.ts'
import type { SweepHit } from '../physics/sweptHull.ts'
import { addScaled, copy, cross, dot, length, normalize, vec3, type Vec3 } from '../types/vec3.ts'
import type { MoveEvents, PlayerInput, PlayerState } from './state.ts'
import {
  accelerate,
  applyAirControl,
  applyFriction,
  clipToPlane,
  redirectAlongPlane,
  wishDirection,
} from './velocity.ts'

const DOWN: Vec3 = { x: 0, y: -1, z: 0 }
const UP: Vec3 = { x: 0, y: 1, z: 0 }
const MAX_BUMPS = 5
/** How close to the floor an airborne player must be to count as landed. */
const GROUND_PROBE = 0.02
/** Speed leaving the ground plane below which an airborne player may land. */
const LANDING_TOLERANCE = 0.05

interface Support {
  normal: Vec3
  /** The capsule rests on the rim of a drop taller than a step. */
  edge: boolean
}

/** Advances one player by one fixed tick. Mutates `state`. */
export function stepPlayer(
  state: PlayerState,
  input: PlayerInput,
  config: MovementConfig,
  world: CollisionWorld,
  dt: number,
): MoveEvents {
  const events: MoveEvents = { jumped: false, landingSpeed: 0, stepOffset: 0 }
  const { velocity } = state
  const minWalkableY = Math.cos((config.maxSlopeDegrees * Math.PI) / 180)

  world.depenetrate(state.position)

  if (!input.jump) state.jumpHeld = false
  // Whoever was thrown into the air rises: only a fall from a ledge is forgiven.
  const canJump = state.grounded || (state.lateJump > 0 && velocity.y <= 0)
  if (canJump && input.jump && (config.autoBunnyHop || !state.jumpHeld)) {
    // Running up a ramp adds its vertical speed to the jump.
    velocity.y = Math.max(velocity.y, 0) + config.jumpVelocity
    state.grounded = false
    state.lateJump = 0
    state.jumpHeld = true
    events.jumped = true
  }

  const wasGrounded = state.grounded
  const wish = wishDirection(input)
  if (wasGrounded) {
    applyFriction(velocity, config.groundFriction, config.stopSpeed, dt)
    if (length(wish) > 0) {
      redirectAlongPlane(wish, state.groundNormal)
      accelerate(velocity, wish, config.groundSpeed, config.groundAcceleration, dt)
    }
    moveWithSteps(state, config, world, dt, minWalkableY, events)
  } else {
    accelerate(velocity, wish, config.groundSpeed, config.airAcceleration, dt)
    if (input.right === 0 && input.forward !== 0) {
      applyAirControl(velocity, wish, config.airControl, dt)
    }
    // Half the gravity before and half after the move: exact parabolas at any tick rate.
    velocity.y -= config.gravity * dt * 0.5
    const fallSpeed = -velocity.y
    moveWithSteps(state, config, world, dt, minWalkableY, events)
    velocity.y -= config.gravity * dt * 0.5
    events.landingSpeed = fallSpeed
  }

  updateGround(state, config, world, minWalkableY, wasGrounded, events)
  if (wasGrounded || !state.grounded) events.landingSpeed = 0
  if (state.grounded) state.lateJump = Math.round(config.lateJumpSeconds / dt)
  else if (state.lateJump > 0) state.lateJump--
  return events
}

function updateGround(
  state: PlayerState,
  config: MovementConfig,
  world: CollisionWorld,
  minWalkableY: number,
  wasGrounded: boolean,
  events: MoveEvents,
): void {
  state.grounded = false
  const reach = wasGrounded ? Math.max(config.stepHeight, GROUND_PROBE) : GROUND_PROBE
  const hit = world.castCapsule(state.position, DOWN, reach)
  if (!hit) return
  const support = findSupport(state.position, hit, config, world, minWalkableY)
  // Ledge rims hold a player but never pull one down, otherwise running off a ledge would stick.
  if (!support || (support.edge && hit.distance > GROUND_PROBE)) return

  const leaving = dot(state.velocity, support.normal)
  if (leaving > (wasGrounded ? config.rampLaunchSpeed : LANDING_TOLERANCE)) return

  state.position.y -= hit.distance
  if (wasGrounded) {
    events.stepOffset -= hit.distance
    redirectAlongPlane(state.velocity, support.normal)
  } else {
    clipToPlane(state.velocity, support.normal)
  }
  state.grounded = true
  copy(state.groundNormal, support.normal)
}

/** Decides whether a downward hit can carry the player, and with which surface normal. */
function findSupport(
  feet: Vec3,
  hit: SweepHit,
  config: MovementConfig,
  world: CollisionWorld,
  minWalkableY: number,
): Support | null {
  const direct = hit.normal.y >= minWalkableY ? { normal: hit.normal, edge: false } : null
  if (!hit.corner || hit.normal.y < 0.05) return direct

  // The round capsule bottom touches a corner: use the real surfaces on both sides of it.
  const outward = normalize(vec3(hit.point.x - feet.x, 0, hit.point.z - feet.z))
  const surfaceAt = (offset: number, depth: number): Vec3 | null => {
    const probe = vec3(hit.point.x + outward.x * offset, hit.point.y + 0.05, hit.point.z + outward.z * offset)
    const normal = world.surfaceNormalBelow(probe, depth + 0.05)
    return normal && normal.y >= minWalkableY ? normal : null
  }
  const behind = surfaceAt(0.02, 0.05)
  return behind ? { normal: behind, edge: !surfaceAt(-0.02, config.stepHeight) } : direct
}

/** Slides along obstacles, climbing the ones no taller than the step height. */
function moveWithSteps(
  state: PlayerState,
  config: MovementConfig,
  world: CollisionWorld,
  dt: number,
  minWalkableY: number,
  events: MoveEvents,
): void {
  const { position, velocity } = state
  const start = { ...position }
  const startVelocity = { ...velocity }
  const blocked = slide(position, velocity, state.grounded, world, dt, minWalkableY)
  if (!blocked || (!state.grounded && startVelocity.y > 0)) return

  const steppedPosition = { ...start }
  const steppedVelocity = { ...startVelocity }
  const ceiling = world.castCapsule(steppedPosition, UP, config.stepHeight)
  const lift = ceiling ? ceiling.distance : config.stepHeight
  steppedPosition.y += lift
  slide(steppedPosition, steppedVelocity, state.grounded, world, dt, minWalkableY)
  const landing = world.castCapsule(steppedPosition, DOWN, lift + GROUND_PROBE)
  if (!landing || !findSupport(steppedPosition, landing, config, world, minWalkableY)) return
  // The round capsule bottom could otherwise roll over obstacles taller than the step height.
  if (landing.point.y > start.y + config.stepHeight) return
  steppedPosition.y -= landing.distance

  const flatProgress = (position.x - start.x) ** 2 + (position.z - start.z) ** 2
  const stepProgress = (steppedPosition.x - start.x) ** 2 + (steppedPosition.z - start.z) ** 2
  if (stepProgress <= flatProgress + 1e-8) return

  copy(position, steppedPosition)
  copy(velocity, steppedVelocity)
  events.stepOffset += steppedPosition.y - start.y
}

/** Moves along `velocity`, resolving up to MAX_BUMPS planes. Returns true if a wall was hit. */
function slide(
  position: Vec3,
  velocity: Vec3,
  grounded: boolean,
  world: CollisionWorld,
  dt: number,
  minWalkableY: number,
): boolean {
  const planes: Vec3[] = []
  let remaining = dt
  let blocked = false

  for (let bump = 0; bump < MAX_BUMPS; bump++) {
    const speed = length(velocity)
    if (speed < 1e-6) break
    const direction = vec3(velocity.x / speed, velocity.y / speed, velocity.z / speed)
    const hit = world.castCapsule(position, direction, speed * remaining)
    if (!hit) {
      addScaled(position, velocity, remaining)
      break
    }
    addScaled(position, direction, hit.distance)
    remaining -= hit.distance / speed

    // Corner normals belong to no real surface: never follow them, let the step logic handle them.
    if (hit.normal.y >= minWalkableY && !hit.corner) {
      if (grounded) redirectAlongPlane(velocity, hit.normal)
      else clipToPlane(velocity, hit.normal)
      continue
    }

    blocked = true
    const normal = { ...hit.normal }
    if (grounded) {
      // Walls only push sideways while walking: never up a steep slope nor into the floor.
      normal.y = 0
      if (length(normal) < 1e-3) {
        scaleToZero(velocity)
        break
      }
      normalize(normal)
    }
    planes.push(normal)
    resolvePlanes(velocity, planes)
  }
  return blocked
}

/** Finds a velocity that does not enter any of the touched planes, losing as little as possible. */
function resolvePlanes(velocity: Vec3, planes: Vec3[]): void {
  const original = { ...velocity }
  for (const plane of planes) {
    const candidate = { ...original }
    clipToPlane(candidate, plane)
    if (planes.every((other) => dot(candidate, other) >= -1e-5)) {
      copy(velocity, candidate)
      return
    }
  }
  if (planes.length === 2) {
    // Wedged between two planes: only their crease is free.
    const crease = normalize(cross(planes[0]!, planes[1]!))
    const along = dot(original, crease)
    copy(velocity, vec3(crease.x * along, crease.y * along, crease.z * along))
    return
  }
  scaleToZero(velocity)
}

function scaleToZero(velocity: Vec3): void {
  velocity.x = 0
  velocity.y = 0
  velocity.z = 0
}
