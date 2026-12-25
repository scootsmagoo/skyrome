/**
 * Npc: a living person in the streets — an Actor with a procedural humanoid, a brain slot, a
 * "Talk" interactable and the bookkeeping the population manager needs (simulation tier, steering
 * state, carried prop, lantern light).
 *
 * Collision: crowd NPCs are kinematic agents, never hard walls (GDD §14.7b). Their capsule only
 * collides with the world, so the player shoulders through and NPCs never wedge against each
 * other; steering keeps them apart. Hostile or fighting NPCs are made solid (`setSolid(true)`).
 */
import * as THREE from 'three';
import { Actor } from '../actors/Actor';
import type { IdleLoop } from '../actors/Actor';
import type { Appearance } from '../actors/appearance';
import { createHumanoid, type HumanoidAvatar } from '../actors/avatar/HumanoidAvatar';
import type { Game } from '../core/Game';
import { damp } from '../core/math';
import { groups, Layer } from '../core/Physics';
import type { Interactable } from '../interaction/Interactions';
import { Mover } from '../ai/life/mover';
import type { Positioned } from '../ai/life/spatialHash';
import type { LooseLoad } from './loads';
import type { CarriedProp } from './props';
import type { CrowdRole } from './crowd/roles';
import type { NpcDef } from './types';
import type { NpcBrain } from './brain';
import { combatOf } from './hooks';
import { lite } from '../gfx/mobileLite';
import { lodScale } from '../gfx/lodScale';
import { REAL_LOD_DISTANCE } from '../actors/avatar/real/RealBody';

export interface NpcOptions {
  id: string;
  /** Prompt label: the name for named NPCs, the role ("Citizen") for the crowd. */
  name: string;
  title?: string;
  appearance: Appearance;
  position: THREE.Vector3Like;
  heading?: number;
  def?: NpcDef;
  role?: CrowdRole;
  /** Part of the ambient crowd (despawned when far). */
  ambient: boolean;
  essential?: boolean;
  /** Walking speed (m/s). */
  speed?: number;
  /** Bark table key (barks.ts). */
  barks?: string;
  /** Avatar mesh detail (default 'auto': low mesh beyond 35 m). */
  lod?: 'high' | 'low' | 'auto';
  /** Made while the game runs: the body and head may come over the next few frames (startLod). */
  gradual?: boolean;
}

/** A station post (crowd/stations.ts): where the NPC stands and how. */
export interface StationPost {
  id: string;
  x: number;
  z: number;
  face: number;
  loop: IdleLoop;
}

/** Light handle shape from the sky module's light pool (kept structural to avoid a hard import). */
export interface CarriedLight {
  setPosition(p: THREE.Vector3Like): void;
  remove(): void;
}

const tmp = new THREE.Vector3();
/** Reused translation for gliders (Rapier copies it). */
const glideT = { x: 0, y: 0, z: 0 };

export class Npc extends Actor implements Positioned {
  readonly humanoid: HumanoidAvatar;
  readonly def?: NpcDef;
  readonly role?: CrowdRole;
  readonly ambient: boolean;
  name: string;
  title?: string;
  essential: boolean;
  barkTable: string;
  walkSpeed: number;
  /** Behaviour; assigned by the population manager. */
  brain: NpcBrain | null = null;
  readonly mover = new Mover();
  /** Consecutive fixed steps pushing into a wall (NpcManager.wallCount). */
  wallRun = 0;
  /** Consecutive fixed steps asked to walk but hardly moving (wall learning, NpcManager.learnWall). */
  slowRun = 0;
  /** Wall-learning back-off: how many times it has re-planned round a wall, and the earliest clock time for the next. */
  wallFixes = 0;
  wallFixAt = 0;
  /** A number of its own for steering (people standing on one spot split different ways). */
  readonly steerSeed = seedOf(this.id);
  /**
   * Simulation tier: 'full' = character controller + steering (near the player); 'mid' = steering +
   * kinematic gliding on the nav-grid floor; 'cheap' = kinematic path following only (far away).
   */
  sim: 'full' | 'mid' | 'cheap' = 'full';
  /** Horizontal distance to the player at the last check. */
  distToPlayer = 0;
  /** Inside the camera frustum at the last check. */
  inView = true;
  /** Seconds out of view (despawn decisions). */
  unseenFor = 0;
  prop: CarriedProp | null = null;
  light: CarriedLight | null = null;
  /** Their load, fallen off and lying about, that they mean to pick up again. */
  lostLoad: LooseLoad | null = null;
  /** Down or just up (the manager's downed state): the brain and the mover wait. Manager clock (s). */
  downUntil = 0;
  wasDown = false;
  /** The fall that was just over was only a stumble (no daze). */
  wasStumble = false;
  /** In a conversation with the player. */
  talking = false;
  dead = false;
  /** Turned on the player (dialogue attack, crimes); not interactable. */
  hostile = false;
  /** Controlled by a vignette script. */
  scripted = false;
  /**
   * Someone at home in an interior cell (world/interiors/residents): posed in place by that module,
   * not by a brain. A sleeper sees nothing (`witnesses`); alarms are theirs to answer (`NpcBrain.alarm`).
   */
  resident: { asleep: boolean; alarm(kind: 'fight' | 'crime' | 'danger', aggressor: Actor | null): void } | null = null;
  /** Manager clock when spawned (s). */
  bornAt = 0;
  /** Not recycled for being out of view before this manager time (s): people overtaking from behind. */
  recycleGraceUntil = 0;
  /** Manning a station (stands at its post; outside the crowd budget). */
  station: StationPost | null = null;
  /** Followers (escorts) and the leader this one follows. */
  leader: Npc | null = null;
  followers: Npc[] = [];
  /** Spatial-hash coordinates (set every fixed step). */
  hx = 0;
  hz = 0;
  /** Steering wish from the last step (debug/tests). */
  readonly wish = new THREE.Vector3();
  readonly interactable: Interactable;
  /** null until the first setSolid() so the constructor always applies the groups. */
  private solid: boolean | null = null;
  private groundY: number | null = null;
  private groundT = 0;
  private lookTarget: THREE.Vector3 | null = null;
  private readonly lookPoint = new THREE.Vector3();
  private shadowFar = false;

  constructor(game: Game, opts: NpcOptions) {
    const humanoid = createHumanoid(opts.appearance, { lod: opts.lod ?? 'auto', startLod: startLod(game, opts.position, opts.gradual) });
    super(game, { id: opts.id, position: opts.position, heading: opts.heading ?? 0, layer: Layer.Npc, avatar: humanoid, radius: 0.3, halfHeight: 0.55 });
    this.humanoid = humanoid;
    this.def = opts.def;
    this.role = opts.role;
    this.ambient = opts.ambient;
    this.name = opts.name;
    this.title = opts.title;
    this.essential = opts.essential ?? opts.def?.essential ?? false;
    this.barkTable = opts.barks ?? opts.role?.barks ?? 'citizen';
    this.walkSpeed = opts.speed ?? 1.3;
    this.setSolid(opts.def?.disposition === 'hostile');
    this.hx = opts.position.x;
    this.hz = opts.position.z;
    const head = new THREE.Vector3();
    this.interactable = {
      id: `npc:${this.id}`,
      common: this.ambient,
      reach: 2.6,
      position: () => head.copy(this.root.position).setY(this.root.position.y + (this.humanoid.eyeHeight ?? 1.55) - 0.1),
      verb: () => 'Talk',
      label: () => this.name,
      detail: () => this.title ?? null,
      enabled: () => !this.dead && !this.hostile && !this.scripted && !this.heldByCombat(),
      interact: () => this.game.population?.talkTo(this),
    };
  }

  /** In combat according to the combat module (if installed). */
  isFighting(): boolean {
    return !!combatOf(this.game)?.isInCombat?.(this);
  }

  /** Combat owns the body (fighting, kneeling in a yield, cowering, knocked out): don't walk it. */
  heldByCombat(): boolean {
    const c = combatOf(this.game);
    return !!(c?.holds ? c.holds(this) : c?.isInCombat?.(this));
  }

  /** Solid NPCs block the player (hostiles, fighters); crowd NPCs are soft. */
  setSolid(on: boolean) {
    if (this.disposed) return;
    const collider = this.body.collider;
    const now = collider.collisionGroups();
    // Knocked out: combat has taken the body out of everybody's way, and puts it back itself.
    if ((now >>> 16) & Layer.Debris) return;
    this.solid = on;
    const want = groups(Layer.Npc, on ? Layer.World | Layer.Player | Layer.Npc : Layer.World);
    if (now >>> 0 !== want >>> 0) collider.setCollisionGroups(want);
  }

  /**
   * Solid only while there is a fight in it: an enemy, or anyone fighting. Somebody on their knees, or whose fight
   * is over, is walked past like the rest of the street (a solid body stops the player dead, even off centre).
   */
  settleSolid(held: boolean) {
    this.setSolid(held ? this.isFighting() : this.hostile);
  }

  get isSolid() {
    return !!this.solid;
  }

  /** Set the idle loop (or null to stand). */
  setLoop(loop: IdleLoop | null) {
    this.humanoid.setIdleLoop(loop);
  }

  /** Track a world point with the head (null to stop). Cheap to call every frame. */
  lookAtPoint(p: THREE.Vector3 | null) {
    if (!p) {
      if (this.lookTarget) {
        this.lookTarget = null;
        this.humanoid.lookAt(null);
      }
      return;
    }
    this.lookPoint.copy(p);
    if (!this.lookTarget) {
      this.lookTarget = this.lookPoint;
      this.humanoid.lookAt(this.lookPoint);
    }
  }

  /**
   * Cheap far-away movement: no character controller, no gravity. Follows the floor height given
   * by `floor(x, z)` (nav grid), refreshing it with a ray at most every 0.3 s otherwise.
   */
  glide(wish: THREE.Vector3Like, dt: number, floor: (x: number, z: number) => number | null, blocked?: (x: number, z: number) => boolean) {
    if (this.disposed) return;
    const v = this.velocity;
    const k = damp(8, dt);
    v.x += (wish.x - v.x) * k;
    v.z += (wish.z - v.z) * k;
    v.y = 0;
    let nx = this.currPos.x + v.x * dt;
    let nz = this.currPos.z + v.z * dt;
    // No collisions here, so the nav grid is the wall: never step from open ground into a cell it
    // knows is blocked (slide along the wall on one axis if that one is free). Someone already in
    // a blocked cell (a seat, a station) may move freely to get out.
    if (blocked && blocked(nx, nz) && !blocked(this.currPos.x, this.currPos.z)) {
      if (!blocked(nx, this.currPos.z)) (nz = this.currPos.z), (v.z = 0);
      else if (!blocked(this.currPos.x, nz)) (nx = this.currPos.x), (v.x = 0);
      else (nx = this.currPos.x), (nz = this.currPos.z), (v.x = v.z = 0);
    }
    let y = floor(nx, nz);
    // The grid keeps one floor per cell (street level under seating and galleries): someone up on
    // the seats or a gallery keeps to the floor under their feet.
    if (y !== null && Math.abs(y - this.currPos.y) > 1.2) y = null;
    if (y === null) {
      this.groundT -= dt;
      if (this.groundT <= 0 || this.groundY === null) {
        this.groundT = 0.3;
        this.groundY = this.game.physics.groundHeight(nx, nz, this.currPos.y + 2.5, 8);
      }
      y = this.groundY ?? this.currPos.y;
    }
    const ny = this.currPos.y + (y - this.currPos.y) * damp(12, dt);
    this.prevPos.copy(this.currPos);
    this.currPos.set(nx, ny, nz);
    this.grounded = true;
    glideT.x = nx;
    glideT.y = ny + this.body.halfHeight + this.body.radius;
    glideT.z = nz;
    this.body.body.setNextKinematicTranslation(glideT);
  }

  /** Turn shadows off far away (tech.md §5.6: no shadows beyond ~50 m). */
  updateShadow(dist: number) {
    const far = dist > 50;
    if (far === this.shadowFar) return;
    this.shadowFar = far;
    this.humanoid.mesh.castShadow = !far;
    if (this.prop?.object) this.prop.object.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = !far) : null));
  }

  /** Follow carried light and keep hanging props plumb (once per frame, after animation). */
  updateCarried() {
    this.prop?.update?.();
    if (this.light && this.prop?.lightPoint) {
      this.prop.lightPoint.getWorldPosition(tmp);
      this.light.setPosition(tmp);
    }
  }

  /** Heading toward a point. */
  headingTo(x: number, z: number) {
    return Math.atan2(x - this.position.x, z - this.position.z);
  }

  override dispose() {
    if (this.lostLoad) this.game.looseLoads?.abandon(this.lostLoad);
    this.lostLoad = null;
    this.prop?.dispose();
    this.prop = null;
    this.light?.remove();
    this.light = null;
    super.dispose();
  }
}

/**
 * Someone who steps into the street while the game runs starts in the coarsest body, and has their proper one and their
 * head built over the next few frames (RealBody.updateLod): made in one go they were the walk's commonest long frame.
 * They come round a corner or far down the street. Near the player, and for the first crowd (made behind the loading
 * screen), it is all made at once, but on phones, where one beyond the coarse body's distance starts there anyway.
 */
function startLod(game: Game, p: { x: number; z: number }, gradual = false): 3 | undefined {
  const pl = game.player?.position;
  if (!pl || !(gradual || lite.bodies)) return undefined;
  const d = Math.hypot(p.x - pl.x, p.z - pl.z) / lodScale.value;
  return d > (gradual ? 10 : REAL_LOD_DISTANCE[2] * 1.1) ? 3 : undefined;
}

/** A stable number in [0, 1000) from an id (FNV-1a). */
function seedOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % 1000;
}
