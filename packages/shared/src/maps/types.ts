import type { ItemId } from '../configuration/combat.ts'
import type { Vec3Tuple } from '../types/vec3.ts'

export type MaterialId =
  | 'concrete'
  | 'concreteDark'
  | 'concreteFloor'
  | 'steel'
  | 'paintedSteel'
  | 'rust'
  | 'grate'
  | 'hazard'
  | 'tile'
  | 'corrugated'
  | 'glowWhite'
  | 'glowCold'
  | 'glowRed'
  | 'glowOrange'

export type AscentDirection = '+x' | '-x' | '+z' | '-z'

interface BrushBase {
  material: MaterialId
  /** Decorative brushes are rendered but never collide. */
  decorative?: boolean
}

export interface BoxBrush extends BrushBase {
  type: 'box'
  min: Vec3Tuple
  max: Vec3Tuple
}

/** Wedge filling its bounds, rising toward `up`. */
export interface RampBrush extends BrushBase {
  type: 'ramp'
  min: Vec3Tuple
  max: Vec3Tuple
  up: AscentDirection
}

/** Rendered as steps, collides as a smooth ramp so that stairs never disturb movement. */
export interface StairsBrush extends BrushBase {
  type: 'stairs'
  min: Vec3Tuple
  max: Vec3Tuple
  up: AscentDirection
  steps: number
}

/** Convex polygon in the XZ plane, extruded vertically. Any winding. */
export interface PrismBrush extends BrushBase {
  type: 'prism'
  points: readonly (readonly [number, number])[]
  y0: number
  y1: number
}

/** Cylinder between two points: pillars, tanks, pipes. */
export interface CylinderBrush extends BrushBase {
  type: 'cylinder'
  from: Vec3Tuple
  to: Vec3Tuple
  radius: number
  segments: number
}

export type Brush = BoxBrush | RampBrush | StairsBrush | PrismBrush | CylinderBrush

/** Painted marking. `normal` is the direction it faces, `up` the direction of the top of the text. */
export interface TextDecal {
  text: string
  position: Vec3Tuple
  normal: Vec3Tuple
  up: Vec3Tuple
  /** Cap height of the text block in meters; the width follows from the text. */
  height: number
  width: number
  color: string
}

/** Static light, baked into the lightmap. `to` turns it into a linear light. */
export interface BakedLight {
  position: Vec3Tuple
  to?: Vec3Tuple
  color: string
  intensity: number
  range: number
}

/** Real-time light without shadows. Keep these rare: each one costs every lit pixel. */
export interface DynamicLight {
  position: Vec3Tuple
  color: string
  intensity: number
  range: number
  animation: 'pulse' | 'flicker'
}

export interface SpawnPoint {
  position: Vec3Tuple
  /** Degrees. 0 faces -Z, positive turns left. */
  yaw: number
}

export interface Volume {
  min: Vec3Tuple
  max: Vec3Tuple
}

export interface JumpPad {
  id: string
  /** Center of the pad, on the floor. */
  position: Vec3Tuple
  radius: number
  target: Vec3Tuple
  /** Height of the trajectory above the higher of the two ends. */
  apex: number
}

export interface Teleporter {
  id: string
  trigger: Volume
  destination: SpawnPoint
}

export interface ItemSpawn {
  item: ItemId
  /** On the floor. */
  position: Vec3Tuple
}

/** Practice dummy. With `moveTo`, slides back and forth, taking `period` seconds for a round trip. */
export interface TrainingTarget {
  position: Vec3Tuple
  moveTo?: Vec3Tuple
  period?: number
  health: number
}

export interface AreaLabel {
  name: string
  volume: Volume
}

export type EffectProp =
  | { type: 'fan'; position: Vec3Tuple; axis: 'x' | 'y' | 'z'; radius: number; speed: number }
  | { type: 'steam'; position: Vec3Tuple; height: number; radius: number }
  | { type: 'core'; position: Vec3Tuple; radius: number; height: number }
  /** Visible beam of light, widening from `from` to `to`. */
  | { type: 'shaft'; from: Vec3Tuple; to: Vec3Tuple; radius: readonly [number, number]; color: string }
  /** Rotating warning light, standing on `position`. */
  | { type: 'beacon'; position: Vec3Tuple }
  /** Control monitor. `yaw` as for spawn points: 0 faces -Z. */
  | { type: 'screen'; position: Vec3Tuple; yaw: number; width: number; height: number }

/** Machine heard around its position. */
export interface AmbientSource {
  sound: 'core' | 'fan' | 'furnace' | 'steam' | 'buzz' | 'portal' | 'pump'
  position: Vec3Tuple
  volume: number
}

/** Part of a map drawn from a detailed model instead of its brushes, which remain what everything collides with. */
export interface ModelledRoom {
  /** Name of the files in `assets/rooms`. */
  id: string
  /** The first one is the main part. */
  volumes: Volume[]
  /** Where its reflections are captured: in the open. */
  reflections: Vec3Tuple
}

export interface MapDefinition {
  id: string
  name: string
  bounds: Volume
  brushes: Brush[]
  decals: TextDecal[]
  bakedLights: BakedLight[]
  dynamicLights: DynamicLight[]
  effects: EffectProp[]
  ambience: AmbientSource[]
  spawns: SpawnPoint[]
  jumpPads: JumpPad[]
  teleporters: Teleporter[]
  killVolumes: Volume[]
  /** Where the flag of each team stands, in the order of TEAMS. Such a map has no pit: flags must always fall on a floor. */
  flags?: readonly [Vec3Tuple, Vec3Tuple]
  items: ItemSpawn[]
  targets: TrainingTarget[]
  areas: AreaLabel[]
  /** Their volumes must not overlap. */
  rooms?: ModelledRoom[]
  /** Where the reflections of everything else are captured: in the open, in the main room. */
  reflections: Vec3Tuple
  /** Closed camera path used behind the main menu. */
  menuCamera: { position: Vec3Tuple; target: Vec3Tuple }[]
}
