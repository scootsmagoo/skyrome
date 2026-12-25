/**
 * The ring: a block's houses stand wall to wall along its streets, as at Ostia and on the Forma Urbis.
 *
 * Every front edge of the block is filled from end to end with lots, each a quad with its front on
 * the property line (quad.ts). Two lots side by side share their side line, so there is no gap
 * between them:
 *
 *   - along a straight street the side lines run square to it;
 *   - where the street bends (under 62°) the line between the two houses halves the angle;
 *   - at a corner one house takes the corner, its side along the other street, and the next house
 *     of that street starts at its back.
 *
 * Behind the ring lies the court: open to the street only through a passage (a gate between two
 * houses). In the quarters of the rich a stretch of the front may be a garden wall. Whatever part of
 * the outline no house covers in the end (too shallow, too narrow, or no street in front: a slope, a
 * garden) is closed with a wall from house to house, so no yard lies open and no wall ends in the air.
 */
import { Rng } from '../../core/Rng';
import { distToSegment, rayToPolygon } from './polygon';
import { convexOverlap, isBox, isConvexQuad, lotPoly, pointInLot, polygonContains, quadBox, quadMeets, type Quad } from './quad';
import type { LotKind, LotPlan } from './blockFiller';
import type { Polygon, Vec2 } from './types';

/** A free wall on the property line, from a to b, each end against a house, a corner of the outline or another wall. */
export interface FrontWall {
  a: Vec2;
  b: Vec2;
  /** A gate in the middle. */
  gate: boolean;
  /** The gate stands open (the way into the court). */
  open?: boolean;
  seed: number;
  /** Seed of the whole run: walls that meet at a corner of the outline are one wall, of one make. */
  run: number;
}

export interface RingOptions {
  density: number;
  wealth: number;
  seed: number;
  /** Edges with a street in front. */
  front: readonly boolean[];
  /** Front edges on open ground, not a street: filled last. */
  open?: readonly boolean[];
  /** Per edge: how good the street is (a corner house looks at the better one). */
  rank?: readonly number[];
  allowHorrea?: boolean;
  avoid?: Polygon[];
  id?: string;
}

export interface Ring {
  lots: LotPlan[];
  walls: FrontWall[];
}

interface Edge {
  a: Vec2;
  len: number;
  u: Vec2;
  v: Vec2;
  /** What is still to fill, and the directions (into the block) of the lines it starts and ends at. */
  lo: number;
  hi: number;
  loDir: Vec2;
  hiDir: Vec2;
}

/** What a stretch of front is filled with: a building, the passage into the court, or a garden behind its wall. */
type RowKind = LotKind | 'passage' | 'garden';

/** A house is no narrower than this, and no shallower than `MIN_DEPTH` (m). */
const MIN_WIDTH = 4.6;
const MIN_DEPTH = 5.4;
/** The least house of all, where nothing else fits: a taberna and the room over it. */
const SMALL = 3.6;
const SHALLOW = 3.8;
/** The passage into the court (m). */
const PASSAGE = 3;
/** A side line leans at most this much from square (tangents): along another street, between two houses at a bend, and where the block bends inward. */
const MAX_LEAN = Math.tan((44 * Math.PI) / 180);
const BEND_LEAN = Math.tan((32 * Math.PI) / 180);
const HOLLOW_LEAN = Math.tan((14 * Math.PI) / 180);
/** Turns up to this are bends (the line between the houses halves them), sharper ones corners. */
const BEND = (62 * Math.PI) / 180;
/** A house's back is at least and at most this wide, as a share of its front (no wedges). */
const TAPER: [number, number] = [0.45, 1.7];

const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const add = (a: Vec2, b: Vec2, k: number): Vec2 => [a[0] + b[0] * k, a[1] + b[1] * k];
const neg = (a: Vec2): Vec2 => [-a[0], -a[1]];

/** `dir` with its lean from the edge's inward normal held to `max`. */
function lean(e: Edge, dir: Vec2, max = MAX_LEAN): Vec2 {
  const x = dot(dir, e.u), y = dot(dir, e.v);
  const k = y > 1e-6 ? Math.max(-max, Math.min(max, x / y)) : Math.sign(x) * max;
  const d = add(e.v, e.u, k), l = Math.hypot(d[0], d[1]);
  return [d[0] / l, d[1] / l];
}

export function planRing(poly: Polygon, o: RingOptions): Ring {
  const n = poly.length;
  const rng = new Rng(o.seed);
  const avoid = o.avoid ?? [];
  const prefix = o.id ?? '';
  const lots: LotPlan[] = [];
  const walls: FrontWall[] = [];
  let lotN = 0;
  const edges: Edge[] = poly.map((a, i) => {
    const b = poly[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
    const u: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], v: Vec2 = [-u[1], u[0]];
    return { a, len, u, v, lo: 0, hi: len, loDir: v, hiDir: v };
  });
  const on = (e: Edge, s: number): Vec2 => add(e.a, e.u, s);

  /** The lot between two lines of an edge, `d` deep, its back parallel to the street; or its back on the far outline. */
  const quadOf = (e: Edge, s0: number, s1: number, d0: Vec2, d1: Vec2, d: number): Quad => {
    const p = on(e, s0), q = on(e, s1);
    return [p, q, add(q, d1, d / dot(d1, e.v)), add(p, d0, d / dot(d0, e.v))];
  };
  const fits = (q: Quad, taper = TAPER): boolean => {
    if (!isConvexQuad(q)) return false;
    const front = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), back = Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1]);
    if (back < 3 || back < front * taper[0] || back > front * taper[1]) return false;
    if (!polygonContains(poly, q, 0.05)) return false;
    for (const l of lots) if (convexOverlap(lotPoly(l), q, 0.05)) return false;
    return !avoid.some((av) => quadMeets(q, av));
  };
  const place = (kind: LotKind, e: number, q: Quad): LotPlan => {
    const obb = quadBox(q);
    const l: LotPlan = {
      id: `${prefix}lot${lotN++}`, kind, obb, edge: e, rotationY: Math.atan2(obb.v[0], obb.v[1]), width: obb.hu * 2, depth: obb.hv * 2,
      seed: rng.int(0, 1e9), party: { left: false, right: false, back: false }, street: { left: -1, right: -1, back: -1 },
    };
    if (!isBox(q)) l.quad = q;
    lots.push(l);
    return l;
  };

  // How far the block runs back behind each edge.
  const reach = edges.map((e) => {
    let r = Infinity;
    for (const f of [0.2, 0.4, 0.5, 0.6, 0.8]) r = Math.min(r, rayToPolygon(add(on(e, e.len * f), e.v, 0.05), e.v, poly));
    return r;
  });
  /** Depth of the houses along an edge: up to 15 m, and half the block less half a court where the block is narrow. */
  const depthOf = (e: number): number => {
    const r = reach[e];
    if (r < 13.5) return r;
    const court = r < 21 ? 0 : 5 + (1 - o.density) * 9;
    return Math.max(MIN_DEPTH + 1, Math.min(10 + o.density * 5, (r - court) / 2));
  };

  // ---- corners and bends
  const corners: { i: number; p: number; q: number; turn: number }[] = [];
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n, q = i, P = edges[p], Q = edges[q];
    if (!o.front[p] && !o.front[q]) continue;
    const turn = Math.atan2(P.u[0] * Q.u[1] - P.u[1] * Q.u[0], dot(P.u, Q.u));
    if (turn > BEND) {
      corners.push({ i, p, q, turn });
      continue;
    }
    const w: Vec2 = [P.v[0] + Q.v[0], P.v[1] + Q.v[1]];
    const max = turn > 0 ? BEND_LEAN : HOLLOW_LEAN;
    P.hiDir = lean(P, w, max);
    Q.loDir = lean(Q, w, max);
  }
  // The blunted tip where two streets meet at a sharp angle: one house, its front the tip and a side along each street.
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n, q = (i + 1) % n, P = edges[p], E = edges[i], Q = edges[q];
    if (!o.front[i] || !o.front[p] || !o.front[q] || E.len < MIN_WIDTH - 0.6 || E.len > 9 || P.hi - P.lo < 12 || Q.hi - Q.lo < 12) continue;
    const a = corners.findIndex((c) => c.i === i), b = corners.findIndex((c) => c.i === q);
    if (a < 0 || b < 0) continue;
    const d0 = neg(P.u), d1 = Q.u;
    if (dot(d0, E.v) < 0.7 || dot(d1, E.v) < 0.7) continue;
    for (let d = 12.5; d >= 7; d -= 1.5) {
      const t = quadOf(E, 0, E.len, d0, d1, d);
      if (!fits(t, [1, 2.7])) continue;
      place('insula', i, t).corner = true;
      E.lo = E.hi = 0;
      P.hi -= d / dot(d0, E.v);
      P.hiDir = lean(P, E.u);
      Q.lo += d / dot(d1, E.v);
      Q.loDir = lean(Q, neg(E.u));
      for (const c of [Math.max(a, b), Math.min(a, b)]) corners.splice(c, 1);
      break;
    }
  }
  corners.sort((x, y) => Math.min(edges[y.p].len, edges[y.q].len) - Math.min(edges[x.p].len, edges[x.q].len));
  for (const c of corners) {
    const P = edges[c.p], Q = edges[c.q];
    const freeP = P.hi - P.lo, freeQ = Q.hi - Q.lo;
    // Who takes the corner: a front over a blank edge, then the better street, then the longer one.
    const score = (e: number, free: number) => (o.front[e] ? 100 : 0) - (o.open?.[e] ? 60 : 0) + (o.rank?.[e] ?? 0) * 10 + Math.min(free, 40) / 10;
    let done = false;
    const order = score(c.p, freeP) >= score(c.q, freeQ) ? [true, false] : [false, true];
    for (const pOwns of order) {
      const own = pOwns ? P : Q, other = pOwns ? Q : P, e = pOwns ? c.p : c.q;
      if (!o.front[e]) continue;
      const free = own.hi - own.lo, freeO = other.hi - other.lo;
      if (free < MIN_WIDTH) continue;
      const side = pOwns ? Q.u : neg(P.u); // along the other street, away from the corner
      const sin = dot(side, own.v);
      if (sin < 0.35) continue;
      // Wide enough for a house, and never leaving a sliver beside it.
      let w = Math.min(free, rng.range(10.5, 15));
      if (free - w < 7) w = free < 17 ? free : free - 7.5;
      let d = Math.min(depthOf(e) * rng.range(0.9, 1), 14.5);
      const maxD = freeO * sin;
      if (maxD - d < 6.5 * sin) d = maxD < 16.5 ? maxD : maxD - 7 * sin;
      for (let k = 0; k < 7 && !done; k++) {
        const s0 = pOwns ? own.hi - w : own.lo, s1 = s0 + w;
        const whole = free - w < 0.01;
        const d0 = pOwns ? (whole ? own.loDir : own.v) : lean(own, side), d1 = pOwns ? lean(own, side) : whole ? own.hiDir : own.v;
        const q = quadOf(own, s0, s1, d0, d1, d);
        if (d >= MIN_DEPTH && fits(q)) {
          const l = place('insula', e, q);
          l.corner = true;
          const back = pOwns ? neg(P.u) : Q.u;
          if (pOwns) { own.hi = s0; own.hiDir = d0; other.lo += d / sin; other.loDir = lean(other, back); } else { own.lo = s1; own.loDir = d1; other.hi -= d / sin; other.hiDir = lean(other, back); }
          done = true;
          // The other street all taken by the house's side: the next edge starts at its back.
          if (other.hi - other.lo < 0.3) {
            const next = pOwns ? edges[(c.q + 1) % n] : edges[(c.p + n - 1) % n];
            if (pOwns) next.loDir = lean(next, back);
            else next.hiDir = lean(next, back);
          }
        }
        d *= 0.86;
        if (k === 3) w = Math.max(MIN_WIDTH, w * 0.7);
      }
      if (done) break;
    }
  }

  // ---- the houses between the corners, the longest front first
  const order = edges.map((_, i) => i).filter((i) => o.front[i] && edges[i].hi - edges[i].lo > 0.3).sort((x, y) => Number(o.open?.[x] ?? false) - Number(o.open?.[y] ?? false) || edges[y].hi - edges[y].lo - (edges[x].hi - edges[x].lo));
  const area = Math.abs(shoelace(poly));
  /** Openings that are meant (edge, from, to): the way into the court, a garden wall. */
  const meant: [number, number, number][] = [];
  let passages = area > 700 ? 1 + (area > 3600 ? 1 : 0) : 0;
  for (const i of order) {
    const e = edges[i];
    const free = e.hi - e.lo;
    if (free < MIN_WIDTH) continue;
    const base = depthOf(i);
    const deep = reach[i] - 7.5;
    // Draw a row of buildings, then stretch or squeeze it to the length there is.
    const row: { kind: RowKind; w: number }[] = [];
    let sum = 0, passage = -1;
    if (passages > 0 && free > 22 && reach[i] > 21) passage = 1;
    while (free - sum > MIN_WIDTH && row.length < 40) {
      if (passage >= 0 && row.length === passage) {
        row.push({ kind: 'passage', w: PASSAGE });
        sum += PASSAGE;
        passages--;
        passage = -1;
        continue;
      }
      const left = free - sum;
      const kind = rng.weighted<RowKind>([
        ['insula', 3 + o.density * 4 - o.wealth],
        ['shops', 0.4 + (1 - o.density) * 1.2],
        ['domus', o.wealth > 0.45 && deep > 24 && left > 15 ? o.wealth * 7 : 0],
        ['horrea', o.allowHorrea && o.wealth < 0.6 && deep > 22 && left > 27 ? 2.2 : 0],
        ['garden', left > 9 && row.length > 0 && o.density < 0.8 ? (0.85 - o.density) * 6 : 0],
      ]);
      const [w0, w1] = WIDTHS[kind];
      let w = rng.range(w0, w1);
      if (left - w < MIN_WIDTH + 2) w = left;
      if (w > w1 * 1.35 && w > MIN_WIDTH * 2) w = left / 2;
      row.push({ kind, w });
      sum += w;
    }
    if (!row.length) continue;
    const fixed = row.reduce((a, r) => a + (r.kind === 'passage' ? r.w : 0), 0);
    const k = (free - fixed) / Math.max(0.1, sum - fixed);
    let s = e.lo;
    for (let j = 0; j < row.length; j++) {
      const r = row[j];
      const w = r.kind === 'passage' ? r.w : r.w * k;
      const s0 = s, s1 = j === row.length - 1 ? e.hi : s + w;
      s = s1;
      const d0 = j === 0 ? e.loDir : e.v, d1 = j === row.length - 1 ? e.hiDir : e.v;
      if (r.kind === 'garden' || r.kind === 'passage') {
        meant.push([i, s0, s1]); // (closed below: a garden wall, a gate)
        continue;
      }
      const want = r.kind === 'domus' ? Math.min(deep, rng.range(25, 34)) : r.kind === 'horrea' ? Math.min(deep, rng.range(23, 31)) : r.kind === 'shops' ? Math.min(base, rng.range(8, 11)) : base * rng.range(0.86, 1);
      if (!tryLot(i, r.kind, s0, s1, d0, d1, want)) {
        // Too much for this place: two narrower houses, else the wall closes it.
        const m = (s0 + s1) / 2;
        if (s1 - s0 > 2 * MIN_WIDTH) {
          tryLot(i, 'insula', s0, m, d0, e.v, base);
          tryLot(i, 'insula', m, s1, e.v, d1, base);
        }
      }
    }
  }

  // ---- what is still open (a house that did not fit): smaller ones, each as deep as the ground behind lets it
  for (let i = 0; i < n; i++) {
    if (!o.front[i]) continue;
    for (const [g0, g1] of openStretches(poly, i, lots, 0.3)) {
      if (g1 - g0 < SMALL || meant.some(([e, s0, s1]) => e === i && Math.min(s1, g1) - Math.max(s0, g0) > 0.5)) continue;
      fillGap(i, g0, g1);
    }
  }

  function fillGap(i: number, g0: number, g1: number) {
    const count = Math.max(1, Math.round((g1 - g0) / 9)), w = (g1 - g0) / count;
    for (let j = 0; j < count; j++) {
      const s0 = g0 + j * w, s1 = s0 + w;
      if (tryWedge(i, s0, s1) || w < 2 * SMALL) continue;
      const m = (s0 + s1) / 2;
      tryWedge(i, s0, m);
      tryWedge(i, m, s1);
    }
  }

  /** A small house square to the street, each side as deep as it can go (its back may run askew). */
  function tryWedge(i: number, s0: number, s1: number): boolean {
    const e = edges[i], w = s1 - s0;
    const room = (s: number) => {
      const p = add(on(e, s), e.v, 0.05);
      let r = rayToPolygon(p, e.v, poly);
      for (const l of lots) r = Math.min(r, rayToPolygon(p, e.v, lotPoly(l) as Polygon));
      return Math.min(11, r);
    };
    const r0 = room(s0 + 0.06), r1 = room(s1 - 0.06);
    const p = on(e, s0), q = on(e, s1);
    for (let k = 1; k > 0.3; k *= 0.87) {
      const h1 = Math.min(r1 * k, r0 * k + w * 0.7), h0 = Math.min(r0 * k, h1 + w * 0.7);
      if (Math.min(h0, h1) < SHALLOW) return false;
      const t: Quad = [p, q, add(q, e.v, h1), add(p, e.v, h0)];
      if (fits(t)) {
        place('shops', i, t);
        return true;
      }
    }
    return false;
  }

  function tryLot(i: number, kind: LotKind, s0: number, s1: number, d0: Vec2, d1: Vec2, want: number): boolean {
    const e = edges[i];
    const w = s1 - s0;
    // A block no deeper than one house: the house runs through to the far street.
    const p = on(e, s0), q = on(e, s1);
    const r0 = rayToPolygon(add(p, d0, 0.05), d0, poly) + 0.05, r1 = rayToPolygon(add(q, d1, 0.05), d1, poly) + 0.05;
    const h0 = r0 * dot(d0, e.v), h1 = r1 * dot(d1, e.v);
    if (Math.max(h0, h1) < 14.5 && Math.min(h0, h1) > MIN_DEPTH && Math.abs(h0 - h1) < 0.8 * w) {
      const t: Quad = [p, q, add(q, d1, r1), add(p, d0, r0)];
      if (fits(t)) {
        place(kind === 'shops' ? 'shops' : 'insula', i, t);
        return true;
      }
    }
    let d = want;
    for (let k = 0; k < 9 && d >= MIN_DEPTH; k++, d *= 0.88) {
      const t = quadOf(e, s0, s1, d0, d1, d);
      if (!fits(t)) continue;
      const leans = Math.abs(dot(d0, e.u)) + Math.abs(dot(d1, e.u)) > 0.3;
      const kd: LotKind = kind === 'domus' ? (d > 21 && !leans ? 'domus' : 'insula') : kind === 'horrea' ? (d > 20 && !leans ? 'horrea' : 'insula') : kind === 'shops' || w < 7.5 || d < 7.5 ? 'shops' : 'insula';
      place(kd, i, t);
      return true;
    }
    return false;
  }

  sides(lots, poly);
  if (lots.length) closeRing(poly, o, lots, walls);
  return { lots, walls };
}

/** A garden behind its wall: walls all round, with a gate or two on the streets. */
export function gardenWalls(poly: Polygon, o: RingOptions): FrontWall[] {
  const walls: FrontWall[] = [];
  closeRing(poly, o, [], walls);
  for (const w of walls) w.open = false;
  return walls;
}

/** Frontage of each kind of building (m). */
const WIDTHS: Record<RowKind, [number, number]> = { passage: [PASSAGE, PASSAGE], insula: [11, 18], shops: [8, 12], domus: [15, 20], horrea: [27, 36], garden: [8, 15] };

function shoelace(p: Polygon): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return a / 2;
}

/**
 * Party walls and streets of every lot: a side is shared when a neighbouring building stands right
 * against it; a free side on the outline faces a street (or whatever lies there).
 */
export function sides(lots: LotPlan[], poly: Polygon) {
  for (const p of lots) {
    const q = lotPoly(p);
    const side = (i: number): { party: boolean; street: number } => {
      const a = q[i], b = q[(i + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ox = (b[1] - a[1]) / len, oz = -(b[0] - a[0]) / len;
      let hit = 0;
      for (const t of [0.15, 0.5, 0.85]) {
        const c: Vec2 = [a[0] + (b[0] - a[0]) * t + ox * 0.3, a[1] + (b[1] - a[1]) * t + oz * 0.3];
        if (lots.some((l) => l !== p && pointInLot(c, l, 0.02))) hit++;
      }
      if (hit) return { party: true, street: -1 };
      const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      for (let k = 0; k < poly.length; k++) {
        const c = poly[k], d = poly[(k + 1) % poly.length];
        const l = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1;
        if (distToSegment(m, c, d) < 0.8 && Math.abs(((d[0] - c[0]) * (b[0] - a[0]) + (d[1] - c[1]) * (b[1] - a[1])) / l / len) > 0.94) return { party: false, street: k };
      }
      return { party: false, street: -1 };
    };
    const R = side(1), B = side(2), L = side(3);
    p.party = { left: L.party, right: R.party, back: B.party };
    p.street = { left: L.street, right: R.street, back: B.street };
  }
}

/** The stretches of an edge that no lot stands on (arc lengths). */
export function openStretches(poly: Polygon, edge: number, lots: readonly LotPlan[], tol = 0.5): [number, number][] {
  const a = poly[edge], b = poly[(edge + 1) % poly.length];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], v: Vec2 = [-u[1], u[0]];
  const cover: [number, number][] = [];
  for (const l of lots) {
    const q = lotPoly(l);
    // The part of the lot within `tol` of the line.
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 4; i++) {
      const p = q[i], r = q[(i + 1) % 4];
      const px = p[0] - a[0], pz = p[1] - a[1], rx = r[0] - a[0], rz = r[1] - a[1];
      const ps = px * u[0] + pz * u[1], pd = px * v[0] + pz * v[1];
      const rs = rx * u[0] + rz * u[1], rd = rx * v[0] + rz * v[1];
      if (Math.abs(pd) <= tol) { lo = Math.min(lo, ps); hi = Math.max(hi, ps); }
      if ((pd <= tol) !== (rd <= tol)) { const s = ps + ((rs - ps) * (tol - pd)) / (rd - pd); lo = Math.min(lo, s); hi = Math.max(hi, s); }
    }
    if (hi > 0 && lo < len && hi > lo) cover.push([Math.max(0, lo), Math.min(len, hi)]);
  }
  cover.sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  let s = 0;
  for (const [c0, c1] of cover) {
    if (c0 > s + 0.05) out.push([s, c0]);
    s = Math.max(s, c1);
  }
  if (s < len - 0.05) out.push([s, len]);
  return out;
}

/** Walls along everything the houses leave open, each from house to house (or round a corner of the outline into the next wall). */
function closeRing(poly: Polygon, o: RingOptions, lots: LotPlan[], walls: FrontWall[]) {
  let gates = 0;
  const first = walls.length;
  const meet = (w: FrontWall, next: FrontWall) => Math.hypot(next.a[0] - w.b[0], next.a[1] - w.b[1]) < 0.8;
  const seed = () => (o.seed ^ Math.imul(walls.length + 31, 0x85ebca6b)) >>> 0;
  for (let e = 0; e < poly.length; e++) {
    const a = poly[e], b = poly[(e + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], v: Vec2 = [-u[1], u[0]];
    for (const [s0, s1] of openStretches(poly, e, lots)) {
      if (s1 - s0 < 0.35) continue;
      // Into the house at each end; past the corner where the outline bends inward (the two walls overlap there).
      const hollow = (i: number) => { const p = poly[(i + poly.length - 1) % poly.length], q = poly[i], r = poly[(i + 1) % poly.length]; return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) < 0; };
      const e0 = s0 > 0.05 ? 0.1 : hollow(e) ? 0.22 : 0, e1 = s1 < len - 0.05 ? 0.1 : hollow((e + 1) % poly.length) ? 0.22 : 0;
      const at = (s: number): Vec2 => [a[0] + u[0] * s + v[0] * INSET, a[1] + u[1] * s + v[1] * INSET];
      const passage = o.front[e] && Math.abs(s1 - s0 - PASSAGE) < 0.05;
      const w: FrontWall = { a: at(s0 - e0), b: at(s1 + e1), gate: passage || (o.front[e] && s1 - s0 >= 5.5 && gates < 2), seed: seed(), run: 0 };
      if (passage) w.open = o.wealth < 0.6;
      if (w.gate) gates++;
      if (avoidHit(w, o.avoid ?? [])) continue;
      const before = walls[walls.length - 1];
      w.run = walls.length > first && meet(before, w) ? before.run : w.seed;
      walls.push(w);
    }
  }
  // Round the first corner: the last wall takes up the first one's run.
  const last = walls.length - 1;
  if (last > first && meet(walls[last], walls[first])) {
    const from = walls[last].run, to = walls[first].run;
    for (let k = first; k < walls.length; k++) if (walls[k].run === from) walls[k].run = to;
  }
}

/** The wall stands this far inside the property line (its middle), so that its face is flush with the houses. */
const INSET = 0.23;

function avoidHit(w: FrontWall, avoid: Polygon[]): boolean {
  const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * 0.3, nz = (dx / l) * 0.3;
  const q: Quad = [[w.a[0] - nx, w.a[1] - nz], [w.b[0] - nx, w.b[1] - nz], [w.b[0] + nx, w.b[1] + nz], [w.a[0] + nx, w.a[1] + nz]];
  return avoid.some((av) => quadMeets(q, av));
}

