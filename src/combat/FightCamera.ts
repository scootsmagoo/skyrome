/**
 * The third-person camera in a fight: it keeps player and foe both in the picture. In the open it stands a little
 * to one side and above; with a wall behind the player it goes up and looks down over him, or round to the open
 * side (the choice is fightView.ts); people in between are drawn see-through (PeopleFade.ts).
 *
 * It turns the player's own view (`player.yaw`, `pitch`) and lends CameraRig a distance, a height (`lift`) and a
 * downward look (`tilt`). A hand on the camera has the last word: after a look nothing turns for a while.
 */
import { clamp, damp, wrapAngle } from '../core/math';
import { Layer } from '../core/Physics';
import type { Game } from '../core/Game';
import { CAMERA, shoulderOut, type CameraRig } from '../player/CameraRig';
import type { Combatant } from './Combatant';
import type { CombatCore } from './CombatCore';
import { chooseShot, lineTo, lookFrom, SHOT, viewDown, type Held, type P3, type ShotRays, type ShotScene } from './fightView';
import { dist2D } from './geometry';
import { PeopleFade } from './PeopleFade';

export const FRAME = {
  /** Locked on, the view turns this far off the line to the foe (rad): m beside him, and at the most. */
  off: 0.66,
  maxOff: 0.44,
  /** The view's own pitch comes back to this (rad). */
  pitch: -0.2,
  /** The shoulder stands this much further out while blades are out (m). */
  shoulder: 0.38,
  /** Foes nearer than this are framed (m). */
  near: 7,
  /** In first person his chest is kept within this of the middle of the picture, up and down (rad). */
  head: 0.12,
  /** After a look by hand the view is left alone (s). */
  handsOff: 1.1,
  /** Seconds to come round; and the fastest it turns, rises and tips (rad/s). */
  ease: 0.4,
  turn: 1.5,
  follow: 2.8,
  /** The view's lag behind a foe locked on (s): he hops about, the picture need not. */
  lag: 0.2,
  rise: 1.5,
  /** Height (rad) when a wall leaves no room behind the player, until the view has come round. */
  over: 0.6,
  /** The body turns to the foe while the view stands no further off the line to him than this (rad). */
  stance: 1.25,
  /** The walls are looked at this often (s). */
  every: 0.2,
} as const;

const WALLS = Layer.World | Layer.CameraBlock;

export class FightCamera {
  /** Off = the plain follow camera, nobody faded (tests, comparisons). */
  enabled = true;
  readonly fade = new PeopleFade();
  /** The shot in use when the ordinary one won't do. */
  shot: Held | null = null;
  private lookedAtWalls = -Infinity;
  private lookedAt = -Infinity;
  private foe: Combatant | null = null;
  private lockOff = 0;
  private lockOffFor: Combatant | null = null;

  constructor(
    private readonly game: Game,
    private readonly core: CombatCore,
    /** Which side the locked view turns to (CombatSystem.lockOrbit) and whom the player struck last. */
    private readonly wants: { orbit(): number; struck(): { c: Combatant; at: number } | null },
  ) {}

  /** The foe being framed. */
  get framed() {
    return this.foe;
  }

  /** Every frame before the camera is placed. `lock`: the foe locked on, if any. */
  update(dt: number, rig: CameraRig | null, pc: Combatant | null, lock: Combatant | null) {
    const p = this.game.player;
    const turned = this.frame(dt, rig, pc, lock);
    // The view stands to one side of the fight; the body, its guard and its blows still face the foe.
    p.stanceTurn += clamp((turned - p.stanceTurn) * damp(9, dt), -FRAME.follow * 2 * dt, FRAME.follow * 2 * dt);
    if (Math.abs(p.stanceTurn) < 0.002) p.stanceTurn = 0;
  }

  /** Turns the view; returns how far the body should face off it. */
  private frame(dt: number, rig: CameraRig | null, pc: Combatant | null, lock: Combatant | null): number {
    const p = this.game.player;
    const third = p.viewMode === 'third';
    if (rig) this.shoulder(rig, dt, pc, lock);
    const t = lock ?? this.nearest(pc);
    this.foe = t;
    if (!t || !this.enabled) {
      if (rig) rig.framingDistance = rig.shoulderLent = 0;
      this.shot = null;
      this.settle(rig, dt);
      return 0;
    }
    const dx = t.position.x - p.position.x;
    const dz = t.position.z - p.position.z;
    const d = Math.hypot(dx, dz) || 1;
    if (!third) {
      // First person: the view tracks the target's chest with a 0.15 s lag.
      const dy = t.position.y + t.body.height * (lock ? 0.72 : 0.82) - (p.position.y + p.eyeHeight);
      const chest = Math.atan2(dy, d);
      if (lock) {
        const k = damp(1 / 0.15, dt);
        p.yaw += wrapAngle(Math.atan2(-dx, -dz) - p.yaw) * k;
        p.pitch += (chest - p.pitch) * k;
      } else {
        // Without a lock only up and down: on a stair the man above you is a pair of feet, else.
        const now = this.game.elapsed;
        if (this.game.input.lookActive) this.lookedAt = now;
        const over = chest - clamp(chest, p.pitch - FRAME.head, p.pitch + FRAME.head);
        if (over && Math.abs(wrapAngle(lineTo(p.position, t.position) - p.yaw)) < 0.8 && now - this.lookedAt >= FRAME.handsOff) p.pitch += clamp(over * damp(1 / FRAME.ease, dt), -FRAME.rise * dt, FRAME.rise * dt);
      }
      if (rig) rig.framingDistance = 0;
      this.settle(rig, dt);
      return 0;
    }
    if (rig) rig.framingDistance = clamp(3.3 + d * 0.3, 3.4, 5);
    const now = this.game.elapsed;
    if (this.game.input.lookActive) this.lookedAt = now;
    const line = lineTo(p.position, t.position);
    const off = wrapAngle(p.yaw - line);
    const side = rig?.shoulderSide ?? 1;
    const scene = this.scene(rig, t);
    // (an upright phone has no room to the sides: there the height does it)
    const nominal = this.wants.orbit() * side * Math.min(clamp(FRAME.off / d, 0.14, FRAME.maxOff), scene.halfH * 0.7);
    if (lock) {
      if (this.lockOffFor !== t) this.lockOff = clamp(off, -0.8, 0.8);
      this.lockOffFor = t;
      this.look(scene, rig, nominal, now);
      this.lockOff += clamp(((this.shot?.off ?? nominal) - this.lockOff) * damp(1 / FRAME.ease, dt), -FRAME.turn * dt, FRAME.turn * dt);
      p.yaw += clamp(wrapAngle(line + this.lockOff - p.yaw) * damp(1 / FRAME.lag, dt), -FRAME.follow * dt, FRAME.follow * dt);
      p.pitch += (FRAME.pitch - p.pitch) * damp(3.3, dt);
    } else {
      this.lockOffFor = null;
      // (nor does it turn round for a player who is running away from him)
      const leaving = Math.abs(off) > 1.2 && (p.velocity.x * dx + p.velocity.z * dz) / d < -1.5;
      const free = now - this.lookedAt >= FRAME.handsOff && !leaving;
      // A view that already shows him past the player's back stays as it is; else round to the shoulder's side.
      const seen = Math.abs(off) < 0.5 && lookFrom(scene, this.open, off, scene.up).foe > 0.99;
      this.look(scene, rig, seen ? off : nominal, now);
      if (free) {
        const want = this.shot ? this.shot.off : seen ? off : nominal;
        p.yaw += clamp((want - off) * damp(1 / FRAME.ease, dt), -FRAME.turn * dt, FRAME.turn * dt);
        if (p.pitch < -0.42 || p.pitch > 0.02) p.pitch += (FRAME.pitch - p.pitch) * damp(1.5, dt);
      }
    }
    this.raise(rig, dt, scene);
    const beside = wrapAngle(p.yaw - line);
    return (lock || this.shot) && Math.abs(beside) < FRAME.stance ? -beside : 0;
  }

  /** After the camera has been placed: who stands in the way of a fight, or in the lens (also when all is quiet). */
  thin(dt: number) {
    const p = this.game.player;
    if (!this.enabled || p.viewMode !== 'third' || this.game.dialogue?.active) {
      if (this.fade.active) this.fade.clear();
      return;
    }
    const foe = this.foe ? (this.game.actors?.get(this.foe.id)?.root ?? null) : null;
    this.fade.update(dt, this.game.camera.position, p.root, foe, this.game.actors?.all() ?? []);
  }

  private look(s: ShotScene, rig: CameraRig | null, want: number, now: number) {
    if (now - this.lookedAtWalls < FRAME.every && now >= this.lookedAtWalls) return;
    if (now - this.lookedAtWalls > 2) this.shot = null;
    this.lookedAtWalls = now;
    const got = rig ? chooseShot(s, this.rays, want, this.shot) : null;
    this.shot = got ? { off: got.off, up: got.up, side: got.side } : null;
    if (rig) rig.shoulderLent = this.shot && this.shot.side !== rig.shoulderSide ? this.shot.side : 0;
  }

  private readonly at: ShotScene = { player: { x: 0, y: 0, z: 0 }, foe: { x: 0, y: 0, z: 0 }, side: 0, pivot: CAMERA.pivotHeight, dist: 4, halfV: 0.5, halfH: 0.7, up: SHOT.up };

  private scene(rig: CameraRig | null, t: Combatant): ShotScene {
    const s = this.at;
    const { camera, player: p } = this.game;
    copy(s.player, p.position);
    copy(s.foe, t.position);
    s.side = (CAMERA.shoulder + (rig?.shoulderExtra ?? FRAME.shoulder)) * (rig?.shoulderSide ?? 1);
    s.dist = Math.max(p.zoom, rig?.framingDistance ?? 0);
    s.halfV = (camera.fov * Math.PI) / 360;
    s.halfH = Math.atan(Math.tan(s.halfV) * camera.aspect);
    s.up = SHOT.up + (SHOT.upPortrait - SHOT.up) * clamp((1.1 - camera.aspect) / 0.4, 0, 1);
    return s;
  }

  /** As CameraRig places the camera: over the shoulder (this side of a wall), then straight back from the view. */
  private readonly rays: ShotRays = {
    shoulder: (yaw, up, k) => {
      const s = this.at;
      const w = Math.abs(s.side) * shoulderOut(up + FRAME.pitch);
      const hit = this.game.physics.raycast({ x: s.player.x, y: s.player.y + s.pivot, z: s.player.z }, { x: Math.cos(yaw) * k, y: 0, z: -Math.sin(yaw) * k }, w + CAMERA.collisionPadding, WALLS);
      return hit ? k * clamp(hit.distance - CAMERA.collisionPadding, 0, w) : k * w;
    },
    free: (from, dir, max) => {
      const hit = this.game.physics.raycast(from, dir, max + CAMERA.collisionPadding, WALLS);
      return hit ? hit.distance - CAMERA.collisionPadding : max;
    },
    clear: (a, b) => {
      const x = b.x - a.x;
      const y = b.y - a.y;
      const z = b.z - a.z;
      const l = Math.hypot(x, y, z);
      return l < 0.6 || !this.game.physics.raycast(a, { x: x / l, y: y / l, z: z / l }, l - 0.35, Layer.World);
    },
  };

  /** No walls: is the foe clear of the player's own back? */
  private readonly open: ShotRays = { shoulder: (_yaw, up, k) => k * Math.abs(this.at.side) * shoulderOut(up + FRAME.pitch), free: (_a, _b, max) => max, clear: () => true };

  /** Height and downward look, eased; the look follows from where the camera really stands. */
  private raise(rig: CameraRig | null, dt: number, s: ShotScene) {
    if (!rig) return;
    // Pushed into the player's back by a wall between two looks at the walls: up at once, over the heads.
    const up = Math.max(this.shot?.up ?? s.up, rig.currentDist < SHOT.near ? FRAME.over : 0);
    // Coming out of a corner it stays up until there is room behind the player again, or he is lost under it.
    const close = rig.currentDist < SHOT.near * 1.35;
    ease(rig, 'lift', Math.max(up + FRAME.pitch, close ? rig.lift : -1), dt, 1 / FRAME.ease);
    // `tilt` is what the look adds to the view's own pitch, at the pitch the view comes back to.
    const down = viewDown(this.game.camera.position, s.player, s.foe, s.halfV);
    ease(rig, 'tilt', clamp(down + FRAME.pitch, -0.15, 1), dt, 4);
  }

  /** The fight is over: down again behind the shoulder. */
  private settle(rig: CameraRig | null, dt: number) {
    if (!rig || (rig.lift === 0 && rig.tilt === 0)) return;
    ease(rig, 'lift', 0, dt, 2.5);
    ease(rig, 'tilt', 0, dt, 2.5);
    if (Math.abs(rig.lift) < 0.003 && Math.abs(rig.tilt) < 0.003) rig.lift = rig.tilt = 0;
  }

  /** The nearest foe on the player, the one just struck or striking a little before one who only stands nearer. */
  private nearest(pc: Combatant | null): Combatant | null {
    if (!pc?.active || !this.core.playerInCombat) return null;
    const now = this.game.elapsed;
    const struck = this.wants.struck();
    let t: Combatant | null = null;
    let bd: number = FRAME.near;
    for (const c of this.core.list) {
      if (!c.active || c.target !== pc || c.brain?.state === 'flee') continue;
      // Whoever is framed stays framed unless another is clearly the nearer trouble.
      const d = dist2D(c.position, pc.position) - (struck?.c === c && now - struck.at < 2 ? 1.5 : 0) - (c.attacking() ? 0.7 : 0) - (c === this.foe ? 0.8 : 0);
      if (d < bd) {
        t = c;
        bd = d;
      }
    }
    return t;
  }

  /** The camera stands further out over the shoulder while blades are out. */
  private shoulder(rig: CameraRig, dt: number, pc: Combatant | null, lock: Combatant | null) {
    if (this.game.meleeSuspended) return;
    const fight = !!pc?.active && (pc.drawn || !!lock) && (!!lock || this.core.playerInCombat);
    const wide = clamp((this.game.camera.aspect - 0.5) / 0.6, 0.25, 1);
    const want = fight && this.enabled ? FRAME.shoulder * wide : 0;
    if (Math.abs(rig.shoulderExtra - want) < 0.002) rig.shoulderExtra = want;
    else rig.shoulderExtra += (want - rig.shoulderExtra) * damp(4, dt);
  }
}

const copy = (to: P3, from: P3) => {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
};

const ease = (rig: CameraRig, k: 'lift' | 'tilt', want: number, dt: number, rate: number) => {
  rig[k] += clamp((want - rig[k]) * damp(rate, dt), -FRAME.rise * dt, FRAME.rise * dt);
};
