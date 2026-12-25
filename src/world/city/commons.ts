/**
 * The open ground between the blocks: what the street cuts leave over (SCRAP) and the slopes nobody built on (STEEP).
 * In a town of three-quarters of a million no such ground lies idle. Every stretch over `MIN_AREA` that opens on a street
 * gets a reason here (pure placement; commonsDraw.ts draws it, trees go to the tree layer):
 *
 * - level ground: plots fitted square to the street, each let to somebody (`USES`): never the same use twice within
 *   `APART` m while there is another that fits;
 * - along the street a wall or a fence closes it off, with a way in at every path (`Fence`);
 * - slopes: scrub, rock and dry-stone terraces where the ground allows them, a wall at the foot of a bank;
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
import { PAVE_MAX_GRADE, forecourtSite, planForecourts } from './forecourts';
import { borderLines, components, gradeOf, K, type Pt } from './raster';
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
  /** It holds the foot of a bank back from a street. */
  foot?: true;
}
/** What closes a yard off from the street: a fence or a low wall along its open side, with a way in at every path. */
export interface Fence {
  line: Pt[];
  kind: 'wattle' | 'bars' | 'stone';
  seed: number;
}
export interface Commons {
  /** One stretch of open ground: its middle, area (m²), the part of it too steep to build on, and what is on it. */
  grounds: { x: number; z: number; area: number; steep: number; plots: number; slope: number }[];
  plots: Plot[];
  rocks: Rock[];
  terraces: Terrace[];
  fences: Fence[];
  trees: TreeSpot[];
  /** How trodden an open cell is (0..1), by cell index; other cells are not in it. */
  worn: Map<number, number>;
  /** Cells under a plot (and its rim). */
  taken: Uint8Array;
  /** Level cells of the yards whose plots leave more than half of them lying about. */
  thin: Set<number>;
}

/** m² of open ground that wants a reason. */
export const MIN_AREA = 80;
/** The same use is not repeated within this many metres (if another fits). */
const APART = 170;
/** Round the Forum, where the frame has no room: weeds and paths only. [x, z, r] */
const QUIET: readonly [number, number, number][] = [[26, 0, 125]];
/** Steeper than this is a slope, not a plot. */
const LEVEL = 0.23, STEEP = 0.27;
/** The flanks of the two hills of kings and gods: nobody plants there. [x, z, r] */
const WILD: readonly [number, number, number][] = [[95, 130, 190], [-125, 40, 130]];

/** What a use needs: least and most width and depth (m), and how likely it is in a poor / a rich quarter's ground. */
export const FIT: Record<Use, { w: [number, number]; d: [number, number]; poor: number; rich: number }> = {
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

/** The part of a yard's level ground its plots must cover; under this it is paved instead. */
const FILLED = 0.28;

const WAY = new Uint8Array(256); // by class
for (const c of [K.ROAD, K.STREET, K.PIAZZA]) WAY[c] = 1;

/** The point (a, b) of a plot's frame in the world. */
export function plotPoint(p: Pick<Plot, 'x' | 'z' | 'rot'>, a: number, b: number): Pt {
  const s = Math.sin(p.rot), c = Math.cos(p.rot);
  return [p.x + c * a + s * b, p.z - s * a + c * b];
}

/**
 * All the open ground of the plan: what is paved between the streets and the walls (forecourts.ts), and what the rest is used
 * for. A yard that its plots do not fill is no yard: it is paved too. `clear`: where the story puts people and things (game m).
 */
export function planOpenGround(plan: CityPlan, clear: readonly Pt[] = []): Commons {
  const site = forecourtSite(plan), thin = new Set<number>(), opts = { grade: site.grade, room: site.room, loose: site.loose, open: new Uint8Array(plan.grid.cls.length) };
  plan.forecourts = planForecourts(plan, thin, site);
  for (let n = 0; n < 3; n++) {
    const had = thin.size;
    planCommons(plan, clear, { ...opts, thinOnly: true }).thin.forEach((i) => thin.add(i));
    if (thin.size === had) break;
    plan.forecourts = planForecourts(plan, thin, site);
  }
  return (plan.commons = planCommons(plan, clear, opts));
}

/** `thinOnly`: no further than which yards their plots do not fill (`thin`); the rest of the plan stays empty. The others: what
 * planOpenGround works out once for all its passes (`open`: by cell, 0 not asked, 1 not open ground whatever is paved, 2 open). */
export function planCommons(plan: CityPlan, clear: readonly Pt[] = [], o: { grade?: (i: number) => number; thinOnly?: boolean; room?: [Int32Array<ArrayBuffer>, Int32Array<ArrayBuffer>]; loose?: number[]; open?: Uint8Array } = {}): Commons {
  const g = plan.grid, { nx, cell } = g, A = cell * cell;
  const out: Commons = { grounds: [], plots: [], rocks: [], terraces: [], fences: [], trees: [], worn: new Map(), taken: new Uint8Array(g.cls.length), thin: new Set() };
  const kept = plan.kept;
  const X = (i: number) => g.x0 + ((i % nx) + 0.5) * cell, Z = (i: number) => g.z0 + (Math.floor(i / nx) + 0.5) * cell;
  const grade = o.grade ?? gradeOf(plan), paved = plan.forecourts?.paved;
  // (A monument's margin too steep to pave is a slope like the others.)
  const known = o.open ?? new Uint8Array(g.cls.length);
  const open = (i: number) => (known[i] || (known[i] = asks(i) ? 2 : 1)) === 2 && !paved?.[i];
  const asks = (i: number) => (g.cls[i] === K.SCRAP || g.cls[i] === K.STEEP || (g.cls[i] === K.MARGIN && !!plan.forecourts && grade(i) > PAVE_MAX_GRADE)) && (!kept?.has(i) || (!!plan.forecourts && grade(i) > PAVE_MAX_GRADE)) && !landmarkPaved(X(i), Z(i));
  const N4 = [1, -1, nx, -nx], N8 = [...N4, nx + 1, nx - 1, -nx + 1, -nx - 1];
  const way4 = (i: number) => { for (let q = 0; q < 4; q++) if (WAY[g.cls[i + N4[q]]]) return true; return false; };
  const paved8 = (i: number) => { if (paved) for (let q = 0; q < 8; q++) if (paved[i + N8[q]]) return true; return false; };
  const place = o.thinOnly ? null! : (o.room?.[1] ?? new Int32Array(g.cls.length));
  const { labels, comps } = components(g, open, o.room?.[0], o.room?.[1], o.loose);

  /** The street or road cell nearest a place of the story, within 26 m (the same for every stretch round it). */
  const streetBy: { d: number; s: Pt | null }[] = [];
  const nearStreet = (px: number, pz: number) => {
    let d = 26, s: Pt | null = null;
    for (let z = pz - 26; z <= pz + 26; z += cell) for (let x = px - 26; x <= px + 26; x += cell) {
      const i = g.index(x, z), l = Math.hypot(x - px, z - pz);
      if (i >= 0 && l < d && (g.cls[i] === K.ROAD || g.cls[i] === K.STREET)) { d = l; s = [x, z]; }
    }
    return { d, s };
  };
  const any8 = (i: number, s: ReadonlySet<number>) => { for (let q = 0; q < 8; q++) if (s.has(i + N8[q])) return true; return false; };

  comps.forEach((cells) => {
    const area = cells.length * A;
    // (a small bank is still a bank: rock, scrub and a wall at its foot)
    if (area < MIN_AREA && (area < 24 || count(cells, (i) => grade(i) > STEEP) < cells.length * 0.7)) { for (const i of cells) if (grade(i) < LEVEL) out.thin.add(i); return; }
    const label = labels[cells[0]];
    const mine = (i: number) => labels[i] === label;
    const doors: number[] = [];
    for (let c = 0; c < cells.length; c++) {
      const i = cells[c];
      for (let q = 0; q < 4; q++) if (WAY[g.cls[i + N4[q]]] || paved?.[i + N4[q]]) { doors.push(i); break; }
    }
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
    const level = count(cells, (i) => grade(i) < LEVEL);
    if (plots.reduce((a, p) => a + p.w * p.d, 0) < level * A * FILLED) for (const i of cells) if (grade(i) < LEVEL) out.thin.add(i);
    if (o.thinOnly) return;

    // ---- where people walk: from the nearest street to every plot, and across between the streets
    const from = new Int32Array(cells.length).fill(-1);
    for (let k = 0; k < cells.length; k++) place[cells[k]] = k;
    const at = (i: number) => (labels[i] === label ? place[i] : -1); // a cell's number in the stretch, −1: not of it
    const dist = new Float32Array(cells.length).fill(Infinity);
    const bfs = (starts: number[], done?: (i: number) => boolean) => {
      dist.fill(Infinity); from.fill(-1);
      let q = starts.slice();
      for (const i of q) dist[at(i)] = 0;
      while (q.length) {
        const next: number[] = [];
        for (const i of q) {
          if (done?.(i)) return i;
          for (const k of N8) {
            const j = i + k, n = at(j);
            if (n < 0 || out.taken[j] || grade(j) > 0.45) continue;
            const c = dist[at(i)] + (Math.abs(k) === 1 || Math.abs(k) === nx ? 1 : 1.42) + grade(j) * 3;
            if (!(c < dist[n] - 1e-3)) continue;
            dist[n] = c; from[n] = i; next.push(j);
          }
        }
        q = next;
      }
      return -1;
    };
    const trod = new Set<number>();
    const back = (i: number) => { for (let n = 0; i >= 0 && n < 400; n++) { trod.add(i); i = from[at(i)]; } };
    bfs(doors);
    for (const p of plots) {
      let best = -1;
      for (const b of [-1, -2, -3]) { const [x, z] = plotPoint(p, 0, b); const i = g.index(x, z); if (i >= 0 && at(i) >= 0 && !out.taken[i] && dist[at(i)] < Infinity) { best = i; break; } }
      if (best >= 0) back(best);
    }
    // To every place of the story, straight from the nearest street: no fence or bank wall stands across it.
    for (let n = 0; n < clear.length; n++) {
      const [px, pz] = clear[n];
      if (Math.hypot(px - mx, pz - mz) > 160) continue;
      const { d, s } = (streetBy[n] ??= nearStreet(px, pz));
      if (!s) continue;
      const ux = (s[0] - px) / (d || 1), uz = (s[1] - pz) / (d || 1);
      for (let t = 0; t <= d; t += 1) for (const o of [-1.5, 0, 1.5]) { const i = g.index(px + ux * t - uz * o, pz + uz * t + ux * o); if (i >= 0 && labels[i] === label && !out.taken[i]) trod.add(i); }
    }
    // Across: from one door to the furthest one that can be walked to (nobody walks along a bank).
    if (plots.length || st < cells.length * 0.5) {
      const a = doors[rng.int(0, doors.length - 1)];
      bfs([a]);
      let far = a;
      for (const i of doors) if (dist[at(i)] < Infinity && dist[at(i)] > dist[at(far)]) far = i;
      if (dist[at(far)] > 6) back(far);
    }
    // Wear falls off from the ways; the plots and the first step off a street are worn too.
    for (const i of cells) {
      let w = out.taken[i] === 1 ? 0.93 : trod.has(i) ? 1 : 0;
      if (!w && any8(i, trod)) w = 0.9;
      if (!w && way4(i)) w = plots.length || st < cells.length * 0.5 ? 0.92 : 0.8; // (nobody walks up a bank)
      if (!w && paved8(i)) w = 0.9;
      if (!w) for (let q = 0; q < 8; q++) if (out.taken[i + N8[q]] === 1) { w = 0.84; break; }
      out.worn.set(i, w || 0.7 + 0.12 * fbm2(X(i) * 0.09, Z(i) * 0.09, 5));
    }
    if (!quiet) { fenceOff(plan, cells, grade, trod, rng, out, ground); dressSlope(plan, cells, grade, trod, rng, out, ground, clear); }
  });
  // The story's squares and the landmarks' own ground: nothing is put there, but it is not swept earth from wall to wall
  // either. Trodden in patches and along the streets, weeds in the rest and along the foot of what stands on it.
  if (kept && !o.thinOnly) for (const i of kept) {
    if ((g.cls[i] !== K.SCRAP && g.cls[i] !== K.STEEP) || out.worn.has(i)) continue;
    const way = N4.some((k) => WAY[g.cls[i + k]]), foot = N8.some((k) => g.cls[i + k] === K.FREE || g.cls[i + k] === K.LANDMARK);
    out.worn.set(i, way ? 0.94 : 0.78 + 0.22 * Math.min(1, Math.max(0, (fbm2(X(i) * 0.11, Z(i) * 0.11, 8) - 0.34) / 0.26)) - (foot ? 0.1 : 0));
  }
  return out;
}

function count(cells: Int32Array, is: (i: number) => boolean): number {
  let n = 0;
  for (let k = 0; k < cells.length; k++) if (is(cells[k])) n++;
  return n;
}

/** Plots square to the street, the biggest that fit first, a way of a metre left round each. */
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
  const RIM = 0.8;
  for (let v = 0; v < W; v++) for (let u = 0; u < U; u++) {
    const [x, z] = world(u + 0.5, v + 0.5);
    if (good(x, z) && good(x + RIM, z) && good(x - RIM, z) && good(x, z + RIM) && good(x, z - RIM)) free[v * U + u] = 1;
  }
  const plots: Plot[] = [];
  const most = Math.min(14, Math.max(2, Math.round((cells.length * cell * cell) / 60)));
  const run = new Int16Array(U);
  for (let n = 0; n < most; n++) {
    // (each plot has its own notion of big, so they do not come out alike)
    const capW = rng.range(10, 15.9), capD = rng.range(9, 13);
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
    for (let b = Math.max(0, v - 1); b < Math.min(W, v + d + 1); b++) for (let a = Math.max(0, u - 1); a < Math.min(U, u + w + 1); a++) free[b * U + a] = 0;
    // Its front is the side nearest a street.
    const near = (p: Pt) => { let m = Infinity; for (let k = 0; k < doors.length; k++) m = Math.min(m, Math.hypot(X(doors[k]) - p[0], Z(doors[k]) - p[1])); return m; };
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
    const could = fit(side).map((k) => ({ k, far: away(k), p: (FIT[k].poor + (FIT[k].rich - FIT[k].poor) * rich) * ((Math.min(side.w, FIT[k].w[1]) * Math.min(side.d, FIT[k].d[1])) / (side.w * side.d)) ** 3 }));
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
  for (const b of plan.blocks) {
    const dx = b.centroid[0] - x, dz = b.centroid[1] - z;
    if (dx * dx + dz * dz > bd * bd * 1.000001) continue; // (cannot be nearer)
    const d = Math.hypot(dx, dz);
    if (d < bd) { bd = d; best = b.wealth; }
  }
  return Math.min(1, Math.max(0, best));
}

/** Bushes stand no nearer each other than this (m): a tree-layer bush is 2k triangles and 1.5k more in its shadow. */
const BUSH_APART = 4.5;

/** Rock and scrub, or terraces with vines and greens, on what is too steep for a plot; the odd bush in the weeds. */
function dressSlope(plan: CityPlan, cells: Int32Array, grade: (i: number) => number, trod: Set<number>, rng: Rng, out: Commons, ground: Commons['grounds'][number], story: readonly Pt[]) {
  const g = plan.grid, { cell, nx } = g;
  const here = story.filter((p) => Math.hypot(p[0] - ground.x, p[1] - ground.z) < 160);
  const free = (x: number, z: number, r: number) => [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => { const i = g.index(x + a, z + b); return i >= 0 && out.worn.has(i) && !out.taken[i] && !trod.has(i); });
  const last: Pt[] = [];
  const off = (x: number, z: number) => here.every((p) => Math.hypot(p[0] - x, p[1] - z) > 2.4);
  const clear = (x: number, z: number, r: number) => off(x, z) && last.every((p) => Math.hypot(p[0] - x, p[1] - z) > r);
  const fall = (x: number, z: number): Pt | null => {
    const i = g.index(x, z);
    if (i < 0) return null;
    const gx = plan.hy[i + 1] - plan.hy[i - 1], gz = plan.hy[i + nx] - plan.hy[i - nx], l = Math.hypot(gx, gz);
    return l / (2 * cell) > STEEP * 0.8 && l / (2 * cell) < 0.62 ? [-gx / l, -gz / l] : null;
  };
  const wild = WILD.some(([x, z, r]) => Math.hypot(ground.x - x, ground.z - z) < r) || rng.chance(0.3);
  // The foot of the bank, where it comes down to a street or to paving: a dry wall holds it, but where a path or steps go up.
  const stairs = (i: number) => g.cls[i] === K.STREET && !!plan.streets[g.owner[i]]?.steps.some(Boolean);
  const below = (i: number) => (g.cls[i] === K.ROAD || g.cls[i] === K.STREET || g.cls[i] === K.PIAZZA || !!plan.forecourts?.paved[i]) && !stairs(i);
  const bank = Array.from(cells).filter((i) => !trod.has(i) && !out.taken[i] && (grade(i) > STEEP * 0.75 || [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1].some((k) => grade(i + k) > PAVE_MAX_GRADE)));
  for (const line of borderLines(g, bank, below)) {
    // (uphill of it, by a step at least, and out of the way of the paths)
    const runs: Pt[][] = [[]];
    line.forEach((p, k) => {
      const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: Pt = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      const q: Pt = [p[0] + n[0] * 0.5, p[1] + n[1] * 0.5], i = g.index(p[0] + n[0] * 2.4, p[1] + n[1] * 2.4), j = g.index(p[0] - n[0], p[1] - n[1]), t = g.index(p[0] + n[0], p[1] + n[1]);
      if (i >= 0 && j >= 0 && t >= 0 && off(q[0], q[1]) && out.worn.has(g.index(q[0], q[1])) && plan.hy[i] - plan.hy[j] > 0.55 && !trod.has(t) && !out.taken[t]) runs[runs.length - 1].push(q); else if (runs[runs.length - 1].length) runs.push([]);
    });
    for (const r of runs) {
      let long = 0;
      for (let k = 0; k + 1 < r.length; k++) long += Math.hypot(r[k + 1][0] - r[k][0], r[k + 1][1] - r[k][1]);
      if (long < 5) continue;
      ground.slope++;
      // Nobody walks behind it: weeds.
      for (const [x, z] of r) { const c = g.index(x, z); for (const k of [0, 1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1]) if (out.worn.has(c + k) && !trod.has(c + k)) out.worn.set(c + k, Math.min(out.worn.get(c + k)!, 0.74)); }
      last.push(...r);
      // (a piece to a street cell's work, so it is built where it is seen from)
      for (let k = 0; k + 1 < r.length; k += 11) out.terraces.push({ line: r.slice(k, k + 12), crop: rng.weighted([['greens', 1], ['none', 1.6], ['vines', 0.5]] as const), seed: rng.int(0, 1e9), foot: true });
    }
  }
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
  // (a small bank is overgrown from end to end)
  const thick = ground.area < MIN_AREA ? 2.4 : 1, bush: Pt[] = [];
  for (const i of cells) {
    const s = grade(i), [x, z] = spot(i);
    const lot = rng.next(), clump = fbm2(x * 0.06, z * 0.06, 21);
    if (s > STEEP) {
      if (lot < (0.08 + 0.14 * clump) * thick && free(x, z, 1) && clear(x, z, 2.6)) {
        out.rocks.push({ x, z, rot: rng.range(0, 6.28), size: rng.range(0.5, 1) * (1 + s) });
        last.push([x, z]); ground.slope++;
      } else if (lot > 1 - (0.1 + 0.12 * clump) * thick && free(x, z, 0.8) && clear(x, z, 2) && !bush.some((b) => Math.hypot(b[0] - x, b[1] - z) < BUSH_APART)) {
        bush.push([x, z]);
        out.trees.push({ species: rng.weighted([['oleander', 1], ['laurel', 1.4], ['fig', 0.7], ['olive', 0.5]] as const), x, z, scale: rng.range(0.3, 0.55) });
        last.push([x, z]); ground.slope++;
      }
    } else if (lot > 0.955 && clump > 0.4 && free(x, z, 1.2) && clear(x, z, 5)) {
      out.trees.push({ species: rng.pick(['laurel', 'fig', 'oleander'] as const), x, z, scale: rng.range(0.28, 0.5) });
      last.push([x, z]);
    }
  }
}

/** What stands in a walker's way on the open ground, as discs (its walls and fences, a step at a time). */
export function commonsDiscs(c: Commons): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = [];
  for (const { line } of [...c.terraces, ...c.fences]) for (let k = 0; k + 1 < line.length; k++) {
    const [ax, az] = line[k], [bx, bz] = line[k + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8));
    for (let j = k ? 1 : 0; j <= n; j++) out.push({ x: ax + ((bx - ax) * j) / n, z: az + ((bz - az) * j) / n, r: 0.6 });
  }
  return out;
}

/** A yard is closed to the street it opens on, but where a path goes in. */
function fenceOff(plan: CityPlan, cells: Int32Array, grade: (i: number) => number, trod: Set<number>, rng: Rng, out: Commons, ground: Commons['grounds'][number]) {
  const g = plan.grid;
  if (!ground.plots || ground.area * (1 - ground.steep) < 100) return;
  const way = (i: number) => g.cls[i] === K.ROAD || g.cls[i] === K.STREET || g.cls[i] === K.PIAZZA || !!plan.forecourts?.paved[i];
  const level = Array.from(cells).filter((i) => grade(i) < STEEP);
  const kind = rng.weighted([['stone', 1.2], ['wattle', 1], ['bars', 0.6]] as const);
  for (const line of borderLines(g, level, way)) {
    const runs: Pt[][] = [[]];
    line.forEach((p, k) => {
      const a = line[Math.max(0, k - 1)], b = line[Math.min(line.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n: Pt = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      // (just inside; a gap at the mouth of every path)
      const q: Pt = [p[0] + n[0] * 0.45, p[1] + n[1] * 0.45], i = g.index(p[0] + n[0], p[1] + n[1]);
      let mouth = i < 0;
      if (i >= 0) for (const c of [0, 1, -1, g.nx, -g.nx]) if (trod.has(i + c)) mouth = true;
      if (!mouth && out.worn.has(g.index(q[0], q[1]))) runs[runs.length - 1].push(q); else if (runs[runs.length - 1].length) runs.push([]);
    });
    for (const r of runs) if (r.length >= 3) for (let k = 0; k + 1 < r.length; k += 9) out.fences.push({ line: r.slice(k, k + 10), kind, seed: rng.int(0, 1e9) });
  }
}
