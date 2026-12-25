/**
 * What stands on the paved ground between the streets and the walls (forecourts.ts): benches, statues, tubs of laurel, jars and
 * goods along the walls; planes in stone rings where a strip is wide enough to walk round them; a basin, a shrine or a statue
 * in the middle of a square, with stalls about it; a drain at its lowest place. Pure placement; forecourtsDraw.ts draws it.
 *
 * Where a square has a blind wall and room before it somebody works there: a mason, a cooper, carts drawn up, cloth hung out, a
 * vine on a trellis (the trades of commons.ts, on stone).
 *
 * Nothing stands on a way: every piece keeps `OFF_WAY` from the streets, clear of the story's places and of the line from each to
 * its street, off house fronts, and off what street life (life.ts) has put there already.
 */
import { Rng, hash2 } from '../../core/Rng';
import { FIT, plotPoint, type Plot, type Use } from './commons';
import type { CityPlan } from './plan';
import { K, type Pt } from './raster';

export type PieceKind = 'bench' | 'statue' | 'herm' | 'tub' | 'amphorae' | 'goods' | 'handcart' | 'trough' | 'stall' | 'tree' | 'treeSeat' | 'lacus' | 'shrine' | 'column' | 'drain';
export interface Piece {
  kind: PieceKind;
  x: number;
  z: number;
  /** The way its face looks: (sin rot, cos rot). */
  rot: number;
  seed: number;
}
/** The room a piece takes (radius, m). */
export const PIECE_R: Record<PieceKind, number> = {
  bench: 1.1, statue: 0.9, herm: 0.5, tub: 0.6, amphorae: 1.1, goods: 1.3, handcart: 1.5, trough: 1.1, stall: 1.7, tree: 0.9, treeSeat: 1.5, lacus: 1.9, shrine: 2, column: 1.2, drain: 0,
};
/** Nothing stands nearer a street than this (m, from the street's edge). */
export const OFF_WAY = 2;
/** The Forum's own frame has no room for more. [x, z, r] */
const QUIET: readonly [number, number, number] = [26, 0, 105];

/** What may be done on stone against a wall: [use, width, depth]. The same not twice within TRADES_APART m. */
const TRADES: readonly (readonly [Use, number, number])[] = [
  ['carters', 11, 7], ['marmorarius', 9, 7], ['timber', 10, 6.5], ['fullones', 9, 6], ['vinea', 6.5, 6], ['builder', 8, 5], ['dolia', 6.5, 5], ['fuel', 6, 5], ['well', 5, 5], ['vinea', 5, 5],
];
const TRADES_APART = 140;

export interface Front { a: Pt; b: Pt }

/** `clear`: places people stand or quests happen; `busy`: what already stands about; `fronts`: house fronts with doors in them. */
export function planPieces(plan: CityPlan, o: { clear: readonly Pt[]; busy: readonly Pt[]; fronts: readonly Front[] }): { pieces: Piece[]; plots: Plot[] } {
  const g = plan.grid, { nx, cell } = g, F = plan.forecourts, out: Piece[] = [], plots: Plot[] = [];
  if (!F) return { pieces: out, plots };
  const X = (i: number) => g.x0 + ((i % nx) + 0.5) * cell, Z = (i: number) => g.z0 + (Math.floor(i / nx) + 0.5) * cell;
  const N8 = [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1];
  const way = (i: number) => (g.cls[i] === K.ROAD || g.cls[i] === K.STREET || g.cls[i] === K.PIAZZA);
  const wall = (i: number) => g.cls[i] === K.LANDMARK || g.cls[i] === K.FREE || g.cls[i] === K.WALL;
  /** Metres to the nearest cell that is `is`, over the paved cells (up to 16). */
  const field = (is: (i: number) => boolean) => {
    const d = new Uint8Array(g.cls.length); // 1 + cells to it, 0: further
    let q: number[] = [];
    for (const c of F.courts) for (let n = 0; n < c.cells.length; n++) { const i = c.cells[n]; for (let k = 0; k < 8; k++) if (is(i + N8[k])) { d[i] = 1; q.push(i); break; } }
    for (let r = 1; r < 8; r++) {
      const next: number[] = [];
      for (let n = 0; n < q.length; n++) for (let k = 0; k < 8; k++) { const j = q[n] + N8[k]; if (F.paved[j] && !d[j]) { d[j] = r + 1; next.push(j); } }
      q = next;
    }
    return (i: number) => (d[i] ? (d[i] - 1) * cell + cell / 2 : 17);
  };
  const toWall = field(wall), toWay = field(way), toEarth = field((i) => !F.paved[i] && !way(i) && !wall(i));
  // ---- what is taken, in buckets of 8 m
  const hash = new Map<number, number[]>(); // x, z, r, x, z, r …
  const key = (x: number, z: number) => (Math.floor(x / 8) + 4096) * 8192 + Math.floor(z / 8) + 4096;
  const take = (x: number, z: number, r: number) => { const k = key(x, z), l = hash.get(k); if (l) l.push(x, z, r); else hash.set(k, [x, z, r]); };
  const free = (x: number, z: number, r: number) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = hash.get(key(x + a * 8, z + b * 8));
      if (l) for (let q = 0; q < l.length; q += 3) if (Math.hypot(l[q] - x, l[q + 1] - z) < l[q + 2] + r) return false;
    }
    return true;
  };
  /** The cells in an order of their own: by `hash2(i, a, b)`. */
  const shuffled = (cells: readonly number[], a: number, b: number) => {
    const n = cells.length, keys = new Float64Array(n), out = new Array<number>(n);
    for (let k = 0; k < n; k++) keys[k] = hash2(cells[k], a, b) * n + k;
    keys.sort();
    for (let k = 0; k < n; k++) out[k] = cells[keys[k] - Math.floor(keys[k] / n) * n];
    return out;
  };
  for (const p of o.busy) take(p[0], p[1], 2.2);
  for (const p of o.clear) {
    take(p[0], p[1], 3.6);
    // The way from its street to it.
    let best = -1, bd = 26;
    const i0 = g.index(p[0], p[1]), R = 13;
    if (i0 < 0 || way(i0)) continue;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const i = i0 + b * nx + a, d = Math.hypot(a, b) * cell; if (i > 0 && i < g.cls.length && d < bd && way(i)) { bd = d; best = i; } }
    if (best < 0) continue;
    for (let s = 1.5; s < bd; s += 1.5) take(p[0] + ((X(best) - p[0]) * s) / bd, p[1] + ((Z(best) - p[1]) * s) / bd, 1.6);
  }
  for (const f of o.fronts) {
    const L = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]), n = Math.max(1, Math.round(L / 1.5));
    for (let k = 0; k <= n; k++) take(f.a[0] + ((f.b[0] - f.a[0]) * k) / n, f.a[1] + ((f.b[1] - f.a[1]) * k) / n, 1.6);
  }
  /** Level enough to stand on over `r` m. */
  const level = (i: number, r: number, step: number) => {
    const n = Math.max(1, Math.round(r / cell)), h = plan.hy, a = h[i], b = h[i + n], c = h[i - n], d = h[i + n * nx], e = h[i - n * nx];
    return Math.max(a, b, c, d, e) - Math.min(a, b, c, d, e) < step;
  };
  const put = (kind: PieceKind, x: number, z: number, rot: number, gap = 0) => {
    if (kind !== 'drain' && !free(x, z, PIECE_R[kind] + gap)) return false;
    out.push({ kind, x, z, rot, seed: hash2(Math.round(x * 10), Math.round(z * 10), 57) });
    take(x, z, Math.max(PIECE_R[kind], 0.3));
    return true;
  };
  /** Away from the walls round cell i: the way a thing with its back to them looks. */
  const away = (i: number): Pt | null => {
    let a = 0, b = 0;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (wall(i + dz * nx + dx)) { const w = 1 / (dx * dx + dz * dz); a -= dx * w; b -= dz * w; }
    const l = Math.hypot(a, b);
    return l > 0.3 ? [a / l, b / l] : null;
  };

  const boxes = plan.roads.flatMap(({ points: p }) => [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))]);

  for (const c of F.courts) {
    if (Math.hypot(c.x - QUIET[0], c.z - QUIET[1]) < QUIET[2]) continue;
    const rng = new Rng(hash2(Math.round(c.x), Math.round(c.z), 209));
    const cells: number[] = [];
    for (let n = 0; n < c.cells.length; n++) { const i = c.cells[n]; if (F.paved[i] && g.cls[i] !== K.PIAZZA && toWay(i) < 15 && Math.hypot(X(i) - QUIET[0], Z(i) - QUIET[1]) > QUIET[2]) cells.push(i); }
    if (!cells.length) continue;
    // ---- somebody at work before a blind wall
    let trades = 0;
    for (const i of shuffled(cells.filter((i) => toWall(i) <= cell / 2 && toWay(i) >= 4), 7, 17)) {
      if (trades >= Math.ceil(cells.length / 220)) break;
      const n = away(i);
      if (!n) continue;
      const rot = Math.atan2(-n[0], -n[1]), sin = Math.sin(rot), cos = Math.cos(rot);
      const could = TRADES.filter(([use, w, d]) => {
        if (w < FIT[use].w[0] || d < FIT[use].d[0] || plots.some((q) => q.use === use && Math.hypot(q.x - X(i), q.z - Z(i)) < TRADES_APART)) return false;
        const ax = X(i) + n[0] * (d - 0.6), az = Z(i) + n[1] * (d - 0.6);
        let lo = Infinity, hi = -Infinity;
        for (let a = -w / 2; a <= w / 2 + 0.01; a += w / 6) for (let b = 0; b <= d + 0.01; b += d / 5) {
          const x = ax + cos * a + sin * b, z = az - sin * a + cos * b, k = g.index(x, z); // (plotPoint)
          if (k < 0 || !F.paved[k] || g.cls[k] === K.STREET || toWay(k) < 2 || !free(x, z, 0.5)) return false;
          lo = Math.min(lo, plan.hy[k]); hi = Math.max(hi, plan.hy[k]);
        }
        return hi - lo < 1;
      });
      if (!could.length) continue;
      const [use, w, d] = could[Math.floor(rng.range(0, Math.min(3, could.length)))];
      const plot: Plot = { use, x: X(i) + n[0] * (d - 0.6), z: Z(i) + n[1] * (d - 0.6), rot, w, d, seed: rng.int(0, 1e9) };
      plots.push(plot);
      trades++;
      for (const q of plotDiscs(plot)) take(q.x, q.z, q.r);
    }
    // ---- the middle of a wide place
    const room = (i: number) => Math.min(toWall(i) + 1, toWay(i), toEarth(i) + 1.5);
    const mids = cells.filter((i) => room(i) >= 5 && level(i, 3, 0.45)).sort((a, b) => room(b) - room(a) || a - b);
    let centres = 0;
    for (const i of mids) {
      if (centres > cells.length / 220) break;
      const kinds = (c.thin ? ['shrine', 'lacus'] : ['lacus', 'column', 'lacus', 'shrine']) as PieceKind[];
      const kind = kinds[(centres + Math.abs(Math.round(c.x))) % kinds.length], a = Math.floor(rng.range(0, 4)) * (Math.PI / 2) + away4(plan, i, boxes);
      if (put(kind, X(i), Z(i), a, centres ? 14 : 1.4)) centres++;
    }
    // ---- stalls and trees about it, or down the length of a strip
    const order = shuffled(cells, 3, 91);
    let stalls = 0, trees = 0;
    for (const i of order) {
      if (toWay(i) < OFF_WAY + 1 || toWall(i) < 3 || toEarth(i) < 2 || !level(i, 2, 0.5)) continue;
      if (trees < cells.length / 42 && put(rng.chance(0.45) ? 'treeSeat' : 'tree', X(i), Z(i), rng.range(0, 6.28), 3.4)) { trees++; continue; }
      if (!c.thin && stalls < cells.length / 240 && level(i, 2, 0.3) && put('stall', X(i), Z(i), away4(plan, i, boxes) + Math.floor(rng.range(0, 2)) * Math.PI, 1.3)) stalls++;
    }
    // ---- along the walls
    for (const i of order) {
      if (toWall(i) > cell || toWay(i) < OFF_WAY || !level(i, 1, 0.4)) continue;
      const n = away(i);
      if (!n) continue;
      let temple = false;
      for (let k = 0; k < 8 && !temple; k++) temple = g.cls[i + N8[k]] === K.LANDMARK;
      const rot = Math.atan2(n[0], n[1]);
      const kind = rng.weighted([
        ['bench', 1.3], ['tub', temple ? 1.5 : 0.8], ['statue', temple ? 1 : 0], ['herm', temple ? 0.4 : 0.1], ['amphorae', temple ? 0.25 : 0.6], ['goods', temple ? 0.25 : 0.7], ['handcart', 0.25], ['trough', temple ? 0.1 : 0.4],
      ] as const);
      const back = kind === 'handcart' || kind === 'goods' ? 0.15 : -0.25;
      put(kind, X(i) + n[0] * back, Z(i) + n[1] * back, rot, 1.5);
    }
    // ---- the drain, at the lowest place away from the walls
    if (cells.length * cell * cell > 110) {
      let low = -1;
      for (const i of cells) if (toWall(i) >= 3 && toEarth(i) >= 3 && (low < 0 || plan.hy[i] < plan.hy[low])) low = i;
      if (low >= 0 && free(X(low), Z(low), 0.5)) put('drain', X(low), Z(low), away4(plan, low, boxes));
    }
  }
  return { pieces: out, plots };
}

/** The way the nearest street runs, for things set square to it. */
function away4(plan: CityPlan, i: number, boxes: readonly number[]): number {
  const g = plan.grid, x = g.x0 + ((i % g.nx) + 0.5) * g.cell, z = g.z0 + (Math.floor(i / g.nx) + 0.5) * g.cell;
  let bd = Infinity, a = 0;
  const see = (pts: readonly Pt[]) => {
    for (let k = 0; k + 1 < pts.length; k++) {
      const p = pts[k], q = pts[k + 1], dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1)));
      const ex = p[0] + dx * t - x, ez = p[1] + dz * t - z;
      if (ex * ex + ez * ez > bd * bd * 1.000001) continue; // (cannot be nearer)
      const d = Math.hypot(ex, ez);
      if (d < bd) { bd = d; a = Math.atan2(-dz, dx); }
    }
  };
  for (const s of plan.streets) if (Math.hypot(s.points[0][0] - x, s.points[0][1] - z) < 120) see(s.points);
  for (let k = 0; k < plan.roads.length; k++) {
    // (a road whose box is further off than the nearest line so far is no nearer)
    const dx = Math.max(0, boxes[k * 4] - x, x - boxes[k * 4 + 1]), dz = Math.max(0, boxes[k * 4 + 2] - z, z - boxes[k * 4 + 3]);
    if (dx * dx + dz * dz <= bd * bd * 1.000001) see(plan.roads[k].points);
  }
  return a;
}

/** A plot's ground as discs, for those who walk round it. */
export function plotDiscs(p: Plot): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = [], n = Math.max(1, Math.round(p.w / 2.2)), m = Math.max(1, Math.round(p.d / 2.2));
  for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) { const [x, z] = plotPoint(p, ((a + 0.5) / n - 0.5) * p.w, ((b + 0.5) / m) * p.d); out.push({ x, z, r: 1.5 }); }
  return out;
}

/** The fronts of the houses (the side with the doors in it). */
export function houseFronts(lots: readonly { obb: { c: Pt; u: Pt; v: Pt; hu: number; hv: number } }[]): Front[] {
  return lots.map(({ obb: { c, u, v, hu, hv } }) => ({ a: [c[0] - u[0] * hu - v[0] * hv, c[1] - u[1] * hu - v[1] * hv], b: [c[0] + u[0] * hu - v[0] * hv, c[1] + u[1] * hu - v[1] * hv] }));
}
