/**
 * How a four-legged animal stands, walks and passes the time: from where it is in the world to the matrices of its
 * skin. No three.js here, so tests run it alone.
 *
 * Feet are planted: a hoof on the ground has a fixed place in the world until it is lifted, whatever the body does, so
 * nothing slides at any speed, round a bend or in stopping. The legs are solved back from the hooves, and the body
 * sinks as far as the longest leg needs. Gaits are footfall tables (walk: hind, fore, hind, fore of the other side).
 *
 * Model space as in tools/animals: facing +z, x to the animal's left, metres. A bone's matrix here takes a point of the resting
 * animal straight to the posed one (turn about the joint, then whatever the parent does).
 */
import type { AnimalRig } from './asset';

export interface Gait {
  /** From this speed on (m/s, for an animal of scale 1). */
  from: number;
  /** When in the stride each foot comes down: near hind, near fore, off hind, off fore. */
  at: [number, number, number, number];
  /** Share of the stride a foot is on the ground. */
  duty: number;
  /** Stride (m) = stride[0] + stride[1] × speed. */
  stride: [number, number];
  lift: number;
  /** The back works too (a gallop), radians. */
  spine?: number;
}

export interface Traits {
  gaits: Gait[];
  /** Knee and hock: how much each of the lower two joints gives per unit of flexion. */
  fore: [number, number];
  hind: [number, number];
  /** Share of a forefoot's reach that comes from the shoulder blade gliding. */
  glide: number;
  /** Resting turn of neck1, neck2, head (radians, nose down positive), and the same with the head down to feed. */
  carry: [number, number, number];
  /** Where the mouth feeds, in front on the ground (y, z), the turn of the face there, and how far the chest bows to it (radians). */
  feed: [number, number, number, number];
  /** Radians of swing at the tail's root while bored; how often it swishes (s). */
  tail: number;
  swish: number;
  /** Chews the cud (ox) or not. */
  cud: boolean;
  /** Nod of the head at each step (radians). */
  nod: number;
  /** Rests a hind leg on the toe while it stands. */
  slack: boolean;
  /** From the hoof's middle forward to its toe (m). */
  toe: number;
  /** The tail is carried up and wags. */
  wag?: number;
  /** Lying down: how far the body sinks and leans, the turns of the four joints of a fore and a hind leg and their splay, the neck's. */
  lie: { drop: number; lean: number; fore: [number, number, number, number]; hind: [number, number, number, number]; splay: [number, number]; neck: [number, number, number]; tail: [number, number]; curl: number; asleep?: boolean };
}

/** The first two matrices are the coat's (coat.ts). */
export const COAT_ROWS = 2;

/** near = left. Order of the feet as in `Gait.at`. */
const LEGS = [
  ['h', 'L'], ['f', 'L'], ['h', 'R'], ['f', 'R'],
] as const;

interface Leg {
  fore: boolean;
  side: number;
  bones: [number, number, number, number];
  parent: number;
  /** Joints at rest, planar (y, z): shoulder/hip, elbow/stifle, knee/hock, fetlock. */
  j: [number, number][];
  x: number;
  /** Hoof at rest (model). */
  foot: [number, number, number];
  longest: number;
  /** Hoof in the world: planted there, or on its way from there to `to`. */
  at: [number, number, number];
  from: [number, number, number];
  up: boolean;
  /** Height of the ground it will come down on (model). */
  land: number;
  /** Progress of a step (0–1); `own`: a step of its own (shuffling), run by time and not by the stride. */
  t: number;
  own: boolean;
  /** Turn of the hoof (heel up positive) and where the hoof is now, model space. */
  tip: number;
  now: [number, number, number];
}

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ease = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const TAU = Math.PI * 2;
/** Turns of the face an animal tries when its mouth does not get somewhere. */
const FACES = [-0.2, -0.4, -0.6, 0.2, 0.5, 0.8];

/** Hears of every hoof and paw that comes down in a walk or a run (world place, m/s): the dust under them (src/fx). */
export const hooves: { onPlant: ((x: number, y: number, z: number, speed: number) => void) | null } = { onPlant: null };

export interface PoseWorld {
  /** The animal's world matrix (column-major, uniform scale). */
  matrix: ArrayLike<number>;
  /** Ground under a point (world), when anybody knows; asked once for every footfall. */
  ground?: ((x: number, z: number) => number | null) | null;
}

export class AnimalPose {
  /** Skin matrices (column-major), after `COAT_ROWS` matrices left to the coat. */
  out: Float32Array;
  /** Speed over the ground as the feet see it (m/s). */
  speed = 0;
  /** 0–1: head down, feeding from the ground. */
  feeding = false;
  /** Lies on its belly with its legs folded (from the start: nobody sees it get up). */
  lying = false;
  private feedW = 0;
  /** What the mouth reaches for (world), or null. */
  private goal: [number, number, number] | null = null;
  private goalW = 0;
  private goalLocal: [number, number, number] = [0, 0, 0];
  private chewT = 0;

  private readonly ix: Record<string, number> = {};
  private readonly parent: Int16Array;
  private readonly at: Float32Array;
  private readonly rot: Float32Array;
  private readonly R: Float32Array;
  private readonly T: Float32Array;
  readonly legs: Leg[];

  private time = 0;
  private phase = 0;
  private last: [number, number] | null = null;
  private pitch = 0;
  private lift = 0;
  private gait: Gait;
  private seed: number;
  // Things that happen now and then: [until next, running time].
  private blink = 2;
  private ear = [1, 3];
  private earT = [9, 9];
  private swishIn = 3;
  private swishT = 9;
  private lookIn = 2;
  private look: [number, number] = [0, 0];
  private lookTo: [number, number] = [0, 0];
  private slackIn = 4;
  private slackLeg = -1;
  private slackW = [0, 0];

  constructor(
    private readonly rig: AnimalRig,
    private readonly traits: Traits,
    seed = 1,
  ) {
    const n = rig.bones.length;
    this.seed = (seed * 2654435761) >>> 0 || 1;
    this.out = new Float32Array((n + COAT_ROWS) * 16);
    this.parent = Int16Array.from(rig.bones, (b) => b.parent);
    this.at = Float32Array.from(rig.bones.flatMap((b) => b.at));
    this.rot = new Float32Array(n * 3);
    this.R = new Float32Array(n * 9);
    this.T = new Float32Array(n * 3);
    rig.bones.forEach((b, i) => (this.ix[b.name] = i));
    this.gait = traits.gaits[0];
    this.legs = LEGS.map(([k, s]) => {
      const b = ['Up', 'Lo', 'Ca', 'Pa'].map((q) => this.ix[`${k}${q}${s}`]) as Leg['bones'];
      const side = s === 'L' ? 1 : -1;
      const f = k === 'f' ? rig.feet.f : rig.feet.h;
      const leg: Leg = {
        fore: k === 'f', side, bones: b, parent: this.parent[b[0]],
        j: b.map((i) => [rig.bones[i].at[1], rig.bones[i].at[2]]), x: rig.bones[b[0]].at[0],
        foot: [f[0] * side, f[1], f[2]], longest: 0, at: [0, 0, 0], from: [0, 0, 0], up: false, land: 0, t: 0, own: false, tip: 0, now: [f[0] * side, 0, f[2]],
      };
      leg.longest = Math.hypot(...this.chain(leg, -0.3)) * 0.998;
      return leg;
    });
    // Nobody in a herd is in step.
    this.time = this.rnd() * 60;
    this.phase = this.rnd();
    this.blink = this.rnd() * 5;
    this.swishIn = this.rnd() * traits.swish;
    this.slackIn = this.rnd() * 8;
    this.lookIn = this.rnd() * 5;
  }

  private rnd() {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** The mouth goes to a place in the world (null: back to rest). */
  reach(world: { x: number; y: number; z: number } | null) {
    this.goal = world ? [world.x, world.y, world.z] : null;
  }
  /** How far the mouth has got to where it was sent (0–1). */
  get reached() {
    return this.goalW;
  }
  chew(seconds: number) {
    this.chewT = seconds;
  }

  /** Model-space matrix of a bone as last posed: [R row-major 9, T 3] written to `r` and `t`. */
  bone(name: string, r: number[] | Float32Array, t: number[] | Float32Array) {
    const i = this.ix[name];
    for (let k = 0; k < 9; k++) r[k] = this.R[i * 9 + k];
    for (let k = 0; k < 3; k++) t[k] = this.T[i * 3 + k];
  }

  /** Fetlock seen from the shoulder or hip (y, z) with the leg flexed by `q` and not yet turned. */
  private chain(l: Leg, q: number): [number, number] {
    const [a, b] = l.fore ? this.traits.fore : this.traits.hind;
    // Knee: folds the cannon back; elbow opens forward. Stifle and hock give together, the other way about.
    const A = l.fore ? -a * q : a * q;
    const B = A + (l.fore ? b * Math.max(0, q) : -b * q);
    const j = l.j;
    let y = j[1][0] - j[0][0], z = j[1][1] - j[0][1];
    let dy = j[2][0] - j[1][0], dz = j[2][1] - j[1][1];
    let c = Math.cos(A), s = Math.sin(A);
    y += dy * c - dz * s;
    z += dy * s + dz * c;
    dy = j[3][0] - j[2][0];
    dz = j[3][1] - j[2][1];
    c = Math.cos(B);
    s = Math.sin(B);
    return [y + dy * c - dz * s, z + dy * s + dz * c];
  }

  get rigMouth() {
    return this.rig.mouth;
  }
  get rigCollar() {
    return this.rig.collar;
  }

  /** `dt` seconds on. `real`: how long it is since the last step, if that was cut short (the way it came is measured by it). */
  step(dt: number, w: PoseWorld, real = dt) {
    const m = w.matrix;
    const s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2] || 1;
    const scale = Math.sqrt(s2);
    const toLocal = (p: ArrayLike<number>, o: number[]) => {
      const x = p[0] - m[12], y = p[1] - m[13], z = p[2] - m[14];
      o[0] = (x * m[0] + y * m[1] + z * m[2]) / s2;
      o[1] = (x * m[4] + y * m[5] + z * m[6]) / s2;
      o[2] = (x * m[8] + y * m[9] + z * m[10]) / s2;
      return o;
    };
    const toWorld = (p: ArrayLike<number>, o: number[]) => {
      const [x, y, z] = [p[0], p[1], p[2]];
      for (let k = 0; k < 3; k++) o[k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
      return o;
    };
    const ground = (p: number[]) => {
      const g = w.ground?.(p[0], p[2]);
      // A kerb or a slope under one foot, not a hole or a wall.
      p[1] = g != null && Math.abs(g - m[13]) < 0.45 * scale ? g : m[13];
    };
    this.time += dt;
    const tr = this.traits;
    const lie = this.lying ? tr.lie : null;

    // ---- how fast it goes: from where it is, not from what it is told
    const moved = this.last ? Math.hypot(m[12] - this.last[0], m[14] - this.last[1]) : Infinity;
    this.last = [m[12], m[14]];
    if (moved > 2.5 * scale || real > 1 || (moved > 0 && dt <= 0)) {
      for (const l of this.legs) {
        toWorld(l.foot, l.at);
        ground(l.at);
        l.up = false;
      }
      this.speed = 0;
    } else if (dt > 0) this.speed += (moved / Math.max(real, dt) - this.speed) * Math.min(1, dt * 9);
    const v = this.speed / scale;
    const walking = v > 0.12 && !lie;
    if (walking) {
      let g = tr.gaits[0];
      for (const q of tr.gaits) if (v >= (q === this.gait ? q.from * 0.85 : q.from)) g = q;
      this.gait = g;
    }
    const g = this.gait;
    const stride = g.stride[0] + g.stride[1] * v;
    if (walking && moved < 2.5 * scale) this.phase = (this.phase + moved / scale / stride) % 1;
    const go = clamp((v - 0.05) / 0.4);

    // ---- the feet
    let idleUp = this.legs.some((l) => l.up && l.own);
    const tmp = [0, 0, 0];
    this.legs.forEach((l, i) => {
      const p = (this.phase - g.at[i] + 1) % 1;
      if (walking) {
        const down = p < g.duty;
        l.own = false;
        if (down && l.up) {
          // Comes down half a stance ahead of where it hangs.
          l.up = false;
          toWorld([l.foot[0], 0, l.foot[2] + (stride * g.duty) / 2 - p * stride], l.at);
          ground(l.at);
          hooves.onPlant?.(l.at[0], l.at[1], l.at[2], this.speed);
        } else if (!down && !l.up) {
          l.up = true;
          l.from = [...l.at];
          const on = toWorld([l.foot[0], 0, l.foot[2] + stride * (1 - g.duty / 2)], [0, 0, 0]);
          ground(on);
          l.land = (on[1] - m[13]) / scale;
        }
        if (l.up) l.t = (p - g.duty) / (1 - g.duty);
        // Dragged too far (a turn on the spot, a push): step at once.
        else if (Math.abs(toLocal(l.at, tmp)[2] - l.foot[2]) > stride * 0.62) {
          l.up = true;
          l.from = [...l.at];
          l.t = 0.3;
        }
      } else if (l.up) {
        // Finish the step it was in.
        l.own = true;
        l.t += dt / 0.42;
        if (l.t >= 1) {
          l.up = false;
          toWorld(l.foot, l.at);
          ground(l.at);
        }
      } else if (!idleUp) {
        toLocal(l.at, tmp);
        if (Math.hypot(tmp[0] - l.foot[0], tmp[2] - l.foot[2]) > 0.13) {
          l.up = l.own = idleUp = true;
          l.t = 0;
          l.from = [...l.at];
        }
      }
      if (l.up) {
        const t = clamp(l.t), e = ease(t);
        const aim = toLocal(l.from, tmp);
        const reach = l.own ? 0 : (stride * g.duty) / 2;
        l.now[0] = lerp(aim[0], l.foot[0], e);
        l.now[2] = lerp(aim[2], l.foot[2] + reach, e);
        l.now[1] = lerp(aim[1], l.own ? 0 : l.land, e) + Math.sin(Math.PI * Math.pow(t, 0.8)) * g.lift * (l.own ? 0.6 : l.fore ? 1 : 0.8);
        // The hoof trails as it leaves, and comes level before it lands.
        const max = l.own ? 0.5 : 1.15;
        l.tip = t < 0.3 ? lerp(l.own ? 0 : 0.55, max, ease(t / 0.3)) : lerp(max, -0.12, ease((t - 0.3) / 0.7));
      } else {
        toLocal(l.at, l.now);
        // Heel off the ground at the end of the stance.
        l.tip = walking ? 0.55 * ease(clamp((p / g.duty - 0.72) / 0.28)) * go : l.tip * Math.max(0, 1 - dt * 8);
      }
    });

    // ---- idle: one hind leg eased on to its toe
    if (tr.slack && !walking && !this.goal && !lie) {
      this.slackIn -= dt;
      if (this.slackIn < 0) {
        this.slackLeg = this.slackLeg >= 0 ? -1 : this.rnd() < 0.5 ? 0 : 1;
        this.slackIn = this.slackLeg >= 0 ? 7 + this.rnd() * 14 : 3 + this.rnd() * 9;
      }
    } else this.slackLeg = -1;
    let lean = 0;
    for (const k of [0, 1]) {
      this.slackW[k] += ((this.slackLeg === k ? 1 : 0) - this.slackW[k]) * Math.min(1, dt * 1.8);
      const a = ease(this.slackW[k]);
      const l = this.legs[k * 2];
      if (a > 0.01 && !l.up) {
        l.tip = Math.max(l.tip, a * 0.55);
        l.now[2] += a * 0.05;
        lean -= a * l.side;
      }
    }

    // ---- the body over the feet
    const rot = this.rot;
    rot.fill(0);
    const set = (b: string, x: number, y = 0, z = 0) => {
      const i = this.ix[b] * 3;
      rot[i] += x;
      rot[i + 1] += y;
      rot[i + 2] += z;
    };
    const [HL, FL, HR, FR] = this.legs;
    const height = (a: Leg, b: Leg) => (a.up ? b.now[1] : b.up ? a.now[1] : (a.now[1] + b.now[1]) / 2);
    const yf = height(FL, FR), yh = height(HL, HR);
    const slope = -Math.atan2(yf - yh, FL.foot[2] - HL.foot[2]);
    const k6 = Math.min(1, dt * 6 + (dt <= 0 ? 1 : 0));
    this.pitch += (slope - this.pitch) * k6;
    this.lift += ((yf + yh) / 2 - this.lift) * k6;
    const c1 = Math.cos(this.phase * TAU), s1 = Math.sin(this.phase * TAU), s2x = Math.sin(this.phase * 2 * TAU + 0.6);
    const breath = Math.sin(this.time * 1.7);
    set('root', this.pitch, 0, 0);
    set('pelvis', 0, 0.035 * go * s1, 0.03 * go * c1 + lean * 0.045);
    set('chest', 0, -0.03 * go * s1, -0.022 * go * s1 + lean * -0.02);
    const spine = (g.spine ?? 0) * go;
    if (spine) {
      set('pelvis', -spine * c1);
      set('chest', spine * 0.7 * c1);
    }

    // ---- head and neck
    if (dt > 0) {
      this.lookIn -= dt;
      if (this.lookIn < 0) {
        this.lookIn = 2 + this.rnd() * 7;
        this.lookTo = this.rnd() < 0.35 ? [0, 0] : [(this.rnd() - 0.5) * 0.9, (this.rnd() - 0.4) * 0.2];
      }
      const k = Math.min(1, dt * 1.6);
      for (const j of [0, 1]) this.look[j] += (this.lookTo[j] * (walking ? 0.25 : 1) - this.look[j]) * k;
      this.feedW = clamp(this.feedW + (this.feeding && !walking ? dt : -dt) / 1.6);
      this.goalW = clamp(this.goalW + (this.goal ? dt : -dt) / 1.5);
    }
    if (lie) {
      set('root', 0, 0, lie.lean);
      set('pelvis', 0, -lie.curl, lie.lean * 0.6);
      set('chest', 0, lie.curl, -lie.lean * 0.5);
    }
    const nod = tr.nod * go * s2x;
    const [n1, n2, h0] = lie ? lie.neck : tr.carry;
    const idle = lie?.asleep ? 0 : 1 - Math.max(this.feedW, this.goalW);
    const yaw = this.look[0] * idle;
    let a1 = n1 + nod + this.look[1] * 0.5 + breath * 0.006, a2 = n2 + nod * 0.4, a3 = h0 - nod * 0.7 + this.look[1] * 0.5;
    let turn = yaw * 0.5 + (lie?.curl ?? 0) * 0.8;
    if (this.feedW > 0) {
      const f = ease(this.feedW);
      const crop = Math.sin(this.time * 1.1) * 0.02;
      const q = this.neckTo(tr.feed[0] + crop, tr.feed[1] * (1 + Math.sin(this.time * 0.37) * 0.04), tr.feed[2]);
      set('chest', tr.feed[3] * f);
      a1 = lerp(a1, q[0], f);
      a2 = lerp(a2, q[1], f);
      a3 = lerp(a3, q[2], f);
      turn += Math.sin(this.time * 0.23) * 0.16 * f;
    }
    if (this.goalW > 0) {
      if (this.goal) toLocal(this.goal, this.goalLocal);
      const f = ease(this.goalW);
      const [gx, gy, gz] = this.goalLocal;
      const N = this.rig.bones[this.ix.neck1].at;
      const side = Math.atan2(gx, gz - N[2]);
      // The face as it comes, or lifted or dropped as much as it takes.
      const ahead = N[2] + Math.hypot(gx, gz - N[2]) - this.leanTo(gz);
      let q = this.neckTo(gy, ahead, gy < N[1] * 0.5 ? 0.4 : 0);
      for (const face of FACES) if (q[3] > 0.02) {
        const r = this.neckTo(gy, ahead, face);
        if (r[3] < q[3] - 0.01) q = r;
      }
      a1 = lerp(a1, q[0], f);
      a2 = lerp(a2, q[1], f);
      a3 = lerp(a3, q[2], f);
      turn = lerp(turn, side * 0.5, f);
    }
    set('neck1', a1, turn, 0);
    set('neck2', a2, turn * 0.6, 0);
    set('head', a3, turn * 0.4 + yaw * 0.2, yaw * 0.12);
    // The dewlap hangs on between the neck and the brisket, whatever the neck does.
    set('dewlap', Math.sin(this.time * 2.1 + 1) * 0.02 - nod * 0.8 - (a1 - n1) * 0.55, 0, (0.09 * go * c1) + Math.sin(this.time * 1.3) * 0.02);

    // Jaw: the sideways grind of the cud, in spells; or a mouthful.
    this.chewT = Math.max(0, this.chewT - dt);
    const spell = tr.cud && Math.sin(this.time * 0.11) > -0.35 ? 1 : 0;
    const eat = this.chewT > 0 || (this.feedW > 0.9 && Math.sin(this.time * 0.6) > -0.2) ? 1 : spell * (1 - this.goalW);
    if (eat) {
      const q = this.time * TAU * 1.15;
      set('jaw', 0.055 * (0.5 - 0.5 * Math.cos(q)), 0.06 * Math.sin(q), 0.05 * Math.sin(q));
    }
    if (this.goal && this.chewT <= 0) set('jaw', 0.2 * ease(this.goalW));

    // Lids, ears, tail.
    this.blink -= dt;
    if (this.blink < -0.28) this.blink = 2 + this.rnd() * 5;
    if (lie?.asleep) set('lid', 1.2);
    else set('lid', this.blink < 0 ? 1.25 * Math.sin((-this.blink / 0.28) * Math.PI) : 0.12 + 0.1 * this.feedW);
    for (const k of [0, 1]) {
      this.ear[k] -= dt;
      this.earT[k] += dt;
      if (this.ear[k] < 0) {
        this.ear[k] = 1.5 + this.rnd() * 6;
        this.earT[k] = 0;
      }
      const e = this.earT[k];
      const flick = e < 0.5 ? Math.sin(e * 26) * Math.exp(-e * 6) * 0.55 : 0;
      const s = k ? -1 : 1;
      set(k ? 'earR' : 'earL', flick * 0.5 - nod, (flick * 0.8 + 0.12 * Math.sin(this.time * 0.4 + k * 2)) * s, flick * 0.6 * s - s2x * go * 0.05 * s);
    }
    this.swishIn -= dt;
    this.swishT += dt;
    if (this.swishIn < 0) {
      this.swishIn = tr.swish * (0.4 + this.rnd());
      this.swishT = 0;
    }
    const sw = this.swishT < 2.4 ? Math.sin((this.swishT / 2.4) * Math.PI) : 0;
    ['tail1', 'tail2', 'tail3', 'tail4'].forEach((b, i) => {
      const wag = lie ? 0 : (tr.wag ?? 0);
      const q = this.time * (wag ? 13 : 1.1) - i * 0.7;
      const slow = Math.sin(q) * (wag || 0.03) + s1 * go * 0.07;
      set(b, sw * 0.06 * Math.sin(this.swishT * 2.6 - i) - (i === 0 ? v * 0.04 : 0), 0, slow + sw * tr.tail * (0.5 + i * 0.28) * Math.sin(this.swishT * 5.2 - i * 0.75));
    });

    // ---- as low as the longest leg asks, then the legs
    if (lie) {
      // The tail on the ground, the legs folded by the table.
      set('tail1', lie.tail[0], 0, lie.lean);
      for (const b of ['tail2', 'tail3']) set(b, lie.tail[1] / 2);
      this.body(-lie.drop, 0);
      for (const l of this.legs) {
        const [a, b, c, d] = l.fore ? lie.fore : lie.hind;
        this.turn(l.bones[0], a, 0, l.side * lie.splay[l.fore ? 0 : 1] - (l.fore ? 0.5 : 1.6) * lie.lean, 0, 0, true);
        this.turn(l.bones[1], b, 0, 0);
        this.turn(l.bones[2], c, 0, 0);
        this.turn(l.bones[3], d, 0, 0);
      }
      this.write(breath);
      return;
    }
    let y = this.lift + (g.lift * 0.12 * s2x - 0.004) * go;
    let z = 0;
    if (this.goalW > 0) z = ease(this.goalW) * this.leanTo(this.goalLocal[2]);
    this.body(y, z);
    let drop = 0;
    for (const l of this.legs) {
      const t = this.target(l);
      if (l.up) continue;
      const over = Math.hypot(t[0], t[1]) - l.longest;
      if (over > 0) drop = Math.max(drop, over / Math.max(0.5, -t[0] / Math.hypot(t[0], t[1])));
    }
    if (drop > 0) this.body((y -= Math.min(drop, 0.16)), z);
    for (const l of this.legs) this.solve(l);
    this.write(breath);
  }

  /** How far the whole body goes forward over its feet after something at `z`. */
  private leanTo(z: number) {
    const size = this.rig.mouth[2] - this.rig.feet.f[2];
    return clamp((z - this.rig.mouth[2]) * 0.7, 0, 0.24 * size);
  }

  /**
   * Neck and head turns that bring the mouth to (y, z) with the face turned `face` radians from its rest (down positive): two
   * links to the poll. Out of reach, the neck stretches towards it. The fourth number is how far the mouth falls short.
   */
  private neckTo(y: number, z: number, face: number): [number, number, number, number] {
    const b = this.rig.bones;
    const A = b[this.ix.neck1].at, B = b[this.ix.neck2].at, C = b[this.ix.head].at, M = this.rig.mouth;
    const hy = M[1] - C[1], hz = M[2] - C[2];
    // Where the poll has to be, from the root of the neck.
    const py = y - (hy * Math.cos(face) - hz * Math.sin(face)) - A[1], pz = z - (hy * Math.sin(face) + hz * Math.cos(face)) - A[2];
    const l1 = Math.hypot(B[1] - A[1], B[2] - A[2]), l2 = Math.hypot(C[1] - B[1], C[2] - B[2]);
    const r1 = Math.atan2(B[1] - A[1], B[2] - A[2]), r2 = Math.atan2(C[1] - B[1], C[2] - B[2]);
    const d = clamp(Math.hypot(py, pz), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.995);
    const to = Math.atan2(py, pz);
    const in1 = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
    const in2 = Math.acos(clamp((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d), -1, 1));
    let best: [number, number, number, number] = [0, 0, 0, 9];
    let cost = 1e9;
    // Arched up or slung down, whichever is nearer to how it carries itself.
    for (const s of [1, -1]) {
      const p = clamp(r1 - (to + s * in1), -0.7, 1.45);
      const q = clamp(r2 - (to - s * in2) - p, -0.75, 0.95);
      const e1 = r1 - p, e2 = r2 - p - q;
      const short = Math.hypot(l1 * Math.sin(e1) + l2 * Math.sin(e2) - py, l1 * Math.cos(e1) + l2 * Math.cos(e2) - pz);
      const c = short * 8 + Math.abs(p) * 0.3 + Math.abs(q);
      if (c < cost) ((cost = c), (best = [p, q, face - p - q, short]));
    }
    return best;
  }

  /** Everything but the legs, with the body moved by (y, z). */
  private body(y: number, z: number) {
    for (let i = 0; i < this.parent.length; i++) {
      this.turn(i, this.rot[i * 3], this.rot[i * 3 + 1], this.rot[i * 3 + 2], this.parent[i] < 0 ? y : 0, this.parent[i] < 0 ? z : 0);
    }
  }

  /** Bone `i` turned about its joint: yaw, pitch, roll (or, `leg`, roll outside pitch), plus a shift in its parent's frame. */
  private turn(i: number, x: number, y: number, z: number, dy = 0, dz = 0, leg = false) {
    const cx = Math.cos(x), sx = Math.sin(x), cz = Math.cos(z), sz = Math.sin(z);
    let a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, k: number;
    if (leg) {
      a = cz; b = -sz * cx; c = sz * sx;
      d = sz; e = cz * cx; f = -cz * sx;
      g = 0; h = sx; k = cx;
    } else {
      const cy = Math.cos(y), sy = Math.sin(y);
      a = cy * cz + sy * sx * sz; b = -cy * sz + sy * sx * cz; c = sy * cx;
      d = cx * sz; e = cx * cz; f = -sx;
      g = -sy * cz + cy * sx * sz; h = sy * sz + cy * sx * cz; k = cy * cx;
    }
    const J = this.at, jx = J[i * 3], jy = J[i * 3 + 1], jz = J[i * 3 + 2];
    const tx = jx - (a * jx + b * jy + c * jz), ty = jy - (d * jx + e * jy + f * jz) + dy, tz = jz - (g * jx + h * jy + k * jz) + dz;
    const R = this.R, T = this.T, o = i * 9, p = this.parent[i];
    if (p < 0) {
      R[o] = a; R[o + 1] = b; R[o + 2] = c; R[o + 3] = d; R[o + 4] = e; R[o + 5] = f; R[o + 6] = g; R[o + 7] = h; R[o + 8] = k;
      T[i * 3] = tx; T[i * 3 + 1] = ty; T[i * 3 + 2] = tz;
      return;
    }
    const q = p * 9;
    for (let r = 0; r < 3; r++) {
      const u = R[q + r * 3], v = R[q + r * 3 + 1], w = R[q + r * 3 + 2];
      R[o + r * 3] = u * a + v * d + w * g;
      R[o + r * 3 + 1] = u * b + v * e + w * h;
      R[o + r * 3 + 2] = u * c + v * f + w * k;
      T[i * 3 + r] = u * tx + v * ty + w * tz + T[p * 3 + r];
    }
  }

  private readonly aim: [number, number, number, number] = [0, 0, 0, 0];

  /** Where the fetlock must be, seen from the shoulder or hip in its parent's frame: [y, z, x, glide]. */
  private target(l: Leg) {
    const toe = this.traits.toe;
    const J = l.j[3];
    const c = Math.cos(l.tip), s = Math.sin(l.tip);
    const dy = J[0], dz = J[1] - l.foot[2] - toe;
    const x = l.now[0], y = l.now[1] + dy * c - dz * s, z = l.now[2] + toe + dy * s + dz * c;
    // Back into the resting frame of the chest or pelvis.
    const R = this.R, T = this.T, o = l.parent * 9;
    const px = x - T[l.parent * 3], py = y - T[l.parent * 3 + 1], pz = z - T[l.parent * 3 + 2];
    const qx = R[o] * px + R[o + 3] * py + R[o + 6] * pz, qy = R[o + 1] * px + R[o + 4] * py + R[o + 7] * pz, qz = R[o + 2] * px + R[o + 5] * py + R[o + 8] * pz;
    const glide = l.fore ? clamp((qz - J[1]) * this.traits.glide, -0.16, 0.16) : 0;
    const a = this.aim;
    const ax = qx - l.x;
    const ay = qy - l.j[0][0];
    a[0] = ay >= 0 ? -0.05 : -Math.sqrt(ay * ay + ax * ax);
    a[1] = qz - l.j[0][1] - glide;
    a[2] = Math.atan2(ax, -ay) - Math.atan2(this.at[l.bones[3] * 3] - l.x, l.j[0][0] - J[0]);
    a[3] = glide;
    return a;
  }

  private solve(l: Leg) {
    const [ty, tz, roll, glide] = this.target(l);
    const want = Math.min(Math.hypot(ty, tz), l.longest);
    let lo = -0.3, hi = 1.5;
    for (let i = 0; i < 16; i++) {
      const q = (lo + hi) / 2;
      const [y, z] = this.chain(l, q);
      if (Math.hypot(y, z) > want) lo = q;
      else hi = q;
    }
    const q = (lo + hi) / 2;
    const [cy, cz] = this.chain(l, q);
    const A = Math.atan2(tz, -ty) * -1 - Math.atan2(cz, -cy) * -1;
    const [a, b] = l.fore ? this.traits.fore : this.traits.hind;
    const lower = l.fore ? -a * q : a * q, knee = l.fore ? b * Math.max(0, q) : -b * q;
    const [i0, i1, i2, i3] = l.bones;
    this.turn(i0, A, 0, roll, 0, glide, true);
    this.turn(i1, lower, 0, 0);
    this.turn(i2, knee, 0, 0);
    // The hoof keeps its own turn to the ground, whatever is above it.
    const R = this.R, o = l.parent * 9;
    const above = Math.atan2(R[o + 7], R[o + 8]);
    this.turn(i3, l.tip - (above + A + lower + knee), 0, 0);
  }

  /** Where a hoof's middle is on the posed skin (model space): for tests. */
  hoof(i: number): [number, number, number] {
    const l = this.legs[i];
    const o = l.bones[3] * 9, R = this.R, T = this.T, f = l.foot;
    return [0, 1, 2].map((r) => R[o + r * 3] * f[0] + R[o + r * 3 + 1] * f[1] + R[o + r * 3 + 2] * f[2] + T[l.bones[3] * 3 + r]) as [number, number, number];
  }

  /** The mouth (model space). */
  mouth(o: number[] = [0, 0, 0]) {
    const i = this.ix.head, R = this.R, f = this.rig.mouth;
    for (let r = 0; r < 3; r++) o[r] = R[i * 9 + r * 3] * f[0] + R[i * 9 + r * 3 + 1] * f[1] + R[i * 9 + r * 3 + 2] * f[2] + this.T[i * 3 + r];
    return o;
  }

  private write(breath: number) {
    const { R, T, out } = this;
    for (let i = 0; i < this.parent.length; i++) {
      const o = (i + COAT_ROWS) * 16, r = i * 9;
      out[o] = R[r]; out[o + 1] = R[r + 3]; out[o + 2] = R[r + 6]; out[o + 3] = 0;
      out[o + 4] = R[r + 1]; out[o + 5] = R[r + 4]; out[o + 6] = R[r + 7]; out[o + 7] = 0;
      out[o + 8] = R[r + 2]; out[o + 9] = R[r + 5]; out[o + 10] = R[r + 8]; out[o + 11] = 0;
      out[o + 12] = T[i * 3]; out[o + 13] = T[i * 3 + 1]; out[o + 14] = T[i * 3 + 2]; out[o + 15] = 1;
    }
    // The ribs fill and empty.
    const o = (this.ix.root + COAT_ROWS) * 16, k = 1 + breath * 0.009;
    for (let j = 0; j < 3; j++) out[o + j] *= k;
  }
}
