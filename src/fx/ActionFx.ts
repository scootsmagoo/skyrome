/**
 * What the body does to the world, seen where and when it happens: the trace of a blade in the air, dust and splashes
 * under feet, the answer of cloth, wood and steel to a blow, and rain striking the ground. Two draws at most
 * (particles.ts, trails.ts), both hidden while there is nothing to show.
 *
 *   game.fx.puff(at, { n: 4, color: 0xc0a47c, size: 0.5 });       // any module can raise dust
 *   game.fx.impact('chips', at, dir, 1);                          // the combat module's blows (gore/GoreSystem.ts)
 *
 * Steps come from the footstep sounds (FootstepSystem.onStep): the same contact, the same ground. Blades are read off
 * the avatars after they are posed, so the trace is the path the weapon took and not a drawn arc.
 */
import * as THREE from 'three';
import type { Actor } from '../actors/Actor';
import { HumanoidAvatar } from '../actors/avatar/HumanoidAvatar';
import { B } from '../actors/avatar/rig';
import type { FootstepSource } from '../audio/FootstepDriver';
import type { Gait, Surface } from '../audio/sounds/footsteps';
import type { Combatant } from '../combat/Combatant';
import type { CombatCore } from '../combat/CombatCore';
import type { Game, System } from '../core/Game';
import { Layer } from '../core/Physics';
import { hooves } from '../npc/animals/pose';
import { landmarkPaved } from '../world/city/landmarkPaving';
import { cityPavedAt, RANK } from '../world/city/roads';
import { skyWetUniform } from '../world/sky/wet';
import { contactPoint, nearestOnBlade, type Blade, type Impact } from './contact';
import { SceneLight } from './light';
import { Particles } from './particles';
import { Kind, type Particle } from './pool';
import { fallEffect, footEffect, seenSurface, type FootEffect } from './surface';
import { Trail } from './trail';
import { TrailMesh } from './trails';

declare module '../core/Game' {
  interface Game {
    /** Dust, splashes, sparks and blade traces (src/fx). */
    fx?: ActionFx;
  }
}

/** Steps further from the camera than this (m) raise nothing: the player's own always do. */
const FEET = 22;
/** Blades further than this leave no trace. */
const BLADES = 26;
/** Rain: splashes a second in a full downpour, and how far out they fall (m). */
const RAIN = { rate: 420, radius: 12 };
/** How far over the eye the drops are let fall (m): over any roof one can stand under (the Pantheon's is 43 m). */
const SKY = 50;
/** Steps waiting for the end of the frame. */
const QUEUE = 24;

/** How much brighter than chalk a moving blade is. */
const GLINT = 1.7;

/** Colours (sRGB) of what flies off. */
const STEEL = new THREE.Color(0xc9d2dc);
const TIMBER = new THREE.Color(0x8a6a48);
const CLOTH = new THREE.Color(0xdfd3bf);
const SPLINTER = new THREE.Color(0xa88f6c);
const BLOOD = new THREE.Color(0x7a0c0a);
const WATER = new THREE.Color(0.75, 0.8, 0.85);

const tint = new THREE.Color();
const lit = new THREE.Color();
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const from = { x: 0, y: 0, z: 0 };
const DOWN = { x: 0, y: -1, z: 0 };

interface Step {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  dust: number;
  splash: number;
  color: number;
}

interface Track {
  trail: Trail;
  /** The blade as last seen, and when (game time). */
  blade: Blade;
  at: number;
  /** Metres of it that show, from the point back. */
  inner: number;
  steel: boolean;
  power: boolean;
  /** Last frame's place and heading of the one who holds it. */
  x: number;
  y: number;
  z: number;
  h: number;
  /** Start of the last dodge that raised dust. */
  dodge: number;
}

interface Faller {
  actor: Actor;
  until: number;
}

export interface PuffOptions {
  n?: number;
  color?: number;
  /** Width at the end (m), scatter (m), life (s), opacity. */
  size?: number;
  spread?: number;
  life?: number;
  alpha?: number;
  /** The way it is blown (m/s). */
  push?: { x: number; y: number; z: number };
  /** Height of the ground (default: just under the place). */
  ground?: number;
}

export class ActionFx implements System {
  readonly name = 'fx';
  /** After the camera rig (100) and whatever moves the camera last. */
  readonly priority = 102;
  readonly particles: Particles;
  readonly trails = new TrailMesh();
  /** Off switches for A/B pictures (scripts). */
  readonly show = { trails: true, impacts: true, feet: true, rain: true };
  private readonly light: SceneLight;
  private readonly tracks = new Map<Combatant, Track>();
  private readonly fallers: Faller[] = [];
  /** Knockdowns already seen (the stun itself is the key). */
  private readonly floored = new WeakSet<object>();
  private readonly steps: Step[] = Array.from({ length: QUEUE }, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, dust: 0, splash: 0, color: 0 }));
  private queued = 0;
  private readonly feet: { source: FootstepSource | null; side: 'L' | 'R' | null; effect: FootEffect; fall: boolean }[] = Array.from({ length: QUEUE }, () => ({ source: null, side: null, effect: { dust: 0, splash: 0, color: 0 }, fall: false }));
  private queuedFeet = 0;
  /** Game time (scaled): the blades' clock. */
  private time = 0;
  private simDt = 0;
  private drops = 0;
  private readonly ground = new WeakMap<object, Surface>();
  private readonly offs: (() => void)[] = [];
  private readonly p: Particle = { kind: Kind.Dust, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, r: 1, g: 1, b: 1, a: 1, size0: 0.1, size1: 0.3, gravity: 0, drag: 1, ground: 0, stretch: 0 };
  private readonly effect: FootEffect = { dust: 0, splash: 0, color: 0 };

  constructor(
    private readonly game: Game,
    private readonly core: () => CombatCore | null,
    private readonly rng: () => number = Math.random,
  ) {
    this.particles = new Particles((game.settings.data.crowdDensity ?? 1) < 0.7 ? 640 : 1024);
    this.light = new SceneLight(game);
    game.scene.add(this.particles.mesh, this.trails.mesh);
    const ev = game.events;
    this.offs.push(
      ev.on('ragdoll:down', (e) => {
        if (e.mode !== 'stumble') this.watchFall(e.actor);
      }),
      ev.on('actor:killed', (e) => this.watchFall(game.actors?.get(e.victimId))),
      ev.on('save:loaded', () => this.clear()),
    );
    hooves.onPlant = this.onHoof;
  }

  // ------------------------------------------------------------------ what the rest of the game asks for

  /** How many of a thing to make on this machine (Low draws about half). */
  private get density(): number {
    return Math.min(1, 0.25 + 0.75 * (this.game.settings.data.crowdDensity ?? 1));
  }

  private count(n: number): number {
    const x = n * this.density;
    return Math.floor(x) + (this.rng() < x % 1 ? 1 : 0);
  }

  private r(): number {
    return this.rng() * 2 - 1;
  }

  /** The colour `c` (sRGB hex or linear) as the light at the place shows it, into the particle at hand. */
  private paint(c: number | THREE.Color, k = 1) {
    if (typeof c === 'number') tint.setHex(c);
    else tint.copy(c);
    this.p.r = tint.r * lit.r * k;
    this.p.g = tint.g * lit.g * k;
    this.p.b = tint.b * lit.b * k;
  }

  /** What something white and rough gives back at a place (light.ts), for whoever draws small things of its own. */
  lightAt(x: number, y: number, z: number, out: THREE.Color): THREE.Color {
    return this.light.at(x, y, z, out);
  }

  /** A few soft puffs of dust. */
  puff(at: THREE.Vector3Like, o: PuffOptions = {}) {
    const { n = 3, size = 0.5, spread = 0.1, life = 0.9, alpha = 0.3 } = o;
    this.light.at(at.x, at.y, at.z, lit);
    this.paint(o.color ?? CLOTH, 1.35);
    const p = this.p;
    p.kind = Kind.Dust;
    p.gravity = 0.15;
    p.drag = 2.6;
    p.ground = o.ground ?? at.y - 0.02;
    p.stretch = 0;
    for (let i = this.count(n); i > 0; i--) {
      const k = 0.5 + this.rng();
      p.x = at.x + this.r() * spread;
      p.y = at.y + Math.abs(this.r()) * spread * 0.5;
      p.z = at.z + this.r() * spread;
      // It spreads along the ground more than it rises.
      p.vx = (o.push?.x ?? 0) * k + this.r() * size * 1.5;
      p.vy = (o.push?.y ?? 0.3) * k + this.rng() * size * 0.25;
      p.vz = (o.push?.z ?? 0) * k + this.r() * size * 1.5;
      p.life = life * (0.7 + this.rng() * 0.6);
      p.a = alpha * (0.7 + this.rng() * 0.5);
      p.size1 = size * (0.7 + this.rng() * 0.6);
      p.size0 = p.size1 * 0.28;
      this.particles.pool.spawn(p);
    }
  }

  /** Drops thrown up and out from a place on the ground, and the ring they leave. */
  private splash(x: number, y: number, z: number, vx: number, vz: number, amount: number) {
    this.light.at(x, y, z, lit, true);
    const p = this.p;
    this.paint(WATER, 1.45);
    p.kind = Kind.Drop;
    p.gravity = 9.8;
    p.drag = 0.8;
    p.ground = y;
    p.stretch = 0.03;
    for (let i = this.count(3 + 8 * amount); i > 0; i--) {
      const a = this.rng() * Math.PI * 2;
      const s = (0.5 + this.rng()) * (0.5 + 0.9 * amount);
      p.x = x + Math.cos(a) * 0.05;
      p.y = y + 0.02;
      p.z = z + Math.sin(a) * 0.05;
      p.vx = Math.cos(a) * s + vx * 0.25;
      p.vy = (0.9 + this.rng() * 1.3) * (0.55 + 0.6 * amount);
      p.vz = Math.sin(a) * s + vz * 0.25;
      p.life = 0.5;
      p.a = 0.8;
      p.size0 = p.size1 = 0.01 + this.rng() * 0.014;
      this.particles.pool.spawn(p);
    }
    this.ring(x, y, z, 0.1, 0.34 + 0.25 * amount, 0.4, 0.28);
  }

  private ring(x: number, y: number, z: number, size0: number, size1: number, life: number, alpha: number) {
    const p = this.p;
    p.kind = Kind.Ring;
    p.x = x;
    p.y = y + 0.015;
    p.z = z;
    p.vx = p.vy = p.vz = p.gravity = p.stretch = 0;
    p.drag = 1;
    p.ground = y;
    p.life = life;
    p.a = alpha;
    p.size0 = size0;
    p.size1 = size1;
    this.particles.pool.spawn(p);
  }

  /**
   * What a blow raises where it lands: `dir` (unit, horizontal) is the way it travelled, `power` about 0.6 for a light
   * blow, 1 for a heavy one.
   */
  impact(kind: Impact, at: THREE.Vector3Like, dir: { x: number; z: number }, power: number) {
    if (!this.show.impacts) return;
    this.light.at(at.x, at.y, at.z, lit);
    const p = this.p;
    p.ground = at.y - 1.1;
    p.x = at.x;
    p.y = at.y;
    p.z = at.z;
    if (kind === 'cloth') {
      this.puff(at, { n: 4 + 4 * power, size: 0.34 + 0.22 * power, spread: 0.08, life: 0.6, alpha: 0.6, push: { x: dir.x * 1.9, y: 0.3, z: dir.z * 1.9 }, ground: p.ground });
      return;
    }
    if (kind === 'chips') {
      this.puff(at, { n: 2 + 2 * power, color: 0xd8c3a0, size: 0.26 + 0.16 * power, spread: 0.05, life: 0.5, alpha: 0.5, push: { x: -dir.x * 0.6, y: 0.2, z: -dir.z * 0.6 }, ground: p.ground });
      this.paint(SPLINTER);
      p.kind = Kind.Chip;
      p.gravity = 9.8;
      p.drag = 0.7;
      p.stretch = 0;
      for (let i = this.count(5 + 7 * power); i > 0; i--) {
        const s = 1 + this.rng() * 2.4;
        p.x = at.x + this.r() * 0.04;
        p.y = at.y + this.r() * 0.04;
        p.z = at.z + this.r() * 0.04;
        p.vx = (-dir.x * 0.7 + this.r() * 0.8) * s;
        p.vy = (0.3 + this.rng() * 0.8) * s;
        p.vz = (-dir.z * 0.7 + this.r() * 0.8) * s;
        p.life = 0.7 + this.rng() * 0.5;
        p.a = 1;
        p.size0 = p.size1 = 0.008 + this.rng() * 0.012;
        this.particles.pool.spawn(p);
      }
      return;
    }
    if (kind === 'sparks') {
      p.kind = Kind.Spark;
      p.gravity = 7;
      p.drag = 2.2;
      p.stretch = 0.022;
      for (let i = this.count(10 + 18 * power); i > 0; i--) {
        const q = this.rng();
        const s = 1.6 + 6.5 * q * q * (0.6 + 0.6 * power);
        p.x = at.x;
        p.y = at.y;
        p.z = at.z;
        p.vx = (-dir.x * 0.45 + this.r()) * s;
        p.vy = (0.25 + this.r() * 0.75) * s;
        p.vz = (-dir.z * 0.45 + this.r()) * s;
        p.life = 0.1 + this.rng() * 0.22;
        // Straw yellow at the hottest, dull orange at the slowest: iron, not magic.
        p.r = 2.6 + 1.6 * q;
        p.g = 1.15 + 1.3 * q;
        p.b = 0.3 + 0.6 * q;
        p.a = 0.9;
        p.size0 = 0.014;
        p.size1 = 0.004;
        this.particles.pool.spawn(p);
      }
      return;
    }
    // Flesh: a short mist along the blow. The drops themselves are the gore module's (gore/blood.ts).
    this.paint(BLOOD, 1.1);
    p.kind = Kind.Dust;
    p.gravity = 3;
    p.drag = 5;
    p.stretch = 0;
    for (let i = this.count(2 + 3 * power); i > 0; i--) {
      const s = 0.8 + this.rng() * 2.2 * power;
      p.vx = dir.x * s + this.r() * 0.5;
      p.vy = 0.35 + this.r() * 0.4;
      p.vz = dir.z * s + this.r() * 0.5;
      p.life = 0.22 + this.rng() * 0.16;
      p.a = 0.5;
      p.size0 = 0.05;
      p.size1 = 0.16 + 0.14 * power * this.rng();
      this.particles.pool.spawn(p);
    }
  }

  // ------------------------------------------------------------------ blades

  /** Where `att`'s blade is now, or null (bare hands, nobody near). */
  bladeOf(att: Combatant): Blade | null {
    const t = this.tracks.get(att);
    return t && this.time - t.at < 0.1 ? t.blade : null;
  }

  /** Where a blow of `att` meets `def`'s body, written to `out`. */
  contact(att: Combatant, def: Combatant, out: THREE.Vector3): THREE.Vector3 {
    const body = def.body;
    contactPoint(this.bladeOf(att), { x: def.position.x, y: def.position.y, z: def.position.z, radius: body.radius, height: body.height }, att.position.x, att.position.z, out);
    return out;
  }

  /** Where `att`'s weapon meets the shield (or the raised weapon) of `def`, written to `out` (which holds the guess). */
  stoppedAt(att: Combatant, def: Combatant, out: THREE.Vector3): THREE.Vector3 {
    const b = this.bladeOf(att);
    const av = (def.view as { avatar?: unknown } | null | undefined)?.avatar;
    if (!b || !(av instanceof HumanoidAvatar)) return out;
    const shield = def.shield && av.equipment.shieldObject;
    if (shield) {
      av.syncWorld();
      shield.updateWorldMatrix(true, false);
      w.setFromMatrixPosition(shield.matrixWorld);
      // The face stands off the grip, toward the striker.
      const dx = att.position.x - def.position.x;
      const dz = att.position.z - def.position.z;
      const l = Math.hypot(dx, dz) || 1;
      w.x += (dx / l) * 0.16;
      w.z += (dz / l) * 0.16;
      nearestOnBlade(b, w.x, w.y, w.z, 0.42, out);
    } else nearestOnBlade(b, out.x, out.y, out.z, 0.45, out);
    return out;
  }

  private track(c: Combatant): Track | undefined {
    let t = this.tracks.get(c);
    if (!t) {
      t = { trail: new Trail(), blade: { gx: 0, gy: 0, gz: 0, tx: 0, ty: 0, tz: 0 }, at: -1, inner: 0, steel: true, power: false, x: 0, y: 0, z: 0, h: 0, dodge: -1 };
      this.tracks.set(c, t);
    }
    return t;
  }

  /** Read the weapon's grip and point off the posed avatar. False for bare hands. */
  private readBlade(c: Combatant, t: Track): boolean {
    const av = (c.view as { avatar?: unknown } | null | undefined)?.avatar;
    if (!(av instanceof HumanoidAvatar)) return false;
    const eq = av.equipment;
    const m = eq.weaponObject as THREE.Mesh | null;
    const cls = c.weapon.class;
    if (!m || !eq.inHand || !m.visible || eq.weapon === 'none' || cls === 'unarmed' || cls === 'bow' || cls === 'sling') return false;
    const g = m.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    // The weapon runs along +Y from the middle of the fist (equipment/weapons.ts).
    const len = g.boundingBox!.max.y;
    if (len < 0.15) return false;
    av.syncWorld();
    m.updateWorldMatrix(true, false);
    v.setFromMatrixPosition(m.matrixWorld);
    w.set(0, len, 0).applyMatrix4(m.matrixWorld);
    const b = t.blade;
    b.gx = v.x;
    b.gy = v.y;
    b.gz = v.z;
    b.tx = w.x;
    b.ty = w.y;
    b.tz = w.z;
    // A blade shows for most of its length, a spear or a club for its head.
    t.inner = cls === 'blade' ? Math.min(0.42, len * 0.65) : Math.min(0.26, len * 0.4);
    t.steel = cls !== 'blunt' && !c.weapon.practice;
    t.at = this.time;
    return true;
  }

  private updateTrails() {
    const core = this.core();
    const mesh = this.trails;
    const cam = this.game.camera;
    mesh.begin(cam);
    if (core && this.show.trails) {
      const first = this.game.player?.viewMode === 'first';
      for (const c of core.list) {
        if (!c.active || (!c.attacking() && !this.tracks.get(c)?.trail.n && c.action?.kind !== 'dodge')) continue;
        const pos = c.position;
        const dx = pos.x - cam.position.x;
        const dz = pos.z - cam.position.z;
        if (dx * dx + dz * dz > BLADES * BLADES) continue;
        const t = this.track(c)!;
        this.dodged(c, t);
        const k = c.action?.kind;
        const cutting = !!c.attacking() && k !== 'net' && k !== 'sandKick' && k !== 'bash' && k !== 'shoot' && k !== 'feint';
        if (!this.readBlade(c, t)) {
          t.trail.clear();
          continue;
        }
        // In first person the view and the arm turn as one: the cut stays in the view.
        const root = this.game.actors?.get(c.id)?.root;
        if (root) {
          const h = root.rotation.y;
          if (c.isPlayer && first && t.trail.n) t.trail.carry(t.x, t.y, t.z, t.h, root.position.x, root.position.y, root.position.z, h);
          t.x = root.position.x;
          t.y = root.position.y;
          t.z = root.position.z;
          t.h = h;
        }
        const b = t.blade;
        // Raising the arm shows a little; the cut itself, from just before it lands, in full.
        const a = c.action;
        const cut = !cutting ? 0 : a?.hitAt !== undefined && !a.held && core.now > a.hitAt - 0.13 ? 1 : 0.25;
        t.trail.push(b.gx, b.gy, b.gz, b.tx, b.ty, b.tz, this.time, cut);
        if (cutting) t.power = k === 'power' || k === 'riposte' || !!c.action?.sprint;
        if (!t.trail.visible(this.time)) {
          if (!cutting) t.trail.clear();
          continue;
        }
        this.light.at(b.tx, b.ty, b.tz, lit);
        tint.copy(t.steel ? STEEL : TIMBER);
        // Steel gives back the sky and the sun, not its own grey: brighter than a wall in the same light, and as dark as it at night.
        lit.multiply(tint).multiplyScalar(t.steel ? GLINT : 1);
        // At the player's own eye it lies over the face of the foe, and is a hand's breadth away: thinner there.
        mesh.add(t.trail, this.time, t.inner, lit, (t.power ? 0.85 : 0.52) * (t.steel ? 1 : 0.6) * (c.isPlayer && first ? 0.6 : 1));
      }
    }
    mesh.end();
    if (this.tracks.size > 12) for (const c of this.tracks.keys()) if (!core?.list.includes(c)) this.tracks.delete(c);
  }

  // ------------------------------------------------------------------ feet

  private get wet(): number {
    return skyWetUniform.value.x * skyWetUniform.value.y;
  }

  private near(x: number, y: number, z: number, d = FEET): boolean {
    const c = this.game.camera.position;
    return (c.x - x) ** 2 + (c.y - y) ** 2 + (c.z - z) ** 2 < d * d;
  }

  private seen(heard: Surface, x: number, z: number): Surface {
    if (heard === 'stone' || heard === 'marble' || heard === 'cobbles') return heard;
    return seenSurface(heard, cityPavedAt(x, z, RANK.lane) || landmarkPaved(x, z));
  }

  private readonly onStep = (source: FootstepSource, surface: Surface, gait: Gait, side: 'L' | 'R' | null, strength: number, landing: boolean) => {
    this.ground.set(source, surface);
    const pos = source.position;
    if (!this.show.feet || this.queuedFeet >= QUEUE || !this.near(pos.x, pos.y, pos.z)) return;
    surface = this.seen(surface, pos.x, pos.z);
    const q = this.feet[this.queuedFeet];
    if (landing) fallEffect(surface, strength, this.wet, q.effect);
    else footEffect(surface, gait, source.locomotionState().speed, this.wet, strength, q.effect);
    // A stroller's trace of dust is worth a draw only at the player's own feet.
    if (q.effect.dust < (source === this.game.player ? 0.06 : 0.14) && q.effect.splash < 0.05) return;
    q.source = source;
    q.side = side;
    q.fall = landing;
    this.queuedFeet++;
  };

  private readonly onHoof = (x: number, y: number, z: number, speed: number) => {
    // Called while the frame is being drawn: wait for the next.
    if (!this.show.feet || this.queued >= QUEUE || !this.near(x, y, z, 16)) return;
    const at = this.game.audio?.footsteps?.surfaceAt;
    if (!at) return;
    const e = footEffect(this.seen(at(x, y, z), x, z), 'run', Math.max(speed, 2), this.wet, 0.3, this.effect);
    if (e.dust < 0.1 && e.splash < 0.1) return;
    const s = this.steps[this.queued++];
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = s.vz = 0;
    s.dust = e.dust * 0.7;
    s.splash = e.splash * 0.6;
    s.color = e.color;
  };

  /** Turn this frame's contacts into places: the foot itself where the avatar has one. */
  private updateFeet() {
    for (let i = 0; i < this.queuedFeet; i++) {
      const q = this.feet[i];
      const a = q.source as (FootstepSource & Partial<Actor>) | null;
      q.source = null;
      if (!a) continue;
      const p = a.position;
      let { x, y, z } = p;
      const av = a.avatar;
      if (q.side && av instanceof HumanoidAvatar) {
        av.syncWorld();
        v.setFromMatrixPosition(av.bones[q.side === 'L' ? B.toeL : B.toeR].matrixWorld);
        // (A body being put together has no feet yet.)
        if (Math.hypot(v.x - x, v.z - z) < 1.2) {
          x = v.x;
          z = v.z;
          if (Math.abs(v.y - y) < 0.35) y = v.y - 0.025;
        }
      }
      const vx = a.velocity?.x ?? 0;
      const vz = a.velocity?.z ?? 0;
      if (q.fall) {
        if (q.effect.dust > 0.03) this.thud(x, y, z, q.effect.dust, q.effect.color, 0.55);
        if (q.effect.splash > 0.05) this.splash(x, y, z, 0, 0, q.effect.splash);
      }
      else this.step(x, y, z, vx, vz, q.effect.dust, q.effect.splash, q.effect.color);
    }
    this.queuedFeet = 0;
    for (let i = 0; i < this.queued; i++) {
      const s = this.steps[i];
      this.step(s.x, s.y, s.z, s.vx, s.vz, s.dust, s.splash, s.color);
    }
    this.queued = 0;
  }

  private step(x: number, y: number, z: number, vx: number, vz: number, dust: number, splash: number, color: number) {
    if (dust > 0.03) {
      v.set(x, y + 0.03, z);
      // The foot throws it back and up; some of it hangs in the runner's wake.
      const k = Math.min(1.6, dust);
      w.set(-vx * 0.12, 0.16 + 0.24 * k, -vz * 0.12);
      this.puff(v, { n: 1.2 + 3.6 * k, color, size: 0.3 + 0.36 * k, spread: 0.1, life: 0.55 + 0.45 * k, alpha: 0.03 + 0.51 * k, push: w, ground: y - 0.01 });
    }
    if (splash > 0.05) this.splash(x, y, z, vx, vz, splash);
  }

  /** The spurt of dust as a dodge pushes off. */
  private dodged(c: Combatant, t: Track) {
    const a = c.action;
    if (a?.kind !== 'dodge' || a.start === t.dodge) return;
    t.dodge = a.start;
    this.burst(c.position, this.game.actors?.get(c.id), 0.6, (a.dx ?? 0) * -1.1, (a.dz ?? 0) * -1.1);
  }

  private burst(at: THREE.Vector3Like, who: Actor | undefined, force: number, px: number, pz: number, fall = false) {
    if (!this.show.feet || !this.near(at.x, at.y, at.z)) return;
    const surface = (who && this.ground.get(who)) ?? this.game.combat?.surfaceAt?.(at.x, at.y, at.z) ?? this.game.audio?.footsteps?.surfaceAt(at.x, at.y, at.z);
    if (!surface) return;
    const e = fallEffect(this.seen(surface, at.x, at.z), force, this.wet, this.effect);
    const { dust, splash, color } = e;
    if (fall && dust > 0.03) this.thud(at.x, at.y, at.z, dust, color, 1);
    else if (dust > 0.03) {
      v.set(at.x, at.y + 0.05, at.z);
      w.set(px, 0.4, pz);
      this.puff(v, { n: 3 + 5 * dust * force, color, size: 0.45 + 0.35 * force, spread: 0.12, life: 1.1, alpha: 0.2 + 0.32 * Math.min(1.4, dust), push: w, ground: at.y - 0.01 });
    }
    if (splash > 0.05) for (let i = 0; i < 3; i++) this.splash(at.x + this.r() * 0.3 * force, at.y, at.z + this.r() * 0.3 * force, px, pz, splash * 0.8);
  }

  /** A body (`wide` 1) or two feet (0.55) striking the ground: the dust is squeezed out from under it, low and all round, and leaves the body in sight. */
  private thud(x: number, y: number, z: number, dust: number, color: number, wide: number) {
    const n = Math.round(4 + 6 * wide * Math.min(1.4, dust));
    const turn = this.rng() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + this.rng() * 0.6) / n) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      v.set(x + c * 0.5 * wide, y + 0.03, z + s * 0.5 * wide);
      w.set(c * 1.9 * wide, 0.16, s * 1.9 * wide);
      this.puff(v, { n: 1, color, size: 0.35 + 0.35 * wide, spread: 0.1, life: 0.9, alpha: 0.24 + 0.46 * Math.min(1.4, dust), push: w, ground: y - 0.01 });
    }
  }

  private watchFall(actor: Actor | null | undefined) {
    if (!actor || this.fallers.length >= 8 || this.fallers.some((f) => f.actor === actor)) return;
    this.fallers.push({ actor, until: this.time + 2.5 });
  }

  /** A body on its way down raises its dust when the hips strike the ground. */
  private updateFallers() {
    // (A knockdown can be a clip instead of a ragdoll: too many bodies already, first person.)
    const list = this.core()?.list;
    if (list)
      for (const c of list)
        if (c.stun?.kind === 'knockdown' && !this.floored.has(c.stun)) {
          this.floored.add(c.stun);
          this.watchFall(this.game.actors?.get(c.id));
        }
    for (let i = this.fallers.length - 1; i >= 0; i--) {
      const f = this.fallers[i];
      const av = f.actor.avatar;
      if (f.actor.disposed || this.time > f.until || !(av instanceof HumanoidAvatar)) {
        this.fallers.splice(i, 1);
        continue;
      }
      av.syncWorld();
      const hips = v.setFromMatrixPosition(av.bones[B.hips].matrixWorld);
      if (hips.y > f.actor.position.y + 0.36) continue;
      this.fallers.splice(i, 1);
      this.burst({ x: hips.x, y: f.actor.position.y, z: hips.z }, f.actor, 1, 0, 0, true);
    }
  }

  // ------------------------------------------------------------------ rain

  /** In a temple, a basilica, the baths: their roofs have no colliders for the drops to strike, but the sounds know the room. */
  private inHall(): boolean {
    const r = this.game.audio?.ambience?.forcedReverb;
    return !!r && r !== 'arena';
  }

  /**
   * Rain on the ground in front of the eye. Each drop is a ray down from well above: it finds the paving, a step or the
   * roof that keeps the street under it dry, so nothing splashes under cover and no height is guessed.
   */
  private updateRain(dt: number) {
    const sky = this.game.sky;
    const rain = sky ? sky.weatherParams.rain * (1 - Math.min(1, Math.max(0, sky.indoor))) : 0;
    if (!(rain > 0.02) || !this.show.rain || this.inHall()) {
      this.drops = 0;
      return;
    }
    this.drops = Math.min(16, this.drops + dt * RAIN.rate * Math.min(1.2, rain) * this.density);
    if (this.drops < 1) return;
    const cam = this.game.camera;
    const c = cam.position;
    cam.getWorldDirection(v);
    const yaw = Math.atan2(v.x, v.z);
    this.light.at(c.x, c.y, c.z, lit, true);
    const city = this.game.city as { coversGround?(x: number, z: number): boolean } | undefined;
    from.y = c.y + SKY;
    for (; this.drops >= 1; this.drops--) {
      const a = yaw + this.r() * 0.95;
      const d = 1 + (RAIN.radius - 1) * Math.pow(this.rng(), 0.7);
      from.x = c.x + Math.sin(a) * d;
      from.z = c.z + Math.cos(a) * d;
      const h = this.game.physics.rayDistance(from, DOWN, SKY + 16, Layer.World);
      if (h < 0) continue;
      let y = from.y - h;
      if (y > c.y + 0.5) continue;
      const depth = this.game.water?.depthAt(from.x, from.z) ?? -1;
      if (depth > 0) y += depth;
      // The city's paving is drawn up to 10 cm above the terrain's collider (world/city/roads.ts LIFT).
      else if (city?.coversGround?.(from.x, from.z)) y += 0.105;
      this.paint(WATER, 1.5);
      this.ring(from.x, y, from.z, 0.02, 0.1 + this.rng() * 0.11, 0.24 + this.rng() * 0.16, 0.6);
      if (d < 7 && this.rng() < 0.5) {
        const p = this.p;
        p.kind = Kind.Drop;
        p.gravity = 9.8;
        p.drag = 0.5;
        p.stretch = 0.028;
        p.life = 0.24;
        p.a = 0.75;
        for (let i = 0; i < 3; i++) {
          p.vx = this.r() * 0.5;
          p.vy = 0.7 + this.rng() * 0.6;
          p.vz = this.r() * 0.5;
          p.size0 = p.size1 = 0.008;
          this.particles.pool.spawn(p);
        }
      }
    }
  }

  // ------------------------------------------------------------------ frame

  update(dt: number) {
    this.simDt += dt;
    this.time += dt;
    // The audio engine may come later than the fights do, or be replaced.
    const steps = this.game.audio?.footsteps;
    if (steps && steps.onStep !== this.onStep) steps.onStep = this.onStep;
  }

  lateUpdate(dt: number) {
    const sim = this.simDt;
    this.simDt = 0;
    if (this.game.paused) return;
    this.updateTrails();
    this.updateFeet();
    this.updateFallers();
    // What flies does not wait for the hit-stop: it is looked at then (as the blood does, GoreSystem).
    const flow = Math.max(sim, Math.min(0.05, dt) * 0.7);
    this.updateRain(flow);
    const cam = this.game.camera;
    this.particles.update(flow, (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, this.game.canvas.height));
  }

  clear() {
    this.particles.pool.clear();
    this.particles.mesh.visible = false;
    this.trails.mesh.visible = false;
    this.tracks.clear();
    this.fallers.length = 0;
    this.queued = this.queuedFeet = 0;
  }

  dispose() {
    this.clear();
    for (const off of this.offs) off();
    if (hooves.onPlant === this.onHoof) hooves.onPlant = null;
    const steps = this.game.audio?.footsteps;
    if (steps?.onStep === this.onStep) steps.onStep = null;
    this.particles.dispose();
    this.trails.dispose();
  }
}
