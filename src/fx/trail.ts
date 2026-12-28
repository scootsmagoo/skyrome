/**
 * The path a weapon has just cut (pure): the last tenth of a second of where its grip and point really were, and the
 * smooth ribbon through them. Time is the game's own (scaled) time, so the trace stops with the blade in a hit-stop and
 * slows with it in a kill's slow motion.
 */

/** How long a stretch of the path is seen (s of game time). */
export const TRAIL_LIFE = 0.09;
/** Positions closer together than this (s) move the newest sample instead of adding one. */
const MIN_STEP = 0.0065;
/** A longer break than this and the path starts afresh. */
const MAX_GAP = 0.12;
const CAP = 20;
/** No arm carries a point faster than this (m/s, and a hand's breadth on top): the pose was changed, not swung. */
const LEAP = { speed: 45, slack: 0.15 };
/** The point's speed (m/s) at which a cut begins to show, and at which it shows in full. */
export const SPEED = { from: 5, full: 14 };
/** Ribbon sections between two samples. */
export const SUB = 5;

const S = 8;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** One section's two edges, while it is worked out. */
const v = [0, 0, 0, 0, 0, 0];
const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** One ribbon section: inner edge, outer edge (the point), alpha. */
export type EmitSection = (ix: number, iy: number, iz: number, ox: number, oy: number, oz: number, alpha: number) => void;

export class Trail {
  /** Samples, oldest first: grip xyz, point xyz, time, strength. */
  readonly s = new Float64Array(CAP * S);
  n = 0;
  /** The blade was thrown back out of its path: what is there fades, nothing is added until it has. */
  private broken = false;

  clear() {
    this.n = 0;
    this.broken = false;
  }

  /** The point's speed over the newest interval (m/s). */
  get speed(): number {
    return this.n > 1 ? this.speedAt(this.n - 1) : 0;
  }

  private speedAt(i: number): number {
    const a = (i - 1) * S;
    const b = i * S;
    const s = this.s;
    const dt = s[b + 6] - s[a + 6];
    return dt > 1e-6 ? Math.hypot(s[b + 3] - s[a + 3], s[b + 4] - s[a + 4], s[b + 5] - s[a + 5]) / dt : 0;
  }

  /** The weapon is here at time `t`. `weight` 0..1: how much of a cut it is (0: the arm only moves, no trace). */
  push(gx: number, gy: number, gz: number, tx: number, ty: number, tz: number, t: number, weight = 1) {
    const s = this.s;
    if (this.n && (t < s[(this.n - 1) * S + 6] - 1e-9 || t - s[(this.n - 1) * S + 6] > MAX_GAP)) this.clear();
    if (this.n) {
      const l = (this.n - 1) * S;
      if (this.broken) {
        if (t - s[l + 6] < TRAIL_LIFE) return;
        this.clear();
      } else if (Math.hypot(tx - s[l + 3], ty - s[l + 4], tz - s[l + 5]) > LEAP.slack + LEAP.speed * (t - s[l + 6])) {
        this.broken = true;
        return;
      }
    }
    // A stopped (or nearly stopped) clock: the newest sample follows the blade, none is added.
    const replace = this.n > 1 && s[(this.n - 1) * S + 6] - s[(this.n - 2) * S + 6] < MIN_STEP;
    if (!replace) {
      if (this.n === CAP) {
        s.copyWithin(0, S);
        this.n--;
      }
      this.n++;
    }
    const o = (this.n - 1) * S;
    s[o] = gx;
    s[o + 1] = gy;
    s[o + 2] = gz;
    s[o + 3] = tx;
    s[o + 4] = ty;
    s[o + 5] = tz;
    // The clock may not have moved at all: keep times increasing.
    s[o + 6] = this.n > 1 ? Math.max(t, s[o - S + 6] + 1e-6) : t;
    // Too short an interval says nothing about the speed: keep what the blade had.
    const dt = this.n > 1 ? s[o + 6] - s[o - S + 6] : 0;
    if (dt >= 0.003) s[o + 7] = weight * smooth(SPEED.from, SPEED.full, this.speedAt(this.n - 1));
    else s[o + 7] = this.n > 1 ? s[o - S + 7] : 0;
    // The first sample takes the second's strength (it had no interval of its own).
    if (this.n === 2) s[7] = s[o + 7];
  }

  /** Carry the whole path along with whoever holds the weapon (first person: the view turns, the cut stays in it). */
  carry(x0: number, y0: number, z0: number, h0: number, x1: number, y1: number, z1: number, h1: number) {
    const c = Math.cos(h1 - h0);
    const k = Math.sin(h1 - h0);
    const s = this.s;
    for (let i = 0; i < this.n; i++)
      for (let e = 0; e < 6; e += 3) {
        const o = i * S + e;
        const x = s[o] - x0;
        const z = s[o + 2] - z0;
        // rotation.y = θ turns (0,0,1) into (sin θ, 0, cos θ).
        s[o] = x1 + x * c + z * k;
        s[o + 1] += y1 - y0;
        s[o + 2] = z1 - x * k + z * c;
      }
  }

  /** Any of it still to be seen at time `t`? */
  visible(t: number): boolean {
    for (let i = this.n - 1; i > 0; i--) {
      const o = i * S;
      if (t - this.s[o + 6] > TRAIL_LIFE) return false;
      if (this.s[o + 7] > 0.02) return true;
    }
    return false;
  }

  /**
   * Walk the ribbon from its oldest end to the blade. The inner edge runs `inner` m back from the point. Alpha falls
   * with age and follows the speed the cut had there. Returns the number of sections.
   */
  sections(t: number, inner: number, emit: EmitSection): number {
    const s = this.s;
    let first = this.n - 1;
    while (first > 0 && t - s[(first - 1) * S + 6] < TRAIL_LIFE) first--;
    // One older sample, so the tail end slides instead of jumping from sample to sample.
    if (first > 0) first--;
    if (this.n - first < 2) return 0;
    let count = 0;
    const last = this.n - 1;
    for (let i = first; i < last; i++) {
      const p0 = Math.max(first, i - 1) * S;
      const p1 = i * S;
      const p2 = (i + 1) * S;
      const p3 = Math.min(last, i + 2) * S;
      for (let j = i === first ? 0 : 1; j <= SUB; j++) {
        const k = j / SUB;
        for (let e = 0; e < 6; e++) v[e] = cr(s[p0 + e], s[p1 + e], s[p2 + e], s[p3 + e], k);
        const age = t - (s[p1 + 6] + (s[p2 + 6] - s[p1 + 6]) * k);
        const w = s[p1 + 7] + (s[p2 + 7] - s[p1 + 7]) * k;
        const fade = Math.min(1, Math.max(0, 1 - age / TRAIL_LIFE));
        let dx = v[0] - v[3];
        let dy = v[1] - v[4];
        let dz = v[2] - v[5];
        const l = Math.hypot(dx, dy, dz) || 1;
        const b = Math.min(inner, l) / l;
        emit(v[3] + dx * b, v[4] + dy * b, v[5] + dz * b, v[3], v[4], v[5], w * fade * Math.sqrt(fade));
        count++;
      }
    }
    return count;
  }
}
