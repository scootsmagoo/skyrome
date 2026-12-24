/**
 * The open ground between the blocks: what the street cuts leave over (SCRAP) and the slopes nobody built on (STEEP).
 * In a town of three-quarters of a million no such ground lies idle. Every stretch over `MIN_AREA` that opens on a street
 * gets a reason here (pure placement; commonsDraw.ts draws it, trees go to the tree layer):
 *
 * - level ground: plots fitted square to the street, each let to somebody (`USES`): never the same use twice within
 *   `APART` m while there is another that fits;
 * - slopes: scrub, rock and a dry-stone terrace where the ground allows one;
 * - trodden ways from the streets to every plot and across; what lies off them is weeds (`worn`, read by roads.ts
 *   `townGround`: the terrain draws it, nothing is laid on it).
 *
 * Kept out: the ground of the story's places and of what the landmarks stand (`plan.kept`) or pave (landmarkPaving.ts)
 * outside their walls, and the
 * Forum's view (`QUIET`: only the ground there changes).
 */
import { Rng, hash2 } from '../../core/Rng';
import { fbm2 } from '../../arch/vegetation/geom';
import { landmarkPaved } from './landmarkPaving';
import type { CityPlan } from './plan';
import { components, K, type Pt } from './raster';
import type { TreeSpot } from './vegetation';

export const USES = [
  'hortus', 'timber', 'fullones', 'marmorarius', 'pen', 'vinea', 'builder', 'carters', 'pomarium', 'ruin', 'dolia', 'well', 'fuel',
] as const;
export type Use = (typeof USES)[number];

export interface Plot {
  use: Use;
  /** The middle of its front (the side to the street), game m; it runs `d` m in along +z of a frame turned by `rot`, `w` m wide. */
  x: number;
  z: number;
  rot: number;
  w: number;
  d: number;
  seed: number;
}
/** A rock on a slope. */
export interface Rock {
  x: number;
  z: number;
  rot: number;
  size: number;
}
/** A dry-stone wall along the slope (the way `line` runs, the fall is on its right), with what grows on the step behind it. */
export interface Terrace {
  line: Pt[];
  crop: 'vines' | 'greens' | 'none';
  seed: number;
}
export interface Commons {
  /** One stretch of open ground: its middle, area (m²), the part of it too steep to build on, and what is on it. */
  grounds: { x: number; z: number; area: number; steep: number; plots: number; slope: number }[];
  plots: Plot[];
  rocks: Rock[];
  terraces: Terrace[];
  trees: TreeSpot[];
  /** How trodden an open cell is (0..1), by cell index; other cells are not in it. */
  worn: Map<number, number>;
  /** Cells under a plot (and its rim). */
  taken: Uint8Array;
}

/** m² of open ground that wants a reason. */
export const MIN_AREA = 150;
/** The same use is not repeated within this many metres (if another fits). */
const APART = 170;
/** Round the Forum, where the frame has no room: weeds and paths only. [x, z, r] */
const QUIET: readonly [number, number, number][] = [[26, 0, 125]];
/** Steeper than this is a slope, not a plot. */
const LEVEL = 0.23, STEEP = 0.27;
/** The flanks of the two hills of kings and gods: nobody plants there. [x, z, r] */
const WILD: readonly [number, number, number][] = [[95, 130, 190], [-125, 40, 130]];

/** What a use needs: least and most width and depth (m), and how likely it is in a poor / a rich quarter's ground. */
const FIT: Record<Use, { w: [number, number]; d: [number, number]; poor: number; rich: number }> = {
  hortus: { w: [5, 15], d: [4, 12], poor: 1.5, rich: 1.2 },
  timber: { w: [7, 14], d: [5, 10], poor: 1, rich: 0.5 },
  fullones: { w: [6, 13], d: [4, 9], poor: 1.1, rich: 0.5 },
  marmorarius: { w: [6, 13], d: [5, 10], poor: 0.7, rich: 1 },
  pen: { w: [5, 11], d: [4, 9], poor: 1.1, rich: 0.3 },
  vinea: { w: [4, 9], d: [4, 9], poor: 0.8, rich: 1.4 },
  builder: { w: [5, 13], d: [4, 9], poor: 1, rich: 0.8 },
  carters: { w: [8, 15], d: [6, 10], poor: 0.9, rich: 0.5 },
  pomarium: { w: [5, 15], d: [5, 13], poor: 0.8, rich: 1.4 },
  ruin: { w: [6, 11], d: [5, 9], poor: 0.8, rich: 0.4 },
  dolia: { w: [4, 10], d: [4, 8], poor: 0.8, rich: 0.6 },
  well: { w: [4, 8], d: [4, 8], poor: 0.8, rich: 0.9 },
  fuel: { w: [4, 8], d: [4, 7], poor: 1.2, rich: 0.7 },
};

const WAY = new Set<number>([K.ROAD, K.STREET, K.PIAZZA]);

/** The point (a, b) of a plot's frame in the world. */
export function plotPoint(p: Pick<Plot, 'x' | 'z' | 'rot'>, a: number, b: number): Pt {
  const s = Math.sin(p.rot), c = Math.cos(p.rot);
  return [p.x + c * a + s * b, p.z - s * a + c * b];
}

export function planCommons(plan: CityPlan): Commons {
  const g = plan.grid, { nx, cell } = g, A = cell * cell;
  const out: Commons = { grounds: [], plots: [], rocks: [], terraces: [], trees: [], worn: new Map(), taken: new Uint8Array(g.cls.length) };
  const kept = plan.kept;
  const X = (i: number) => g.x0 + ((i % nx) + 0.5) * cell, Z = (i: number) => g.z0 + (Math.floor(i / nx) + 0.5) * cell;
  const open = (i: number) => (g.cls[i] === K.SCRAP || g.cls[i] === K.STEEP) && !kept?.has(i) && !landmarkPaved(X(i), Z(i));
  const N4 = [1, -1, nx, -nx], N8 = [...N4, nx + 1, nx - 1, -nx + 1, -nx - 1];
  // (Open ground can reach the plan's edge, on phones it does: no height beyond it, and a grade that is no number never lets `bfs` end.)
  const hy = (i: number, of: number) => plan.hy[i] ?? plan.hy[of];
  const grade = (i: number) => Math.hypot(hy(i + 1, i) - hy(i - 1, i), hy(i + nx, i) - hy(i - nx, i)) / (2 * cell);
  const { labels, comps } = components(g, open);

  comps.forEach((cells) => {
    const area = cells.length * A;
    if (area < MIN_AREA) return;
    const label = labels[cells[0]];
    const mine = (i: number) => labels[i] === label;
    const doors = Array.from(cells).filter((i) => N4.some((k) => WAY.has(g.cls[i + k])));
    if (doors.length * cell < 4) return;
    let mx = 0, mz = 0, st = 0;
    for (const i of cells) { mx += X(i); mz += Z(i); if (g.cls[i] === K.STEEP || grade(i) > STEEP) st++; }
    mx /= cells.length; mz /= cells.length;
    if (!plan.inDetail(mx, mz)) return;
    const rng = new Rng(hash2(Math.round(mx), Math.round(mz), 113));
    const quiet = QUIET.some(([x, z, r]) => Math.hypot(mx - x, mz - z) < r);
    const ground = { x: mx, z: mz, area, steep: st / cells.length, plots: 0, slope: 0 };
    out.grounds.push(ground);

    const plots = quiet ? [] : layPlots(plan, cells, mine, doors, grade, rng, out);
    ground.plots = plots.length;

    // ---- where people walk: from the nearest street to every plot, and across between the streets
    const from = new Int32Array(cells.length).fill(-1), at = new Map<number, number>();
    cells.forEach((i, k) => at.set(i, k));
    const dist = new Float32Array(cells.length).fill(Infinity);
    const bfs = (starts: number[], done?: (i: number) => boolean) => {
      dist.fill(Infinity); from.fill(-1);
      let q = starts.slice();
      for (const i of q) dist[at.get(i)!] = 0;
      while (q.length) {
        const next: number[] = [];
        for (const i of q) {
          if (done?.(i)) return i;
          for (const k of N8) {
            const j = i + k, n = at.get(j);
            if (n === undefined || out.taken[j] || grade(j) > 0.45) continue;
            const c = dist[at.get(i)!] + (Math.abs(k) === 1 || Math.abs(k) === nx ? 1 : 1.42) + grade(j) * 3;
            if (!(c < dist[n] - 1e-3)) continue;
            dist[n] = c; from[n] = i; next.push(j);
          }
        }
        q = next;
      }
      return -1;
    };
    const trod = new Set<number>();
    const back = (i: number) => { for (let n = 0; i >= 0 && n < 400; n++) { trod.add(i); i = from[at.get(i)!]; } };
    bfs(doors);
    for (const p of plots) {
      let best = -1;
      for (const b of [-1, -2, -3]) { const [x, z] = plotPoint(p, 0, b); const i = g.index(x, z); if (i >= 0 && at.has(i) && !out.taken[i] && dist[at.get(i)!] < Infinity) { best = i; break; } }
      if (best >= 0) back(best);
    }
    // Across: from one door to the furthest one that can be walked to.
    {
      const a = doors[rng.int(0, doors.length - 1)];
      bfs([a]);
      let far = a;
      for (const i of doors) if (dist[at.get(i)!] < Infinity && dist[at.get(i)!] > dist[at.get(far)!]) far = i;
      if (dist[at.get(far)!] > 6) back(far);
    }
    // Wear falls off from the ways; the plots and the first step off a street are worn too.
    for (const i of cells) {
      let w = out.taken[i] === 1 ? 0.93 : trod.has(i) ? 1 : 0;
      if (!w && N8.some((k) => trod.has(i + k))) w = 0.9;
      if (!w && N4.some((k) => WAY.has(g.cls[i + k]))) w = 0.92;
      if (!w && N8.some((k) => out.taken[i + k] === 1)) w = 0.84;
      out.worn.set(i, w || 0.7 + 0.12 * fbm2(X(i) * 0.09, Z(i) * 0.09, 5));
    }
    if (!quiet) dressSlope(plan, cells, grade, trod, rng, out, ground);
  });
  // The story's squares and the landmarks' own ground: nothing is put there, but it is not swept earth from wall to wall
  // either. Trodden in patches and along the streets, weeds in the rest and along the foot of what stands on it.
  if (kept) for (const i of kept) {
    if (g.cls[i] !== K.SCRAP && g.cls[i] !== K.STEEP) continue;
    const way = N4.some((k) => WAY.has(g.cls[i + k])), foot = N8.some((k) => g.cls[i + k] === K.FREE || g.cls[i + k] === K.LANDMARK);
    out.worn.set(i, way ? 0.94 : 0.78 + 0.22 * Math.min(1, Math.max(0, (fbm2(X(i) * 0.11, Z(i) * 0.11, 8) - 0.34) / 0.26)) - (foot ? 0.1 : 0));
  }
  return out;
}

/** Plots square to the street, the biggest that fit first, a way of `GAP` m left round each. */
function layPlots(plan: CityPlan, cells: Int32Array, mine: (i: number) => boolean, doors: number[], grade: (i: number) => number, rng: Rng, out: Commons): Plot[] {
  const g = plan.grid, { cell, nx } = g;
  const X = (i: number) => g.x0 + ((i % nx) + 0.5) * cell, Z = (i: number) => g.z0 + (Math.floor(i / nx) + 0.5) * cell;
  // The way the streets run past it, folded to a quarter turn.
  const votes = new Float32Array(18);
  for (const i of doors) for (const k of [1, -1, nx, -nx]) {
    const c = g.cls[i + k], o = g.owner[i + k];
    const line = c === K.STREET ? plan.streets.find((s) => s.index === o)?.points : c === K.ROAD ? plan.roads[o - 1_000_000]?.points : null;
    if (!line) continue;
    let bd = Infinity, a = 0;
    for (let q = 0; q + 1 < line.length; q++) {
      const mx = (line[q][0] + line[q + 1][0]) / 2 - X(i), mz = (line[q][1] + line[q + 1][1]) / 2 - Z(i), d = mx * mx + mz * mz;
      if (d < bd) { bd = d; a = Math.atan2(line[q + 1][1] - line[q][1], line[q + 1][0] - line[q][0]); }
    }
    votes[Math.floor((((a / (Math.PI / 2)) % 1) + 1) % 1 * 18) % 18]++;
  }
  const turn = ((votes.indexOf(Math.max(...votes)) + 0.5) / 18) * (Math.PI / 2);
  const cu: Pt = [Math.cos(turn), Math.sin(turn)], cv: Pt = [-cu[1], cu[0]];
  // The ground in that frame, by the metre.
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const i of cells) {
    const u = X(i) * cu[0] + Z(i) * cu[1], v = X(i) * cv[0] + Z(i) * cv[1];
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const U = Math.ceil(u1 - u0) + 3, W = Math.ceil(v1 - v0) + 3;
  u0 -= 1; v0 -= 1;
  const world = (u: number, v: number): Pt => [cu[0] * (u0 + u) + cv[0] * (v0 + v), cu[1] * (u0 + u) + cv[1] * (v0 + v)];
  const free = new Uint8Array(U * W);
  const good = (x: number, z: number) => { const i = g.index(x, z); return i >= 0 && mine(i) && grade(i) < LEVEL; };
  const RIM = 1.3;
  for (let v = 0; v < W; v++) for (let u = 0; u < U; u++) {
    const [x, z] = world(u + 0.5, v + 0.5);
    if (good(x, z) && good(x + RIM, z) && good(x - RIM, z) && good(x, z + RIM) && good(x, z - RIM)) free[v * U + u] = 1;
  }
  const plots: Plot[] = [];
  const most = Math.min(14, Math.max(1, Math.round((cells.length * cell * cell) / 170)));
  const run = new Int16Array(U);
  for (let n = 0; n < most; n++) {
    // (each plot has its own notion of big, so they do not come out alike)
    const capW = rng.range(8, 15.9), capD = rng.range(7, 13);
    let best: { u: number; v: number; w: number; d: number; s: number } | null = null;
    run.fill(0);
    for (let v = 0; v < W; v++) for (let u = 0; u < U; u++) {
      run[u] = free[v * U + u] ? run[u] + 1 : 0;
      let d = Math.min(run[u], Math.floor(Math.max(capW, capD)));
      for (let w = 1; w <= capW && u - w + 1 >= 0; w++) {
        d = Math.min(d, run[u - w + 1]);
        if (d < 4) break;
        const dd = Math.min(d, w > capD ? Math.floor(capD) : 99);
        if (w >= 4 && w * dd > (best?.s ?? 17)) best = { u: u - w + 1, v: v - dd + 1, w, d: dd, s: w * dd };
      }
    }
    if (!best) break;
    const { u, v, w, d } = best;
    for (let b = Math.max(0, v - 2); b < Math.min(W, v + d + 2); b++) for (let a = Math.max(0, u - 2); a < Math.min(U, u + w + 2); a++) free[b * U + a] = 0;
    // Its front is the side nearest a street.
    const near = (p: Pt) => Math.min(...doors.map((i) => Math.hypot(X(i) - p[0], Z(i) - p[1])));
    const sides = [
      { m: world(u + w / 2, v), n: cv, w, d }, { m: world(u + w / 2, v + d), n: [-cv[0], -cv[1]] as Pt, w, d },
      { m: world(u, v + d / 2), n: cu, w: d, d: w }, { m: world(u + w, v + d / 2), n: [-cu[0], -cu[1]] as Pt, w: d, d: w },
    ].map((s) => ({ ...s, far: near(s.m) }));
    const fit = (s: { w: number; d: number }) => USES.filter((k) => s.w >= FIT[k].w[0] && s.d >= FIT[k].d[0]);
    const side = sides.filter((s) => fit(s).length).sort((a, b) => a.far - b.far)[0];
    if (!side) continue;
    const [cx, cz] = world(u + w / 2, v + d / 2);
    const rich = wealthAt(plan, cx, cz);
    const away = (k: Use) => out.plots.reduce((m, p) => (p.use === k ? Math.min(m, Math.hypot(p.x - cx, p.z - cz)) : m), Infinity);
    const could = fit(side).map((k) => ({ k, far: away(k), p: FIT[k].poor + (FIT[k].rich - FIT[k].poor) * rich }));
    const fresh = could.filter((c) => c.far > APART);
    const use = fresh.length ? rng.weighted(fresh.map((c) => [c.k, c.p / (1 + 3 * out.plots.filter((p) => p.use === c.k).length)] as const)) : could.sort((a, b) => b.far - a.far)[0].k;
    const F = FIT[use], pw = Math.min(side.w, F.w[1]), pd = Math.min(side.d, F.d[1]);
    const plot: Plot = { use, x: side.m[0], z: side.m[1], rot: Math.atan2(side.n[0], side.n[1]), w: pw, d: pd, seed: rng.int(0, 1e9) };
    out.plots.push(plot);
    plots.push(plot);
    for (let a = -pw / 2; a <= pw / 2 + 0.01; a += 0.9) for (let b = 0; b <= pd + 0.01; b += 0.9) { const [x, z] = plotPoint(plot, a, b), i = g.index(x, z); if (i >= 0) out.taken[i] = 1; }
  }
  return plots;
}

function wealthAt(plan: CityPlan, x: number, z: number) {
  let best = 0.4, bd = Infinity;
  for (const b of plan.blocks) { const d = Math.hypot(b.centroid[0] - x, b.centroid[1] - z); if (d < bd) { bd = d; best = b.wealth; } }
  return Math.min(1, Math.max(0, best));
}

/** Rock and scrub, or terraces with vines and greens, on what is too steep for a plot; the odd bush in the weeds. */
function dressSlope(plan: CityPlan, cells: Int32Array, grade: (i: number) => number, trod: Set<number>, rng: Rng, out: Commons, ground: Commons['grounds'][number]) {
  const g = plan.grid, { cell, nx } = g;
  const free = (x: number, z: number, r: number) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => { const i = g.index(x + a, z + b); return i >= 0 && out.worn.has(i) && !out.taken[i] && !trod.has(i); });
  const last: Pt[] = [];
  const clear = (x: number, z: number, r: number) => last.every((p) => Math.hypot(p[0] - x, p[1] - z) > r);
  const fall = (x: number, z: number): Pt | null => {
    const i = g.index(x, z);
    if (i < 0) return null;
    const gx = plan.hy[i + 1] - plan.hy[i - 1], gz = plan.hy[i + nx] - plan.hy[i - nx], l = Math.hypot(gx, gz);
    return l / (2 * cell) > STEEP * 0.8 && l / (2 * cell) < 0.62 ? [-gx / l, -gz / l] : null;
  };
  const wild = WILD.some(([x, z, r]) => Math.hypot(ground.x - x, ground.z - z) < r) || rng.chance(0.3);
  const spot = (i: number): Pt => [g.x0 + ((i % nx) + rng.next()) * cell, g.z0 + (Math.floor(i / nx) + rng.next()) * cell];
  if (!wild) for (const i of cells) {
    if (grade(i) < STEEP || !rng.chance(0.3)) continue;
    const [x, z] = spot(i);
    // (one corner of the slope is left to itself, and an old wall here and there has nothing on it any more)
    if (fbm2(x * 0.045, z * 0.045, 33) < 0.4) continue;
    // Along the slope both ways from here, a step at a time.
    const line: Pt[] = [];
    for (const s of [-1, 1]) {
      let p: Pt = [x, z];
      const half: Pt[] = [];
      for (let k = 0; k < 6; k++) {
        const n = fall(p[0], p[1]);
        if (!n || !free(p[0], p[1], 1.1) || !clear(p[0], p[1], 3)) break;
        half.push(p);
        // (the fall on the right of the way it runs)
        p = [p[0] + n[1] * 1.3 * s, p[1] - n[0] * 1.3 * s];
      }
      if (s < 0) line.push(...half.reverse()); else line.push(...half.slice(1));
    }
    if (line.length < 4) continue;
    last.push(...line);
    ground.slope += 2;
    const patch = fbm2(x * 0.03 + 7, z * 0.03, 34);
    out.terraces.push({ line, crop: rng.chance(0.15) ? 'none' : patch > 0.5 ? 'vines' : 'greens', seed: rng.int(0, 1e9) });
  }
  for (const i of cells) {
    const s = grade(i), [x, z] = spot(i);
    const lot = rng.next(), clump = fbm2(x * 0.06, z * 0.06, 21);
    if (s > STEEP) {
      if (lot < 0.08 + 0.14 * clump && free(x, z, 1) && clear(x, z, 2.6)) {
        out.rocks.push({ x, z, rot: rng.range(0, 6.28), size: rng.range(0.5, 1) * (1 + s) });
        last.push([x, z]); ground.slope++;
      } else if (lot > 0.86 - 0.16 * clump && free(x, z, 0.8) && clear(x, z, 2)) {
        out.trees.push({ species: rng.weighted([['oleander', 1], ['laurel', 1.4], ['fig', 0.7], ['olive', 0.5]] as const), x, z, scale: rng.range(0.3, 0.55) });
        last.push([x, z]); ground.slope++;
      }
    } else if (lot > 0.955 && clump > 0.4 && free(x, z, 1.2) && clear(x, z, 5)) {
      out.trees.push({ species: rng.pick(['laurel', 'fig', 'oleander'] as const), x, z, scale: rng.range(0.28, 0.5) });
      last.push([x, z]);
    }
  }
}
