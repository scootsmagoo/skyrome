/**
 * Street geometry for the city plan, as lazily built work items grouped by merge cell:
 *
 * - atlas roads: basalt carriageways between travertine curbs and raised sidewalks where they run
 *   between blocks, flush paving across fora and open ground, plain basalt / gravel / dirt outside
 *   the city, flights of steps for the scalae; road crossings get a paved junction square and the
 *   roads stop at its edge (streets must not overlap);
 * - minor streets: paved vici with narrow sidewalks, cobbled or basalt lanes, gravel / dirt alleys,
 *   and flights of steps where a street climbs the fall line;
 * - piazzas: a small paved square with a lacus fountain or a compital shrine, and benches.
 *
 * Every item writes into the MeshBuilder of its cell (world coordinates); the streamer builds a
 * cell's items when the camera comes near and drops them again far away.
 */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import { withAuditSource } from '../../dev/audit/geomAudit';
import { APRON, COURSE, END_APRON, LANE_APRON, laneEdge, buildConformPlaza, buildStairs, buildStreet, inConv, makeConv, streetFootprint, type Conv, type ConformOpts, type GroundGrid, type StreetSpec } from '../../arch/fabric/streets';
import { Draw } from '../../arch/fabric/draw';
import { compitalShrine } from '../../arch/fabric/shrines';
import { lacus } from '../../arch/fabric/fountain';
import { velum } from '../../arch/fabric/awnings';
import { groundIn, placeProp } from '../../arch/props/props';
import type { MeshBuilder } from '../../gfx/MeshBuilder';
import type { Polygon, Vec2 } from '../../arch/fabric/types';
import { KERB } from '../../core/traversal';
import { LIFT } from './datum';
import { fbm2 } from '../../arch/vegetation/geom';
import { slabAt, slabsIn, solidsIn } from './slabs';
import { courtSquares, layForecourts } from './forecourts';
import { K, distToPoly, offsetPoly, polyBounds, pointInPoly } from './raster';
import { flightHeights, inRects, rectsBounds, type Bounds, type CityPlan, type PlanRoad, type PlanStreet, type PlanPiazza, type RetainingRun } from './plan';
import type { HeightFn } from './massing';
import type { LampDef } from './life';

export type WorkItem = (b: MeshBuilder) => void;

export interface CellWork {
  key: string;
  cx: number;
  cz: number;
  /** Street surfaces and ground cover (built within the streamer's cell range). */
  items: WorkItem[];
  /** Street furniture and props (built only close to the camera). */
  detail: WorkItem[];
}

export interface StreetSpotDef {
  id: string;
  kind: 'fountain' | 'shrine' | 'bench' | 'stall' | 'container';
  position: THREE.Vector3;
  heading: number;
  tag?: string;
}

export interface Junction {
  id: string;
  p: Vec2;
  r: number;
  roads: number[];
}

/** Landmark categories a road stops at (it runs round them, not through them). */
const SOLID = new Set(['temple', 'basilica', 'baths', 'palace', 'theatre', 'amphitheatre', 'stadium', 'library', 'curia', 'warehouse', 'prison', 'odeum', 'house', 'tomb']);

/** Tag a work item's geometry with its source for the geometry audit (?audit). */
const T = (tag: string, fn: (b: MeshBuilder) => void) => (b: MeshBuilder) => withAuditSource(tag, () => fn(b));

export function cellKey(x: number, z: number, size: number) {
  return `${Math.floor(x / size)},${Math.floor(z / size)}`;
}

// ---------------------------------------------------------------- junctions

/** Road crossings and T-junctions (endpoints on another road), merged when close. */
export function findJunctions(roads: PlanRoad[]): Junction[] {
  const raw: { p: Vec2; roads: number[] }[] = [];
  for (let i = 0; i < roads.length; i++) {
    const a = roads[i];
    for (let j = i + 1; j < roads.length; j++) {
      const b = roads[j];
      // Crossings.
      for (let s = 0; s + 1 < a.points.length; s++) {
        for (let t = 0; t + 1 < b.points.length; t++) {
          const hit = segIntersect(a.points[s], a.points[s + 1], b.points[t], b.points[t + 1]);
          if (hit) raw.push({ p: hit, roads: [i, j] });
        }
      }
      // Endpoints touching the other road.
      for (const [r, o] of [[a, b], [b, a]] as const) {
        for (const e of [r.points[0], r.points[r.points.length - 1]]) {
          const n = nearestOnPolyline(e, o.points);
          if (n.d < o.half + 3) raw.push({ p: n.p, roads: [i, j] });
        }
      }
    }
  }
  const out: Junction[] = [];
  for (const j of raw) {
    const near = out.find((o) => Math.hypot(o.p[0] - j.p[0], o.p[1] - j.p[1]) < 8);
    if (near) {
      for (const r of j.roads) if (!near.roads.includes(r)) near.roads.push(r);
      continue;
    }
    out.push({ id: `j${out.length}`, p: j.p, r: 0, roads: [...j.roads] });
  }
  for (const j of out) j.r = Math.max(...j.roads.map((r) => roads[r].half)) + 0.6;
  return out;
}

/**
 * The paved ground of a crossing: the hull of the cross-sections where its legs begin (as wide as each
 * leg is drawn there), so the paving runs on from leg to leg. (A disc of the crossing's radius stood
 * out of the road on every side: a round basalt mat on the Forum's travertine.) A crossing with fewer
 * than two legs keeps the disc.
 */
export function junctionPoly(plan: CityPlan, j: Junction): Polygon {
  const pts: Vec2[] = [];
  let legs = 0;
  for (const ri of j.roads) {
    const road = plan.roads[ri];
    const len = lineLength(road.points);
    const c = nearestOnPolyline(j.p, road.points);
    if (c.d > j.r + 2) continue; // (not cut here either)
    for (const side of [-1, 1]) {
      const s = c.s + side * j.r;
      if (s < 0 || s > len) continue;
      const a = pointAt(road.points, Math.max(0, s - 0.5)), b = pointAt(road.points, Math.min(len, s + 0.5)), p = pointAt(road.points, s);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n: Vec2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      // (as the piece that begins there is drawn: asked again at the point alone, the crossing fell short of a sidewalk and left a bare notch)
      const drawn = roadDrawn(plan, road), ctx = drawn.as[Math.max(0, drawn.smp.filter((q) => q.s <= s + side * 0.2).length - 1)];
      const hw = road.style !== 'paved' || ctx === 'rural' ? road.carriage / 2 : ctx === 'open' ? road.carriage / 2 + COURSE : road.half;
      legs++;
      for (const o of [p, j.p]) for (const e of [-1, 1]) pts.push([o[0] + n[0] * hw * e, o[1] + n[1] * hw * e]);
    }
  }
  if (legs >= 2) return hull(pts);
  return Array.from({ length: 16 }, (_, k): Vec2 => [j.p[0] + Math.cos((k / 16) * Math.PI * 2) * j.r, j.p[1] + Math.sin((k / 16) * Math.PI * 2) * j.r]);
}

function segIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [a[0] + r[0] * t, a[1] + r[1] * t];
}

export function nearestOnPolyline(p: Vec2, pts: readonly Vec2[]): { p: Vec2; d: number; s: number; seg: number } {
  // (One point and one answer a call, not a segment: every street asks this of every other while the city is planned.)
  let x = NaN, z = NaN, bd = Infinity, s = 0, seg = 0;
  let acc = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz);
    let t = L > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (L * L) : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = a[0] + dx * t, qz = a[1] + dz * t;
    const d = Math.hypot(qx - p[0], qz - p[1]);
    if (d < bd) { x = qx; z = qz; bd = d; s = acc + L * t; seg = k; }
    acc += L;
  }
  return { p: bd < Infinity ? [x, z] : pts[0], d: bd, s, seg };
}

// ---------------------------------------------------------------- polyline utilities

interface Sample {
  p: Vec2;
  s: number;
  n: Vec2;
}

function sampleLine(pts: readonly Vec2[], step: number): Sample[] {
  const out: Sample[] = [];
  let acc = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const n: Vec2 = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    const m = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < m; j++) out.push({ p: [a[0] + ((b[0] - a[0]) * j) / m, a[1] + ((b[1] - a[1]) * j) / m], s: acc + (L * j) / m, n });
    acc += L;
  }
  const last = pts[pts.length - 1];
  out.push({ p: [last[0], last[1]], s: acc, n: out.length ? out[out.length - 1].n : [0, 1] });
  return out;
}

/** The part of a polyline between arc lengths s0 and s1. */
export function sliceLine(pts: readonly Vec2[], s0: number, s1: number): Vec2[] {
  const out: Vec2[] = [];
  let acc = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const e0 = acc, e1 = acc + L;
    if (e1 >= s0 && e0 <= s1 && L > 0) {
      const t0 = Math.max(0, (s0 - e0) / L), t1 = Math.min(1, (s1 - e0) / L);
      const p0: Vec2 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const p1: Vec2 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      if (!out.length || Math.hypot(out[out.length - 1][0] - p0[0], out[out.length - 1][1] - p0[1]) > 1e-4) out.push(p0);
      out.push(p1);
    }
    acc = e1;
  }
  return out;
}

function lineLength(pts: readonly Vec2[]) {
  let L = 0;
  for (let k = 0; k + 1 < pts.length; k++) L += Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
  return L;
}

/** Split [0, L] into pieces of at most `max` m (piece boundaries do not get end caps). */
function chunks(s0: number, s1: number, max: number): [number, number][] {
  const n = Math.max(1, Math.ceil((s1 - s0) / max));
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) out.push([s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n]);
  return out;
}

/** How far a street's drawn surface reaches either side of its centre line (streetFootprint, aprons included). */
function footReach(spec: StreetSpec): number {
  const paved = (spec.kind ?? 'paved') === 'paved';
  const hw = (spec.roadWidth ?? (paved ? 5 : 3.2)) / 2;
  return paved ? hw + (spec.sidewalk ?? 1.8) + APRON : hw + laneEdge(spec);
}

/** A street turning back by at least this much (radians) between two of its points comes back on itself (a hairpin, a loop); less is a corner. */
const HAIRPIN = (5 * Math.PI) / 6;

/**
 * The pieces again, none of which laps over itself: where a road comes back on itself closer than its
 * own width (a hairpin: it turns by HAIRPIN or more between two places closer than twice its reach), the
 * piece holding both legs is split half way round the turn. One sheet laid over itself put two heights
 * on one spot of one collider (the Clivus Palatinus under the Palatine, whose legs lie 5.7 m apart on
 * G1b's regraded bank: a sidewalk 18 cm over its own apron, beside the fold of the hairpin's first bend)
 * and paved the place twice; as two pieces the later leg is cut round the earlier one like any two
 * streets of a rank (PavingIndex: only the core cuts, the apron runs down over the other).
 */
export function unlap(line: readonly Vec2[], pieces: readonly [number, number][], reach: number): [number, number][] {
  const out: [number, number][] = [];
  // Two points of a line this far apart along it, closer than 2 × reach across, belong to legs that overlap
  // (a half circle of radius `reach` is the tightest turn whose two sides only touch).
  const minArc = Math.PI * reach;
  const split = (p0: number, p1: number, depth: number) => {
    const L = p1 - p0;
    if (L > minArc && depth < 8) {
      const n = Math.ceil(L);
      const ds = L / n;
      const P: Vec2[] = [];
      for (let k = 0; k <= n; k++) P.push(pointAt(line, p0 + k * ds));
      // The heading of each step, unwrapped, so the turn between two points is a difference.
      const U: number[] = [];
      for (let k = 0; k < n; k++) {
        const a = Math.atan2(P[k + 1][1] - P[k][1], P[k + 1][0] - P[k][0]);
        if (!k) U.push(a);
        else {
          const d = a - U[k - 1];
          U.push(U[k - 1] + d - 2 * Math.PI * Math.round(d / (2 * Math.PI)));
        }
      }
      for (let j = 1; j < n; j++) {
        for (let i = 0; (j - i) * ds > minArc; i++) {
          if (Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) >= 2 * reach || Math.abs(U[j] - U[i]) < HAIRPIN) continue;
          const s = p0 + ((i + j) / 2) * ds;
          split(p0, s, depth + 1);
          split(s, p1, depth + 1);
          return;
        }
      }
    }
    out.push([p0, p1]);
  };
  for (const [p0, p1] of pieces) split(p0, p1, 0);
  return out;
}

// ---------------------------------------------------------------- one surface per place (phase 4b)

/**
 * Who wins a place where two of the city's surfaces would overlap (higher wins; between two of a
 * rank the one registered first). A surface is cut away inside every surface that outranks it, so
 * no place is paved twice (the 4a audit's 845k double-paved cells), and ground cover never lies on
 * paving or inside a block's outline.
 *
 * Between two streets of one rank (road and road, vicus and vicus) a street's aprons (the strips that
 * slope from its sidewalk or carriageway down to the ground) cut nothing: where one overlaps the
 * other street both are laid and the higher shows, so the two meet without a step (an apron over the
 * other's carriageway reads as a kerb ramp). Cut at the other's apron, a sidewalk 22 cm up stopped
 * against its foot (a fifth of street-fit's 12-30 cm lips between streets). Between ranks the whole
 * footprint cuts: laying both there doubled the paving (two kinds of street a few centimetres apart),
 * and a vicus's apron runs down over the mouth of an alley, which has no dropped kerb. Ground cover
 * is cut by the whole footprint, aprons too.
 */
export const RANK = { cover: 0, block: 1, alley: 2, lane: 3, vicus: 4, piazza: 5, junction: 6, road: 7 } as const;

interface PaveShape {
  id: number;
  order: number;
  /** A band of half width `w` along `pts` (flat ends), or the polygon `pts` (w = 0). */
  pts: Vec2[];
  w: number;
  poly: boolean;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  /** Given convex pieces (a street's drawn footprint), instead of the band or polygon of `pts`. */
  pieces?: Conv[];
  /** The part of `pieces` that cuts the other streets (without the aprons); default all of it. */
  core?: Conv[];
}

/** Footprints unpacked at once (PackedShape): a few cells' worth. */
const UNPACKED_MAX = 400;
const unpacked = new Set<PackedShape>();

/**
 * A surface's convex pieces as one array of numbers, made into Convs again only while something near it is built or asked
 * about. As objects the footprints of every street of the city were 40 MB of small arrays.
 */
class PackedShape implements PaveShape {
  readonly id: number;
  readonly order: number;
  readonly pts: Vec2[];
  readonly w: number;
  readonly poly: boolean;
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
  private readonly xz: Float64Array;
  /** Corners of each piece, the core's after the whole's. */
  private readonly sizes: Uint8Array;
  private readonly whole: number;
  private live: { pieces: Conv[]; core?: Conv[] } | null = null;

  constructor(s: PaveShape) {
    ({ id: this.id, order: this.order, pts: this.pts, w: this.w, poly: this.poly, minX: this.minX, minZ: this.minZ, maxX: this.maxX, maxZ: this.maxZ } = s);
    const all = [...s.pieces!, ...(s.core ?? [])];
    this.whole = s.core ? s.pieces!.length : -1;
    this.sizes = Uint8Array.from(all, (c) => c.pts.length);
    this.xz = Float64Array.from(all.flatMap((c) => c.pts.flat()));
  }

  private open() {
    if (this.live) return this.live;
    if (unpacked.size >= UNPACKED_MAX) {
      for (const s of unpacked) s.live = null;
      unpacked.clear();
    }
    unpacked.add(this);
    let k = 0;
    const all = Array.from(this.sizes, (n) => makeConv(Array.from({ length: n }, (): Vec2 => [this.xz[k++], this.xz[k++]])));
    return (this.live = this.whole < 0 ? { pieces: all } : { pieces: all.slice(0, this.whole), core: all.slice(this.whole) });
  }

  get pieces(): Conv[] {
    return this.open().pieces;
  }

  get core(): Conv[] | undefined {
    return this.open().core;
  }
}

/** The footprints of every street surface of the city (2D), bucketed for point queries. */
export class PavingIndex {
  readonly shapes: PaveShape[] = [];
  private readonly buckets = new Map<number, number[]>();
  private static readonly B = 16;

  /** Registers a band (w > 0) or a polygon (w = 0); returns its id. */
  add(rank: number, pts: readonly Vec2[], w: number): number {
    const id = this.shapes.length;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const [x, z] of pts) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    const s: PaveShape = { id, order: rank * 1e6 + (1e6 - 1 - id), pts: pts.map((p) => [p[0], p[1]] as Vec2), w, poly: w <= 0, minX: minX - w, minZ: minZ - w, maxX: maxX + w, maxZ: maxZ + w };
    this.shapes.push(s);
    this.bucket(s);
    return id;
  }

  /** Registers a surface by its convex pieces (a street's drawn footprint, streets.ts streetFootprint); returns its id. */
  addPieces(rank: number, polys: readonly Vec2[][], corePolys?: readonly Vec2[][]): number {
    const id = this.shapes.length;
    const pieces = polys.filter((q) => q.length >= 3).map((q) => makeConv(q));
    const core = corePolys?.filter((q) => q.length >= 3).map((q) => makeConv(q));
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const c of pieces) {
      minX = Math.min(minX, c.minX);
      maxX = Math.max(maxX, c.maxX);
      minZ = Math.min(minZ, c.minZ);
      maxZ = Math.max(maxZ, c.maxZ);
    }
    const s: PaveShape = { id, order: rank * 1e6 + (1e6 - 1 - id), pts: [], w: 0, poly: true, minX, minZ, maxX, maxZ, pieces, core };
    this.shapes.push(s);
    if (pieces.length) this.bucket(s);
    return id;
  }

  /** Adds convex pieces to a surface registered with addPieces (an end apron decided later). */
  extend(id: number, polys: readonly Vec2[][]) {
    const s = this.shapes[id];
    if (!s?.pieces) return;
    if (s instanceof PackedShape) throw new Error('PavingIndex: extend after pack');
    for (const q of polys) {
      const c = makeConv(q);
      s.pieces.push(c);
      s.minX = Math.min(s.minX, c.minX);
      s.maxX = Math.max(s.maxX, c.maxX);
      s.minZ = Math.min(s.minZ, c.minZ);
      s.maxZ = Math.max(s.maxZ, c.maxZ);
    }
    this.bucket(s);
  }

  /** Every surface is registered (no `extend` after this): keep the footprints packed. */
  pack() {
    this.shapes.forEach((s, i) => {
      if (s.pieces && !(s instanceof PackedShape) && s.pieces.every((c) => c.pts.length < 256)) this.shapes[i] = new PackedShape(s);
    });
  }

  private bucket(s: PaveShape) {
    const id = s.id;
    const B = PavingIndex.B;
    for (let bz = Math.floor(s.minZ / B); bz <= Math.floor(s.maxZ / B); bz++)
      for (let bx = Math.floor(s.minX / B); bx <= Math.floor(s.maxX / B); bx++) {
        const k = (bz + 32768) * 65536 + bx + 32768;
        const l = this.buckets.get(k);
        if (!l) this.buckets.set(k, [id]);
        else if (!l.includes(id)) l.push(id);
      }
  }

  order(id: number): number {
    return this.shapes[id].order;
  }

  private readonly pieces = new Map<number, Conv[]>();

  /** A shape as convex pieces: a band's segments (quads) and its bends (the hull of the joined ends); a polygon as itself or its triangles. */
  piecesOf(s: PaveShape): Conv[] {
    if (s.pieces) return s.pieces;
    let out = this.pieces.get(s.id);
    if (out) return out;
    out = [];
    const p = s.pts;
    if (s.poly) {
      if (isConvex(p)) out.push(makeConv(p));
      else for (const t of THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(q[0], q[1])), [])) out.push(makeConv([p[t[0]], p[t[1]], p[t[2]]]));
    } else {
      const w = s.w;
      const nrm: (Vec2 | null)[] = [];
      for (let k = 0; k + 1 < p.length; k++) {
        const dx = p[k + 1][0] - p[k][0], dz = p[k + 1][1] - p[k][1];
        const L = Math.hypot(dx, dz);
        if (L < 1e-9) {
          nrm.push(null);
          continue;
        }
        const nx = (-dz / L) * w, nz = (dx / L) * w;
        nrm.push([nx, nz]);
        out.push(makeConv([[p[k][0] + nx, p[k][1] + nz], [p[k + 1][0] + nx, p[k + 1][1] + nz], [p[k + 1][0] - nx, p[k + 1][1] - nz], [p[k][0] - nx, p[k][1] - nz]]));
      }
      // At a bend the two quads leave a wedge open outside it: fill it with the hull of the ends and the mitre (capped at 2 w, as buildStreet's).
      for (let k = 1; k + 1 < p.length; k++) {
        const a = nrm[k - 1], c = nrm[k];
        if (!a || !c) continue;
        const mx = a[0] + c[0], mz = a[1] + c[1];
        const ml = Math.hypot(mx, mz);
        const cos = ml / (2 * w);
        const f = ml > 1e-9 ? (w * Math.min(2, 1 / Math.max(0.5, cos))) / ml : 0;
        const [x, z] = p[k];
        out.push(makeConv(hull([[x, z], [x + a[0], z + a[1]], [x - a[0], z - a[1]], [x + c[0], z + c[1]], [x - c[0], z - c[1]], [x + mx * f, z + mz * f], [x - mx * f, z - mz * f]])));
      }
    }
    this.pieces.set(s.id, out);
    return out;
  }

  /**
   * The convex pieces, overlapping the box, of every surface that outranks `order` (never `self`):
   * with `cores`, only the cores (no aprons) of those of its own rank ('all': of every rank).
   */
  convs(minX: number, minZ: number, maxX: number, maxZ: number, order: number, self = -1, cores: boolean | 'all' = false): Conv[] {
    const B = PavingIndex.B;
    const out: Conv[] = [];
    let seen: Set<number> | null = null;
    const bx0 = Math.floor(minX / B), bx1 = Math.floor(maxX / B), bz0 = Math.floor(minZ / B), bz1 = Math.floor(maxZ / B);
    const many = bx0 !== bx1 || bz0 !== bz1;
    const rank = Math.floor(order / 1e6);
    for (let bz = bz0; bz <= bz1; bz++)
      for (let bx = bx0; bx <= bx1; bx++) {
        const l = this.buckets.get((bz + 32768) * 65536 + bx + 32768);
        if (!l) continue;
        for (const id of l) {
          const s = this.shapes[id];
          if (s.order <= order || id === self || s.maxX < minX || s.minX > maxX || s.maxZ < minZ || s.minZ > maxZ) continue;
          if (many) {
            if (!seen) seen = new Set();
            if (seen.has(id)) continue;
            seen.add(id);
          }
          const core = cores === 'all' || (cores && Math.floor(s.order / 1e6) === rank) ? s.core : null;
          for (const c of core ?? this.piecesOf(s)) if (c.maxX >= minX && c.minX <= maxX && c.maxZ >= minZ && c.minZ <= maxZ) out.push(c);
        }
      }
    return out;
  }

  private inside(s: PaveShape, x: number, z: number): boolean {
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) return false;
    if (s.pieces) return s.pieces.some((c) => inConv(c, x, z));
    if (s.poly) return pointIn([x, z], s.pts);
    const p = s.pts, w2 = s.w * s.w;
    for (let k = 0; k + 1 < p.length; k++) {
      const ax = p[k][0], az = p[k][1], dx = p[k + 1][0] - ax, dz = p[k + 1][1] - az;
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-12) continue;
      const t = ((x - ax) * dx + (z - az) * dz) / l2;
      if (t < 0 || t > 1) continue;
      const ex = ax + dx * t - x, ez = az + dz * t - z;
      if (ex * ex + ez * ez <= w2) return true;
    }
    // Round joins at the bends (the ends stay flat).
    for (let k = 1; k + 1 < p.length; k++) {
      const ex = p[k][0] - x, ez = p[k][1] - z;
      if (ex * ex + ez * ez <= w2) return true;
    }
    return false;
  }

  /** Is (x, z) inside a surface that outranks `order` (never `self`)? */
  over(x: number, z: number, order: number, self = -1): boolean {
    const B = PavingIndex.B;
    const l = this.buckets.get((Math.floor(z / B) + 32768) * 65536 + Math.floor(x / B) + 32768);
    if (!l) return false;
    for (const id of l) {
      const s = this.shapes[id];
      if (s.order > order && id !== self && this.inside(s, x, z)) return true;
    }
    return false;
  }

  /** Is (x, z) inside any surface of at least `minRank` other than `self`? */
  any(x: number, z: number, self = -1, minRank: number = RANK.alley): boolean {
    return this.over(x, z, minRank * 1e6 - 1, self);
  }
}

function isConvex(p: readonly Vec2[]): boolean {
  let sign = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], c = p[(i + 2) % p.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-9) continue;
    if (sign === 0) sign = Math.sign(cr);
    else if (Math.sign(cr) !== sign) return false;
  }
  return true;
}

/** Convex hull (monotone chain) of a few points. */
function hull(pts: Vec2[]): Vec2[] {
  const P = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Vec2[] = [], up: Vec2[] = [];
  for (const p of P) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 1e-12) lo.pop();
    lo.push(p);
  }
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 1e-12) up.pop();
    up.push(p);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** The city's paving of the last `streetWork` (the terrain dressing asks it where not to lay kerbstones). */
let lastPaving: PavingIndex | null = null;

/** The city's surfaces whose cut pieces hold (x, z), highest first: id, rank (RANK) and band half width (0 = polygon). For audits. */
export function cityPavingAt(x: number, z: number): { id: number; rank: number; w: number }[] {
  if (!lastPaving) return [];
  const p = lastPaving;
  return p.shapes.filter((s) => p.piecesOf(s).some((c) => inConv(c, x, z))).map((s) => ({ id: s.id, rank: Math.floor(s.order / 1e6), w: s.w, pts: (globalThis as { __pts?: boolean }).__pts ? s.pts.map((q) => [+q[0].toFixed(2), +q[1].toFixed(2)]) : undefined })).sort((a, b) => b.rank - a.rank);
}

/** Does a street surface of the city (road, junction, piazza, minor street) cover (x, z)? From `RANK.lane` up they are of stone. */
export function cityPavedAt(x: number, z: number, minRank: number = RANK.alley): boolean {
  return lastPaving ? lastPaving.any(x, z, -1, minRank) : false;
}

// ---------------------------------------------------------------- work generation

/** A stretch of road shorter than this (m) is drawn like what it lies between (streetWork). */
const SHORT_RUN = 9;

export interface StreetWork {
  cells: Map<string, CellWork>;
  /** Lamps of the street furniture (shrines, fountains). */
  lamps: LampDef[];
  junctions: Junction[];
  spots: StreetSpotDef[];
  /** Road runs that got geometry (for the street graph: open / urban / rural). */
  runs: { road: number; s0: number; s1: number; ctx: string }[];
  /** Parked carts (centre, heading along the road). */
  carts: { x: number; z: number; heading: number }[];
  /** The course of each stairway (road index → path of its flights, see stairProfile). */
  stairPaths: Map<number, Vec2[]>;
}

/**
 * Queue a work item into the cell at (x, z) (ignored outside the area): `base` for surfaces,
 * `detail` for street furniture and props (built only near the camera).
 */
export function cellAdder(cells: Map<string, CellWork>, size: number, inArea: (x: number, z: number) => boolean) {
  return (x: number, z: number, item: WorkItem, layer: 'base' | 'detail' = 'base') => {
    if (!inArea(x, z)) return;
    const key = cellKey(x, z, size);
    let c = cells.get(key);
    if (!c) {
      const [ix, iz] = key.split(',').map(Number);
      cells.set(key, (c = { key, cx: (ix + 0.5) * size, cz: (iz + 0.5) * size, items: [], detail: [] }));
    }
    (layer === 'detail' ? c.detail : c.items).push(item);
  };
}

export function streetWork(plan: CityPlan, H: HeightFn, areas: Bounds | Bounds[], size = 128): StreetWork {
  const rects = Array.isArray(areas) ? areas : [areas];
  const inArea = (x: number, z: number) => inRects(rects, x, z);
  const area = rectsBounds(rects);
  const cells = new Map<string, CellWork>();
  const add = cellAdder(cells, size, inArea);
  const spots: StreetSpotDef[] = [];
  const lamps: LampDef[] = [];
  const runs: StreetWork['runs'] = [];
  const carts: StreetWork['carts'] = [];
  const stairPaths = new Map<number, Vec2[]>();
  // Every surface's footprint, so each place is paved once (see RANK).
  const pave = new PavingIndex();
  lastPaving = pave;
  // (Blocks are not registered: the cover stops short of their outlines on its own raster, and cut
  // exactly at them it bared the ground between a house front and the street.)
  const ground: GroundGrid | null = plan.ground ?? null;
  // The drawn terrain sinks 9 cm under the atlas roads and pads: edges meant to meet the ground meet it as drawn.
  const drop = plan.drop ?? null;
  /** The carriageways alone, by the piece of road they are of: where one comes in, the edge course of another opens (streets.ts `mouths`). */
  const ways = new PavingIndex(), wayOf = new Map<number, number>();
  const mouthsOf = (id: number): ConformOpts['mouths'] => (a, b, c, d) => ways.convs(a, b, c, d, 0, wayOf.get(id) ?? -1);
  /** Registers a surface whose work item is added at (x, z): only if it is built (outside the area nothing cuts round it). */
  const reg = (x: number, z: number, rank: number, pts: readonly Vec2[], w: number) => (inArea(x, z) ? pave.add(rank, pts, w) : -1);
  /** Road and street pieces, for their end aprons once every surface is registered. */
  const capped: { id: number; spec: StreetSpec }[] = [];
  /** Is the piece [p0, p1] of a line built (its middle point, as the pieces' items are added, in the area)? */
  const pieceBuilt = (line: readonly Vec2[], [p0, p1]: [number, number]) => {
    const pts = sliceLine(line, p0, p1);
    const mid = pts[Math.floor(pts.length / 2)];
    return pts.length >= 2 && inArea(mid[0], mid[1]);
  };
  /** Conform options of the surface registered as `id`: cut where an outranking surface lies. */
  const stone = (x: number, z: number) => { const i = plan.grid.index(x, z); return (i >= 0 && !!plan.forecourts?.paved[i]) || slabAt(x, z); };
  const hidden = (x: number, z: number) => { const i = plan.grid.index(x, z), c = i < 0 ? K.OUTSIDE : plan.grid.cls[i]; return i >= 0 && (!!plan.forecourts?.paved[i] || c === K.FREE || c === K.LANDMARK); };
  const conformOf = (id: number): ConformOpts => {
    const order = pave.order(id);
    return { cut: (a, b, c, d) => { const p = pave.convs(a, b, c, d, order, id, true), q = solidsIn(a, b, c, d); return q.length ? p.concat(q) : p; }, yield: slabsIn, ground, drop, stone, hidden };
  };

  // ---- junction squares
  const junctions = findJunctions(plan.roads);
  for (const j of junctions) {
    const poly = junctionPoly(plan, j);
    const allRural = j.roads.every((r) => plan.roads[r].style !== 'paved');
    const id = reg(j.p[0], j.p[1], RANK.junction, poly, 0);
    add(j.p[0], j.p[1], T(`junction:${j.id}`, (b) => buildConformPlaza(b, poly, H, { material: allRural ? 'gravel' : 'paving_basalt', lift: LIFT.junction, bevel: 0.45, ...conformOf(id), paved: (x, z) => pave.any(x, z, id) })));
  }

  // ---- retaining walls (terrain v2): where an atlas road's edge meets ground steeper than 38°
  for (const run of plan.retaining ?? []) {
    const road = plan.roads.find((r) => r.id === run.road) ?? null;
    for (const w of retainingPieces(run, road, H)) add(w.x, w.z, T(`retaining:${run.road}`, (bld) => retainingWall(bld, w)));
  }

  // ---- where the minor streets meet the atlas roads: the road's sidewalk drops to the carriageway there (a dropped kerb)
  const mouths = streetMouths(plan);
  // ---- atlas roads
  plan.roads.forEach((road, ri) => {
    const L = lineLength(road.points);
    if (road.style === 'stairs') {
      // A flight of steps with a walkable grade from the street at its foot to the top (stairsRoad).
      const sp = stairProfile(road.points, H);
      stairPaths.set(ri, sp.path);
      runs.push({ road: ri, s0: 0, s1: L, ctx: 'stairs' });
      const mid = road.points[Math.floor(road.points.length / 2)];
      // Each flight's own footprint (stairsRoad: straight flights of ≤ 4 m along the path), not the
      // parapets: inside a crossing they open, and a square cut round them left a gap.
      if (inArea(mid[0], mid[1])) {
        const Lp = lineLength(sp.path), nf = Math.max(1, Math.ceil(Lp / 4)), hw = road.carriage / 2;
        for (let k = 0; k < nf; k++) {
          const a = pointAt(sp.path, (Lp * k) / nf), c = pointAt(sp.path, (Lp * (k + 1)) / nf);
          const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz);
          if (l < 1e-6) continue;
          const nx = (-dz / l) * hw, nz = (dx / l) * hw;
          pave.add(RANK.road, [[a[0] + nx, a[1] + nz], [c[0] + nx, c[1] + nz], [c[0] - nx, c[1] - nz], [a[0] - nx, a[1] - nz]], 0);
        }
      }
      // Where another road crosses the stairway, its parapets open onto the crossing.
      const open = junctions.filter((j) => j.roads.includes(ri)).map((j) => ({ x: j.p[0], z: j.p[1], r: j.r + 0.6 }));
      add(mid[0], mid[1], T(`stairs-road:${road.id}`, (bld) => stairsRoad(bld, road, sp, H, open)));
      return;
    }
    const { smp, ctx: fctx, as: drawnAs, cuts } = roadDrawn(plan, road);
    // Runs of equal context, minus junction cuts.
    let i0 = 0;
    for (let i = 1; i <= smp.length; i++) {
      if (i < smp.length && fctx[i] === fctx[i0]) continue;
      const s0 = smp[i0].s, s1 = i < smp.length ? smp[i].s : L;
      if (fctx[i0] !== 'skip' && s1 - s0 >= 0.5) for (const [a, b] of subtract([s0, s1], cuts)) if (b - a >= 0.8) runs.push({ road: ri, s0: a, s1: b, ctx: fctx[i0] });
      i0 = i;
    }
    i0 = 0;
    for (let i = 1; i <= smp.length; i++) {
      if (i < smp.length && drawnAs[i] === drawnAs[i0]) continue;
      const c = drawnAs[i0];
      const s0 = smp[i0].s, s1 = i < smp.length ? smp[i].s : L;
      i0 = i;
      if (c === 'skip' || s1 - s0 < 0.5) continue;
      for (const [a, b] of subtract([s0, s1], cuts)) {
        if (b - a < 0.8) continue;
        const pieces = unlap(road.points, chunks(a, b, 80), footReach(roadPieceSpec(road, c, [], true, true, [], {})));
        pieces.forEach(([p0, p1], k) => {
          const pts = sliceLine(road.points, p0, p1);
          if (pts.length < 2) return;
          const mid = pts[Math.floor(pts.length / 2)];
          // An end is a seam only where the next piece is built too (its middle in the area).
          const capStart = k === 0 || !pieceBuilt(road.points, pieces[k - 1]), capEnd = k === pieces.length - 1 || !pieceBuilt(road.points, pieces[k + 1]);
          const dips = (mouths.get(ri) ?? []).filter((m) => m.s > p0 - m.w && m.s < p1 + m.w).map((m) => ({ s: m.s - p0, side: m.side, w: m.w }));
          // Registered by what it draws (the same cross-sections), so what it outranks is cut round it exactly.
          const spec = roadPieceSpec(road, c, pts, capStart, capEnd, dips, {}, c === 'open' && besideSquare(plan, pts, road.half + 0.7));
          // (between houses a footpath is cobbled with the ground beside it, forecourts.ts)
          if (spec.roadMaterial === 'dirt' && pts.filter((p) => stone(p[0], p[1])).length * 2 > pts.length) spec.roadMaterial = 'cobbles';
          const id = inArea(mid[0], mid[1]) ? pave.addPieces(RANK.road, streetFootprint(spec), streetFootprint(spec, true)) : -1;
          if (id >= 0) {
            capped.push({ id, spec });
            wayOf.set(id, ways.addPieces(RANK.road, streetFootprint({ ...spec, sidewalk: 0, apronMaterial: undefined }, true)));
          }
          add(mid[0], mid[1], T(`road:${road.id}:${c}`, (bld) => buildStreet(bld, { ...spec, conform: { ...conformOf(id), mouths: spec.apronMaterial ? mouthsOf(id) : null } }, H)));
        });
      }
    }
  });

  // ---- minor streets (each stops where it reaches a road or a piazza: drawn over them, its own
  // surface and cobbled edges would show through theirs in patches)
  const joins = streetJoins(plan);
  for (const st0 of joins.order) {
    const join = joins.of.get(st0.index);
    const st = join ? { ...st0, points: join.points, steps: join.steps } : st0;
    const L = lineLength(st.points);
    const stCuts: [number, number][] = [];
    {
      let c0 = -1;
      const step = 0.5;
      for (let s = 0; s <= L + 1e-6; s += step) {
        const p = pointAt(st.points, Math.min(s, L));
        const k = plan.grid.at(p[0], p[1]);
        const over = k === K.ROAD || k === K.PIAZZA;
        if (over && c0 < 0) c0 = s;
        if (!over && c0 >= 0) {
          stCuts.push([c0, s - step * 0.5]);
          c0 = -1;
        }
      }
      if (c0 >= 0) stCuts.push([c0, L + 1]);
      // (an end that runs on into a road goes all the way: the road's own edge cuts it)
      if (join?.tuckStart && stCuts.length && stCuts[0][0] <= 0.5 && stCuts[0][1] < join.tuckStart + 6) stCuts.shift();
      if (join?.tuckEnd && stCuts.length && stCuts[stCuts.length - 1][1] > L && stCuts[stCuts.length - 1][0] > L - join.tuckEnd - 6) stCuts.pop();
    }
    // Runs of steps / no steps along the segments.
    let acc = 0;
    const segs = st.points.slice(0, -1).map((p, k) => {
      const q = st.points[k + 1];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const r = { s0: acc, s1: acc + l, steps: st.steps[k] };
      acc += l;
      return r;
    });
    let k0 = 0;
    for (let k = 1; k <= segs.length; k++) {
      if (k < segs.length && segs[k].steps === segs[k0].steps) continue;
      const s0 = segs[k0].s0, s1 = k < segs.length ? segs[k].s0 : L;
      const steps = segs[k0].steps;
      k0 = k;
      if (steps) {
        // One flight per segment.
        const w = Math.max(2.6, st.width - 0.4), ys = flightHeights(st.points as Vec2[], w, H);
        for (let j = 0; j < st.points.length - 1; j++) {
          if (segs[j].s0 < s0 - 1e-6 || segs[j].s1 > s1 + 1e-6) continue;
          const a = st.points[j], c = st.points[j + 1];
          const lie = (x: number, z: number) => (x === a[0] && z === a[1] ? ys[j] : ys[j + 1]) + 0.04;
          add((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, T(`street-stairs:${st.id}`, (bld) => buildStairs(bld, a as Vec2, c as Vec2, w, lie, { material: st.wealth > 0.5 ? 'travertine' : 'tufa', riser: 0.17, parapet: null })));
        }
        continue;
      }
      for (const [c0, c1] of subtract([s0, s1], stCuts)) {
        if (c1 - c0 < 0.8) continue;
        // (Minor streets are not unlapped: a vicus's U-turn split at its apex traded the fold for a seam
        // left open where the later leg is cut away, and none of them breaks the kerb contract.)
        const pieces = chunks(c0, c1, 80);
        pieces.forEach(([p0, p1], k2) => {
          const pts = sliceLine(st.points, p0, p1);
          if (pts.length < 2) return;
          const mid = pts[Math.floor(pts.length / 2)];
          const capStart = k2 === 0 || !pieceBuilt(st.points, pieces[k2 - 1]), capEnd = k2 === pieces.length - 1 || !pieceBuilt(st.points, pieces[k2 + 1]);
          const spec = minorPieceSpec(st, pts, capStart, capEnd, {});
          if (join && p0 < 0.01) spec.tuckStart = join.tuckStart;
          if (join && p1 > L - 0.01) spec.tuckEnd = join.tuckEnd;
          if (st.kind === 'vicus') spec.dips = (joins.dips.get(st0.index) ?? []).map((m) => ({ ...m, s: m.s + (join?.pre ?? 0) - p0 })).filter((m) => m.s > -m.w && m.s < p1 - p0 + m.w);
          // An alley of trodden earth is the ground itself (townGround): a sheet of its own showed as a carpet
          // with a hard edge. The streets it opens on run down to it as to any bare ground.
          if (spec.roadMaterial === 'dirt') return;
          const id = inArea(mid[0], mid[1]) ? pave.addPieces(RANK[st.kind], streetFootprint(spec), streetFootprint(spec, true)) : -1;
          if (id >= 0) capped.push({ id, spec });
          add(mid[0], mid[1], T(`street:${st.id}:${st.kind}`, (bld) => buildStreet(bld, { ...spec, conform: conformOf(id) }, H)));
        });
      }
    }
  }

  // ---- markets: stalls along the edges of the Forum Boarium and the Forum Holitorium, with
  // cattle pens on the Boarium, and baskets, crates and amphorae between the stalls
  for (const pl of plan.plazas) {
    if (pl.kind !== 'market') continue;
    const rng = new Rng(`market:${pl.id}`);
    const c = polyCenter(pl.polygon);
    if (!inArea(c[0], c[1])) continue;
    const g = plan.grid;
    const bb = bounds(pl.polygon);
    const stalls: { p: Vec2; facing: number; kind: string }[] = [];
    // Aisles from the middle of the square to the nearest streets around it, where the street
    // graph links the square: no stall stands in them.
    const aisles = marketAisles(plan, c, 3, 90);
    for (let x = bb.minX + 3; x < bb.maxX; x += 4.6) {
      for (let z = bb.minZ + 3; z < bb.maxZ; z += 4.6) {
        const p: Vec2 = [x + rng.range(-0.8, 0.8), z + rng.range(-0.8, 0.8)];
        if (!pointIn(p, pl.polygon) || edgeDist(p, pl.polygon) > 24 || edgeDist(p, pl.polygon) < 3) continue;
        // Clear ground only: no landmark, road or street under the stall or right around it.
        if ([[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([dx, dz]) => g.at(p[0] + dx, p[1] + dz) !== K.PLAZA)) continue;
        if (!rng.chance(0.5)) continue;
        if (aisles.some(([a, b]) => distSegV(p, a, b) < 3.2)) continue;
        stalls.push({ p, facing: Math.atan2(c[0] - p[0], c[1] - p[1]), kind: rng.pick(['stall_fruit', 'stall_fish', 'stall_pottery', 'stall_cloth']) });
      }
    }
    stalls.forEach((st, k) => spots.push({ id: `${pl.id}:stall${k}`, kind: 'stall', position: new THREE.Vector3(st.p[0] + Math.sin(st.facing) * 1.2, H(st.p[0], st.p[1]), st.p[1] + Math.cos(st.facing) * 1.2), heading: st.facing, tag: st.kind }));
    // Group stalls by work cell.
    const byCell = new Map<string, typeof stalls>();
    for (const st of stalls) {
      const k = cellKey(st.p[0], st.p[1], size);
      const l = byCell.get(k);
      if (l) l.push(st);
      else byCell.set(k, [st]);
    }
    for (const [key, list] of byCell) {
      add(list[0].p[0], list[0].p[1], (b) => {
        // A fresh generator per build: a cell dropped and rebuilt gets the same props.
        const r = new Rng(`market:${pl.id}:${key}`);
        const d = new Draw(b);
        for (const st of list) {
          const y = H(st.p[0], st.p[1]);
          // Stall fronts (local −z) face the middle of the square.
          placeProp(d, st.kind as 'stall_fruit', st.p[0], y, st.p[1], st.facing + Math.PI, { rng: r, ground: H });
          if (r.chance(0.5)) {
            const gx = st.p[0] + r.range(-1.6, 1.6), gz = st.p[1] + r.range(-1.6, 1.6);
            placeProp(d, r.pick(['basket', 'crate', 'amphora_stack', 'sack'] as const), gx, H(gx, gz), gz, r.range(0, 6), { rng: r, ground: H });
          }
        }
      }, 'detail');
    }
    if (pl.id === 'forum-boarium') {
      // Cattle pens: timber post-and-rail enclosures near the river side of the square.
      let pens = 0;
      for (let k = 0; k < 40 && pens < 3; k++) {
        const p: Vec2 = [rng.range(bb.minX, bb.maxX), rng.range(bb.minZ, bb.maxZ)];
        if (!pointIn(p, pl.polygon)) continue;
        if ([[-4, -3], [4, -3], [4, 3], [-4, 3], [0, 0]].some(([dx, dz]) => g.at(p[0] + dx, p[1] + dz) !== K.PLAZA)) continue;
        if (stalls.some((st) => Math.hypot(st.p[0] - p[0], st.p[1] - p[1]) < 7)) continue;
        pens++;
        const rot = rng.range(0, Math.PI);
        const seed = rng.int(0, 1e9);
        add(p[0], p[1], (b) => cattlePen(new Draw(b).at(p[0], H(p[0], p[1]), p[1], rot), 8, 6, new Rng(seed)), 'detail');
      }
    }
  }

  // ---- parked carts: wheeled traffic is banned by day, so carts wait at the edge of the city
  // (where the roads leave the built-up area) until dusk
  {
    const rng = new Rng('carts');
    for (const run of runs) {
      if (run.ctx !== 'rural') continue;
      const road = plan.roads[run.road];
      for (const [s0, dir] of [[run.s0, 1], [run.s1, -1]] as const) {
        const prev = runs.find((r) => r.road === run.road && r.ctx === 'urban' && Math.abs((dir > 0 ? r.s1 : r.s0) - s0) < 3);
        if (!prev || !rng.chance(0.8)) continue;
        const pts = sliceLine(road.points, Math.max(0, s0 + dir * 4), s0 + dir * 30);
        if (pts.length < 2) continue;
        const a = pts[0], z = pts[pts.length - 1];
        const L = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
        const t: Vec2 = [(z[0] - a[0]) / L, (z[1] - a[1]) / L], n: Vec2 = [-t[1], t[0]];
        const count = rng.int(2, 4);
        const seed = rng.int(0, 1e9);
        const off = road.half + 1.8;
        // Only where a cart can stand: open, level ground (not on another road, steps, a landmark).
        const spots: [number, number][] = [];
        for (let k = 0; k < count; k++) {
          const x = a[0] + t[0] * (k * 5.5) + n[0] * off, zz = a[1] + t[1] * (k * 5.5) + n[1] * off;
          if (cartGround(plan, H, x, zz, t) && inArea(x, zz)) spots.push([x, zz]);
        }
        for (const [x, zz] of spots) carts.push({ x, z: zz, heading: Math.atan2(t[0], t[1]) });
        if (!spots.length) continue;
        add(a[0], a[1], (b) => {
          const r = new Rng(seed);
          const d = new Draw(b);
          spots.forEach(([x, zz], k) => placeProp(d, k % 2 ? 'handcart' : 'cart', x, H(x, zz), zz, Math.atan2(t[0], t[1]) + r.range(-0.2, 0.2), { rng: r, ground: H }));
        }, 'detail');
      }
    }
  }

  // ---- awnings stretched across the narrow lanes of the market quarters
  {
    const rng = new Rng('vela');
    for (const st of plan.streets) {
      if (st.kind === 'vicus' || st.density < 0.84 || st.steps.some(Boolean)) continue;
      const L = lineLength(st.points);
      for (let s = 8; s < L - 8; s += 24) {
        if (!rng.chance(0.35)) continue;
        const pts = sliceLine(st.points, s - 0.5, s + 0.5);
        if (pts.length < 2) continue;
        const a = pts[0], z = pts[pts.length - 1];
        const ang = Math.atan2(z[0] - a[0], z[1] - a[1]);
        const w = st.width + 0.3;
        const mats = rng.pick([['fabric_white', 'fabric_red'], ['fabric_ochre', 'fabric_white'], ['fabric_white', 'fabric_blue']] as const);
        // velum(): width along local x (across the lane), poles at local z = −depth.
        add(a[0], a[1], (b) => velum(new Draw(b).at(a[0], H(a[0], a[1]) + LIFT.lane, a[1], ang + Math.PI / 2), w, 2.2, 3.7, [mats[0], mats[1]]), 'detail');
      }
    }
  }

  // ---- piazzas
  for (const pz of plan.piazzas) {
    if (!inArea(pz.center[0], pz.center[1])) continue;
    const rng = new Rng(`piazza:${pz.id}`);
    const shape = piazzaShape(plan, pz), lift = shape ? LIFT.piazza : 0;
    const y = H(pz.center[0], pz.center[1]) + lift;
    const rot = pz.facing + Math.PI; // local −z faces the street
    const fwd: Vec2 = [Math.sin(pz.facing), Math.cos(pz.facing)];
    const right: Vec2 = [Math.cos(pz.facing), -Math.sin(pz.facing)];
    const at = (lx: number, lz: number): THREE.Vector3 =>
      // lz > 0 toward the street, lx to the right (seen facing the street).
      new THREE.Vector3(pz.center[0] + fwd[0] * lz + right[0] * lx, y, pz.center[1] + fwd[1] * lz + right[1] * lx);
    // The basin or shrine is a level, rigid thing on a plaza that follows the terrain: it stands on
    // the ground under its base a third of the way up its fall (the high side sinks in a little, the
    // low side floats a little: the crawl's floating altars), and none is built where the square
    // hangs on a bank (> 0.8 m of fall across its footprint). Local frame as below: x right, z toward the street's far side.
    const fixZ = pz.kind === 'lacus' ? 0.2 : -0.6;
    let fixLo = Infinity, fixHi = -Infinity;
    for (const [sx, sz] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lx = sx * 1.4, lz = fixZ + sz * 1.4;
      const g = H(pz.center[0] + Math.cos(rot) * lx + Math.sin(rot) * lz, pz.center[1] + Math.cos(rot) * lz - Math.sin(rot) * lx) + lift - y;
      fixLo = Math.min(fixLo, g);
      fixHi = Math.max(fixHi, g);
    }
    // (Any other piece of furniture needs about a metre of level ground round it too.)
    const worldAt = (lx: number, lz: number): [number, number] => [pz.center[0] + Math.cos(rot) * lx + Math.sin(rot) * lz, pz.center[1] + Math.cos(rot) * lz - Math.sin(rot) * lx];
    const level = (lx: number, lz: number, h = 1.2) => {
      const g = (a: number, b: number) => { const [wx, wz] = worldAt(a, b); return H(wx, wz); };
      // (Nor does it stand in a house: a square's edge cells may lie just inside the next block's outline.)
      const [x, z] = worldAt(lx, lz);
      for (const [dx, dz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const own = plan.grid.owner[Math.max(0, plan.grid.index(x + dx, z + dz))] - 2_000_000;
        if (own >= 0 && plan.blocks[own]?.kind === 'built' && pointInPoly(x, z, plan.blocks[own].outline)) return false;
      }
      return Math.abs(g(lx + h, lz) - g(lx - h, lz)) <= 0.5 && Math.abs(g(lx, lz + h) - g(lx, lz - h)) <= 0.5;
    };
    const fixture = fixHi - fixLo <= 0.8;
    const fixY = fixture ? fixLo + 0.3 * (fixHi - fixLo) : 0;
    if (!fixture) {
      // (nothing stands on the slope: no spots or lamps for it either)
    } else if (pz.kind === 'lacus') {
      spots.push({ id: `${pz.id}:fountain`, kind: 'fountain', position: at(0, 1.2 + 0.65), heading: pz.facing, tag: 'lacus' });
      spots.push({ id: `${pz.id}:fountain2`, kind: 'fountain', position: at(-1.25, 0.6), heading: pz.facing - Math.PI / 2, tag: 'lacus' });
      // A lampstand by the basin (the fountain is where the street gathers before dawn).
      const lp = at(1.9, 1.5);
      lamps.push({ x: lp.x, y: lp.y + 1.42, z: lp.z, kind: 'fountain' });
    } else {
      spots.push({ id: `${pz.id}:shrine`, kind: 'shrine', position: at(0, 1.6), heading: pz.facing + Math.PI, tag: 'compitum' });
      // The Lares' lamp burns on the shrine's altar.
      const lp = at(0, 0.6);
      lamps.push({ x: lp.x, y: lp.y + 1.25 + fixY, z: lp.z, kind: 'shrine' });
    }
    const bench = rng.chance(0.7) && level(-(pz.r - 1.1), 0.5);
    if (bench) spots.push({ id: `${pz.id}:bench`, kind: 'bench', position: at(pz.r - 1.1, -0.5), heading: pz.facing - Math.PI / 2 });
    const stall = rng.chance(0.35) && level(pz.r - 1.6, -0.4, 1.5);
    if (stall) spots.push({ id: `${pz.id}:stall`, kind: 'stall', position: at(-pz.r + 1.6, 0.4), heading: pz.facing, tag: 'market' });
    rng.chance(0.5); // (the paving was drawn by lot: the furniture below keeps its places)
    const amphorae = rng.chance(0.4) && level(pz.r - 1.4, 2.2);
    const seed = rng.int(0, 1e9);
    if (shape) {
      const { poly, material } = shape;
      const pid = reg(pz.center[0], pz.center[1], RANK.piazza, poly, 0);
      add(pz.center[0], pz.center[1], T(`piazza:${pz.id}`, (b) => {
        buildConformPlaza(b, poly, H, { material, lift: LIFT.piazza, bevel: 0.6, ...conformOf(pid), paved: (x, z) => pave.any(x, z, pid) });
      }));
    }
    add(pz.center[0], pz.center[1], (b) => {
      const r = new Rng(seed);
      const d = new Draw(b).at(pz.center[0], y, pz.center[1], rot);
      // Props stand on the paving, which follows the terrain (local y of the surface at each spot).
      const gnd = groundIn(d, (x, z) => H(x, z) + lift);
      const on = (x: number, z: number) => gnd(x, z);
      if (pz.kind === 'lacus' && fixture) {
        lacus(d.at(0, fixY, 0.2, 0), r);
        placeProp(d, 'lampstand', -1.9, on(-1.9, -1.5), -1.5, 0, { variant: 0, ground: gnd });
      } else if (fixture) compitalShrine(d.at(0, fixY, -0.6, 0), r);
      if (bench) placeProp(d, 'bench_masonry', -(pz.r - 1.1), on(-(pz.r - 1.1), 0.5), 0.5, -Math.PI / 2, { variant: 0, ground: gnd });
      if (stall) placeProp(d, 'stall', pz.r - 1.6, on(pz.r - 1.6, -0.4), -0.4, Math.PI, { rng: r, ground: gnd });
      if (amphorae) {
        const ar = r.range(0, 6);
        placeProp(d, 'amphora_stack', pz.r - 1.4, on(pz.r - 1.4, 2.2), 2.2, ar, { rng: r, ground: gnd });
      }
    }, 'detail');
  }
  // ---- end aprons: a capped end with bare ground beyond it (all of it, or right beyond its middle) runs out to the ground (its
  // footprint grows by the apron, so what it outranks is cut round that too; where another surface
  // lies beyond, the apron is cut away under it or runs down over it). Tested right at the end: a
  // street that stopped short of a road's apron left a strip of bare ground and a 12 cm edge. (Not
  // its corners alone: a road's end inside a junction square's circle reaches past it there.)
  for (const { id, spec } of capped) {
    const P = spec.points;
    if (P.length < 2) continue;
    const paved = (spec.kind ?? 'paved') === 'paved';
    const hw = (spec.roadWidth ?? (paved ? 5 : 3.2)) / 2, reach = paved ? hw + (spec.sidewalk ?? 1.8) : hw;
    const A = END_APRON;
    const open = (p: Vec2, q: Vec2) => {
      const dx = p[0] - q[0], dz = p[1] - q[1], l = Math.hypot(dx, dz) || 1;
      const tx = dx / l, tz = dz / l, nx = -tz, nz = tx;
      return !pave.any(p[0] + tx * 0.13, p[1] + tz * 0.13, id) || [0.15, 0.4].every((f) => [-0.6, 0, 0.6].every((o) => !pave.any(p[0] + tx * A * f + nx * reach * o, p[1] + tz * A * f + nz * reach * o, id)));
    };
    const start = (spec.capStart ?? true) && open(P[0], P[1]);
    const end = (spec.capEnd ?? true) && open(P[P.length - 1], P[P.length - 2]);
    if (!start && !end) continue;
    if (start) pave.extend(id, [streetFootprint({ ...spec, apronStart: true, apronEnd: false })[0]]);
    if (end) pave.extend(id, [streetFootprint({ ...spec, apronStart: false, apronEnd: true })[0]]);
    spec.apronStart = start;
    spec.apronEnd = end;
  }
  // ---- the forecourts: what lies between the sidewalks and the walls runs in under both (forecourts.ts)
  if (plan.forecourts) {
    const under = new PavingIndex();
    for (const l of plan.landmarkPolys) {
      const p = offsetPoly(l.poly, -0.35);
      if (p.length >= 3) under.add(RANK.block, p as Vec2[], 0);
    }
    const cut: ConformOpts['cut'] = (a, b, c, d) => {
      return pave.convs(a, b, c, d, 0, -1, 'all').concat(under.convs(a, b, c, d, 0), slabsIn(a, b, c, d), solidsIn(a, b, c, d));
    };
    for (const box of courtSquares(plan)) {
      const g = plan.grid;
      add(g.x0 + ((box[0] + box[1]) / 2) * g.cell, g.z0 + ((box[2] + box[3]) / 2) * g.cell, T('forecourts', (b) => layForecourts(b, plan, H, box, { cut, ground, drop, paved: openRoadPaving(plan) })));
    }
  }
  pave.pack();
  ways.pack();

  return { cells, junctions, spots, runs, lamps, carts, stairPaths };
}

/**
 * Straight aisles from a square's middle to the nearest points of up to `count` different streets
 * or roads within `maxD` m (the links the street graph makes from a plaza node).
 */
export function marketAisles(plan: CityPlan, c: Vec2, count: number, maxD: number): [Vec2, Vec2][] {
  const cands: { p: Vec2; d: number; id: string }[] = [];
  const lines: { id: string; pts: readonly Vec2[] }[] = [
    ...plan.roads.filter((r) => r.style !== 'stairs').map((r) => ({ id: r.id, pts: r.points as Vec2[] })),
    ...plan.streets.map((st) => ({ id: st.id, pts: st.points as Vec2[] })),
  ];
  for (const l of lines) {
    const n = nearestOnPolyline(c, l.pts);
    if (n.d <= maxD) cands.push({ p: n.p, d: n.d, id: l.id });
  }
  cands.sort((a, b) => a.d - b.d);
  return cands.slice(0, count).map((x) => [c, x.p]);
}

function distSegV(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
}

/** Ground classes a parked cart may stand on. */
const CART_GROUND = new Set<number>([K.MARGIN, K.SCRAP, K.OUTSIDE, K.GARDEN, K.PLAZA]);

/**
 * Can a cart (≈ 3 × 1.6 m, along `t`) stand at (x, z)? Every corner on open ground of an allowed
 * class, and the ground under it level within 0.4 m. Exported for tests.
 */
export function cartGround(plan: CityPlan, H: HeightFn, x: number, z: number, t: Vec2): boolean {
  const n: Vec2 = [-t[1], t[0]];
  let lo = Infinity, hi = -Infinity;
  for (const [a, c] of [[0, 0], [1.6, 0.9], [1.6, -0.9], [-1.6, 0.9], [-1.6, -0.9]]) {
    const px = x + t[0] * a + n[0] * c, pz = z + t[1] * a + n[1] * c;
    if (!CART_GROUND.has(plan.grid.at(px, pz)) || plan.commons?.taken[plan.grid.index(px, pz)]) return false;
    const y = H(px, pz);
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  return hi - lo < 0.4;
}

/** What a road runs through at a sample: 'skip' (inside a building), 'urban', 'open' or 'rural'. */
function roadContext(plan: CityPlan, road: PlanRoad, sm: Sample): string {
  const g = plan.grid;
  const [x, z] = sm.p;
  const i = g.index(x, z);
  if (i < 0) return 'rural';
  const c = g.cls[i];
  if (c === K.LANDMARK) {
    const lm = landmarkCategory(plan, g.owner[i]);
    if (lm && SOLID.has(lm)) return 'skip';
  }
  if (road.style !== 'paved') return 'rural';
  const off = road.half + 1.6;
  let urban = 0, open = 0;
  for (const s of [-1, 1]) {
    const k = g.index(x + sm.n[0] * off * s, z + sm.n[1] * off * s);
    const cc = k < 0 ? K.OUTSIDE : g.cls[k];
    if (cc === K.FREE || cc === K.STREET || cc === K.PIAZZA || cc === K.SCRAP) urban++;
    else if (cc === K.PLAZA || cc === K.MARGIN || cc === K.LANDMARK || cc === K.AQUEDUCT || cc === K.WALL) open++;
  }
  if (urban) return 'urban';
  if (open) return 'open';
  return 'rural';
}

/** A road's samples (every 2 m) and what it runs through at each: `roadContext`, by majority so that runs do not flicker. */
function roadContexts(plan: CityPlan, road: PlanRoad): { smp: Sample[]; ctx: string[] } {
  const smp = sampleLine(road.points, 2);
  const raw = smp.map((sm) => roadContext(plan, road, sm));
  const ctx = raw.map((_, i) => {
    const cnt = new Map<string, number>();
    for (let k = -4; k <= 4; k++) {
      const c = raw[Math.max(0, Math.min(raw.length - 1, i + k))];
      cnt.set(c, (cnt.get(c) ?? 0) + 1);
    }
    let best = raw[i], bn = 0;
    for (const [c, n] of cnt) if (n > bn) { bn = n; best = c; }
    return raw[i] === 'skip' ? 'skip' : best === 'skip' ? raw[i] : best;
  });
  return { smp, ctx };
}

interface DrawnRoad {
  smp: Sample[];
  /** What the road runs through at each sample (the street graph's). */
  ctx: string[];
  /** What it is drawn as from that sample on. */
  as: string[];
  /** Arc-length intervals the crossings take. */
  cuts: [number, number][];
}
const crossingsOf = new WeakMap<CityPlan, Junction[]>();
const drawnRoads = new WeakMap<CityPlan, Map<PlanRoad, DrawnRoad>>();
/**
 * How a road is drawn along its course: its contexts, but a stretch shorter than SHORT_RUN between its neighbours, or
 * between one and a crossing, is drawn as they are (a metre of country road between a crossing and a street with
 * sidewalks was a sliver of kerb in the paving; two metres past the corner of a temple were a hole in the road).
 */
export function roadDrawn(plan: CityPlan, road: PlanRoad): DrawnRoad {
  let m = drawnRoads.get(plan);
  if (!m) drawnRoads.set(plan, (m = new Map()));
  const done = m.get(road);
  if (done) return done;
  const { smp, ctx } = roadContexts(plan, road);
  const cuts: [number, number][] = [];
  const ri = plan.roads.indexOf(road);
  let crossings = crossingsOf.get(plan);
  if (!crossings) crossingsOf.set(plan, (crossings = findJunctions(plan.roads)));
  for (const j of crossings) {
    if (!j.roads.includes(ri)) continue;
    const n = nearestOnPolyline(j.p, road.points);
    if (n.d > j.r + 2) continue;
    cuts.push([n.s - j.r + 0.15, n.s + j.r - 0.15]);
  }
  const L = lineLength(road.points), next = (i: number) => (i + 1 < smp.length ? smp[i + 1].s : L);
  /** Does a crossing take all of the stretch from sample i to the next? */
  const crossed = (i: number) => cuts.some(([a, b]) => smp[i].s >= a && next(i) <= b);
  const as = ctx.slice();
  for (let i = 0; i < smp.length; ) {
    let j = i;
    while (j < smp.length && ctx[j] === ctx[i] && crossed(j) === crossed(i)) j++;
    const beside: string[] = [];
    if (i > 0 && !crossed(i - 1)) beside.push(as[i - 1]);
    if (j < smp.length && !crossed(j)) beside.push(ctx[j]);
    const len = next(j - 1) - smp[i].s;
    // (A monument's corner in the plan's cells is no building across the road: the paving goes on past it.)
    if (!crossed(i) && len < (ctx[i] === 'skip' ? 4.5 : SHORT_RUN) && (ctx[i] !== 'skip' || beside.length === 2) && beside.length && beside[0] !== 'skip' && beside.every((c) => c === beside[0])) as.fill(beside[0], i, j);
    i = j;
  }
  const out = { smp, ctx, as, cuts };
  m.set(road, out);
  return out;
}

const verges = new WeakMap<CityPlan, Uint8Array>();
/**
 * The verges of the paved roads out in the country, per plan cell (1 = verge). The plan keeps every road's corridor as
 * wide as it is in town, sidewalks and all; out here only the carriageway is laid, and the rest of the corridor is
 * grass worn down by whoever steps aside. It was marked as bare as a street: an even band of earth two metres wide.
 */
export function countryVerge(plan: CityPlan): Uint8Array {
  const done = verges.get(plan);
  if (done) return done;
  const g = plan.grid, out = new Uint8Array(g.cls.length), near = new Float32Array(g.cls.length).fill(Infinity);
  for (const road of plan.roads) {
    const { smp, as: ctx } = roadDrawn(plan, road);
    const r = road.half + 0.7 + g.cell, n = Math.ceil(r / g.cell);
    smp.forEach(({ p }, k) => {
      const c = g.index(p[0], p[1]);
      if (c < 0) return;
      const v = road.style === 'paved' && ctx[k] === 'rural' ? 1 : 0;
      for (let b = -n; b <= n; b++)
        for (let a = -n; a <= n; a++) {
          const i = c + b * g.nx + a;
          if (g.cls[i] !== K.ROAD) continue;
          const d = Math.hypot(g.cx(i % g.nx) - p[0], g.cz(Math.floor(i / g.nx)) - p[1]);
          if (d >= near[i] || d > r + g.cell) continue;
          near[i] = d;
          out[i] = v;
        }
    });
  }
  verges.set(plan, out);
  return out;
}

const opens = new WeakMap<CityPlan, Uint8Array>();
/**
 * The paving of the forecourts with the sides of the open roads in it (`Forecourts.paved`, by cell): between a square and a
 * road that crosses it the plan keeps the corridor of the road's sidewalks, which are not laid there. The square runs on over it, up to the road's edge
 * (twice two cells: once left a rectangle of earth where a gate stands between the square and the road).
 */
export function openRoadPaving(plan: CityPlan): Uint8Array {
  const done = opens.get(plan);
  if (done) return done;
  const g = plan.grid, P = plan.forecourts!.paved, out = P.slice();
  for (let pass = 0, from = P; pass < 2; pass++, from = out.slice()) for (const road of plan.roads) {
    if (road.style !== 'paved') continue;
    const { smp, as: ctx } = roadDrawn(plan, road);
    const r = road.half + 0.7, n = Math.ceil(r / g.cell);
    smp.forEach(({ p }, k) => {
      const c = g.index(p[0], p[1]);
      if (ctx[k] !== 'open' || c < 0) return;
      for (let b = -n; b <= n; b++)
        for (let a = -n; a <= n; a++) {
          const i = c + b * g.nx + a;
          if (g.cls[i] !== K.ROAD || out[i]) continue;
          for (const q of [1, -1, g.nx, -g.nx, 2, -2, 2 * g.nx, -2 * g.nx, g.nx + 1, g.nx - 1, 1 - g.nx, -g.nx - 1]) if (from[i + q]) { out[i] = from[i + q]; break; }
        }
    });
  }
  opens.set(plan, out);
  return out;
}

function landmarkCategory(plan: CityPlan, owner: number): string | null {
  return plan.landmarkCategory[owner] ?? null;
}

function subtract(iv: [number, number], cuts: [number, number][]): [number, number][] {
  let out: [number, number][] = [iv];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [a, b] of out) {
      if (c1 <= a || c0 >= b) next.push([a, b]);
      else {
        if (c0 > a) next.push([a, c0]);
        if (c1 < b) next.push([c1, b]);
      }
    }
    out = next;
  }
  return out;
}

// ---------------------------------------------------------------- builders

/** A cattle pen: timber posts and two rails round a w × d rectangle, a gate gap on one side. */
function cattlePen(d: Draw, w: number, dd: number, rng: Rng) {
  const posts: Vec2[] = [];
  const n = Math.ceil(w / 2), m = Math.ceil(dd / 2);
  for (let i = 0; i <= n; i++) posts.push([-w / 2 + (w * i) / n, -dd / 2], [-w / 2 + (w * i) / n, dd / 2]);
  for (let j = 1; j < m; j++) posts.push([-w / 2, -dd / 2 + (dd * j) / m], [w / 2, -dd / 2 + (dd * j) / m]);
  for (const [x, z] of posts) d.box('wood_dark', x, 0.6, z, 0.14, 1.2, 0.14);
  for (const y of [0.55, 1.05]) {
    d.box('wood', 0, y, -dd / 2, w, 0.08, 0.06);
    d.box('wood', -w * 0.3, y, dd / 2, w * 0.4, 0.08, 0.06); // gate gap on the far side
    d.box('wood', w * 0.3, y, dd / 2, w * 0.4, 0.08, 0.06);
    d.box('wood', -w / 2, y, 0, 0.06, 0.08, dd);
    d.box('wood', w / 2, y, 0, 0.06, 0.08, dd);
  }
  d.solid(-w / 2 - 0.07, 0, -dd / 2 - 0.07, w / 2 + 0.07, 1.2, -dd / 2 + 0.07);
  d.solid(-w / 2 - 0.07, 0, -dd / 2, -w / 2 + 0.07, 1.2, dd / 2);
  d.solid(w / 2 - 0.07, 0, -dd / 2, w / 2 + 0.07, 1.2, dd / 2);
  // Straw and a trough inside.
  d.box('dry_grass', 0, 0.02, 0, w - 0.6, 0.04, dd - 0.6, { shadow: false });
  placeProp(d, 'trough', rng.range(-w / 4, w / 4), 0, -dd / 2 + 0.7, 0, { variant: 0 });
}

function polyCenter(poly: readonly Vec2[]): Vec2 {
  let x = 0, z = 0;
  for (const p of poly) { x += p[0]; z += p[1]; }
  return [x / poly.length, z / poly.length];
}

function bounds(poly: readonly Vec2[]) {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of poly) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  return { minX, minZ, maxX, maxZ };
}

function pointIn(p: Vec2, poly: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function edgeDist(p: Vec2, poly: readonly Vec2[]): number {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    d = Math.min(d, Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]));
  }
  return d;
}

/** The paved roads, and the flights of steps, as the terrain should paint them (`Terrain.markRoads`; plan.drop follows the same lines). */
export function pavedLines(plan: CityPlan): { points: Vec2[]; half: number }[] {
  // (The carriageway: out of town and across a square the road is laid no wider, and more would show beside it.)
  return plan.roads.filter((r) => r.style === 'paved' || r.style === 'stairs').map((r) => ({ points: r.points as Vec2[], half: r.carriage / 2 }));
}

/** Ground the town's feet keep bare. */
const COVER = new Set<number>([K.STREET, K.PIAZZA, K.SCRAP, K.FREE, K.AQUEDUCT, K.WALL]);

/** Steepest grade (rise / run) the town's mark is full on: a bank too steep to walk keeps some scrub. */
export const COVER_MAX_GRADE = 0.4;

/** The verge: from the last worn cell the mark falls by VERGE_FALL per metre, over VERGE m (so grass thins out into earth, never stops at a line). */
export const VERGE = 7, VERGE_FALL = 0.045;
/** Beside a garden wall and out in the country few feet leave the road: the grass comes in this many times as fast, unevenly. */
export const GREEN_FALL = 4.5;

/**
 * THE rule of what the ground is, everywhere in and round the town (docs/modules/city.md "Who owns the ground"):
 *
 *   the terrain owns the ground: trodden earth in the town, grass outside it, gravel or slabs on a monument's own pad;
 *   a street, a crossing or a square is laid on it (streetWork) and is one material from edge to edge;
 *   what lies between the sidewalks and the walls in town is paved by the plan's cells (forecourts.ts), and runs out under the earth;
 *   nothing else lays ground: no yard, garden or alley has a sheet of its own.
 *
 * This is the terrain's half: how built-up each spot is (`Terrain.markTown`). 1 on the town's own ground
 * (yards, scraps, alleys, the strips beside the streets), a little less in the thin quarters and round the
 * monuments; beyond its edge (gardens, open country) it falls off over VERGE m; null where the plan has
 * nothing to say. Out in the country the side of a paved road is not marked (`countryVerge`): the terrain wears it
 * by its distance from the stones (splat.ts `verge`), here a stride wide and there a cart's width.
 */
export function townGround(plan: CityPlan): (x: number, z: number) => number | null {
  const g = plan.grid;
  const c2 = 2 * g.cell;
  const n = g.cls.length;
  const mark = new Float32Array(n), C = g.cls, hy = plan.hy, country = countryVerge(plan);
  const bank = (i: number) => { const gx = (hy[i + 1] - hy[i - 1]) / c2, gz = (hy[i + g.nx] - hy[i - g.nx]) / c2; return gx * gx + gz * gz > COVER_MAX_GRADE * COVER_MAX_GRADE; };
  for (let iz = 2; iz < g.nz - 2; iz++) {
    for (let i = iz * g.nx + 2; i < (iz + 1) * g.nx - 2; i++) {
      const cls = g.cls[i];
      if (cls === K.MARGIN || cls === K.PLAZA) mark[i] = 0.94;
      else if (COVER.has(cls) || (cls === K.ROAD && !country[i])) {
        const block = cls === K.FREE && g.owner[i] >= 2_000_000 ? plan.blocks[g.owner[i] - 2_000_000] : null;
        if (block && block.kind !== 'built') continue;
        // Behind the houses: trodden where people go, weeds where they do not.
        const back = block && C[i + 1] === K.FREE && C[i - 1] === K.FREE && C[i + g.nx] === K.FREE && C[i - g.nx] === K.FREE && C[i + 2] === K.FREE && C[i - 2] === K.FREE && C[i + 2 * g.nx] === K.FREE && C[i - 2 * g.nx] === K.FREE;
        mark[i] = cls === K.WALL ? 0.8 : back ? 0.72 + 0.28 * Math.min(1, Math.max(0, (fbm2((i % g.nx) * 0.24, iz * 0.24, 12) - 0.4) / 0.2)) : bank(i) ? 0.9 : block && block.density < 0.5 ? 0.88 : 1;
      }
    }
  }
  // The verge, outwards: two sweeps of a chamfer.
  const nx = g.nx, d1 = VERGE_FALL * g.cell;
  const { GARDEN, OUTSIDE } = K, green = (i: number) => C[i] === GARDEN || C[i] === OUTSIDE || country[i] === 1;
  const at = (n: number, step: number, fast: number) => mark[n] - d1 * step * (green(n) ? fast : 1);
  const over = (a: number, b: number, c: number, d: number, fast: number) => Math.max(at(a, 1, fast), at(b, 1, fast), at(c, Math.SQRT2, fast), at(d, Math.SQRT2, fast));
  const pull = (i: number, a: number, b: number, c: number, d: number) => {
    let v: number;
    // (the first step off the road is trodden like any other)
    if (green(i)) {
      // (Out in the country the slowest fall there is lifts nothing: no need to ask how fast it is here.)
      if (over(a, b, c, d, GREEN_FALL * 0.55) <= mark[i]) return;
      v = over(a, b, c, d, GREEN_FALL * (0.55 + 0.9 * fbm2((i % nx) * 0.21, Math.floor(i / nx) * 0.21, 44)));
    } else v = over(a, b, c, d, 1);
    if (v > mark[i]) mark[i] = v;
  };
  for (let iz = 1; iz < g.nz - 1; iz++) for (let i = iz * nx + 1; i < (iz + 1) * nx - 1; i++) pull(i, i - 1, i - nx, i - nx - 1, i - nx + 1);
  for (let iz = g.nz - 2; iz > 0; iz--) for (let i = (iz + 1) * nx - 2; i > iz * nx; i--) pull(i, i + 1, i + nx, i + nx + 1, i + nx - 1);
  // The open ground between the blocks: bare on its ways, weeds beside them (commons.ts).
  plan.commons?.worn.forEach((w, i) => { mark[i] = Math.min(mark[i], w); });
  const low = 1 - VERGE_FALL * VERGE;
  return (x, z) => {
    const i = g.index(x, z);
    if (i < 0 || g.cls[i] === K.WATER) return null;
    return mark[i] >= low ? mark[i] : null;
  };
}

/**
 * A small square at a crossing: a rectangle along the side of its street, its far corners cut, reaching the
 * street's own paving, in that street's own stone (it was a disc of cobbles or slabs, by lot, that stood in the
 * earth beside the street like a mat). A court at a street's dead end is the same shape across the end.
 */
export function piazzaShape(plan: CityPlan, pz: PlanPiazza): { poly: Polygon; material: 'cobbles' | 'paving_basalt' } | null {
  const [cx, cz] = pz.center, r = pz.r;
  // Toward the street (local +v), and along it (u).
  const v: Vec2 = [Math.sin(pz.facing), Math.cos(pz.facing)], u: Vec2 = [v[1], -v[0]];
  let st = null as PlanStreet | null, best = Infinity;
  for (const s of plan.streets) {
    if (s.points.length < 2) continue;
    const n = nearestOnPolyline(pz.junction, s.points as Vec2[]);
    if (n.d < best) {
      best = n.d;
      st = s;
    }
  }
  // An alley is trodden earth, and so is a square on one.
  if (!st || best > 12 || st.kind === 'alley') return null;
  // How far toward the street each side of the square goes: to the foot of its sidewalk, or just under its lane's edge.
  const reach = st.width / 2 + (st.kind === 'vicus' ? 0.5 : -0.25), line = st.points as Vec2[];
  const near = (a: number) => {
    for (let b = 0; b <= r + 4; b += 0.1) if (nearestOnPolyline([cx + u[0] * a + v[0] * b, cz + u[1] * a + v[1] * b], line).d <= reach) return Math.max(b, r * 0.5);
    return r * 0.9;
  };
  const w = r * 0.94, far = -r * 0.92, cut = r * 0.34;
  const local: Vec2[] = [[-w, near(-w)], [-w, far + cut], [-w + cut, far], [w - cut, far], [w, far + cut], [w, near(w)]];
  const material = st.kind === 'lane' && st.wealth > 0.45 ? 'paving_basalt' : 'cobbles';
  return { poly: local.map(([a, b]) => [cx + u[0] * a + v[0] * b, cz + u[1] * a + v[1] * b] as Vec2), material };
}

/**
 * Where a minor street ends on an atlas road: per road index, the arc length along the road, the
 * side the street comes in on (+1 = left normal) and its width. The street stops at the road's
 * band; the road drops its kerb there (buildStreet `dips`).
 */
export function streetMouths(plan: CityPlan): Map<number, { s: number; side: -1 | 1; w: number }[]> {
  const out = new Map<number, { s: number; side: -1 | 1; w: number }[]>();
  for (const st of plan.streets) {
    if (st.points.length < 2 || st.steps.some(Boolean)) continue;
    for (const e of [st.points[0], st.points[st.points.length - 1]]) {
      let best: { ri: number; n: ReturnType<typeof nearestOnPolyline> } | null = null;
      for (const road of plan.roads) {
        if (road.style !== 'paved') continue;
        const n = nearestOnPolyline(e, road.points);
        if (n.d > road.half + st.width / 2 + 2.5) continue;
        if (!best || n.d < best.n.d) best = { ri: road.index, n };
      }
      if (!best) continue;
      const rd = plan.roads[best.ri].points;
      const a = rd[best.n.seg], b = rd[best.n.seg + 1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L;
      const side = (e[0] - best.n.p[0]) * -tz + (e[1] - best.n.p[1]) * tx >= 0 ? 1 : -1;
      const list = out.get(best.ri) ?? [];
      list.push({ s: best.n.s, side, w: Math.max(2.4, st.width - 0.6) });
      out.set(best.ri, list);
    }
  }
  return out;
}

export interface StreetJoins {
  /** The minor streets in the order they are laid: a street after the one it runs into, which so keeps the place. */
  order: PlanStreet[];
  /** Streets drawn on at an end, to the middle of the street or road they run into. `pre`: how much was put before the first point. */
  of: Map<number, { points: Vec2[]; steps: boolean[]; pre: number; tuckStart: number; tuckEnd: number }>;
  /** Dropped kerbs of the vici, by street index, along the plan's own points. */
  dips: Map<number, { s: number; side: -1 | 1; w: number }[]>;
}

/** How far (m) short of another street's edge an end may stop and still be meant for it. */
const JOIN_REACH = 4;

/**
 * Where the minor streets run into one another and into the roads. The plan ends a street at the raster's edge of the
 * one it meets, square across its own line: a wedge of bare earth lay in the mouth, and the other street's kerb ran on
 * across it. Here the end goes on to the other's middle (its paving cuts it where it begins) and that street's kerb is down.
 */
export function streetJoins(plan: CityPlan): StreetJoins {
  const g = plan.grid;
  const of: StreetJoins['of'] = new Map(), dips: StreetJoins['dips'] = new Map(), into = new Map<number, number[]>();
  // (a flight of steps is met end to end by the pieces it joins)
  const lines = plan.streets.filter((s) => s.kind !== 'alley' && s.points.length >= 2 && !s.steps.every(Boolean));
  const box = new Map([...lines, ...plan.roads].map((l) => [l.points as readonly Vec2[], bounds(l.points as Vec2[])]));
  for (const st of lines) {
    const n = st.points.length, add: (Vec2 | null)[] = [null, null], tuck = [0, 0];
    for (const e of [0, 1]) {
      if (st.steps[e ? n - 2 : 0]) continue;
      const p = st.points[e ? n - 1 : 0] as Vec2, q = st.points[e ? n - 2 : 1] as Vec2, t = unitV(p, q); // (out of the end)
      const seen: { d: number; half: number; near: ReturnType<typeof nearestOnPolyline>; pts: readonly Vec2[]; street: PlanStreet | null }[] = [];
      const see = (pts: readonly Vec2[], half: number, street: PlanStreet | null) => {
        const b = box.get(pts)!, r = half + JOIN_REACH;
        if (p[0] < b.minX - r || p[0] > b.maxX + r || p[1] < b.minZ - r || p[1] > b.maxZ + r) return;
        const near = nearestOnPolyline(p, pts), d = near.d - half;
        if (d <= JOIN_REACH) seen.push({ d, half, near, pts, street });
      };
      for (const r of plan.roads) if (r.style === 'paved') see(r.points as Vec2[], r.half, null);
      for (const o of lines) if (o !== st) see(o.points as Vec2[], o.width / 2, o);
      if (!seen.length) continue;
      const { near, half, pts, street, d } = seen.sort((a, b) => a.d - b.d)[0];
      const a = pts[near.seg], b = pts[near.seg + 1], dir = unitV(b as Vec2, a as Vec2);
      const sin = Math.abs(t[0] * dir[1] - t[1] * dir[0]);
      const total = lineLength(pts), inner = near.s > 1.5 && near.s < total - 1.5;
      // Alongside it, or past its end: not a mouth.
      if (sin < 0.35) continue;
      const to: Vec2 = [near.p[0] - p[0], near.p[1] - p[1]];
      if (d > 0 && (to[0] * t[0] + to[1] * t[1]) / (near.d || 1) < 0.45) continue;
      if (near.d > 0.3) {
        // Straight on to its middle line, or to the nearest point where that is much further.
        const c = (to[0] * dir[1] - to[1] * dir[0]) / (t[0] * dir[1] - t[1] * dir[0]);
        const on: Vec2 = c > 0 && c < near.d * 1.9 ? [p[0] + t[0] * c, p[1] + t[1] * c] : near.p;
        const l = Math.hypot(on[0] - p[0], on[1] - p[1]);
        let clear = l > 0.2;
        for (let k = 0; clear && k <= l; k += 0.7) {
          const x = p[0] + ((on[0] - p[0]) * k) / l, z = p[1] + ((on[1] - p[1]) * k) / l, i = g.index(x, z);
          if (i < 0 || g.cls[i] === K.LANDMARK || g.cls[i] === K.WATER || (g.cls[i] === K.FREE && plan.blocks[g.owner[i] - 2_000_000]?.kind === 'built')) clear = false;
        }
        if (clear) add[e] = on;
      }
      tuck[e] = half / Math.max(0.5, sin);
      if (street && inner) {
        into.set(st.index, [...(into.get(st.index) ?? []), street.index]);
        if (street.kind === 'vicus') {
          const side = (p[0] - q[0]) * -dir[1] + (p[1] - q[1]) * dir[0] < 0 ? 1 : -1; // it comes from the side it points away from
          dips.set(street.index, [...(dips.get(street.index) ?? []), { s: near.s, side, w: Math.max(2.4, st.width - 0.6) / Math.max(0.6, sin) }]);
        }
      }
    }
    if (!tuck[0] && !tuck[1]) continue;
    const points = [...(add[0] ? [add[0]] : []), ...(st.points as Vec2[]), ...(add[1] ? [add[1]] : [])];
    const pre = add[0] ? Math.hypot(add[0][0] - st.points[0][0], add[0][1] - st.points[0][1]) : 0;
    of.set(st.index, { points, steps: [...(add[0] ? [false] : []), ...st.steps, ...(add[1] ? [false] : [])], pre, tuckStart: tuck[0], tuckEnd: tuck[1] });
  }
  // The street run into first.
  const byIndex = new Map(plan.streets.map((s) => [s.index, s])), done = new Set<number>(), order: PlanStreet[] = [];
  const lay = (s: PlanStreet) => {
    if (done.has(s.index)) return;
    done.add(s.index);
    for (const i of into.get(s.index) ?? []) lay(byIndex.get(i)!);
    order.push(s);
  };
  plan.streets.forEach(lay);
  return { order, of, dips };
}

/** Does a road piece run across paving (most points just beyond its edges on a square, a monument or its margin)? */
function besideSquare(plan: CityPlan, pts: readonly Vec2[], off: number): boolean {
  let on = 0, n = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const nx = -(bz - az) / L, nz = (bx - ax) / L;
    for (let t = 0.5; t < L; t += 4) {
      const x = ax + ((bx - ax) * t) / L, z = az + ((bz - az) * t) / L;
      for (const sgn of [-1, 1]) {
        n++;
        // One raster cell further out: right at the edge the cell is still the road's own corridor.
        const o = (off + plan.grid.cell) * sgn, k = plan.grid.at(x + nx * o, z + nz * o);
        if (k === K.PLAZA || k === K.MARGIN || k === K.LANDMARK) on++;
      }
    }
  }
  return n > 0 && on * 2 >= n;
}

/** The street spec of one piece of an atlas road in its context (urban, open ground, rural). */
function roadPieceSpec(road: PlanRoad, ctx: string, pts: Vec2[], capStart: boolean, capEnd: boolean, dips: { s: number; side: -1 | 1; w: number }[], conform: ConformOpts, onSquare = true): StreetSpec {
  const spec: StreetSpec = { points: pts, lift: LIFT.road, capStart, capEnd, steppingStones: [], seed: road.index, conform };
  if (road.style === 'paved' && ctx === 'urban') {
    Object.assign(spec, { kind: 'paved', roadWidth: road.carriage, sidewalk: road.sidewalk, curb: KERB, dips });
  } else if (road.style === 'paved' && ctx === 'open') {
    // Where an open road crosses a square's paving its edge is a travertine course, not a basalt
    // bevel; across open ground the basalt sinks under the earth (EARTH_K). It is as wide as the carriageway in
    // town, so the course runs on in line with the kerbs (half a sidewalk wider, the line jumped at every change).
    Object.assign(spec, { kind: 'lane', roadWidth: road.carriage, roadMaterial: 'paving_basalt', apronMaterial: onSquare ? 'travertine' : undefined });
  } else if (road.style === 'paved') {
    Object.assign(spec, { kind: 'lane', roadWidth: road.carriage, roadMaterial: 'paving_basalt' });
  } else {
    Object.assign(spec, { kind: 'lane', roadWidth: road.carriage, roadMaterial: road.style === 'gravel' ? 'gravel' : 'dirt' });
  }
  return spec;
}

/** The street spec of one piece of a minor street. */
function minorPieceSpec(st: PlanStreet, pts: Vec2[], capStart: boolean, capEnd: boolean, conform: ConformOpts): StreetSpec {
  if (st.kind === 'vicus') {
    const sw = 0.85;
    return { points: pts, kind: 'paved', roadWidth: st.width - 2 * sw, sidewalk: sw, curb: KERB, lift: LIFT.vicus, capStart, capEnd, steppingStones: [], seed: st.index, conform };
  }
  if (st.kind === 'lane') return { points: pts, kind: 'lane', roadWidth: st.width, roadMaterial: st.wealth > 0.45 ? 'paving_basalt' : 'cobbles', lift: LIFT.lane, capStart, capEnd, seed: st.index, conform };
  // (An alley is never paved: a strip of gravel through a yard of earth had an edge and no reason.)
  return { points: pts, kind: 'lane', roadWidth: st.width, roadMaterial: 'dirt', lift: LIFT.alley, capStart, capEnd, seed: st.index, conform };
}

// ---------------------------------------------------------------- stairs (scalae, gradus)

/** Steepest grade of a flight (riser 0.2 m over a 0.3 m tread). */
export const STAIR_MAX_GRADE = 0.66;

export interface StairProfile {
  /** The stairs' course (game m): the atlas line, extended down to the street at a foot on a slope. */
  path: Vec2[];
  /** Arc lengths along `path` of the profile samples, and the walking surface (game y) there. */
  s: number[];
  y: number[];
}

/**
 * The walking surface of a flight of stairs along a polyline: the lowest profile that stays on or
 * above the ground (+ 5 cm) and never climbs steeper than STAIR_MAX_GRADE. Where the atlas line
 * starts or ends on a slope too steep for that (the Centum Gradus begins half-way up the Tarpeian
 * cliff), the course is extended along its own direction (≤ 12 m) until the stairs reach the ground,
 * so every flight starts at the street below and ends on the ground above. Pure.
 */
export function stairProfile(points: readonly Vec2[], H: HeightFn, maxGrade = STAIR_MAX_GRADE, ext = 12, ds = 0.5): StairProfile {
  const pts = points.map((p) => [p[0], p[1]] as Vec2);
  const n = pts.length;
  const d0 = unitV(pts[0], pts[1]), d1 = unitV(pts[n - 1], pts[n - 2]);
  // Extended course: E metres before the start and after the end.
  const ext0: Vec2 = [pts[0][0] + d0[0] * ext, pts[0][1] + d0[1] * ext];
  const ext1: Vec2 = [pts[n - 1][0] + d1[0] * ext, pts[n - 1][1] + d1[1] * ext];
  const full: Vec2[] = [ext0, ...pts, ext1];
  const L = lineLength(full);
  const s: number[] = [], g: number[] = [];
  const m = Math.max(2, Math.ceil(L / ds));
  for (let i = 0; i <= m; i++) {
    const si = (L * i) / m;
    const p = pointAt(full, si);
    s.push(si);
    g.push(H(p[0], p[1]) + 0.05);
  }
  // Lowest profile ≥ ground with |slope| ≤ maxGrade: two passes of the slope-limited envelope.
  const y = g.slice();
  for (let i = 1; i <= m; i++) y[i] = Math.max(y[i], y[i - 1] - maxGrade * (s[i] - s[i - 1]));
  for (let i = m - 1; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - maxGrade * (s[i + 1] - s[i]));
  // Trim the extensions to where the profile meets the ground (nothing to build beyond).
  const sA = ext, sB = L - ext;
  let i0 = s.findIndex((v) => v >= sA - 1e-6), i1 = s.length - 1 - [...s].reverse().findIndex((v) => v <= sB + 1e-6);
  while (i0 > 0 && y[i0] - g[i0] > 0.03) i0--;
  while (i1 < m && y[i1] - g[i1] > 0.03) i1++;
  const s0 = s[i0], s1 = s[i1];
  return { path: sliceLine(full, s0, s1), s: s.slice(i0, i1 + 1).map((v) => v - s0), y: y.slice(i0, i1 + 1) };
}

/** Walking height of a profile at arc length t. */
export function profileAt(sp: StairProfile, t: number): number {
  const { s, y } = sp;
  if (t <= s[0]) return y[0];
  if (t >= s[s.length - 1]) return y[y.length - 1];
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid] <= t) lo = mid;
    else hi = mid;
  }
  const f = (t - s[lo]) / (s[hi] - s[lo] || 1);
  return y[lo] + (y[hi] - y[lo]) * f;
}

/**
 * An atlas stairway: travertine flights (≤ 4 m each, so they follow the profile's bends) on a
 * tufa substructure down to the ground, low tufa parapets along both sides, and a smooth ramp
 * collider under the step noses of every flight.
 */
function stairsRoad(b: MeshBuilder, road: PlanRoad, sp: StairProfile, H: HeightFn, open: { x: number; z: number; r: number }[] = []) {
  const path = sp.path;
  const L = lineLength(path);
  const n = Math.max(1, Math.ceil(L / 4));
  const opening = (x: number, z: number) => open.some((o) => Math.hypot(o.x - x, o.z - z) < o.r);
  for (let k = 0; k < n; k++) {
    const t0 = (L * k) / n, t1 = (L * (k + 1)) / n;
    flight(b, pointAt(path, t0), pointAt(path, t1), profileAt(sp, t0), profileAt(sp, t1), road.carriage, H, 'travertine', 'tufa', opening);
  }
}

/**
 * One straight flight from a (walking height ya) to c (yc): steps standing on a solid base down to
 * below the lowest ground under the flight, parapets, a ramp collider through the step noses and
 * parapet colliders. Risers ≤ 0.2 m.
 */
function flight(b: MeshBuilder, a: Vec2, c: Vec2, ya: number, yc: number, width: number, H: HeightFn, mat: 'travertine' | 'tufa', parapet: 'tufa' | null, opening: (x: number, z: number) => boolean = () => false) {
  const dx = c[0] - a[0], dz = c[1] - a[1];
  const run = Math.hypot(dx, dz);
  if (run < 0.05) return;
  const yaw = Math.atan2(dx, dz);
  const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  const steps = Math.max(1, Math.ceil(Math.abs(yc - ya) / 0.2));
  // The base reaches below the ground anywhere under the flight (it may stand proud of a slope).
  let ground = Infinity;
  const sx = Math.cos(yaw) * (width / 2), sz = -Math.sin(yaw) * (width / 2);
  for (let i = 0; i <= 4; i++) {
    const x = a[0] + (dx * i) / 4, z = a[1] + (dz * i) / 4;
    ground = Math.min(ground, H(x, z), H(x + sx, z + sz), H(x - sx, z - sz));
  }
  const base = Math.min(ground, ya, yc) - 0.4;
  for (let i = 0; i < steps; i++) {
    const f0 = i / steps, f1 = (i + 1) / steps;
    const top = ya + (yc - ya) * (yc > ya ? f1 : f0);
    const mid = (f0 + f1) / 2;
    b.add(BOX, mat, new THREE.Matrix4().compose(new THREE.Vector3(a[0] + dx * mid, (base + top) / 2, a[1] + dz * mid), q, new THREE.Vector3(width, top - base, run / steps + 0.01)));
  }
  if (parapet) {
    for (const side of [-1, 1]) {
      const ox = Math.cos(yaw) * (width / 2 + 0.15) * side, oz = -Math.sin(yaw) * (width / 2 + 0.15) * side;
      const pieces = Math.max(1, Math.ceil(run / 1.5));
      // Runs of parapet between openings, one collider each.
      let r0 = -1;
      for (let i = 0; i <= pieces; i++) {
        const mid = (i + 0.5) / pieces;
        const px = a[0] + dx * mid + ox, pz = a[1] + dz * mid + oz;
        const solid = i < pieces && !opening(px, pz);
        if (solid) {
          const top = ya + (yc - ya) * mid + 0.9;
          b.add(BOX, parapet, new THREE.Matrix4().compose(new THREE.Vector3(px, (top + base) / 2, pz), q, new THREE.Vector3(0.3, top - base, run / pieces + 0.01)));
          if (r0 < 0) r0 = i;
        } else if (r0 >= 0) {
          b.collider(parapetCollider([a[0] + ox, a[1] + oz], dx, dz, ya, yc, r0 / pieces, i / pieces, 0.9));
          r0 = -1;
        }
      }
    }
  }
  // Ramp collider whose top passes through the step noses.
  const pitch = Math.atan2(yc - ya, run);
  const rq = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -pitch));
  const thick = 0.3;
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rq);
  const center = new THREE.Vector3(a[0] + dx / 2, (ya + yc) / 2 + 0.02, a[1] + dz / 2).addScaledVector(up, -thick / 2);
  b.collider({ kind: 'box', center, half: new THREE.Vector3(width / 2, thick / 2, Math.hypot(run, yc - ya) / 2 + 0.05), rotation: rq });
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

/** Longest piece (m) of retaining wall: each is one box, drawn and collided. */
export const RETAIN_PIECE = 4;
/** Thickness (m) of a retaining wall, and how high a fill wall stands over the road as a parapet. */
const RETAIN_THICK = 0.6;
const RETAIN_PARAPET = 0.9;

export interface RetainPiece {
  /** Middle of the wall (game x, z), its yaw, length, bottom and top (game y). */
  x: number;
  z: number;
  yaw: number;
  length: number;
  bottom: number;
  top: number;
  /** True where the wall holds the slope back (the ground rises outward), false where it holds the road up. */
  cut: boolean;
}

/**
 * A retaining run (heightmap features, terrain v2) as wall pieces of at most RETAIN_PIECE m: each
 * stands just outside the city's road surface (its inner face at the road's reach, aprons included),
 * RETAIN_THICK thick. Where the ground rises outward (a cut) the wall's top meets the slope behind it;
 * where it falls away (a fill) the wall goes down to the ground and stands RETAIN_PARAPET over the road.
 */
export function retainingPieces(run: RetainingRun, road: PlanRoad | null, H: HeightFn): RetainPiece[] {
  const pts = run.points;
  const out: RetainPiece[] = [];
  let i0 = 0;
  while (i0 < pts.length - 1) {
    let i1 = i0 + 1, len = Math.hypot(pts[i1].x - pts[i0].x, pts[i1].z - pts[i0].z);
    while (i1 + 1 < pts.length) {
      const l = Math.hypot(pts[i1 + 1].x - pts[i1].x, pts[i1 + 1].z - pts[i1].z);
      if (len + l > RETAIN_PIECE) break;
      len += l;
      i1++;
    }
    const a = pts[i0], c = pts[i1], k0 = i0;
    i0 = i1;
    const L = Math.hypot(c.x - a.x, c.z - a.z);
    if (L < 0.3) continue;
    const tx = (c.x - a.x) / L, tz = (c.z - a.z) / L;
    // Right of the direction of travel is (−tz, tx) (+x east, +z south).
    const nx = -tz * run.side, nz = tx * run.side;
    let shift = 0;
    if (road) {
      const reach = road.style === 'paved' ? road.half + APRON : road.carriage / 2 + LANE_APRON;
      shift = Math.max(0, reach - nearestOnPolyline([(a.x + c.x) / 2, (a.z + c.z) / 2], road.points as Vec2[]).d);
    }
    const ix = (a.x + c.x) / 2 + nx * shift, iz = (a.z + c.z) / 2 + nz * shift;
    const x = ix + nx * (RETAIN_THICK / 2), z = iz + nz * (RETAIN_THICK / 2);
    const ends: Vec2[] = [];
    for (const f of [-0.5, 0, 0.5]) for (const o of [0, RETAIN_THICK]) ends.push([ix + tx * L * f + nx * o, iz + tz * L * f + nz * o]);
    const hs = ends.map(([ex, ez]) => H(ex, ez));
    const inner = [hs[0], hs[2], hs[4]], outer = [hs[1], hs[3], hs[5]];
    let rise = 0;
    for (let k = k0; k <= i1; k++) rise += pts[k].ground - pts[k].y;
    const cut = rise > 0;
    const bottom = Math.min(...hs) - 0.3;
    const top = cut ? Math.min(Math.max(...outer) + 0.25, Math.max(...inner) + 4.5) : Math.max(...inner) + LIFT.road + RETAIN_PARAPET;
    if (top - bottom < 0.4) continue;
    out.push({ x, z, yaw: Math.atan2(tx, tz), length: L + 0.05, bottom, top, cut });
  }
  return out;
}

/** One piece of retaining wall: tufa ashlar, one box collider. */
function retainingWall(b: MeshBuilder, w: RetainPiece) {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, w.yaw);
  const c = new THREE.Vector3(w.x, (w.bottom + w.top) / 2, w.z);
  b.add(BOX, 'tufa', new THREE.Matrix4().compose(c, q, new THREE.Vector3(RETAIN_THICK, w.top - w.bottom, w.length)));
  b.collider({ kind: 'box', center: c, half: new THREE.Vector3(RETAIN_THICK / 2, (w.top - w.bottom) / 2, w.length / 2), rotation: q });
}

/**
 * The collider of a run of stair parapet: a box pitched with the flight (from fraction f0 to f1 of
 * the run a → a + (dx, dz), walking height ya → yc), its top `top` m over the line of the treads as
 * the drawn parapet's is, its foot under them. (An upright box had to reach the high end's top at
 * the low end too: an invisible wall up to 2.8 m over the treads.)
 */
export function parapetCollider(a: Vec2, dx: number, dz: number, ya: number, yc: number, f0: number, f1: number, top: number): { kind: 'box'; center: THREE.Vector3; half: THREE.Vector3; rotation: THREE.Quaternion } {
  const run = Math.hypot(dx, dz);
  const pitch = Math.atan2(yc - ya, run);
  const q = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(dx, dz)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -pitch));
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  const hh = 0.65;
  const fm = (f0 + f1) / 2;
  const center = new THREE.Vector3(a[0] + dx * fm, ya + (yc - ya) * fm, a[1] + dz * fm).addScaledVector(up, top * Math.cos(pitch) - hh);
  return { kind: 'box', center, half: new THREE.Vector3(0.15, hh, (Math.hypot(run, yc - ya) * (f1 - f0)) / 2), rotation: q };
}

function unitV(a: Vec2, b: Vec2): Vec2 {
  const x = a[0] - b[0], z = a[1] - b[1];
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}

/** Point at arc length t along a polyline. */
export function pointAt(pts: readonly Vec2[], t: number): Vec2 {
  let acc = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc + L >= t || k === pts.length - 2) {
      const f = L > 0 ? Math.min(1, Math.max(0, (t - acc) / L)) : 0;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    acc += L;
  }
  return [pts[0][0], pts[0][1]];
}

export type { PlanPiazza };
