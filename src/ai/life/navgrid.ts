/**
 * Local navigation grid around the player (GDD §14.7b, tech.md §6): a walkability height-field
 * sampled from the physics world in 1 m cells, built lazily in 16 × 16 chunks nearest-first under
 * a per-frame budget, evicted when the player moves on. A* over it (8-connected, steps up to
 * `maxStep`) plus line-of-sight smoothing gives crowd paths around columns, podia and walls.
 *
 * It plays the role of the navmesh tiles of tech.md §6.2 without a dependency: it reads the same
 * colliders the characters collide with, so whatever the city and landmark crews build (boxes,
 * trimeshes, heightfields) is navigable the moment it has colliders. The sampler is an interface,
 * so tests run on a fake world.
 */
import { NAV_MAX_STEP } from '../../core/traversal';

export interface CellSample {
  /** Floor height (NaN when there is no floor). */
  h: number;
  /** A standing person fits (no wall/column between knee and head height). */
  walkable: boolean;
  /**
   * Where in the cell the person fits when the centre is too tight (a wall grazes it): 0 the centre,
   * 1 a little east (+x), 2 west, 3 south (+z), 4 north. Paths pass through that point, not the centre.
   */
  off?: number;
}

export interface CellSampler {
  /** Sample the cell centred on (x, z). Write into `out`. */
  sample(x: number, z: number, out: CellSample): void;
  /**
   * Is the way between two walkable cell centres (floor heights h0, h1) open? A wall thinner than a
   * cell can stand between two centres that both read as walkable: the cell test alone sends a
   * path straight through it. Optional: a sampler without it leaves every link open.
   */
  link?(x0: number, z0: number, h0: number, x1: number, z1: number, h1: number): boolean;
  /**
   * The bare ground's height at (x, z) (the terrain), if the sampler knows it: a floor within 5 cm of it is bare
   * ground, never a flight of steps, so a rise steeper than `NAV_FLIGHT_MAX_DEG` onto it is refused (`canStep`).
   */
  ground?(x: number, z: number): number | null;
}

export interface NavGridOptions {
  /** Cell size in metres (default 1). */
  cell?: number;
  /** Cells per chunk side (default 16). */
  chunkCells?: number;
  /** Chunks whose centre is within this radius of the focus are built (default 80 m). */
  radius?: number;
  /** Highest step between neighbouring cells (default NAV_MAX_STEP, what an Actor climbs: core/traversal.ts). */
  maxStep?: number;
  /** The bare ground's height (overrides the sampler's `ground`): steep bare ground is no flight (`canStep`). */
  ground?: (x: number, z: number) => number | null;
}

/** Steepest flight of steps blended into a ramp (m of rise per m: a temple's 0.25 / 0.3). */
const STAIR_PER_M = 0.85;
/**
 * Steepest rise between neighbouring cells on bare ground (degrees): a slope that carries on looks like a flight of
 * steps to the grid, so a rise past a step is let through as one; on bare terrain (the sampler's `ground`) it is
 * one only up to this. The controller starts to slide at 40 (docs/design/solid-ground.md §3: ways at most 38).
 */
export const NAV_FLIGHT_MAX_DEG = 38;
const BARE_RISE = Math.tan((NAV_FLIGHT_MAX_DEG * Math.PI) / 180);
/** A floor within this of the bare ground's height is bare ground (m). */
const ON_GROUND = 0.05;
const WALK = 1;
const KNOWN = 2;
const BLOCKED_DYN = 4; // marked by agents that got stuck there
const LINK_E = 8; // a wall between this cell and its east neighbour (the sampler's `link`)
const LINK_S = 16; // ... and its south neighbour (+z)
const OFF_SHIFT = 5; // bits 5-7: where in the cell a person fits (CellSample.off)
/** The two links a cell owns: to its east and to its south neighbour. */
const LINK_DIRS = [[1, 0, LINK_E], [0, 1, LINK_S]] as const;
/** Offsets (m) of CellSample.off 0..4 from the cell centre. */
const OFF_DX = [0, 0.3, -0.3, 0, 0];
const OFF_DZ = [0, 0, 0, 0.3, -0.3];

interface Chunk {
  cx: number;
  cz: number;
  h: Float32Array;
  flags: Uint8Array;
  /** Next cell to sample while building (cells² = done). */
  next: number;
  /** Distance² to focus when queued. */
  d2: number;
  /** `builds` counter when it was (last) finished. */
  builtAt: number;
  /** Link-test progress (one step per cell, `linkSteps`); starts once all its cells are sampled. */
  link: number;
  /** Its links have been tested at least once: before that a path may run through a thin wall, so `ready` says no. */
  lit: boolean;
  /** `NavGrid.litSeq` when it was finished, links and all; a refresh that changes a cell gives it a new one. */
  seq: number;
  /** A refresh in progress changed a cell (height, walkability, a link). */
  dirty: boolean;
}

/**
 * Map keys stay small integers (V8 Smis): a key past 2^30 is a heap number, allocated on every
 * lookup in the hottest loops (cell state, the flood). Chunks: |chunk| < 2048 (32 km of 16 m
 * chunks); A* cells: |cell| < 8192 m.
 */
const OFF = 8192;
const SPAN = 16384;
/** Most cells one search keeps out of (`NavGrid.avoid`). */
const MAX_AVOID = 8;
const tmpPt = { x: 0, z: 0 };
const key = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);

export class NavGrid {
  readonly cell: number;
  readonly chunkCells: number;
  readonly chunkSize: number;
  radius: number;
  maxStep: number;
  private chunks = new Map<number, Chunk>();
  private queue: Chunk[] = [];
  /** Chunks sampled and waiting for their link tests (nearest first). */
  private linkQueue: Chunk[] = [];
  private focusX = 0;
  private focusZ = 0;
  private hasFocus = false;
  private readonly sample: CellSample = { h: NaN, walkable: false };
  /** Total cells sampled (stats). */
  sampled = 0;
  /** Bumped whenever cells change (paths cached against an older version may be stale). */
  version = 0;
  /** Counts chunks finished (links and all); each finished chunk keeps its number (`Chunk.seq`). */
  private litSeq = 0;
  /** The bare ground's height (options, else the sampler's), or null: steep bare ground is no flight. */
  ground: ((x: number, z: number) => number | null) | null;

  constructor(
    private readonly sampler: CellSampler,
    opts: NavGridOptions = {},
  ) {
    this.cell = opts.cell ?? 1;
    this.chunkCells = opts.chunkCells ?? 16;
    this.chunkSize = this.cell * this.chunkCells;
    this.radius = opts.radius ?? 80;
    this.maxStep = opts.maxStep ?? NAV_MAX_STEP;
    this.ground = opts.ground ?? (sampler.ground ? (x, z) => sampler.ground!(x, z) : null);
  }

  // ---------------------------------------------------------------- building

  /** Re-centre the grid: queue missing chunks nearest-first, drop far ones. */
  setFocus(x: number, z: number) {
    const moved = !this.hasFocus || Math.hypot(x - this.focusX, z - this.focusZ) > this.chunkSize * 0.5;
    if (!moved) return;
    this.hasFocus = true;
    this.focusX = x;
    this.focusZ = z;
    const cs = this.chunkSize;
    const r = this.radius;
    const evict = r + cs * 2;
    for (const [k, c] of this.chunks) {
      const mx = (c.cx + 0.5) * cs;
      const mz = (c.cz + 0.5) * cs;
      if (Math.hypot(mx - x, mz - z) > evict) {
        this.chunks.delete(k);
        this.version++;
      }
    }
    const c0x = Math.floor((x - r) / cs);
    const c1x = Math.floor((x + r) / cs);
    const c0z = Math.floor((z - r) / cs);
    const c1z = Math.floor((z + r) / cs);
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const mx = (cx + 0.5) * cs;
        const mz = (cz + 0.5) * cs;
        const d2 = (mx - x) ** 2 + (mz - z) ** 2;
        if (d2 > (r + cs * 0.7) ** 2) continue;
        const k = key(cx, cz);
        if (this.chunks.has(k)) continue;
        const n = this.chunkCells * this.chunkCells;
        const c: Chunk = { cx, cz, h: new Float32Array(n).fill(NaN), flags: new Uint8Array(n), next: 0, d2, builtAt: 0, link: 0, lit: false, seq: 0, dirty: false };
        this.chunks.set(k, c);
        this.queue.push(c);
      }
    }
    for (const c of this.queue) c.d2 = ((c.cx + 0.5) * cs - x) ** 2 + ((c.cz + 0.5) * cs - z) ** 2;
    this.queue = this.queue.filter((c) => this.chunks.get(key(c.cx, c.cz)) === c);
    this.queue.sort((a, b) => a.d2 - b.d2);
  }

  /**
   * Re-sample finished chunks older than this many `build()` calls (≈ frames) in the background,
   * so geometry that streams in later (city blocks, props) is picked up. 0 = never.
   */
  refreshAfter = 1800;
  private builds = 0;

  /** Sample up to `maxCells` cells (nearest unfinished chunks first). Returns cells sampled. */
  build(maxCells: number): number {
    let done = 0;
    const n = this.chunkCells * this.chunkCells;
    this.builds++;
    this.takeChanges();
    if (!this.queue.length && this.refreshAfter > 0 && this.builds % 30 === 0) {
      // Idle: refresh the stalest chunk near the focus.
      let stale: Chunk | null = null;
      for (const c of this.chunks.values()) {
        if (this.builds - c.builtAt < this.refreshAfter) continue;
        const d2 = ((c.cx + 0.5) * this.chunkSize - this.focusX) ** 2 + ((c.cz + 0.5) * this.chunkSize - this.focusZ) ** 2;
        if (!stale || d2 < stale.d2) {
          c.d2 = d2;
          stale = c;
        }
      }
      if (stale) {
        // Keep the old cells readable while re-sampling in place (flags stay KNOWN).
        stale.next = 0;
        this.queue.push(stale);
      }
    }
    const linkTotal = this.chunkCells * this.chunkCells + 2 * this.chunkCells;
    while (done < maxCells && (this.queue.length || this.linkQueue.length)) {
      // Link tests of a sampled chunk first: it is usable (`ready`) as soon as they are done.
      if (this.linkQueue.length) {
        const lc = this.linkQueue[0];
        if (this.chunks.get(key(lc.cx, lc.cz)) !== lc) {
          this.linkQueue.shift();
          continue;
        }
        done += this.linkSteps(lc, maxCells - done);
        if (lc.link >= linkTotal) {
          this.linkQueue.shift();
          this.version++;
        }
        continue;
      }
      const c = this.queue[0];
      while (c.next < n && done < maxCells) {
        const i = c.next++;
        const ix = c.cx * this.chunkCells + (i % this.chunkCells);
        const iz = c.cz * this.chunkCells + Math.floor(i / this.chunkCells);
        this.sampler.sample((ix + 0.5) * this.cell, (iz + 0.5) * this.cell, this.sample);
        const f = KNOWN | (this.sample.walkable && Number.isFinite(this.sample.h) ? WALK : 0) | (((this.sample.off ?? 0) & 7) << OFF_SHIFT);
        // A refresh: did anything change (a block streamed in, a stall went up)? Links are compared when tested.
        if (c.seq && ((c.flags[i] & ~(BLOCKED_DYN | LINK_E | LINK_S)) !== f || !(c.h[i] === this.sample.h || (c.h[i] !== c.h[i] && this.sample.h !== this.sample.h)))) c.dirty = true;
        c.h[i] = this.sample.h;
        c.flags[i] = f;
        done++;
      }
      if (c.next >= n) {
        this.queue.shift();
        c.builtAt = this.builds;
        if (this.sampler.link) {
          c.link = 0;
          this.linkQueue.push(c);
        } else {
          if (!c.seq || c.dirty) c.seq = ++this.litSeq;
          c.lit = true;
          c.dirty = false;
        }
        this.version++;
      }
    }
    this.sampled += done;
    return done;
  }

  /**
   * Link testing is the second phase of a chunk's build, on the same budget: once all its cells are
   * sampled, every walkable cell's links to its east and south neighbours are tested, then the links
   * into the chunk from the cells just west and north of it (built earlier). A neighbour not known
   * yet leaves the link open (its own chunk tests it when it finishes). Returns the steps done.
   */
  private linkSteps(c: Chunk, max: number): number {
    const cc = this.chunkCells;
    const total = cc * cc + 2 * cc;
    const x0 = c.cx * cc, z0 = c.cz * cc;
    let done = 0;
    while (c.link < total && done < max) {
      const k = c.link++;
      if (k < cc * cc) this.linkCell(x0 + (k % cc), z0 + Math.floor(k / cc), c);
      else if (k < cc * cc + cc) this.linkCell(x0 - 1, z0 + (k - cc * cc), c);
      else this.linkCell(x0 + (k - cc * cc - cc), z0 - 1, c);
      done++;
    }
    if (c.link >= total) {
      if (!c.seq || c.dirty) c.seq = ++this.litSeq;
      c.lit = true;
      c.dirty = false;
    }
    return done;
  }

  /** Test a cell's links (`building`: the chunk whose build asked; a neighbour's changed link gives that neighbour a new `seq`). */
  private linkCell(ix: number, iz: number, building: Chunk) {
    const sampler = this.sampler;
    const c = this.chunkAt(ix, iz);
    if (!c || !sampler.link) return;
    const i = this.idx(ix, iz);
    const was = c.flags[i] & (LINK_E | LINK_S);
    c.flags[i] &= ~(LINK_E | LINK_S);
    if (this.cellState(ix, iz) === 1) {
      const h = c.h[i];
      const ce = this.cell;
      for (const [dx, dz, bit] of LINK_DIRS) {
        if (this.cellState(ix + dx, iz + dz) !== 1) continue;
        const hn = this.cellHeight(ix + dx, iz + dz);
        // A rise no step takes is a blocked step anyway; the wall test is for the links a walker could use.
        if (Math.abs(hn - h) > this.maxStep + STAIR_PER_M * ce) continue;
        if (!sampler.link((ix + 0.5) * ce, (iz + 0.5) * ce, h, (ix + dx + 0.5) * ce, (iz + dz + 0.5) * ce, hn)) c.flags[i] |= bit;
      }
    }
    if (c.seq && (c.flags[i] & (LINK_E | LINK_S)) !== was) {
      if (c === building) c.dirty = true;
      else c.seq = ++this.litSeq;
    }
  }

  /** Is the link from cell a to its axial neighbour b free of a thin wall? */
  private linkOpen(ax: number, az: number, bx: number, bz: number): boolean {
    if (bx > ax) return !this.linkFlag(ax, az, LINK_E);
    if (bx < ax) return !this.linkFlag(bx, bz, LINK_E);
    if (bz > az) return !this.linkFlag(ax, az, LINK_S);
    return !this.linkFlag(bx, bz, LINK_S);
  }

  private linkFlag(ix: number, iz: number, bit: number): boolean {
    const c = this.chunkAt(ix, iz);
    return !!c && (c.flags[this.idx(ix, iz)] & bit) !== 0;
  }

  /** Sample the chunk under a point again (its cells stay readable meanwhile), as the background refresh does. */
  resample(x: number, z: number) {
    const c = this.chunkAt(this.cellOf(x), this.cellOf(z));
    if (!c || c.next < this.chunkCells * this.chunkCells || this.queue.includes(c)) return;
    c.next = 0;
    this.queue.push(c);
  }

  /**
   * Walls have come up in this rectangle (a city block's colliders, which exist only near the player and so later than
   * the first look at the ground there): its chunks are sampled again, nearest first. Not at once: a ray sees a new
   * collider only after a physics step.
   */
  changed(x0: number, z0: number, x1: number, z1: number) {
    this.changes.push({ x0, z0, x1, z1, due: this.builds + 3 });
  }
  private readonly changes: { x0: number; z0: number; x1: number; z1: number; due: number }[] = [];

  private takeChanges() {
    while (this.changes.length && this.changes[0].due <= this.builds) {
      const { x0, z0, x1, z1 } = this.changes.shift()!;
      const s = this.chunkSize;
      for (const c of this.chunks.values()) {
        // Untouched ones will see the walls anyway.
        if (!c.next || (c.cx + 1) * s < x0 || c.cx * s > x1 || (c.cz + 1) * s < z0 || c.cz * s > z1) continue;
        c.next = 0;
        const l = this.linkQueue.indexOf(c);
        if (l >= 0) this.linkQueue.splice(l, 1);
        if (!this.queue.includes(c)) this.queue.push(c);
        c.d2 = ((c.cx + 0.5) * s - this.focusX) ** 2 + ((c.cz + 0.5) * s - this.focusZ) ** 2;
      }
      this.queue.sort((a, b) => a.d2 - b.d2);
    }
  }

  /** Build everything queued now (tests, loading screens). */
  buildAll(limit = 1e7) {
    let total = 0;
    while ((this.queue.length || this.linkQueue.length) && total < limit) total += this.build(4096);
    return total;
  }

  /** Forget every chunk (the world geometry changed). They are rebuilt around the focus. */
  invalidate() {
    this.chunks.clear();
    this.queue = [];
    this.hasFocus = false;
    this.version++;
  }

  get pending() {
    return this.queue.length + this.linkQueue.length;
  }

  get chunkCount() {
    return this.chunks.size;
  }

  // ---------------------------------------------------------------- cell queries

  cellOf(v: number) {
    return Math.floor(v / this.cell);
  }

  private chunkAt(ix: number, iz: number): Chunk | undefined {
    return this.chunks.get(key(Math.floor(ix / this.chunkCells), Math.floor(iz / this.chunkCells)));
  }

  private idx(ix: number, iz: number) {
    const cc = this.chunkCells;
    return (((iz % cc) + cc) % cc) * cc + (((ix % cc) + cc) % cc);
  }

  /** 1 walkable · 0 blocked · -1 unknown (not built yet / outside the grid). */
  cellState(ix: number, iz: number): -1 | 0 | 1 {
    const c = this.chunkAt(ix, iz);
    if (!c) return -1;
    const f = c.flags[this.idx(ix, iz)];
    if (!(f & KNOWN)) return -1;
    return f & WALK && !(f & BLOCKED_DYN) ? 1 : 0;
  }

  cellHeight(ix: number, iz: number): number {
    const c = this.chunkAt(ix, iz);
    if (!c) return NaN;
    return c.h[this.idx(ix, iz)];
  }

  /** Walkable at a world point (unknown → `unknownAs`). */
  walkable(x: number, z: number, unknownAs = false): boolean {
    const s = this.cellState(this.cellOf(x), this.cellOf(z));
    return s === -1 ? unknownAs : s === 1;
  }

  /** Floor height at a world point, or null if unknown / no floor. */
  heightAt(x: number, z: number): number | null {
    const h = this.cellHeight(this.cellOf(x), this.cellOf(z));
    return Number.isFinite(h) ? h : null;
  }

  /**
   * Floor height at a point blended between the four nearest cell centres, so a flight of steps
   * reads as a ramp through its nosings instead of 1 m terraces. A neighbour that is unwalkable or
   * more than a stair's rise per cell off (a podium edge, a wall top) doesn't count. Null like `heightAt`.
   */
  floorAt(x: number, z: number): number | null {
    const c = this.cell;
    const own = this.cellHeight(this.cellOf(x), this.cellOf(z));
    if (!Number.isFinite(own)) return null;
    const fx = x / c - 0.5;
    const fz = z / c - 0.5;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const lim = STAIR_PER_M * c * Math.SQRT2;
    const h = (i: number, k: number) => {
      const v = this.cellHeight(i, k);
      return this.cellState(i, k) === 1 && Number.isFinite(v) && Math.abs(v - own) <= lim ? v : own;
    };
    const a = h(ix, iz) + (h(ix + 1, iz) - h(ix, iz)) * tx;
    const b = h(ix, iz + 1) + (h(ix + 1, iz + 1) - h(ix, iz + 1)) * tx;
    return a + (b - a) * tz;
  }

  /** Is the area around a point built (so paths there are meaningful)? */
  ready(x: number, z: number): boolean {
    const ix = this.cellOf(x), iz = this.cellOf(z);
    return this.cellState(ix, iz) !== -1 && !!this.chunkAt(ix, iz)?.lit;
  }

  /** The point to walk through in a cell: its centre, or where a person fits when the centre is too tight. */
  cellPoint(ix: number, iz: number, out: { x: number; z: number }) {
    const c = this.chunkAt(ix, iz);
    const o = c ? (c.flags[this.idx(ix, iz)] >> OFF_SHIFT) & 7 : 0;
    out.x = (ix + 0.5) * this.cell + (OFF_DX[o] ?? 0);
    out.z = (iz + 0.5) * this.cell + (OFF_DZ[o] ?? 0);
    return out;
  }

  // ---------------------------------------------------------------- one walker's own walls

  /** Cells (ix, iz pairs) the searches in progress keep out of: one walker's learned walls (`avoid`). */
  private readonly avoidXZ = new Int32Array(2 * MAX_AVOID);
  private avoidN = 0;

  /**
   * Keep the following searches and straight-walk tests out of the cells under these points (x, z pairs,
   * `n` of them: one walker's learned walls, `LearnedWalls`), except the cells of the two ends of the walk
   * (a wall learned on the cell one stands in or walks to would make every search fail). `null` ends it.
   * Nobody else's searches see them: the cells stay as they are for everyone (`block` marks them for all).
   */
  avoid(pts: ArrayLike<number> | null, n = 0, ax = 0, az = 0, bx = 0, bz = 0) {
    this.avoidN = 0;
    if (!pts) return;
    const sx = this.cellOf(ax), sz = this.cellOf(az), gx = this.cellOf(bx), gz = this.cellOf(bz);
    for (let k = 0; k < n && this.avoidN < MAX_AVOID; k++) {
      const ix = this.cellOf(pts[2 * k]), iz = this.cellOf(pts[2 * k + 1]);
      if ((ix === sx && iz === sz) || (ix === gx && iz === gz)) continue;
      this.avoidXZ[2 * this.avoidN] = ix;
      this.avoidXZ[2 * this.avoidN + 1] = iz;
      this.avoidN++;
    }
  }

  private avoided(ix: number, iz: number): boolean {
    const a = this.avoidXZ;
    for (let k = 0; k < this.avoidN; k++) if (a[2 * k] === ix && a[2 * k + 1] === iz) return true;
    return false;
  }

  /** Mark a cell as blocked for everyone (a station's stall or cart while it stands). Cleared on rebuild or by `unblock`. */
  block(x: number, z: number) {
    const ix = this.cellOf(x);
    const iz = this.cellOf(z);
    const c = this.chunkAt(ix, iz);
    if (!c) return;
    c.flags[this.idx(ix, iz)] |= BLOCKED_DYN;
    this.version++;
  }

  /** Undo `block` for a cell (the stall was taken down). */
  unblock(x: number, z: number) {
    const ix = this.cellOf(x);
    const iz = this.cellOf(z);
    const c = this.chunkAt(ix, iz);
    if (!c) return;
    c.flags[this.idx(ix, iz)] &= ~BLOCKED_DYN;
    this.version++;
  }

  /** Can you step from cell a to its neighbour b (both walkable, step small enough)? */
  canStep(ax: number, az: number, bx: number, bz: number): boolean {
    if (this.avoidN && this.avoided(bx, bz)) return false;
    if (this.cellState(bx, bz) !== 1) return false;
    const ha = this.cellHeight(ax, az);
    const hb = this.cellHeight(bx, bz);
    const diag = ax !== bx && az !== bz;
    if (Math.abs(ha - hb) > this.maxStep && (diag || !this.onFlight(ax, az, bx, bz, ha, hb) || this.steepBare(ax, az, bx, bz, ha, hb))) return false;
    if (diag) {
      // Diagonal: don't cut corners of walls.
      if (this.cellState(bx, az) !== 1 || this.cellState(ax, bz) !== 1) return false;
      const h1 = this.cellHeight(bx, az);
      const h2 = this.cellHeight(ax, bz);
      if (Math.abs(ha - h1) > this.maxStep || Math.abs(ha - h2) > this.maxStep) return false;
      // Both ways round the corner must be free of a thin wall.
      return this.linkOpen(ax, az, bx, az) && this.linkOpen(bx, az, bx, bz) && this.linkOpen(ax, az, ax, bz) && this.linkOpen(ax, bz, bx, bz);
    }
    return this.linkOpen(ax, az, bx, bz);
  }

  /** A rise past `NAV_FLIGHT_MAX_DEG` between axial neighbours where either floor is bare ground (not a flight). */
  private steepBare(ax: number, az: number, bx: number, bz: number, ha: number, hb: number): boolean {
    const g = this.ground;
    if (!g || Math.abs(hb - ha) <= BARE_RISE * this.cell) return false;
    const c = this.cell;
    const bare = (ix: number, iz: number, h: number) => {
      const y = g((ix + 0.5) * c, (iz + 0.5) * c);
      return y !== null && Math.abs(h - y) <= ON_GROUND;
    };
    return bare(ax, az, ha) || bare(bx, bz, hb);
  }

  /**
   * A rise too big for one step between neighbours that is part of a flight of steps (a temple's
   * stairs climb ~0.7 m per 1 m cell): the slope carries on past one end, where a ledge has
   * level ground on both sides.
   */
  private onFlight(ax: number, az: number, bx: number, bz: number, ha: number, hb: number): boolean {
    const lim = STAIR_PER_M * this.cell;
    const dh = hb - ha;
    if (Math.abs(dh) > lim) return false;
    const on = (h: number, from: number) => Number.isFinite(h) && (h - from) * Math.sign(dh) >= 0.1 && Math.abs(h - from) <= lim;
    return on(this.cellHeight(2 * bx - ax, 2 * bz - az), hb) || on(ha, this.cellHeight(2 * ax - bx, 2 * az - bz));
  }

  /**
   * Nearest walkable cell centre within `maxR` metres (spiral search), or null. With
   * `reachableOnly`, only cells the last flood labelled as reachable from the player count.
   */
  nearestWalkable(x: number, z: number, maxR = 6, out = { x: 0, z: 0 }, reachableOnly = false): { x: number; z: number } | null {
    const cx = this.cellOf(x);
    const cz = this.cellOf(z);
    const maxC = Math.ceil(maxR / this.cell);
    for (let r = 0; r <= maxC; r++) {
      let best = Infinity;
      let bx = 0;
      let bz = 0;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          if (this.cellState(cx + dx, cz + dz) !== 1) continue;
          if (reachableOnly && this.doneGen && this.stampOf(cx + dx, cz + dz) < this.doneGen) continue;
          const pt = this.cellPoint(cx + dx, cz + dz, tmpPt);
          const px = pt.x;
          const pz = pt.z;
          const d = (px - x) ** 2 + (pz - z) ** 2;
          if (d < best) {
            best = d;
            bx = px;
            bz = pz;
          }
        }
      }
      if (best < Infinity) {
        out.x = bx;
        out.z = bz;
        return out;
      }
    }
    return null;
  }

  /**
   * Straight walk from a to b stays on walkable cells with small steps (supercover DDA).
   * Used to smooth paths and to test short direct moves.
   */
  lineWalkable(ax: number, az: number, bx: number, bz: number): boolean {
    const c = this.cell;
    let ix = Math.floor(ax / c);
    let iz = Math.floor(az / c);
    const ex = Math.floor(bx / c);
    const ez = Math.floor(bz / c);
    if (this.cellState(ix, iz) !== 1) return false;
    const dx = bx - ax;
    const dz = bz - az;
    const sx = dx > 0 ? 1 : -1;
    const sz = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(c / dx) : Infinity;
    const tdz = dz !== 0 ? Math.abs(c / dz) : Infinity;
    let tmx = dx !== 0 ? (sx > 0 ? (ix + 1) * c - ax : ax - ix * c) / Math.abs(dx) : Infinity;
    let tmz = dz !== 0 ? (sz > 0 ? (iz + 1) * c - az : az - iz * c) / Math.abs(dz) : Infinity;
    let guard = 0;
    while ((ix !== ex || iz !== ez) && guard++ < 4096) {
      const px = ix;
      const pz = iz;
      if (Math.abs(tmx - tmz) < 1e-9) {
        // Passing exactly through a corner: both side cells must be free.
        if (!this.canStep(px, pz, px + sx, pz) || !this.canStep(px, pz, px, pz + sz)) return false;
        ix += sx;
        iz += sz;
        tmx += tdx;
        tmz += tdz;
      } else if (tmx < tmz) {
        ix += sx;
        tmx += tdx;
      } else {
        iz += sz;
        tmz += tdz;
      }
      if (!this.canStep(px, pz, ix, iz)) return false;
    }
    return true;
  }

  /**
   * `lineWalkable` for a body: the straight walk also stays clear of walls to either side (the
   * centre line of cell centres can graze a wall's corner, and a person is 0.6 m wide: a path
   * string-pulled along it walked into the corner and ping-ponged there). The offset lines start
   * and end 0.5 m in, so someone already hugging a wall is not refused; a short walk is not
   * checked sideways.
   */
  lineClear(ax: number, az: number, bx: number, bz: number, half = 0.32): boolean {
    if (!this.lineWalkable(ax, az, bx, bz)) return false;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1.6) return true;
    const ux = dx / len;
    const uz = dz / len;
    const x0 = ax + ux * 0.5;
    const z0 = az + uz * 0.5;
    const x1 = bx - ux * 0.5;
    const z1 = bz - uz * 0.5;
    const px = -uz * half;
    const pz = ux * half;
    return this.lineWalkable(x0 + px, z0 + pz, x1 + px, z1 + pz) && this.lineWalkable(x0 - px, z0 - pz, x1 - px, z1 - pz);
  }

  /** Is a disc of `r` metres around a point walkable (for carts, groups)? */
  areaWalkable(x: number, z: number, r: number): boolean {
    const n = Math.ceil(r / this.cell);
    const cx = this.cellOf(x);
    const cz = this.cellOf(z);
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) if (this.cellState(cx + dx, cz + dz) !== 1) return false;
    return true;
  }

  // ---------------------------------------------------------------- reachability

  private stamps = new Map<number, Uint32Array>();
  private floodGen = 0;
  private doneGen = 0;
  private fq: number[] = [];
  private fqHead = 0;
  private floodOn = false;
  private floodCount = 0;
  /** `litSeq` when the running flood started, and when the last finished one did. */
  private floodLit = 0;
  private doneLit = 0;
  /** Cells labelled reachable by the last finished flood (a handful: the origin is a rooftop or a closed room). */
  lastFloodSize = 0;

  /**
   * Label the cells reachable on foot from (x, z) (incremental BFS, `maxCells` per call).
   * Starts a new labelling when none is running. Returns true when a labelling finished.
   */
  flood(x: number, z: number, maxCells: number): boolean {
    if (!this.floodOn) {
      const sx = this.cellOf(x);
      const sz = this.cellOf(z);
      if (this.cellState(sx, sz) !== 1) {
        const n = this.nearestWalkable(x, z, 3);
        if (!n) return false;
        return this.startFlood(this.cellOf(n.x), this.cellOf(n.z), maxCells);
      }
      return this.startFlood(sx, sz, maxCells);
    }
    return this.stepFlood(maxCells);
  }

  private startFlood(sx: number, sz: number, maxCells: number) {
    this.floodGen++;
    this.floodOn = true;
    this.floodLit = this.litSeq;
    this.floodCount = 1;
    this.fq.length = 0;
    this.fqHead = 0;
    this.stamp(sx, sz);
    this.fq.push(sx, sz);
    return this.stepFlood(maxCells);
  }

  private stamp(ix: number, iz: number) {
    const k = key(Math.floor(ix / this.chunkCells), Math.floor(iz / this.chunkCells));
    let s = this.stamps.get(k);
    if (!s) this.stamps.set(k, (s = new Uint32Array(this.chunkCells * this.chunkCells)));
    s[this.idx(ix, iz)] = this.floodGen;
  }

  private stampOf(ix: number, iz: number) {
    const s = this.stamps.get(key(Math.floor(ix / this.chunkCells), Math.floor(iz / this.chunkCells)));
    return s ? s[this.idx(ix, iz)] : 0;
  }

  private stepFlood(maxCells: number): boolean {
    let n = 0;
    const q = this.fq;
    while (this.fqHead < q.length && n < maxCells) {
      const cx = q[this.fqHead++];
      const cz = q[this.fqHead++];
      n++;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dz) || (dx && dz)) continue; // 4-connected is enough for labelling
          const nx = cx + dx;
          const nz = cz + dz;
          if (this.stampOf(nx, nz) === this.floodGen) continue;
          if (!this.canStep(cx, cz, nx, nz)) continue;
          this.stamp(nx, nz);
          this.floodCount++;
          q.push(nx, nz);
        }
      }
    }
    if (this.fqHead >= q.length) {
      this.floodOn = false;
      this.doneGen = this.floodGen;
      this.doneLit = this.floodLit;
      this.lastFloodSize = this.floodCount;
      q.length = 0;
      this.fqHead = 0;
      // Drop stamp arrays of evicted chunks.
      for (const k of this.stamps.keys()) if (!this.chunks.has(k)) this.stamps.delete(k);
      return true;
    }
    return false;
  }

  /** Forget the reachability labels (after a teleport): everything counts as reachable again until the next flood finishes. */
  resetFlood() {
    this.floodOn = false;
    this.doneGen = 0;
    this.lastFloodSize = 0;
    this.fq.length = 0;
    this.fqHead = 0;
  }

  /** A labelling is in progress. */
  get flooding() {
    return this.floodOn;
  }

  /** Reachable on foot from the last flood origin (true when nothing has been labelled yet). */
  reachable(x: number, z: number): boolean {
    if (!this.doneGen) return true;
    return this.stampOf(this.cellOf(x), this.cellOf(z)) >= this.doneGen;
  }

  /**
   * Can the last flood's labels around a point be trusted? Every chunk within `r` m was finished
   * (links and all) before that flood started. A chunk built later reads as unreachable until the
   * next flood, though it may be open ground; so does one the walk to it crosses.
   */
  settled(x: number, z: number, r: number): boolean {
    if (!this.doneGen) return false;
    const cs = this.chunkSize;
    const c0x = Math.floor((x - r) / cs), c1x = Math.floor((x + r) / cs);
    const c0z = Math.floor((z - r) / cs), c1z = Math.floor((z + r) / cs);
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const c = this.chunks.get(key(cx, cz));
        if (!c || !c.lit || c.seq > this.doneLit || c.next < this.chunkCells * this.chunkCells) return false;
      }
    }
    return true;
  }

  /**
   * A number that changes whenever the chunks within `r` m of a point change (built again, refreshed,
   * dropped, the grid forgotten): 0 while any of them is missing. What was decided from the grid
   * there (a street node cut off) is decided again when it changes.
   */
  areaStamp(x: number, z: number, r: number): number {
    const cs = this.chunkSize;
    const c0x = Math.floor((x - r) / cs), c1x = Math.floor((x + r) / cs);
    const c0z = Math.floor((z - r) / cs), c1z = Math.floor((z + r) / cs);
    let m = 0;
    for (let cz = c0z; cz <= c1z; cz++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        const c = this.chunks.get(key(cx, cz));
        if (!c || !c.lit) return 0;
        if (c.seq > m) m = c.seq;
      }
    }
    return m;
  }

  // ---------------------------------------------------------------- A*

  /**
   * A* from a to b over walkable cells; returns smoothed corner points (excluding the start,
   * ending at b's cell centre or b itself when it is walkable), or null when unreachable within
   * `maxExpand` expansions or outside the built grid.
   */
  findPath(ax: number, az: number, bx: number, bz: number, maxExpand = 6000): { x: number; z: number }[] | null {
    const c = this.cell;
    let sx = this.cellOf(ax);
    let sz = this.cellOf(az);
    let gx = this.cellOf(bx);
    let gz = this.cellOf(bz);
    if (this.cellState(sx, sz) !== 1) {
      const n = this.nearestWalkable(ax, az, 2.5);
      if (!n) return null;
      sx = this.cellOf(n.x);
      sz = this.cellOf(n.z);
    }
    let exactEnd = true;
    if (this.cellState(gx, gz) !== 1) {
      const n = this.nearestWalkable(bx, bz, 3);
      if (!n) return null;
      gx = this.cellOf(n.x);
      gz = this.cellOf(n.z);
      exactEnd = false;
    }
    if (sx === gx && sz === gz) return [{ x: exactEnd ? bx : (gx + 0.5) * c, z: exactEnd ? bz : (gz + 0.5) * c }];

    const pk = (x: number, z: number) => (x + OFF) * SPAN + (z + OFF);
    const g = new Map<number, number>();
    const came = new Map<number, number>();
    const heap = new MinHeap();
    const h = (x: number, z: number) => {
      const dx = Math.abs(x - gx);
      const dz = Math.abs(z - gz);
      return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };
    const start = pk(sx, sz);
    const goal = pk(gx, gz);
    g.set(start, 0);
    heap.push(start, h(sx, sz));
    let expanded = 0;
    let found = false;
    while (heap.size) {
      const cur = heap.pop();
      if (cur === goal) {
        found = true;
        break;
      }
      if (++expanded > maxExpand) break;
      const cx = Math.floor(cur / SPAN) - OFF;
      const cz = (cur % SPAN) - OFF;
      const gc = g.get(cur)!;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (!this.canStep(cx, cz, nx, nz)) continue;
          const nk = pk(nx, nz);
          const cost = gc + (dx && dz ? Math.SQRT2 : 1);
          const old = g.get(nk);
          if (old !== undefined && old <= cost) continue;
          g.set(nk, cost);
          came.set(nk, cur);
          heap.push(nk, cost + h(nx, nz));
        }
      }
    }
    if (!found) return null;
    // Rebuild cell list.
    const cells: { x: number; z: number }[] = [];
    let k = goal;
    while (k !== start) {
      const pt = this.cellPoint(Math.floor(k / SPAN) - OFF, (k % SPAN) - OFF, { x: 0, z: 0 });
      cells.push(pt);
      k = came.get(k)!;
    }
    cells.reverse();
    if (exactEnd) cells[cells.length - 1] = { x: bx, z: bz };
    return this.smooth(ax, az, cells);
  }

  /**
   * How far it is to walk to (x, z) from anywhere near: a search outward from there over at most `maxCells` cells.
   * The function returned gives metres from a point, or Infinity when the search did not come by it. The last one is
   * kept for a few calls from the same place (it takes some 10 ms, and the grid may have grown).
   */
  walks(x: number, z: number, maxCells: number): (px: number, pz: number) => number {
    const last = this.lastWalks;
    if (last && last.left-- > 0 && Math.hypot(last.x - x, last.z - z) < 1) return last.walk;
    const walk = this.walksFrom(x, z, maxCells);
    this.lastWalks = { x, z, walk, left: 4 };
    return walk;
  }

  private lastWalks: { x: number; z: number; walk: (px: number, pz: number) => number; left: number } | null = null;

  private walksFrom(x: number, z: number, maxCells: number): (px: number, pz: number) => number {
    const at = this.cellState(this.cellOf(x), this.cellOf(z)) === 1 ? { x, z } : this.nearestWalkable(x, z, 3);
    const g = new Map<number, number>();
    const done = new Set<number>();
    const pk = (cx: number, cz: number) => (cx + OFF) * SPAN + (cz + OFF);
    if (at) {
      const heap = new MinHeap();
      const start = pk(this.cellOf(at.x), this.cellOf(at.z));
      g.set(start, 0);
      heap.push(start, 0);
      while (heap.size && done.size < maxCells) {
        const cur = heap.pop();
        if (done.has(cur)) continue;
        done.add(cur);
        const cx = Math.floor(cur / SPAN) - OFF;
        const cz = (cur % SPAN) - OFF;
        const gc = g.get(cur)!;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            // (walked the other way: from there to here)
            if ((!dx && !dz) || !this.canStep(cx + dx, cz + dz, cx, cz) || this.cellState(cx + dx, cz + dz) !== 1) continue;
            const nk = pk(cx + dx, cz + dz);
            const cost = gc + (dx && dz ? Math.SQRT2 : 1);
            const old = g.get(nk);
            if (old !== undefined && old <= cost) continue;
            g.set(nk, cost);
            heap.push(nk, cost);
          }
        }
      }
    }
    return (px, pz) => (g.get(pk(this.cellOf(px), this.cellOf(pz))) ?? Infinity) * this.cell;
  }

  /** String-pull: drop corners that can be skipped with a straight walkable line. */
  smooth(ax: number, az: number, pts: { x: number; z: number }[]): { x: number; z: number }[] {
    if (pts.length <= 1) return pts;
    const out: { x: number; z: number }[] = [];
    let fromX = ax;
    let fromZ = az;
    let i = 0;
    while (i < pts.length) {
      let j = pts.length - 1;
      // Farthest visible point (check a handful from the end for speed, then step back).
      while (j > i && !this.lineClear(fromX, fromZ, pts[j].x, pts[j].z)) j--;
      out.push(pts[j]);
      fromX = pts[j].x;
      fromZ = pts[j].z;
      i = j + 1;
    }
    return out;
  }

  /** A random walkable cell centre within `r` of a point (tries `tries` times), or null. */
  randomWalkable(rand: () => number, x: number, z: number, r: number, tries = 12, minR = 0): { x: number; z: number } | null {
    for (let i = 0; i < tries; i++) {
      const a = rand() * Math.PI * 2;
      const d = minR + Math.sqrt(rand()) * (r - minR);
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      if (this.walkable(px, pz)) return { x: (this.cellOf(px) + 0.5) * this.cell, z: (this.cellOf(pz) + 0.5) * this.cell };
    }
    return null;
  }
}

/** Binary min-heap of numeric keys by priority. */
class MinHeap {
  private k: number[] = [];
  private p: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, pri: number) {
    const k = this.k;
    const p = this.p;
    let i = k.length;
    k.push(key);
    p.push(pri);
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (p[par] <= pri) break;
      k[i] = k[par];
      p[i] = p[par];
      i = par;
    }
    k[i] = key;
    p[i] = pri;
  }
  pop(): number {
    const k = this.k;
    const p = this.p;
    const top = k[0];
    const lk = k.pop()!;
    const lp = p.pop()!;
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        if (l >= n) break;
        const r = l + 1;
        const c = r < n && p[r] < p[l] ? r : l;
        if (p[c] >= lp) break;
        k[i] = k[c];
        p[i] = p[c];
        i = c;
      }
      k[i] = lk;
      p[i] = lp;
    }
    return top;
  }
}
