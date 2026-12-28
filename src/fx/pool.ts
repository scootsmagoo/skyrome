/**
 * The particle pool's book-keeping (pure): a ring of particles in one interleaved array. A particle is written once, when
 * it is born; the vertex shader (particles.ts) works out where it is from its age, so a frame costs nothing on the CPU
 * and only the newborn go to the GPU. When the ring is full the oldest go first.
 */

/** Floats per particle: position + birth, velocity + life, colour + alpha, sizes + gravity + drag, kind + seed + ground + stretch. */
export const STRIDE = 20;

export const Kind = {
  /** A soft puff that swells and thins. */
  Dust: 0,
  /** A light streak along its flight, added to the picture (sparks). */
  Spark: 1,
  /** A streak of something wet (water, blood). */
  Drop: 2,
  /** A ring spreading on level ground. */
  Ring: 3,
  /** A splinter, tumbling. */
  Chip: 4,
} as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

export interface Particle {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  r: number;
  g: number;
  b: number;
  a: number;
  /** Width (m) at birth and at the end. */
  size0: number;
  size1: number;
  /** m/s² downward, and the air's drag (1/s). */
  gravity: number;
  drag: number;
  /** Height of the ground under it: puffs thin out toward it, drops and chips stop there. */
  ground: number;
  /** Streaks: length in seconds of flight. */
  stretch: number;
}

export class ParticlePool {
  readonly data: Float32Array;
  /** Seconds on the pool's own clock (set back when nothing is alive: births keep their precision). */
  now = 0;
  /** The newest particle's end: nothing is drawn after it. */
  until = 0;
  /** Slots ever used since the last reset: how many instances to draw. */
  used = 0;
  private head = 0;
  /** Slots written since the last flush. */
  private dirty = 0;
  private born = 0;

  constructor(readonly capacity: number) {
    this.data = new Float32Array(capacity * STRIDE);
  }

  get alive(): boolean {
    return this.used > 0 && this.now < this.until;
  }

  advance(dt: number) {
    if (!this.used) return;
    this.now += dt;
    if (this.now >= this.until) this.clear();
  }

  spawn(p: Particle) {
    const i = this.head;
    this.head = (i + 1) % this.capacity;
    this.used = Math.min(this.capacity, Math.max(this.used, i + 1));
    if (this.dirty < this.capacity) this.dirty++;
    const d = this.data;
    const o = i * STRIDE;
    d[o] = p.x;
    d[o + 1] = p.y;
    d[o + 2] = p.z;
    d[o + 3] = this.now;
    d[o + 4] = p.vx;
    d[o + 5] = p.vy;
    d[o + 6] = p.vz;
    d[o + 7] = p.life;
    d[o + 8] = p.r;
    d[o + 9] = p.g;
    d[o + 10] = p.b;
    d[o + 11] = p.a;
    d[o + 12] = p.size0;
    d[o + 13] = p.size1;
    d[o + 14] = p.gravity;
    d[o + 15] = Math.max(0.02, p.drag);
    d[o + 16] = p.kind;
    d[o + 17] = (this.born++ * 0.61803398875) % 1;
    d[o + 18] = p.ground;
    d[o + 19] = p.stretch;
    this.until = Math.max(this.until, this.now + p.life);
  }

  /** The slots written since the last call, as one or two runs of [first, count]; calls `run` for each. */
  flush(run: (first: number, count: number) => void) {
    const n = this.dirty;
    this.dirty = 0;
    if (!n) return;
    const first = (this.head - n + this.capacity) % this.capacity;
    const tail = Math.min(n, this.capacity - first);
    run(first, tail);
    if (n > tail) run(0, n - tail);
  }

  clear() {
    this.now = this.until = 0;
    this.used = this.head = this.dirty = 0;
  }
}
