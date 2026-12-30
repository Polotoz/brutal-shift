import {
  COMBAT,
  DEFAULT_MOVEMENT,
  horizontalLength,
  initPhysics,
  Level,
  MAPS,
  MODES,
  movementOf,
  neighborWeapon,
  operatorOfSeat,
  targetPosition,
  vec3,
  viewDirection,
  WEAPON_IDS,
  WEAPONS,
  TEAMS,
  type CombatEvent,
  type MapId,
  type MatchReport,
  type MovementConfig,
  type MutatorId,
  type PlayerState,
  type RoomMessages,
  type TickEvents,
  type TrainingRules,
} from '@brutal-shift/shared'
import { Vector3 } from 'three'
import { Ambience } from '../audio/ambience.ts'
import { AudioEngine } from '../audio/audioEngine.ts'
import { CombatSounds } from '../audio/combatSounds.ts'
import { MenuCamera } from '../camera/menuCamera.ts'
import { PlayerCamera } from '../camera/playerCamera.ts'
import { Announcer, type Announcement } from './announcer.ts'
import type { CommandHost } from '../debug/commands.ts'
import { DebugOverlay } from '../debug/debugOverlay.ts'
import type { Viewpoint } from '../debug/viewpoints.ts'
import { WorldView } from '../debug/worldView.ts'
import { InputManager, SKIP_SECONDS } from '../input/inputManager.ts'
import { RoomSession } from '../networking/roomSession.ts'
import { mutatorsOf, type RoomEvent, type ViewListener } from '../networking/roomView.ts'
import { connect, ConnectionError, watch, type ArenaRoom, type Destination } from '../networking/server.ts'
import { LiveSession, SpectatorSession } from '../networking/spectatorSession.ts'
import type { Replay } from '../replay/format.ts'
import type { Recorder } from '../replay/recorder.ts'
import { ReplaySession } from '../replay/replaySession.ts'
import { TrainingSession, type DeathCause } from '../player/trainingSession.ts'
import { STENCIL_FONT } from '../rendering/decalAtlas.ts'
import { Renderer } from '../rendering/renderer.ts'
import type { Settings } from '../settings/settings.ts'
import { CombatHud } from '../ui/combatHud.ts'
import { element } from '../ui/element.ts'
import { Hud } from '../ui/hud.ts'
import { describeFlagEvent, describeFlags, describeMatch, Scoreboard } from '../ui/scoreboard.ts'
import { clock, SessionReport } from '../ui/sessionReport.ts'

export type GameMode = 'menu' | 'playing' | 'paused'

const MENU_FOV = 62

/** What the simulation keeps of a map, created the first time it is opened. */
interface World {
  id: MapId
  session: TrainingSession
  menuCamera: MenuCamera
  worldView: WorldView
  /** Rooms have their own: the movement of the training may have been tuned. */
  roomLevel: Level | null
}

type Session = TrainingSession | RoomSession | SpectatorSession

/** Wires the systems together and runs the frame loop. Knows nothing about Vue. */
export class Game {
  readonly movement: MovementConfig = { ...DEFAULT_MOVEMENT }
  readonly input: InputManager
  readonly hud: Hud
  readonly debug: DebugOverlay
  private readonly audio = new AudioEngine()
  private readonly ambience = new Ambience(this.audio)
  private readonly sounds = new CombatSounds(this.audio)
  private readonly announcer = new Announcer()
  /** Called when the server or the network ends the current room. */
  onRoomClosed: () => void = () => undefined
  /** Called at the end of every match. */
  onMatchEnded: (report: MatchReport, recorder: Recorder) => void = () => undefined
  private readonly combatHud: CombatHud
  private readonly report: SessionReport
  private readonly scoreboard: Scoreboard
  private readonly renderer: Renderer
  private readonly playerCamera = new PlayerCamera()
  private readonly worlds = new Map<MapId, World>()
  /** The one on the screen. */
  private world: World | undefined
  /** Settles once every map asked for has been opened. */
  private opening: Promise<void> = Promise.resolve()
  /** While in a room, replaces the training session. */
  private room: RoomSession | SpectatorSession | undefined
  private settings: Settings
  private mode: GameMode = 'menu'
  private lastFrame = 0
  private ambienceStarted = false
  private viewpoint: Viewpoint | undefined
  /** Collected during the ticks of a frame, shown once the camera is in place. */
  private combatEvents: RoomEvent[] = []

  constructor(canvas: HTMLCanvasElement, overlay: HTMLElement, settings: Settings) {
    this.settings = settings
    this.input = new InputManager(canvas, settings.bindings)
    this.input.onRespawn = () => {
      if (this.mode === 'playing' && !this.room) this.session?.respawn()
    }
    this.input.onCycleWeapon = (step) => {
      if (this.room instanceof ReplaySession) this.room.changePace(step === 1 ? -1 : 1)
      if (this.room instanceof SpectatorSession) return
      const current = this.room ?? this.session
      if (this.mode !== 'playing' || !current) return
      const { fighter, combat } = current
      const from = this.input.weaponRequest ?? fighter.nextWeapon ?? fighter.weapon
      this.input.weaponRequest = neighborWeapon(from, step, (id) => combat.canFire(fighter, id))
    }
    this.input.onSkip = (seconds) => {
      if (this.room instanceof ReplaySession) this.room.skip(seconds)
    }
    this.renderer = new Renderer(canvas, settings)
    this.hud = new Hud(overlay)
    const combatOverlay = element('combat-overlay', overlay)
    this.combatHud = new CombatHud(combatOverlay)
    this.report = new SessionReport(combatOverlay)
    this.scoreboard = new Scoreboard(combatOverlay)
    this.debug = new DebugOverlay(document.body)
    this.applySettings(settings)
  }

  async load(map: MapId): Promise<void> {
    await Promise.all([
      initPhysics(),
      document.fonts.load(`900 100px ${STENCIL_FONT}`, 'SECTOR 09'),
      this.renderer.loadWeapons(),
    ])
    const opened = this.openMap(map)
    // While the files of the map arrive.
    setTimeout(() => this.audio.prepare())
    await opened
    this.lastFrame = performance.now()
    requestAnimationFrame((now) => this.frame(now))
  }

  /** Shows another map, for the menu and the training. One at a time, in the order of the calls. */
  openMap(id: MapId): Promise<void> {
    const opened = this.opening.then(() => this.showMap(id))
    // A failure is reported to whoever asked for that map, and does not prevent opening the next one.
    this.opening = opened.catch(() => undefined)
    return opened
  }

  private async showMap(id: MapId): Promise<void> {
    if (this.world?.id === id) return
    const arena = await this.renderer.loadMap(MAPS[id])
    let world = this.worlds.get(id)
    if (!world) this.worlds.set(id, (world = this.createWorld(id)))
    const { session, worldView } = world
    Object.assign(session.combat.rules, trainingRules(this.settings))
    this.world = world
    if (this.ambienceStarted) this.ambience.follow(MAPS[id])
    await this.renderer.showMap(MAPS[id], arena, session.combat, worldView.group)
  }

  private createWorld(id: MapId): World {
    const session = new TrainingSession(MAPS[id], this.movement, {
      onTick: (events, combat) => this.handleTick(events, combat),
      onDeath: (cause) => this.handleDeath(cause),
      onRelocated: (yaw) => this.lookToward(yaw),
      onSpawn: () => this.combatHud.hideDeath(),
    })
    const worldView = new WorldView(session.level, this.movement)
    return { id, session, worldView, menuCamera: new MenuCamera(MAPS[id]), roomLevel: null }
  }

  private get session(): TrainingSession | undefined {
    return this.world?.session
  }

  /** Development: freezes the picture seen from a fixed camera. */
  async inspect(viewpoint: Viewpoint): Promise<void> {
    await this.openMap(viewpoint.map)
    this.viewpoint = viewpoint
    this.renderer.firstPerson = viewpoint.weapon !== undefined
    // Long enough for the previous weapon to leave and for this one to come up.
    for (let i = 0; i < 4; i++)
      this.renderer.viewModel.update(0.5, viewpoint.weapon ?? null, { yaw: 0, pitch: 0 }, 0, true)
    // One at home, the other on the back of someone.
    const [bearer] = viewpoint.players ?? []
    const flags = (MAPS[viewpoint.map].flags ?? []).map((home, i) => {
      const isTaken = i === 1 && bearer !== undefined
      const position = vec3(...(isTaken ? bearer : home))
      const carrier = isTaken ? '0' : null
      return {
        team: i === 1 ? 1 : 0,
        isHome: !isTaken,
        carrier,
        position,
        yaw: 0,
        isInHand: false,
        isKnown: true,
      } as const
    })
    this.renderer.flags.update(1, flags, vec3(...viewpoint.position))
    this.renderer.remotePlayers.update(
      0,
      (viewpoint.players ?? []).map(([x, y, z], seat) => {
        const yaw = Math.atan2(x - viewpoint.position[0], z - viewpoint.position[2]) + Math.PI
        const pose = { position: vec3(x, y, z), velocity: vec3(), yaw, pitch: 0, grounded: true }
        return {
          id: `${seat}`,
          name: 'RIVAL',
          seat,
          operator: operatorOfSeat(seat),
          team: null,
          connected: true,
          weapon: WEAPON_IDS[seat]!,
          pose,
        }
      }),
    )
  }

  /** Must be called from a user gesture. */
  startAudio(): void {
    if (!this.audio.start()) return
    this.ambienceStarted = true
    this.ambience.start(MAPS[this.world!.id])
  }

  /** Takes a plain copy, so the frame loop never touches reactive objects. */
  applySettings(settings: Settings): void {
    this.settings = settings
    this.input.sensitivity = settings.sensitivity
    this.input.invertY = settings.invertY
    this.input.bindings = settings.bindings
    this.movement.autoBunnyHop = settings.autoBunnyHop
    this.playerCamera.effects = settings
    this.renderer.configure(settings)
    this.hud.configure(settings)
    this.combatHud.configure(settings)
    this.audio.configure(settings)
    if (this.session) Object.assign(this.session.combat.rules, trainingRules(settings))
    if (this.room instanceof RoomSession) this.room.holdToJump = settings.autoBunnyHop
    this.updateFov()
  }

  setMode(mode: GameMode): void {
    if (mode !== 'menu' && this.mode === 'menu' && !this.room) this.restart()
    this.mode = mode
    this.input.setEnabled(mode === 'playing')
    this.hud.visible = mode !== 'menu'
    this.renderer.firstPerson = mode !== 'menu'
    if (mode === 'playing' || this.goesOn) this.audio.resume()
    else this.audio.suspend()
    this.updateFov()
  }

  /** A room does not wait for anyone, a replay does. */
  private get goesOn(): boolean {
    return this.room !== undefined && !(this.room instanceof ReplaySession)
  }

  /** Returns the code of the room, or throws a ConnectionError. `token` is that of an account, if any. */
  async enterRoom(to: Destination, token: string | null): Promise<string> {
    const connection = await connect(this.settings, token, to)
    const level = await this.openRoom(connection.room)
    const room = new RoomSession(connection, level, {
      ...this.viewListener,
      onTick: (events) => this.feel(events, room.state),
      onRelocated: (yaw) => this.lookToward(yaw),
      onRespawned: () => this.combatHud.hideDeath(),
      onReport: (report, recorder) => this.onMatchEnded(report, recorder),
    })
    room.holdToJump = this.settings.autoBunnyHop
    this.show(room)
    return room.code
  }

  /** Same as `enterRoom`, without playing. */
  async watchRoom(code: string): Promise<string> {
    const room = await watch(code)
    this.show(new LiveSession(room, await this.openRoom(room), this.viewListener))
    return code
  }

  async playReplay(replay: Replay): Promise<void> {
    const { map, mutators } = replay.header
    await this.openMap(map)
    const listener = { ...this.viewListener, onSeek: () => this.clearCombat() }
    this.show(new ReplaySession(replay, this.levelOf(map, mutators), listener))
  }

  private readonly viewListener: ViewListener = {
    onEvents: (events) => this.combatEvents.push(...events),
    onConnectionChanged: (connected) => (this.hud.signalLost = !connected),
    onClosed: () => {
      this.leaveRoom()
      this.onRoomClosed()
    },
  }

  private async openRoom(room: ArenaRoom): Promise<Level> {
    try {
      await this.openMap(room.state.map)
      if (!room.connection.isOpen) throw new ConnectionError('The connection to the room was lost.')
      return this.levelOf(room.state.map, mutatorsOf(room.state))
    } catch (error) {
      void room.leave()
      throw error
    }
  }

  /** For the map on the screen. */
  private levelOf(map: MapId, mutators: readonly MutatorId[]): Level {
    const level = (this.world!.roomLevel ??= new Level(MAPS[map], { ...DEFAULT_MOVEMENT }))
    return mutators.length > 0 ? level.with(movementOf(mutators)) : level
  }

  private show(room: RoomSession | SpectatorSession): void {
    this.clearCombat()
    this.announcer.reset()
    this.room = room
    this.renderer.combatProps!.follow(room.combat)
    this.world!.worldView.group.visible = false
    this.report.hide()
  }

  leaveRoom(): void {
    if (!this.room) return
    this.room.leave()
    this.room = undefined
    this.renderer.remotePlayers.clear()
    this.renderer.flags.update(0, [], null)
    this.hud.showFlags([])
    this.hud.signalLost = false
    this.hud.showRoom('')
    this.hud.showWatching(null)
    this.scoreboard.hide()
    this.renderer.combatProps!.follow(this.session!.combat)
    this.world!.worldView.group.visible = true
    this.clearCombat()
  }

  private restart(): void {
    this.session?.start()
    this.clearCombat()
  }

  private clearCombat(): void {
    this.combatEvents = []
    this.renderer.combatEffects.clear()
    this.renderer.viewModel.reset()
    this.combatHud.clear()
    this.combatHud.hideDeath()
  }

  /** `tuning` and `settings` are the objects edited by the menus, so that both always agree. */
  commandHost(tuning: CommandHost['tuning'], settings: CommandHost['settings']): CommandHost {
    const session = this.session!
    return {
      tuning,
      settings,
      position: () => session.state.position,
      teleport: (position) => {
        const target = { ...position }
        const { min, max } = session.level.map.bounds
        const isInside = [target.x, target.y, target.z].every((v, i) => v >= min[i]! && v <= max[i]!)
        if (!isInside || (!session.noclip && !session.level.world.depenetrate(target))) return false
        session.teleport(target)
        return true
      },
      toggleNoclip: () => {
        session.noclip = !session.noclip
        if (!session.noclip) session.level.world.depenetrate(session.state.position)
        return session.noclip
      },
      toggleDiagnostics: () => this.debug.toggle(),
      toggleView: (id) => this.world!.worldView.toggle(id),
      giveAll: () => {
        for (const id of WEAPON_IDS) {
          session.fighter.owned[id] = true
          session.fighter.ammo[id] = WEAPONS[id].ammo.max
        }
        if (session.deadFor === null) session.fighter.health = COMBAT.startingHealth
        session.fighter.armor = COMBAT.maxArmor
      },
      kill: () => session.die('command'),
      respawn: () => session.respawn(),
      restart: () => this.restart(),
      reload: () => location.reload(),
    }
  }

  private updateFov(): void {
    const { camera } = this.renderer
    camera.fov = this.mode === 'menu' ? MENU_FOV : this.settings.fov
    camera.updateProjectionMatrix()
  }

  private handleTick(events: TickEvents, combat: readonly CombatEvent[]): void {
    this.combatEvents.push(...combat)
    this.feel(events, this.session!.state)
  }

  /** What the local player hears and sees of a movement. */
  private feel(events: TickEvents, state: PlayerState): void {
    if (events.jumped) this.input.jumped()
    this.sounds.move(events, state)
    if (events.stepOffset !== 0) this.playerCamera.absorbStep(events.stepOffset)
    if (events.landingSpeed > 0) this.playerCamera.land(events.landingSpeed)
    if (events.teleport) this.hud.notify('TRANSFER COMPLETE')
  }

  private lookToward(yaw: number): void {
    this.input.yaw = yaw
    this.input.pitch = 0
    this.playerCamera.reset()
  }

  private handleDeath(cause: DeathCause): void {
    this.sounds.death()
    this.combatHud.showTrainingDeath(cause)
  }

  /** Shows what happened during the ticks of this frame, once the camera has reached its new place. */
  private showCombat(current: Session, dt: number): void {
    const { camera, viewModel, combatEffects, combatProps, remotePlayers, pixelHeight } = this.renderer
    const { state, fighter, behind, projectiles } = current
    const now = performance.now() / 1000
    camera.updateMatrixWorld()
    const held = current.deadFor === null ? fighter.weapon : null
    viewModel.update(dt, held, this.input, horizontalLength(state.velocity), state.grounded, state.velocity.y)
    this.renderer.lightWeapon(dt)
    const muzzle = viewModel.muzzleIn(camera)
    // Before the players themselves: whoever just died is still on the screen.
    for (const event of this.combatEvents) this.showEvent(event, current, muzzle)
    this.combatEvents = []
    if (!(current instanceof TrainingSession)) {
      const others = current.others(now)
      remotePlayers.update(dt, others)
      this.sounds.others(dt, others)
      this.renderer.flags.update(now, current.flags, camera.position)
    }
    combatEffects.update(dt, camera, pixelHeight, projectiles, behind, muzzle)
    combatProps!.update(dt, now, behind)
    this.sounds.update(dt, projectiles)
  }

  private showEvent(event: RoomEvent, current: Session, muzzle: Vector3): void {
    const { viewModel, combatEffects, combatProps, remotePlayers } = this.renderer
    switch (event.type) {
      case 'remoteShot': {
        const isFollowed = current instanceof SpectatorSession && current.target === event.shooter
        if (isFollowed) viewModel.fire(event.weapon)
        const from = isFollowed
          ? muzzle
          : (remotePlayers.muzzleOf(event.shooter) ?? new Vector3().copy(event.origin))
        combatEffects.handleRemote(event, from)
        remotePlayers.shoot(event.weapon, event.origin, event.impacts)
        this.sounds.remoteShot(event, from)
        return
      }
      case 'hit':
        this.sounds.hit()
        this.combatHud.showHit(event.damage, event.killed)
        return
      case 'kill':
        if (!(current instanceof TrainingSession)) this.showKill(event, current)
        return
      case 'flag': {
        if (current instanceof TrainingSession) return
        this.hud.notify(describeFlagEvent(event, current))
        // Only the flag of the other team should ever move, except to come back.
        const isOwn = event.team === current.ownTeam
        this.sounds.flag(event.event === 'returned' || event.event === 'dropped' ? isOwn : !isOwn)
        return
      }
      case 'phase':
        if (event.phase === 'playing') {
          const team = current instanceof TrainingSession ? null : current.ownTeam
          this.hud.notify(team === null ? 'FIGHT' : `FIGHT FOR ${TEAMS[team]}`)
        }
        if (event.phase === 'overtime') {
          const isForFlags = !(current instanceof TrainingSession) && current.mode.flags
          this.hud.notify(`TIED / NEXT ${isForFlags ? 'CAPTURE' : 'FRAG'} WINS`)
        }
        if (!(current instanceof TrainingSession)) this.announce(this.announcer.phase(event.phase, current))
        return
      case 'shot':
        remotePlayers.shoot(event.weapon, current.state.position, event.impacts)
        break
      case 'explosion':
        remotePlayers.blast(event.weapon, event.position)
        break
      case 'fired':
        viewModel.fire(event.weapon)
        break
      case 'targetHit':
        if (event.destroyed) {
          const feet = targetPosition(event.target.definition, current.combat.time)
          combatEffects.shatter(feet, event.knockback)
        }
        break
    }
    combatEffects.handle(event, muzzle)
    combatProps!.handle(event)
    this.sounds.combat(event, current.combat)
    this.combatHud.handle(event, current.state.position, this.input.yaw)
  }

  private announce(announcement: Announcement | null): void {
    if (!announcement) return
    this.sounds.announce(announcement.sound)
    if (announcement.text) this.hud.notify(announcement.text)
  }

  private showKill(
    { killer, victim, weapon }: RoomMessages['kill'],
    room: RoomSession | SpectatorSession,
  ): void {
    this.announce(this.announcer.kill({ killer, victim }, room))
    const isSelf = room.isSelf(victim)
    const name = room.nameOf(victim)
    if (killer === victim) this.combatHud.showAccident(weapon, name, isSelf)
    else this.combatHud.showKill(room.nameOf(killer), weapon, name, isSelf)
    if (isSelf) this.sounds.death()
    const { remotePlayers, combatEffects } = this.renderer
    const feet = remotePlayers.positionOf(victim)
    if (!feet) return
    const from = room.isSelf(killer) ? room.state.position : remotePlayers.positionOf(killer)
    remotePlayers.fall(victim, killer === victim ? null : from, room.level.world)
    combatEffects.shatter(feet, vec3())
    this.sounds.destroyed(feet)
  }

  private showScores(current: Session, dt: number): void {
    const isHeld = this.input.isHeld('report')
    const { fighter, combat, deadFor } = current
    if (!(current instanceof TrainingSession)) {
      this.combatHud.update(dt, {
        fighter,
        combat,
        deadFor,
        respawn: current.respawn,
        ...describeMatch(current),
      })
      this.hud.showFlags(describeFlags(current))
      this.announce(this.announcer.update(dt, current))
      this.scoreboard.update(dt, isHeld || current.match.phase === 'finished', current)
      const [people, bots] = current.playerCounts
      const players = `${people} ${people === 1 ? 'PLAYER' : 'PLAYERS'}${bots ? ` + ${bots} ${bots === 1 ? 'BOT' : 'BOTS'}` : ''}`
      const watching = current.spectators ? `${current.spectators} WATCHING` : ''
      this.hud.showRoom(
        current instanceof RoomSession
          ? [`ROOM ${current.code}`, players, watching, `${Math.round(current.ping)} MS`]
              .filter(Boolean)
              .join(' / ')
          : [current instanceof ReplaySession ? 'REPLAY' : `ROOM ${current.code}`, players, watching]
              .filter(Boolean)
              .join(' / '),
      )
      if (current instanceof SpectatorSession) this.hud.showWatching(describeWatching(current))
      return
    }
    const { combatStatistics, statistics } = current
    const { destroyed } = combatStatistics
    const score = `${destroyed} ${destroyed === 1 ? 'TARGET' : 'TARGETS'}`
    const { respawn } = MODES.ffa
    const time = clock(combatStatistics.time)
    this.combatHud.update(dt, { fighter, combat, deadFor, respawn, time, score })
    this.report.update(dt, isHeld, combatStatistics, statistics)
  }

  private frame(now: number): void {
    requestAnimationFrame((next) => this.frame(next))
    const dt = Math.max(0, (now - this.lastFrame) / 1000)
    this.lastFrame = now
    const { room } = this
    const session = this.session!
    const current = room ?? session
    const { camera } = this.renderer

    const started = performance.now()
    if (this.mode === 'menu') {
      if (this.viewpoint) {
        camera.position.set(...this.viewpoint.position)
        camera.lookAt(...this.viewpoint.target)
        this.renderer.lightWeapon(dt)
      } else this.world!.menuCamera.update(camera, now / 1000)
      this.renderer.combatProps!.update(dt, now / 1000, 0)
    } else {
      const elapsed = this.mode === 'playing' || this.goesOn ? dt : 0
      if (elapsed > 0 && current.advance(elapsed, this.input.sample()) > 0) this.input.consume()
      if (current instanceof SpectatorSession && current.look) Object.assign(this.input, current.look)
      const { state } = current
      this.playerCamera.update(
        camera,
        current.interpolatedPosition(),
        state.velocity,
        state.grounded,
        (room ? DEFAULT_MOVEMENT : this.movement).eyeHeight,
        this.input.yaw,
        this.input.pitch,
        current.deadFor !== null && !(current instanceof SpectatorSession),
        elapsed,
      )
      this.showCombat(current, elapsed)
      this.showScores(current, elapsed)
      this.audio.listen(camera.position, viewDirection(this.input.yaw, this.input.pitch))
      this.ambience.update(elapsed, camera.position)
      this.hud.update(dt, state, current.input, current.statistics, current.level.areaAt(state.position))
    }
    const simulated = performance.now()
    this.renderer.render(this.viewpoint ? 20 : now / 1000, this.settings.steadyLights)
    const rendered = performance.now()
    this.debug.update(
      dt,
      { simulation: simulated - started, render: rendered - simulated },
      this.renderer,
      this.mode === 'menu' ? null : current.state,
      current.level.world.colliderCount,
      room instanceof RoomSession ? room : undefined,
    )
  }
}

/** What the spectator is looking at, then what they can do. */
function describeWatching(session: SpectatorSession): string {
  const lines = session.targetName
    ? [`WATCHING ${session.targetName}`, 'FIRE: NEXT PLAYER   JUMP: FREE CAMERA']
    : ['FREE CAMERA', 'FIRE: FOLLOW A PLAYER   JUMP: RISE']
  if (session instanceof ReplaySession) {
    const { at, length, pace } = session.progress
    lines.push(`${clock(at)} / ${clock(length)}   SPEED ×${pace} (WHEEL)   ← → ${SKIP_SECONDS} SECONDS`)
  }
  return lines.join('\n')
}

const trainingRules = ({ fullArsenal, invulnerable }: Settings): TrainingRules => ({
  fullArsenal,
  invulnerable,
})
