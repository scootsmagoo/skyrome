/**
 * How much bare earth a walker looks at (pure; scripts/audit/bare-ground.mjs prints it, tests/city.bare.test.ts holds it down).
 *
 * Eyes stand on every street and road, `EYE` m up. Sight lines run out over the terrain as it rises and falls until a house, a
 * monument or a high wall ends them; every step adds the strip of the picture it fills. So a wide field far off counts for
 * little and the yard across the street for much, as on the screen.
 */
import type { Heightmap } from '../terrain/heightmap';
import { groundMap, SURF, townTerrain, type GroundMap } from './groundMap';
import { landmarkPaved } from './landmarkPaving';
import { layoutBlock } from './massing';
import type { Bounds, CityPlan } from './plan';
import { K, type Pt } from './raster';
import type { StreetWork } from './roads';

export const EYE = 1.75;
/** Half the picture's height under and over the horizon, and half its width (tan). */
const DOWN = 0.62, SIDE = 0.8;
const FAR = 90;

/** One raster of the city, a metre a cell: what lies there (`SURF`), and what stops the eye. */
export interface SightMap {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  surf: Uint8Array;
  /** Metres of wall over the ground (255: a house). */
  wall: Uint8Array;
  h: Float32Array;
}

export const EARTH = new Set<number>([SURF.earth, SURF.dirt, SURF.sand, SURF.grit]);

/** The map of `rect`, put together from ground maps of 128 m. */
export function sightMap(hm: Heightmap, plan: CityPlan, work: StreetWork, rect: Bounds): SightMap {
  const x0 = Math.floor(rect.minX), z0 = Math.floor(rect.minZ), nx = Math.ceil(rect.maxX) - x0, nz = Math.ceil(rect.maxZ) - z0;
  const m: SightMap = { x0, z0, nx, nz, surf: new Uint8Array(nx * nz), wall: new Uint8Array(nx * nz), h: new Float32Array(nx * nz) };
  const data = townTerrain(hm, plan), T = 128;
  for (let tz = 0; tz < nz; tz += T) for (let tx = 0; tx < nx; tx += T) {
    const w = Math.min(T, nx - tx), d = Math.min(T, nz - tz);
    const g: GroundMap = groundMap(hm, plan, work, data, { minX: x0 + tx, maxX: x0 + tx + w, minZ: z0 + tz, maxZ: z0 + tz + d }, 1);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const s = g.surf[j * w + i], k = (tz + j) * nx + tx + i;
      m.surf[k] = s;
      m.h[k] = hm.heightAt(x0 + tx + i + 0.5, z0 + tz + j + 0.5);
      if (s === SURF.house || s === SURF.landmark) m.wall[k] = 255;
    }
  }
  // Fora, precincts and what the landmarks pave round themselves are their slabs, not earth.
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, x = x0 + i + 0.5, z = z0 + j + 0.5; if (EARTH.has(m.surf[k]) && (plan.grid.at(x, z) === K.PLAZA || landmarkPaved(x, z))) m.surf[k] = SURF.slabs; }
  // Garden and court walls.
  for (const b of plan.blocks) if (b.kind === 'built' || b.walled) for (const w of layoutBlock(b, (x, z) => hm.heightAt(x, z)).walls) markWall(m, w.a, w.b, 26);
  // The dry walls at the foot of the banks and the fences of the yards.
  for (const t of [...(plan.commons?.terraces ?? []), ...(plan.commons?.fences ?? [])]) for (let k = 0; k + 1 < t.line.length; k++) markWall(m, t.line[k], t.line[k + 1], 10);
  return m;
}

/** A wall of `dm` decimetres on the map. */
export function markWall(m: SightMap, a: Pt, b: Pt, dm: number) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L * 2.5));
  for (let q = 0; q <= n; q++) {
    const i = Math.floor(a[0] + ((b[0] - a[0]) * q) / n - m.x0), j = Math.floor(a[1] + ((b[1] - a[1]) * q) / n - m.z0);
    if (i >= 0 && j >= 0 && i < m.nx && j < m.nz) m.wall[j * m.nx + i] = Math.max(m.wall[j * m.nx + i], dm);
  }
}

export interface Look {
  /** Share of the ground in the picture that is bare earth. */
  bare: number;
  /** Share of the picture under the horizon that is ground at all. */
  ground: number;
}

/** What is seen from (x, z) looking along `to` (all round if null). `hit` gets each earth cell and the part of the picture it fills. */
export function look(m: SightMap, x: number, z: number, to: Pt | null, hit?: (cell: number, part: number) => void, eye = EYE): Look {
  const i0 = Math.floor(x - m.x0), j0 = Math.floor(z - m.z0);
  if (i0 < 0 || j0 < 0 || i0 >= m.nx || j0 >= m.nz) return { bare: 0, ground: 0 };
  const y = m.h[j0 * m.nx + i0] + eye;
  const rays = to ? 49 : 120, head = to ? Math.atan2(to[1], to[0]) : 0;
  let ground = 0, bare = 0, all = 0;
  for (let r = 0; r < rays; r++) {
    // (columns of the picture are even in the tangent)
    const a = to ? head + Math.atan(((r / (rays - 1)) * 2 - 1) * SIDE) : (r / rays) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    let top = -DOWN;
    all += DOWN;
    for (let d = eye / DOWN; d < FAR; d += Math.max(0.7, d * 0.035)) {
      const i = Math.floor(x + c * d - m.x0), j = Math.floor(z + s * d - m.z0);
      if (i < 0 || j < 0 || i >= m.nx || j >= m.nz) break;
      const k = j * m.nx + i;
      if (m.wall[k] === 255) break;
      const t = Math.min(DOWN, (m.h[k] - y) / d);
      if (t > top) {
        const part = t - top;
        ground += part;
        if (EARTH.has(m.surf[k])) { bare += part; hit?.(k, part / (rays * DOWN)); }
        top = t;
      }
      if (m.wall[k]) top = Math.max(top, (m.h[k] + m.wall[k] / 10 - y) / d);
      if (top >= DOWN) break;
    }
  }
  return { bare: ground > 0 ? bare / ground : 0, ground: ground / all };
}

export interface BareStretch {
  /** Its middle as it is seen, its earth (m²), and the bare earth seen of it (pictures' worth, near places counted up to three times). */
  x: number;
  z: number;
  area: number;
  seen: number;
  /** Index of the nearest place. */
  place: number;
  /** What it is, by the plan's classes. */
  what: string;
  /** Where on a street it fills most of a picture, the way to look, and how much of the ground there it is. */
  eye: { x: number; z: number; t: Pt; share: number };
}

const NAMES: Partial<Record<number, string>> = { [K.SCRAP]: 'open', [K.STEEP]: 'slope', [K.MARGIN]: 'monument', [K.FREE]: 'yard', [K.GARDEN]: 'garden', [K.PIAZZA]: 'square', [K.STREET]: 'street', [K.ROAD]: 'road', [K.WALL]: 'wall', [K.AQUEDUCT]: 'arches', [K.OUTSIDE]: 'country' };

/** Points along every road and street, `step` m apart, with the way they run. */
function* spots(plan: CityPlan, step: number, all: boolean): Generator<{ x: number; z: number; t: Pt; w: number }> {
  const lines = [
    ...plan.roads.filter((r) => r.style !== 'stairs').map((r) => ({ p: r.points as Pt[], w: 1 })),
    ...plan.streets.filter((s) => all || s.kind === 'vicus').map((s) => ({ p: s.points as Pt[], w: s.kind === 'vicus' ? 1 : s.kind === 'lane' ? 0.6 : 0.4 })),
  ];
  for (const l of lines) {
    let to = step / 2, at = 0;
    for (let k = 0; k + 1 < l.p.length; k++) {
      const [a, b] = [l.p[k], l.p[k + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, t: Pt = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (; to <= at + L; to += step) yield { x: a[0] + t[0] * (to - at), z: a[1] + t[1] * (to - at), t, w: l.w };
      at += L;
    }
  }
}

/** The stretches of bare earth between the streets, the most seen first. */
export function rankGrounds(m: SightMap, plan: CityPlan, places: readonly Pt[]): BareStretch[] {
  const seen = new Float32Array(m.nx * m.nz), g = plan.grid;
  const near = (x: number, z: number) => places.reduce((d, p) => Math.min(d, Math.hypot(p[0] - x, p[1] - z)), Infinity);
  for (const s of spots(plan, 5, true)) {
    if (!plan.inDetail(s.x, s.z)) continue;
    const w = s.w * (1 + 2 * Math.exp(-near(s.x, s.z) / 40));
    look(m, s.x, s.z, null, (k, part) => { seen[k] += part * w; });
  }
  // Stretches: earth joined over a metre, not across a street or a road.
  const cls = (k: number) => g.at(m.x0 + (k % m.nx) + 0.5, m.z0 + Math.floor(k / m.nx) + 0.5);
  const mine = (k: number) => { if (!EARTH.has(m.surf[k]) || m.wall[k]) return false; const c = cls(k); return c !== K.STREET && c !== K.ROAD; };
  const done = new Int32Array(m.nx * m.nz), out: (BareStretch & { id: number })[] = [];
  let id = 0;
  for (let k0 = 0; k0 < done.length; k0++) {
    if (done[k0] || !mine(k0)) continue;
    const q = [k0], what = new Map<number, number>();
    done[k0] = ++id;
    let sx = 0, sz = 0, sum = 0, n = 0;
    while (q.length) {
      const k = q.pop()!, i = k % m.nx, j = Math.floor(k / m.nx), v = seen[k];
      n++; sum += v; sx += (m.x0 + i + 0.5) * v; sz += (m.z0 + j + 0.5) * v;
      const c = cls(k);
      what.set(c, (what.get(c) ?? 0) + v);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const p = i + a, r = j + b, e = r * m.nx + p;
        if (p < 0 || r < 0 || p >= m.nx || r >= m.nz || done[e] || !mine(e)) continue;
        done[e] = id;
        q.push(e);
      }
    }
    if (n < 100 || sum <= 0) continue;
    const x = sx / sum, z = sz / sum;
    let place = -1, bd = Infinity;
    places.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; place = i; } });
    out.push({ x, z, area: n, seen: sum, place, what: [...what].sort((a, b) => b[1] - a[1]).filter((w) => w[1] > sum * 0.12).map((w) => `${NAMES[w[0]] ?? w[0]} ${Math.round((100 * w[1]) / sum)}%`).join(' '), eye: { x, z, t: [1, 0], share: 0 }, id });
  }
  out.sort((a, b) => b.seen - a.seen);
  const eyes = [...spots(plan, 5, true)];
  for (const o of out.slice(0, 80)) for (const s of eyes) {
    if (Math.hypot(s.x - o.x, s.z - o.z) > 60) continue;
    for (let q = 0; q < 8; q++) {
      const t: Pt = [Math.cos((q * Math.PI) / 4), Math.sin((q * Math.PI) / 4)];
      let mine = 0;
      const l = look(m, s.x, s.z, t, (k, part) => { if (done[k] === o.id) mine += part; });
      // (a wide view of it, not the boots' own metre)
      if (l.ground > 0.3 && mine > o.eye.share) o.eye = { x: s.x, z: s.z, t, share: mine };
    }
  }
  return out;
}

/** A walk along the roads and vici: a picture every 25 m, looking along the way (`side` 0), or to a hand (±1). */
export function walkFrames(m: SightMap, plan: CityPlan, step = 25): { x: number; z: number; t: Pt; side: number; bare: number }[] {
  const out: { x: number; z: number; t: Pt; side: number; bare: number }[] = [];
  for (const s of spots(plan, step, false)) {
    if (!plan.inDetail(s.x, s.z)) continue;
    for (const side of [0, -1, 1]) {
      const t: Pt = side ? [0.5 * s.t[0] - side * 0.87 * s.t[1], 0.5 * s.t[1] + side * 0.87 * s.t[0]] : s.t;
      out.push({ x: s.x, z: s.z, t, side, bare: look(m, s.x, s.z, t).bare });
    }
  }
  return out;
}
