/**
 * Block outlines (pure). The planner finds a block as a set of 2 m raster cells; its property line
 * is not the staircase of those cells but the line of what bounds it: parallel to the street in
 * front, `off` metres from its axis, the edge of a square, the apron of a monument. So every step of
 * the raster boundary is moved onto the feature it faces, straight runs are kept straight, and two
 * runs meet in the corner their lines make. (Simplified raster outlines left 2 m jogs along every
 * street that does not run due north or east: the houses stood off the line, at its jogs' angles.)
 */
import { cleanRing, distToSeg, signedArea, simplifyRing, type Grid, type Pt } from './raster';

/** What lies outside a stretch of a block's boundary. Two stretches of one feature join; `null` = open ground with no line of its own. */
export interface Feature {
  /** Same key = same feature. */
  key: string;
  /** The line (a polyline, or a closed ring) and how far from it the property line runs. */
  line: readonly Pt[];
  closed: boolean;
  off: number;
}

interface Run {
  key: string | null;
  pts: Pt[];
}

/** Nearest point of a line to p, moved out to `off` from it on p's side. */
function onto(f: Feature, p: Pt): Pt {
  const L = f.line, n = L.length;
  let bd = Infinity, bx = p[0], bz = p[1];
  for (let i = 0; i < (f.closed ? n : n - 1); i++) {
    const a = L[i], b = L[(i + 1) % n];
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    if (l2 < 1e-9) continue;
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const x = a[0] + dx * t, z = a[1] + dz * t, d = (x - p[0]) ** 2 + (z - p[1]) ** 2;
    if (d < bd) { bd = d; bx = x; bz = z; }
  }
  const d = Math.sqrt(bd);
  if (f.off === 0) return [bx, bz];
  if (d < 1e-6) return p;
  return [bx + ((p[0] - bx) / d) * f.off, bz + ((p[1] - bz) / d) * f.off];
}

function dp(pts: readonly Pt[], tol: number): Pt[] {
  if (pts.length <= 2) return pts.slice() as Pt[];
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop()!;
    let best = -1, bi = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const d = distToSeg(pts[i][0], pts[i][1], pts[i0][0], pts[i0][1], pts[i1][0], pts[i1][1]);
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([i0, bi], [bi, i1]); }
  }
  return pts.filter((_, i) => keep[i]) as Pt[];
}

/** Lines a0→a1 and b0→b1 met. */
function meet(a0: Pt, a1: Pt, b0: Pt, b1: Pt): Pt | null {
  const rx = a1[0] - a0[0], rz = a1[1] - a0[1], sx = b1[0] - b0[0], sz = b1[1] - b0[1];
  const den = rx * sz - rz * sx, l = Math.hypot(rx, rz) * Math.hypot(sx, sz);
  if (l < 1e-9 || Math.abs(den) / l < 0.17) return null; // (nearly one line)
  const t = ((b0[0] - a0[0]) * sz - (b0[1] - a0[1]) * sx) / den;
  return [a0[0] + rx * t, a0[1] + rz * t];
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Edges shorter than this (m) are worked into their neighbours. */
const SHORT = 3.2;
/** A corner sharper than this (cosine of the interior angle) is cut off square: no house fits into it. */
const SHARP = Math.cos((52 * Math.PI) / 180);
/** The front the cut leaves (m). */
const NOSE = 5.5;

/**
 * The property line of a raster loop (positive orientation). `featureAt(inside, outside)` names what
 * lies outside a boundary step. Falls back to the simplified raster loop when the result is not a
 * sound outline of the same block.
 */
export function vectorOutline(g: Grid, loop: readonly Pt[], featureAt: (outside: number, x: number, z: number) => Feature | null): Pt[] {
  const plain = cleanRing(simplifyRing(loop, 1.5), 0.3);
  const c = g.cell;
  // One point per 2 m step of the boundary, on its feature.
  const steps: { key: string | null; p: Pt }[] = [];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    const L = dist(a, b), n = Math.max(1, Math.round(L / c));
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    for (let k = 0; k < n; k++) {
      const x = a[0] + ux * c * (k + 0.5), z = a[1] + uz * c * (k + 0.5);
      const f = featureAt(g.index(x + uz * c * 0.5, z - ux * c * 0.5), x, z);
      let p: Pt = [x, z];
      if (f) {
        p = onto(f, p);
        // (a feature that would drag the line more than a cell is not what bounds this step)
        if (dist(p, [x, z]) > 2.4) { steps.push({ key: null, p: [x, z] }); continue; }
      }
      steps.push({ key: f?.key ?? null, p });
    }
  }
  if (steps.length < 6) return plain;
  // Runs of one feature, starting at a change; a single odd step between two of one feature belongs to it.
  for (let i = 0; i < steps.length; i++) {
    const a = steps[(i + steps.length - 1) % steps.length], b = steps[i], d = steps[(i + 1) % steps.length];
    if (b.key !== a.key && a.key !== null && a.key === d.key) { b.key = a.key; b.p = [(a.p[0] + d.p[0]) / 2, (a.p[1] + d.p[1]) / 2]; }
  }
  let s0 = steps.findIndex((s, i) => s.key !== steps[(i + steps.length - 1) % steps.length].key);
  if (s0 < 0) s0 = 0;
  let runs: Run[] = [];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[(s0 + i) % steps.length];
    const r = runs[runs.length - 1];
    if (r && r.key === s.key) r.pts.push(s.p);
    else runs.push({ key: s.key, pts: [s.p] });
  }
  // One stray step between two different features is only their corner.
  if (runs.length > 3) runs = runs.filter((r) => r.pts.length > 1);
  if (!runs.length) return plain;
  for (const r of runs) r.pts = dp(r.pts, r.key === null ? 1.1 : 0.45);
  // Join the runs where their lines meet.
  const m = runs.length;
  const corner = runs.map((r, i) => {
    const A = r.pts, B = runs[(i + 1) % m].pts;
    const x = m > 1 && A.length > 1 && B.length > 1 ? meet(A[A.length - 2], A[A.length - 1], B[0], B[1]) : null;
    return x && dist(x, A[A.length - 1]) < 7 && dist(x, B[0]) < 7 ? x : null;
  });
  const ring: Pt[] = [];
  runs.forEach((r, i) => {
    if (!corner[(i + m - 1) % m]) ring.push(r.pts[0]);
    ring.push(...r.pts.slice(1, -1), corner[i] ?? r.pts[r.pts.length - 1]);
  });
  let out = cleanRing(ring, 0.3);
  out = dropShort(out);
  out = nose(out);
  out = cleanRing(out, 0.3);
  const a0 = signedArea(loop), a1 = signedArea(out);
  if (out.length < 3 || a1 < a0 * 0.7 || a1 > a0 * 1.25 || !isSimple(out)) return plain;
  return out;
}

/** Work short edges into their neighbours: extend the two lines to their corner, or drop the vertex that costs least. */
function dropShort(ring: Pt[]): Pt[] {
  let out = ring;
  for (let guard = 0; guard < 40 && out.length > 4; guard++) {
    const n = out.length;
    let k = -1, kl = SHORT;
    for (let i = 0; i < n; i++) {
      const l = dist(out[i], out[(i + 1) % n]);
      if (l < kl) { kl = l; k = i; }
    }
    if (k < 0) break;
    const p = out[(k + n - 1) % n], a = out[k], b = out[(k + 1) % n], q = out[(k + 2) % n];
    const x = meet(p, a, b, q);
    const next = out.slice();
    // (their corner, unless it lies out in the street or eats into the neighbours)
    if (x && dist(x, a) < 4 && dist(x, b) < 4) {
      next[k] = x;
      next.splice((k + 1) % n, 1);
    } else {
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      next[k] = mid;
      next.splice((k + 1) % n, 1);
    }
    out = next;
  }
  return out;
}

/** Cut off corners too sharp for a house, square across. */
function nose(ring: Pt[]): Pt[] {
  let out = ring;
  for (let guard = 0; guard < 8; guard++) {
    const n = out.length;
    let cut = false;
    for (let i = 0; i < n && !cut; i++) {
      const a = out[(i + n - 1) % n], b = out[i], d = out[(i + 1) % n];
      const la = dist(a, b), ld = dist(d, b);
      const u: Pt = [(a[0] - b[0]) / la, (a[1] - b[1]) / la], w: Pt = [(d[0] - b[0]) / ld, (d[1] - b[1]) / ld];
      const cos = u[0] * w[0] + u[1] * w[1];
      const convex = (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) > 0;
      if (!convex || cos < SHARP) continue;
      const half = Math.acos(Math.min(1, cos)) / 2;
      const s = Math.min(NOSE / 2 / Math.max(0.02, Math.sin(half)), la * 0.9, ld * 0.9);
      out = [...out.slice(0, i), [b[0] + u[0] * s, b[1] + u[1] * s] as Pt, [b[0] + w[0] * s, b[1] + w[1] * s] as Pt, ...out.slice(i + 1)];
      cut = true;
    }
    if (!cut) break;
  }
  return out;
}

export function isSimple(ring: readonly Pt[]): boolean {
  const n = ring.length;
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = ring[j], d = ring[(j + 1) % n];
      if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return false;
    }
  }
  return true;
}
