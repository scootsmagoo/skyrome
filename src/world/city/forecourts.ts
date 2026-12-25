/**
 * The ground between the kerb and the wall (pure plan, and the sheet that is laid on it): the strips round the monuments, the
 * small squares the story stands on, the slivers the street cuts leave. In a town as dense as this that ground is paved from
 * the sidewalk to the foot of the wall, like the sidewalk itself. Bare earth lay there, metres wide.
 *
 * It is laid by the plan's cells, not as a shape of its own: under the edge of whatever stands beside it (house, monument, road),
 * and where it meets open ground it runs out under the earth over two to four metres (streets.ts `EARTH_K`), so it has no
 * outline. Feet have worn it: earth lies in patches, more in the corners and along the walls than on the ways.
 *
 * What stands on it is planned in forecourtPieces.ts and drawn by forecourtsDraw.ts.
 */
import type { MeshBuilder } from '../../gfx/MeshBuilder';
import type { MaterialId } from '../../gfx/materialIds';
import { fbm2 } from '../../arch/vegetation/geom';
import { EARTH_LIP, Sheet, emitSheet, type ConformOpts, type GroundGrid } from '../../arch/fabric/streets';
import { BURNED_SHOP, shopPoint } from './data';
import { landmarkPaved } from './landmarkPaving';
import type { HeightFn } from './massing';
import type { CityPlan } from './plan';
import { components, gradeOf, K, pointInPoly, type Pt } from './raster';

/** Steeper ground than this is not paved (rise / run). */
export const PAVE_MAX_GRADE = 0.3;
/** How far from a street or a road the paving reaches where nothing closes the ground (m). */
const REACH = 16;
/** Built closer than this, a quarter's alleys and squares are of stone. */
const TOWN = 0.45;
/** Stretches smaller than this (m²) are left alone. */
const MIN = 24;
/** Open ground at least this wide (m, the circle that fits) and this big (m²) is not paved over: it is a yard or a garden (commons.ts). */
const YARD_WIDE = 7, YARD_AREA = 130;
/** Height of the paving over the ground: under the landmarks' own (0.05). */
const LIFT = 0.03;
/** So far in under a wall the paving goes (m). */
const UNDER_WALL = 0.9;
/** Under a road or a street it runs out a cell deep, down to this height: their paving hides it, nothing cuts it. */
const SUNK = -0.01;

export interface Forecourts {
  /** 0 not paved, else 1 + index into `COURT_MATERIALS`, by cell. */
  paved: Uint8Array;
  /** The stretches: their cells, and what they are paved with. */
  courts: { cells: Int32Array; mat: number; /** Where the houses thin out: nobody sells there. */ thin: boolean; kept: number; x: number; z: number }[];
}

export const COURT_MATERIALS: readonly MaterialId[] = ['cobbles', 'paving_basalt'];

/** The burned shop's own floor and yard (burnedShop.ts). */
const SHOP = BURNED_SHOP.ground.map(([a, b]) => shopPoint(a, b) as Pt);
const WAY = new Set<number>([K.ROAD, K.STREET, K.PIAZZA, K.PLAZA]);

/** `thin`: cells of yards that could not be filled (commons.ts): paved after all. */
export function planForecourts(plan: CityPlan, thin?: ReadonlySet<number>): Forecourts {
  const g = plan.grid, { nx, cell } = g, N = g.cls.length, A = cell * cell;
  const X = (i: number) => g.x0 + ((i % nx) + 0.5) * cell, Z = (i: number) => g.z0 + (Math.floor(i / nx) + 0.5) * cell;
  const paved = new Uint8Array(N);
  const out: Forecourts = { paved, courts: [] };
  const grade = gradeOf(plan);
  const N4 = [1, -1, nx, -nx];
  const edge = (i: number) => i % nx < 2 || i % nx > nx - 3 || i < 2 * nx || i > N - 2 * nx;
  const can = new Uint8Array(N); // 0 not asked yet, 1 no, 2 yes
  const ground = (i: number) => (can[i] || (can[i] = asks(i) ? 2 : 1)) === 2;
  const asks = (i: number) => {
    const c = g.cls[i];
    if (c !== K.MARGIN && c !== K.SCRAP && c !== K.AQUEDUCT && c !== K.STEEP && c !== K.PIAZZA) return false; // (a small square's own paving cuts this where it lies)
    if (edge(i) || grade(i) > PAVE_MAX_GRADE) return false;
    return plan.inDetail(X(i), Z(i)) && !(c === K.SCRAP && pointInPoly(X(i), Z(i), SHOP));
  };
  // Near a street, over open ground.
  const far = new Float32Array(N).fill(Infinity);
  let q: number[] = [];
  for (let i = 2 * nx; i < N - 2 * nx; i++) if (WAY.has(g.cls[i])) for (const k of N4) if (far[i + k] > cell && ground(i + k)) { far[i + k] = cell; q.push(i + k); }
  while (q.length) {
    const next: number[] = [];
    for (const i of q) if (far[i] < REACH) for (const k of N4) if (far[i + k] > far[i] + cell && ground(i + k)) { far[i + k] = far[i] + cell; next.push(i + k); }
    q = next;
  }
  const kept = (i: number) => plan.kept?.has(i) || g.cls[i] === K.MARGIN;
  // Wide level ground nobody's story stands on stays a yard: what a circle YARD_WIDE across can lie on, and a step round it.
  // (The strip at the foot of a bank is not that, however long the bank.)
  const yard = new Uint8Array(N);
  const flat = (i: number) => ground(i) && g.cls[i] !== K.AQUEDUCT && g.cls[i] !== K.PIAZZA && !kept(i) && !thin?.has(i) && grade(i) < 0.23;
  for (const cells of components(g, flat).comps) {
    if (cells.length * A < YARD_AREA) continue;
    const r = Math.floor(YARD_WIDE / 2 / cell);
    const here = new Set<number>(cells), wide = new Set<number>();
    for (const i of cells) {
      let all = true;
      for (let b = -r; b <= r && all; b++) for (let a = -r; a <= r; a++) if (a * a + b * b <= r * r + 1 && !here.has(i + b * nx + a)) { all = false; break; }
      if (all) for (let b = -r - 1; b <= r + 1; b++) for (let a = -r - 1; a <= r + 1; a++) if (here.has(i + b * nx + a)) wide.add(i + b * nx + a);
    }
    if (wide.size * A >= YARD_AREA) {
      // (paved up to it on the street's side: its fence stands on the edge of the paving)
      for (const i of wide.size > cells.length * 0.55 ? cells : wide) if (![1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1].some((k) => WAY.has(g.cls[i + k]))) yard[i] = 1;
    }
  }
  for (const cells of components(g, (i) => (far[i] < Infinity || (ground(i) && kept(i))) && !yard[i]).comps) {
    if (cells.length * A < MIN) continue;
    let x = 0, z = 0, k = 0, margin = 0, way = 0;
    for (const i of cells) {
      x += X(i); z += Z(i);
      if (plan.kept?.has(i)) k++;
      if (g.cls[i] === K.MARGIN) margin++;
      if (N4.some((s) => WAY.has(g.cls[i + s]))) way++;
    }
    if (!way && margin < cells.length * 0.5) continue;
    x /= cells.length; z /= cells.length;
    // A square in town: the road's own basalt; the rest runs on from the sidewalk.
    const thin = densityAt(plan, x, z) < TOWN, mat = !thin && k > cells.length * 0.5 && widest(cells, nx, N4) * cell * 2 >= 12 ? 1 : 0;
    for (const i of cells) if (!landmarkPaved(X(i), Z(i))) paved[i] = mat + 1;
    out.courts.push({ cells, mat, thin, kept: k / cells.length, x, z });
  }
  // The alleys of the close-built quarters: cobbled once, half under dirt since (`layForecourts` lays more earth on them).
  // Elsewhere their first metres are, off a road or a square.
  const mouth = new Uint8Array(N);
  let ends: number[] = [];
  for (let i = 2 * nx; i < N - 2 * nx; i++) if (g.cls[i] === K.STREET && N4.some((k) => paved[i + k] || g.cls[i + k] === K.ROAD || g.cls[i + k] === K.PLAZA)) { mouth[i] = 1; ends.push(i); }
  for (let n = 0; n < REACH / cell; n++) ends = ends.flatMap((i) => N4.map((k) => i + k).filter((j) => g.cls[j] === K.STREET && !mouth[j] && (mouth[j] = 1)));
  for (let i = 2 * nx; i < N - 2 * nx; i++) {
    const st = g.cls[i] === K.STREET ? plan.streets[g.owner[i]] : undefined;
    if (st?.kind === 'alley' && (st.density >= TOWN || mouth[i]) && !edge(i) && !paved[i] && grade(i) < 0.36 && plan.inDetail(X(i), Z(i))) paved[i] = 1;
  }
  // So is a footpath of the atlas where it runs between houses.
  for (let i = 2 * nx; i < N - 2 * nx; i++) {
    const style = g.cls[i] === K.ROAD ? plan.roads[g.owner[i] - 1_000_000]?.style : undefined;
    if ((style === 'path' || style === 'dirt') && !edge(i) && grade(i) < 0.36 && plan.inDetail(X(i), Z(i)) && [3, -3, 3 * nx, -3 * nx].some((k) => g.cls[i + k] === K.FREE)) paved[i] = 1;
  }
  // Beside a flight of steps the lane is cobbled up to its walls: the way the mules and the water take.
  for (const st of plan.streets) st.steps.forEach((step, k) => {
    if (!step) return;
    const a = st.points[k], b = st.points[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, r = st.width / 2 + 4.6;
    for (let z = Math.min(a[1], b[1]) - r; z <= Math.max(a[1], b[1]) + r; z += cell) for (let x = Math.min(a[0], b[0]) - r; x <= Math.max(a[0], b[0]) + r; x += cell) {
      const i = g.index(x, z);
      if (i < 0 || edge(i) || (g.cls[i] !== K.STREET && g.cls[i] !== K.SCRAP && g.cls[i] !== K.STEEP && g.cls[i] !== K.MARGIN && g.cls[i] !== K.FREE) || paved[i]) continue;
      const t = Math.max(0, Math.min(1, ((X(i) - a[0]) * dx + (Z(i) - a[1]) * dz) / L2));
      if (Math.hypot(a[0] + dx * t - X(i), a[1] + dz * t - Z(i)) < (g.cls[i] === K.FREE ? r : r - 2)) paved[i] = 1;
    }
  });
  // An alley of trodden earth does not cut a paved square in two.
  for (let i = 2 * nx; i < N - 2 * nx; i++) {
    if (g.cls[i] !== K.STREET || plan.streets[g.owner[i]]?.kind !== 'alley') continue;
    let n = 0, m = 0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const p = paved[i + b * nx + a]; if (p && g.cls[i + b * nx + a] !== K.STREET) { n++; m = p; } }
    if (n >= 10) paved[i] = m;
  }
  // Two pavings side by side would part along the cells' corners: a square that runs on into cobbles is cobbled.
  let meet: number[] = [];
  for (let i = 2 * nx; i < N - 2 * nx; i++) if (paved[i] === 2 && N4.some((k) => paved[i + k] === 1)) { paved[i] = 1; meet.push(i); }
  while (meet.length) meet = meet.flatMap((i) => N4.map((k) => i + k).filter((j) => paved[j] === 2 && (paved[j] = 1)));
  for (const c of out.courts) if (c.cells.some((i) => paved[i] === 1)) c.mat = 0;
  return out;
}

/** Cells from the middle of a stretch to its edge, at the widest. */
function widest(cells: Int32Array, nx: number, N4: number[]): number {
  const d = new Map<number, number>();
  for (const i of cells) d.set(i, 0);
  let q = Array.from(cells).filter((i) => N4.some((k) => !d.has(i + k))), n = 0;
  for (const i of q) d.set(i, 1);
  while (q.length) {
    n++;
    const next: number[] = [];
    for (const i of q) for (const k of [...N4, nx + 1, nx - 1, -nx + 1, -nx - 1]) if (d.get(i + k) === 0) { d.set(i + k, n + 1); next.push(i + k); }
    q = next;
  }
  return n - 0.5;
}

function densityAt(plan: CityPlan, x: number, z: number) {
  let best = 0.6, bd = Infinity;
  for (const b of plan.blocks) { const d = Math.hypot(b.centroid[0] - x, b.centroid[1] - z) - b.radius; if (d < bd) { bd = d; best = b.density; } }
  return best;
}

/** Classes whose edge the paving runs in under. */
const UNDER = new Set<number>([K.LANDMARK, K.ROAD, K.STREET, K.PIAZZA, K.PLAZA, K.WALL, K.FREE]);

/** The paving of the cells of one square of the plan [ix0, ix1) x [iz0, iz1), as sheets (one a material). */
export function layForecourts(b: MeshBuilder, plan: CityPlan, H: HeightFn, box: readonly [number, number, number, number], o: { cut: ConformOpts['cut']; ground: GroundGrid | null; drop: ConformOpts['drop'] }) {
  const g = plan.grid, { nx, cell } = g, P = plan.forecourts!.paved;
  const X = (i: number) => g.x0 + ((i % nx) + 0.5) * cell, Z = (i: number) => g.z0 + (Math.floor(i / nx) + 0.5) * cell;
  const alley = (i: number) => g.cls[i] === K.STREET && plan.streets[g.owner[i]]?.kind === 'alley';
  const closed = (i: number) => g.cls[i] === K.LANDMARK || g.cls[i] === K.FREE || g.cls[i] === K.WALL;
  const mine = (i: number) => {
    if (P[i]) return P[i];
    if (!UNDER.has(g.cls[i]) && !landmarkPaved(X(i), Z(i))) return 0;
    if (alley(i) && plan.streets[g.owner[i]].density < TOWN) return 0; // (its paving stops where it stops)
    if (closed(i)) return 0; // (its rim reaches in under a wall, `corner`)
    for (const k of [1, -1, nx, -nx, nx + 1, nx - 1, 1 - nx, -nx - 1]) if (P[i + k]) return P[i + k];
    return 0;
  };
  /** Open ground (an alley is trodden earth too): what the paving thins out to. */
  const bare = (i: number) => !mine(i) && (alley(i) || !UNDER.has(g.cls[i])) && !landmarkPaved(X(i), Z(i));
  const steep = (x: number, z: number) => { const e = cell; return Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e) > 0.38; };
  const sheets = new Map<number, Sheet>();
  const verts = new Map<string, ReturnType<Sheet['v']>>();
  /** The corner at the low x, low z of cell (ix, iz). */
  const corner = (s: Sheet, m: number, ix: number, iz: number) => {
    const key = `${m},${ix},${iz}`;
    let v = verts.get(key);
    if (v) return v;
    let x = g.x0 + ix * cell, z = g.z0 + iz * cell;
    let n4 = 0, sx = 0, sz = 0, cx = 0, cz = 0, d = 9, wall = 0, trod = 0, inside = true;
    for (let bz = -3; bz < 3; bz++) for (let bx = -3; bx < 3; bx++) {
      const i = (iz + bz) * nx + ix + bx, r = Math.max(bx < 0 ? -bx - 1 : bx, bz < 0 ? -bz - 1 : bz);
      if (r < d && bare(i)) d = r;
      if (r === 0 && closed(i)) wall++;
      if (r === 0 && alley(i)) trod++;
      if (r === 0) { if (mine(i)) { n4++; sx += bx + 0.5; sz += bz + 0.5; } else if (closed(i)) { cx += bx + 0.5; cz += bz + 0.5; } else inside = false; }
    }
    // (Under the foot of the wall: the cells' edge is not the wall's.)
    x += Math.sign(cx) * UNDER_WALL; z += Math.sign(cz) * UNDER_WALL;
    // (A rim that runs askew to the plan's cells runs straight, not in teeth.)
    if (d === 0 && (n4 === 1 || n4 === 3)) { const k = n4 === 1 ? cell / 2 : -cell / 2; x += sx * k; z += sz * k; }
    // 1 at the edge of open ground, gone four metres in; patches everywhere, more at the foot of a wall.
    const n = fbm2(x * 0.17, z * 0.17, 61), fine = fbm2(x * 0.42 + 9, z * 0.42, 62);
    let e = d === 0 ? 1 : d === 1 ? 0.2 + 0.6 * n : d === 2 ? 0.5 * n : 0;
    e = Math.max(e, Math.min(0.8, Math.max(0, (n - (trod ? 0.57 : 0.62)) * 3.2) + (fine - 0.5) * 0.6), wall ? 0.7 + 0.25 * fine : 0);
    // (Its last edge is all earth, under the road or in the open.)
    // (Beside steps the bank is no trodden earth: there the stones stop.)
    if (!inside) e = d === 0 && steep(x, z) ? 0.5 : 1;
    v = s.v(x, z, d === 0 ? EARTH_LIP : inside ? LIFT : SUNK, Math.max(0, Math.min(1, e)));
    verts.set(key, v);
    return v;
  };
  for (let iz = box[2]; iz < box[3]; iz++) for (let ix = box[0]; ix < box[1]; ix++) {
    const m = mine(iz * nx + ix);
    if (!m) continue;
    const under = P[iz * nx + ix] ? 0 : 8;
    let s = sheets.get(m + under);
    if (!s) sheets.set(m + under, (s = new Sheet(H)));
    const a = corner(s, m, ix, iz), c = corner(s, m, ix + 1, iz), d = corner(s, m, ix + 1, iz + 1), e = corner(s, m, ix, iz + 1), mat = COURT_MATERIALS[m - 1];
    s.tri(a, e, c, mat);
    s.tri(c, e, d, mat);
  }
  // (Cells of the next square of the plan go on from here, and other materials beside: no skirt between them.)
  const on = (x: number, z: number) => { const i = g.index(x, z); return i >= 0 && mine(i) > 0; };
  // (No skirts: its edge is a finger over the ground at most, or under a neighbour. They were a fifth of all the streets' triangles.)
  for (const [m, s] of sheets) emitSheet(b, s, { ...o, cut: m < 8 ? o.cut : null, skirts: false, seam: (p, r) => { const mx = (p.x + r.x) / 2, mz = (p.z + r.z) / 2, l = Math.hypot(r.x - p.x, r.z - p.z) || 1, ex = ((r.z - p.z) / l) * 0.05, ez = (-(r.x - p.x) / l) * 0.05; return on(mx + ex, mz + ez) && on(mx - ex, mz - ez); } });
}

/** The squares of `n` cells of the plan that have any of it: [ix0, ix1, iz0, iz1]. */
export function courtSquares(plan: CityPlan, n = 32): [number, number, number, number][] {
  const { nx, nz } = plan.grid, P = plan.forecourts?.paved, seen = new Set<number>(), out: [number, number, number, number][] = [];
  if (!P) return out;
  for (let i = 0; i < P.length; i++) if (P[i]) {
    const ix = i % nx, iz = Math.floor(i / nx);
    for (const a of [-2, 2]) for (const b of [-2, 2]) seen.add(Math.floor((iz + b) / n) * 65536 + Math.floor((ix + a) / n));
  }
  for (const k of seen) { const ix = (k % 65536) * n, iz = Math.floor(k / 65536) * n; out.push([Math.max(3, ix), Math.min(nx - 3, ix + n), Math.max(3, iz), Math.min(nz - 3, iz + n)]); }
  return out;
}
