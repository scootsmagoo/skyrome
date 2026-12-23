/**
 * The wardrobe as cloth patterns. Every garment is cut flat the way the real one was (a tunic is two rectangles sewn
 * at the shoulders and sides, a paenula a bell cut from a segment of a circle, a toga a great curved sheet) and
 * settled on the reference body by solver.mjs. Lengths in metres on the 1.75 m man (s = 1).
 */
import { Cloth, rng } from './solver.mjs';

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const RAD = Math.PI / 180;
/** Degrees the arms hang out from the bind pose while cloth over them settles. */
const REST_ARM = 14;

/** Uneven waves round a ring (a seeded sum), so gathered cloth folds as by hand and not like a machine's pleats. */
function waves(seed, lo, hi, n = 5) {
  const r = rng(seed);
  const w = Array.from({ length: n }, () => ({ k: Math.round(lerp(lo, hi, r())), p: r() * Math.PI * 2, a: 0.5 + r() }));
  const sum = w.reduce((a, b) => a + b.a, 0);
  return (deg) => w.reduce((a, b) => a + (b.a * Math.sin(b.k * deg * RAD + b.p)) / sum, 0);
}

/** Periodic table {deg: value}, linear between (0 = the figure's left, 90 = front). */
export function periodic(table) {
  const ks = Object.keys(table).map(Number).sort((a, b) => a - b);
  return (deg) => {
    const a = ((((deg - ks[0]) % 360) + 360) % 360) + ks[0];
    let k = ks.length - 1;
    while (k > 0 && ks[k] > a) k--;
    const b = k + 1 < ks.length ? ks[k + 1] : ks[0] + 360;
    const f = (a - ks[k]) / (b - ks[k]);
    return lerp(table[ks[k]], table[ks[(k + 1) % ks.length]], f);
  };
}

/** Holds a row of particles inside a belt: a ring round the hull at height y that tightens from t0 to t1. */
function belt(body, y, ids, { out = 0.006, t0 = 0.3, t1 = 1.4, from = 0.4, pull = 0.15 } = {}) {
  const h = body.hull(y);
  return (x, t) => {
    const k = smooth(t0, t1, t);
    if (k <= 0) return;
    for (const i of ids) {
      const dx = x[i * 3], dz = x[i * 3 + 2] - h.zc;
      const r = Math.hypot(dx, dz) || 1e-6;
      const rmax = lerp(from, h.at(Math.atan2(dz, dx) / RAD) + out, k);
      if (r > rmax) {
        x[i * 3] = (dx / r) * rmax;
        x[i * 3 + 2] = h.zc + (dz / r) * rmax;
      }
      x[i * 3 + 1] += (y - x[i * 3 + 1]) * pull * k;
    }
  };
}

/**
 * The upper part of a tunic, from the shoulders to the belt with cloth to spare, which hangs over the belt (the
 * kolpos). Two rectangles sewn along the shoulders on either side of a slit for the head and down the sides below the
 * armholes; the width beyond the shoulders falls over the upper arms and makes the sleeves. The arms start raised
 * and come down as it settles, so the cloth gathers in the armpits by itself.
 */
export function top(body, { width, slit, beltY, spare = 0.04, armhole = 0.2, res = 0.0125, snug = 0 }) {
  const { L, s, J } = body;
  const c = new Cloth();
  const W = width * s;
  const y0 = J.neck[1] + 0.055 * s;
  const H = J.upperArmL[1] + 0.055 * s - beltY + spare * s;
  const nu = Math.round(W / res / 2) * 2;
  const nv = Math.round(H / res);
  const du = W / nu, dv = H / nv;
  const zc = J.upperArmL[2];
  const r = rng(5);
  const cuff = Math.round((armhole * s) / dv);
  const X = (i) => (i / nu - 0.5) * W;
  const at = (side) => (i, j) => {
    const x = X(i);
    // Open at the armholes (the arm goes through), closed at the side seams below them.
    const e = Math.max(j <= cuff ? 0.62 : 0, Math.sqrt(Math.max(0, 1 - Math.abs((2 * x) / W) ** 6)));
    const z = (side * 0.15 + (side > 0 ? 0.02 : -0.01)) * s * e * smooth(-0.02, 0.09, j * dv + (Math.abs(x) < slit * s * 0.5 ? 0.05 : 0));
    return [x + (r() - 0.5) * 1e-3, y0 - j * dv, zc + z + (r() - 0.5) * 2e-3];
  };
  const border = (i) => Math.min(i, nu - i) * du;
  const sleeve = (i) => (Math.abs(X(i)) > J.upperArmL[0] + 0.01 * s ? 4 : 3);
  const k = { bend: 0.02, bend2: 0.009, shear: 0.12 };
  const F = c.grid({ nu, nv, at: at(1), du: () => du, dv: () => dv, border: (i, j) => (j <= cuff ? border(i) : 9), part: (i, j) => (j <= cuff + 2 ? sleeve(i) : 3), outward: () => [0, 0, 1], ...k });
  const B = c.grid({
    nu, nv, at: at(-1), du: () => du, dv: () => dv,
    border: (i, j) => (j <= cuff ? border(i) : 9), part: (i, j) => (j <= cuff + 2 ? sleeve(i) : 3),
    id: (i, j) => ((j === 0 && Math.abs(X(i)) > slit * s * 0.5) || ((i === 0 || i === nu) && j > cuff) ? F(i, j) : -1),
    pat: (i, j) => [W + 0.1 + i * du, j * dv],
    outward: () => [0, 0, -1], ...k,
  });
  // Across the seams the cloth lies flat, as within a piece.
  for (let q = 1; q <= 2; q++) {
    for (let i = 0; i <= nu; i++) if (Math.abs(X(i)) > slit * s * 0.5) c.con.push(F(i, q), B(i, q), 2 * q * dv, 0.03);
    for (let j = cuff + 1; j <= nv; j++) c.con.push(F(q, j), B(q, j), 2 * q * du, 0.03, F(nu - q, j), B(nu - q, j), 2 * q * du, 0.03);
  }
  const ring = [];
  for (let i = 0; i <= nu; i++) ring.push(F(i, nv), B(i, nv));
  const cinch = belt(body, beltY + 0.008 * s, ring, { t0: 0.6, t1: 2.2, from: 0.35 });
  const ends = [];
  for (let i = 0; i <= nu; i++) if (Math.abs(Math.abs(X(i)) - slit * s * 0.5) < du * 0.75) ends.push([F(i, 0), Math.sign(X(i)) * slit * s * 0.47]);
  // The arms stop a little out from the ribs (room for cloth in the armpit); `unpose` turns the sleeves back.
  const down = (sx) => (t) => sx * RAD * lerp(75, REST_ARM, smooth(0.4, 2.8, t));
  return {
    cloth: c,
    unpose: REST_ARM,
    opt: {
      frames: 380,
      sub: 16,
      fields: [
        { sdf: body.trunk() },
        { sdf: body.armField('L'), joint: J.upperArmL, angle: down(1), friction: 0.02 },
        { sdf: body.armField('R'), joint: J.upperArmR, angle: down(-1), friction: 0.02 },
      ],
      hook: (x, t) => {
        cinch(x, t);
        // What goes under a stola lies close below its edge.
        if (snug && t > 1.6) {
          const kk = smooth(1.6, 3, t);
          for (let i = 0; i < x.length; i += 3) {
            const y = x[i + 1];
            if (y > snug + 0.02 || y < beltY || Math.abs(x[i]) > J.upperArmL[0] * 0.95) continue;
            const h = body.hullAt(y);
            const dz = x[i + 2] - h.zc, r = Math.hypot(x[i], dz) || 1e-6;
            const rm = Math.max(h.at(Math.atan2(dz, x[i]) / RAD) + lerp(0.1, 0.011, kk), 0.02);
            if (r > rm) {
              x[i] *= 1 + (rm / r - 1) * 0.3;
              x[i + 2] = h.zc + dz * (1 + (rm / r - 1) * 0.9);
            }
          }
        }
        // The ends of the slit keep their place on the shoulders: left free the whole tunic slides off one of them.
        for (const [i, x0] of ends) x[i * 3] += (x0 - x[i * 3]) * 0.2;
      },
      damp: (t) => (t < 3 ? 2 : lerp(2, 10, smooth(3, 5, t))),
      friction: 0.3,
      thick: snug ? 0.01 : 0.007,
    },
  };
}

/**
 * A skirt gathered at the belt. It starts already gathered: every row a ring of uneven soft pleats as long as the
 * pattern is wide there, close at the belt and opening toward the hem, which then only has to sag and settle. (Drawn in
 * by a tightening belt from a spread tube, the spare cloth lay down in one or two flat pleats.)
 */
export function skirt(body, { top: yt, hem, gather, flare, res = 0.0125, seed = 2, pleats = 24, out = 0.008, k = {}, frames = 200, c = new Cloth() }) {
  const h = body.hull(yt);
  let len = 0;
  for (let d = 0; d < 360; d++) len += h.r[d] * RAD;
  const Wt = len * gather, H = yt - hem;
  const nu = Math.round((Wt * lerp(1, flare, 0.6)) / res);
  const nv = Math.round(H / res);
  const width = (j) => Wt * lerp(1, flare, j / nv);
  const phase = waves(seed, 2, 6), size = waves(seed + 3, 3, 9);
  const r = rng(seed + 9);
  // What the rows lie on: the body's hull, never narrower than above.
  let base = Float32Array.from(h.r), zc = h.zc;
  const rows = [];
  const tight = Math.round((0.03 * body.s) / res);
  for (let j = 0; j <= nv; j++) {
    const y = yt - (j / nv) * H;
    if (y > body.L.crotch) {
      const b = body.hullAt(y);
      base = base.map((v, d) => Math.max(v, b.at(d) + (b.zc - zc) * Math.sin(d * RAD)));
    }
    const open = 0.05 * smooth(0, 1, j / nv);
    const ring = (amp) => {
      const pts = [];
      for (let q = 0; q < 1440; q++) {
        const d = q / 4;
        const f = 0.5 - 0.5 * Math.cos(pleats * d * RAD + 2.6 * phase(d));
        const R = base[Math.floor(d) % 360] + out + open + amp * f * (1 + 0.5 * size(d));
        pts.push([R * Math.cos(d * RAD), zc + R * Math.sin(d * RAD)]);
      }
      const cum = [0];
      for (let q = 1; q <= 1440; q++) cum.push(cum[q - 1] + Math.hypot(pts[q % 1440][0] - pts[q - 1][0], pts[q % 1440][1] - pts[q - 1][1]));
      return { pts, cum };
    };
    // Under the belt itself the pleats are pressed together.
    let lo = 0, hi = j <= tight ? 0.007 : 0.12;
    for (let it = 0; it < 14; it++) {
      const m = (lo + hi) / 2;
      if (ring(m).cum[1440] < width(j)) lo = m;
      else hi = m;
    }
    const { pts, cum } = ring((lo + hi) / 2);
    const row = [];
    for (let i = 0, q = 1; i < nu; i++) {
      const at = (i / nu) * cum[1440];
      while (q < 1440 && cum[q] < at) q++;
      const f = (at - cum[q - 1]) / Math.max(1e-9, cum[q] - cum[q - 1]);
      const A = pts[q - 1], B = pts[q % 1440];
      row.push([lerp(A[0], B[0], f), y, lerp(A[1], B[1], f)]);
    }
    rows.push(row);
  }
  const P = c.grid({
    nu, nv, wrap: true,
    at: (i, j) => rows[j][i].map((v) => v + (r() - 0.5) * 1e-3),
    du: (j) => width(j) / nu, dv: () => H / nv,
    pat: (i, j) => [(i / nu) * Wt * lerp(1, flare, 0.5), (j / nv) * H],
    border: (i, j) => (1 - j / nv) * H,
    part: 0, bend: 0.03, bend2: 0.015, shear: 0.08, ...k,
  });
  const pins = new Map();
  for (let j = 0; j <= tight; j++)
    for (let i = 0; i < nu; i++) {
      const q = rows[j][i];
      pins.set(P(i, j), () => q);
    }
  return { cloth: c, opt: { frames, pins, fields: [{ sdf: body.trunk() }], damp: (t) => (t < 1.5 ? 3 : lerp(3, 10, smooth(1.5, 3, t))), friction: 0.04, thick: 0.006, self: 0.008 } };
}

/**
 * Cloth hanging from a line on the body: `line(f)` (f 0..1 across) = the pinned point; the pattern is a fan, `flare`
 * times wider at the hem than along the line; it starts spread outward from the line at `slope` and falls.
 */
export function hang(body, { line, closed, len, gather = 1, flare, res = 0.014, seed = 3, folds = [5, 13], slope = 0.35, part = 1, pin = () => true, k = {}, wave = 0.03, bordered = true, dir }) {
  const c = new Cloth();
  return { cloth: c, P: hangInto(c, body, { line, closed, len, gather, flare, res, seed, folds, slope, part, pin, k, wave, bordered, dir }) };
}

export function hangInto(c, body, { line, closed, len, gather = 1, flare, res = 0.014, seed = 3, folds = [5, 13], slope = 0.35, part = 1, pin = () => true, k = {}, wave = 0.03, bordered = true, dir }) {
  const N = 400;
  const pts = Array.from({ length: N + 1 }, (_, i) => line(i / N));
  const cum = [0];
  for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(...pts[i].map((v, q) => v - pts[i - 1][q])));
  const Lc = cum[N];
  const along = (f) => {
    const d = f * Lc;
    let i = 1;
    while (i < N && cum[i] < d) i++;
    const t = (d - cum[i - 1]) / Math.max(1e-9, cum[i] - cum[i - 1]);
    return pts[i - 1].map((v, q) => lerp(v, pts[i][q], t));
  };
  const Wt = Lc * gather;
  let Lmax = 0;
  for (let i = 0; i <= 100; i++) Lmax = Math.max(Lmax, len(along(i / 100), i / 100));
  const nu = Math.round((Wt * lerp(1, flare, 0.6)) / res);
  const nv = Math.round(Lmax / res);
  const width = (v) => Wt * lerp(1, flare, v / Lmax);
  const T = Array.from({ length: nu + 1 }, (_, i) => along(i / nu));
  const Ls = T.map((p, i) => len(p, i / nu));
  const wv = waves(seed, ...folds);
  const r = rng(seed + 31);
  const zc = (y) => body.axis(y);
  const D = T.map((p, i) => {
    if (dir) return dir(p, i / nu);
    const z = p[2] - zc(Math.min(p[1], body.L.neckBase));
    const l = Math.hypot(p[0], z) || 1;
    return [p[0] / l, z / l];
  });
  const pins = new Map();
  const P = c.grid({
    nu, nv, wrap: closed,
    at: (i, j) => {
      const v = (j / nv) * Ls[i];
      const deg = (i / nu) * 360;
      const e = wave * wv(deg) * smooth(0, 0.35, j / nv);
      const cs = Math.cos(Math.atan(slope)), sn = Math.sin(Math.atan(slope));
      return [T[i][0] + D[i][0] * v * cs + (r() - 0.5) * 1e-3, T[i][1] - v * sn + e + (r() - 0.5) * 1e-3, T[i][2] + D[i][1] * v * cs];
    },
    du: (j) => width((j / nv) * Lmax) / nu, dv: (i) => Ls[Math.min(i, nu)] / nv,
    pat: (i, j) => [(i / nu) * Wt * lerp(1, flare, 0.5), (j / nv) * Ls[i]],
    border: (i, j) => (bordered ? (1 - j / nv) * Ls[i] : 9),
    part, bend: 0.06, bend2: 0.05, shear: 0.2, ...k,
  });
  for (let i = 0; i < (closed ? nu : nu + 1); i++) if (pin(i / nu, T[i])) pins.set(P(i, 0), () => T[i]);
  P.pins = pins;
  P.nu = nu;
  P.nv = nv;
  P.at0 = T;
  return P;
}

/** A closed or open smooth curve through points laid on the skin. */
export function spline(body, keys, { closed = true, out = 0.012 } = {}) {
  const m = keys.length;
  const at = (i) => (closed ? keys[((i % m) + m) % m] : keys[Math.min(m - 1, Math.max(0, i))]);
  return (f) => {
    const u = f * (closed ? m : m - 1);
    const i = Math.min(Math.floor(u), (closed ? m : m - 1) - 1);
    const t = u - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const p = [0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t));
    return out === null ? p : body.onSkin(p, out);
  };
}

/**
 * What a cloak hangs over: the arms at the sides and the hollows between them and the ribs, as one rounded body (an
 * upright ellipse from the wrists to the shoulders). Without it the cloth is drawn in between arm and ribs.
 */
function cloakForm(body, { half = 0.262, deep = 0.1, side = 0 } = {}) {
  const { s, J } = body;
  const y1 = J.upperArmL[1] + 0.012 * s, y0 = J.handL[1] - 0.03 * s, zc = J.upperArmL[2];
  return {
    sdf: {
      at(x, y, z, g) {
        // A dome over the shoulders, straight below them; it thins away under the wrists.
        const up = Math.max(0, (y - (y1 - 0.07 * s)) / (0.07 * s));
        const lo = Math.max(0, (y0 - y) / (0.1 * s));
        if (up >= 1 || lo >= 1) return 1;
        if (side * x < 0) return 1;
        const k = Math.sqrt(1 - up * up) * (1 - lo);
        const a = half * s * (0.8 + 0.2 * k), b = deep * s * k;
        if (b < 1e-3) return 1;
        const ex = x / a, ez = (z - zc) / b;
        const r = Math.hypot(ex, ez);
        if (r > 1.3 || r < 1e-6) return 1;
        g[0] = ex / a;
        g[1] = up > 0 ? (0.9 * up) / (0.07 * s) : 0;
        g[2] = ez / b;
        return ((r - 1) * r) / Math.hypot(ex / a, ez / b);
      },
    },
    friction: 0.05,
  };
}

const armsStill = (body) => ['L', 'R'].map((sd) => ({ sdf: body.armField(sd), friction: 0.05 }));
const degOf = (body) => (p) => Math.atan2(p[2] - body.axis(Math.min(p[1], body.L.neckBase)), p[0]) / RAD;
const settling = (t0, t1, d0 = 2.5, d1 = 10) => (t) => (t < t0 ? d0 : lerp(d0, d1, smooth(t0, t1, t)));

/** The top of the shoulder at x: where a cloak's or a toga's edge lies over it. */
function over(body, x, z = body.J.upperArmL[2]) {
  const h = body.trunkGrid.raycast(x, body.L.neckBase + 0.1, z, 0, -1, 0, 0.5);
  return [x, h < 0 ? body.J.upperArmL[1] + 0.05 * body.s : body.L.neckBase + 0.1 - h, z];
}

/** The paenula: a bell of heavy wool cut from a segment of a circle, closed down the front, and its hood on the back. */
export function paenula(body, layers) {
  const { L, s } = body;
  const n = L.neckBase;
  const keys = [];
  for (let a = 0; a < 360; a += 30) keys.push(body.surface(n - (a > 45 && a < 135 ? 0.055 : a > 200 && a < 340 ? 0.01 : 0.016) * s, a));
  const line = spline(body, keys, { out: 0.024 });
  const long = periodic({ 0: 0.84, 40: 0.92, 90: 1.04, 140: 0.92, 180: 0.84, 225: 1.0, 270: 1.1, 315: 1.0 });
  const deg = degOf(body);
  const c = new Cloth();
  const P = hangInto(c, body, { line, closed: true, len: (p) => long(deg(p)) * s, flare: 3.4, gather: 1.12, slope: 0.6, folds: [7, 14], bordered: false, k: { bend: 0.03, bend2: 0.02, shear: 0.15 }, wave: 0.06 });
  // The hood lies on the back as a bag: a band of cloth held at the neckline along both its edges, sagging between.
  const arc = (f) => {
    const p = line((lerp(196, 344, f) / 360 + 1) % 1);
    return p;
  };
  const nu = 52, nv = 40, w = 0.62 * s;
  const T = Array.from({ length: nu + 1 }, (_, i) => arc(i / nu));
  const zc = body.axis(n);
  const sag = (i) => lerp(0.1, 0.5, Math.max(0, Math.sin((Math.PI * i) / nu)) ** 0.8) * s;
  const H = hangGrid(c, {
    nu, nv, part: 2,
    at: (i, j) => {
      const [x, y, z] = T[i];
      const l = Math.hypot(x, z - zc);
      const v = j / nv;
      const o = 0.006 + 0.03 * Math.sin(Math.PI * v) + 0.014 * v;
      return [x + (x / l) * o, y + 0.012 * s * v - Math.sin(Math.PI * v) * sag(i) * 0.42, z + ((z - zc) / l) * (o + Math.sin(Math.PI * v) * 0.02)];
    },
    du: () => w / nu, dv: (i) => sag(i) / nv, k: { bend: 0.05, bend2: 0.03, shear: 0.15 },
    outward: (p) => [p[0], 0, p[2] - zc],
  });
  const pins = P.pins;
  for (let i = 0; i <= nu; i++)
    for (const j of [0, nv]) {
      const q = c.x[H(i, j)].slice();
      pins.set(H(i, j), () => q);
    }
  return { cloth: c, opt: { frames: 380, pins, fields: [{ sdf: layers }, ...armsStill(body), cloakForm(body)], damp: settling(2.5, 5), friction: 0.12, thick: 0.009, self: 0.01 } };
}

const hangGrid = (c, { nu, nv, at, du, dv, part, k, outward, border }) => c.grid({ nu, nv, at, du, dv, pat: (i, j) => [i * du(j), j * dv(i, j)], part, outward, border, ...k });

/** A tube gathered at both edges (the stola above its belt), a little longer than the gap it fills. */
function tubeInto(c, body, { y0, y1, gather, slack, out, res = 0.0125, seed = 21, part }) {
  const a = body.hull(y0), b = body.hull(y1);
  const nv = Math.max(6, Math.round(((y1 - y0) * slack) / res));
  let len = 0;
  for (let d = 0; d < 360; d++) len += a.r[d] * RAD;
  const nu = Math.round((len * gather) / res);
  const r = rng(seed);
  const P = c.grid({
    nu, nv, wrap: true, part,
    at: (i, j) => {
      const deg = (i / nu) * 360, t = j / nv;
      const R = lerp(b.at(deg), a.at(deg), t) + out + 0.02 + 0.02 * Math.sin(Math.PI * t) + (r() - 0.5) * 2e-3;
      return [R * Math.cos(deg * RAD), lerp(y1, y0, t), lerp(b.zc, a.zc, t) + R * Math.sin(deg * RAD)];
    },
    du: () => (len * gather) / nu, dv: () => ((y1 - y0) * slack) / nv,
    pat: (i, j) => [(i / nu) * len * gather + 3, (j / nv) * (y1 - y0) * slack],
    border: (i, j) => (j / nv) * (y1 - y0) * slack,
    bend: 0.02, bend2: 0.008, shear: 0.12,
  });
  const hi = [], lo = [];
  for (let i = 0; i < nu; i++) {
    hi.push(P(i, 0));
    lo.push(P(i, nv));
  }
  const f = belt(body, y1, hi, { out, t0: 0, t1: 0.8, from: 0.3, pull: 0.5 }), g = belt(body, y0, lo, { out, t0: 0, t1: 0.8, from: 0.3, pull: 0.5 });
  return (x, t) => {
    f(x, t);
    g(x, t);
  };
}

/** The stola: a slip of fine wool to the instep, belted high under the bust, hung from two narrow shoulder bands. */
export function stola(body, layers) {
  const { L, s, J } = body;
  const y = L.chest - 0.045 * s, y1 = L.armpit + 0.02 * s;
  const { cloth, opt } = skirt(body, { top: y, hem: L.ankle + 0.006 * s, gather: 1.75, flare: 1.15, pleats: 22, out: 0.012 });
  const tube = tubeInto(cloth, body, { y0: y, y1, gather: 1.18, slack: 1.05, out: 0.017, part: 5 });
  const pins = opt.pins;
  for (const sx of [1, -1]) {
    const x0 = sx * J.upperArmL[0] * 0.62, w = 0.03 * s;
    const front = body.grid.raycast(x0, y1, 0.6, 0, 0, -1, 1.2), back = body.grid.raycast(x0, y1, -0.6, 0, 0, 1, 1.2);
    const zf = 0.6 - front, zb = -0.6 + back, zc = J.upperArmL[2], yt = over(body, x0)[1];
    const line = spline(body, [[x0, y1 - 0.02, zf + 0.016], [x0, lerp(y1, yt, 0.6), lerp(zf, zc, 0.35)], [x0, yt, zc], [x0, lerp(y1, yt, 0.6), lerp(zb, zc, 0.35)], [x0, y1 - 0.02, zb - 0.016]], { closed: false, out: null });
    const n = 24;
    let long = 0;
    for (let i = 1; i <= 100; i++) long += Math.hypot(...line(i / 100).map((v, k) => v - line((i - 1) / 100)[k]));
    // Laid on what is worn under it, then drawn smooth along its length.
    const lay = (dx) => {
      const g = [0, 0, 0];
      let row = Array.from({ length: n + 1 }, (_, i) => {
        const e = line(i / n);
        const q = i === 0 || i === n ? e : body.onSkin(e, 0.012);
        q[0] = e[0] + dx;
        for (let k = 0; k < 80; k++) {
          const d = layers.at(...q, g) - 0.013, l = Math.hypot(...g);
          if (Math.abs(d) < 5e-4 || l < 1e-9 || d > 0.03) break;
          for (let m = 1; m < 3; m++) q[m] -= (g[m] / l) * d * 0.5;
        }
        return q;
      });
      for (let p = 0; p < 6; p++) row = row.map((q, i) => (i === 0 || i === n ? q : q.map((v, k) => 0.5 * v + 0.25 * (row[i - 1][k] + row[i + 1][k]))));
      return row;
    };
    const rows = [lay(-w / 2), lay(0), lay(w / 2)];
    const P = cloth.grid({
      nu: n, nv: 2, part: 6, bend: 0, bend2: 0, at: (i, j) => rows[sx > 0 ? j : 2 - j][i],
      du: () => long / n, dv: () => w / 2, pat: (i, j) => [6 + (i * long) / n, (j * w) / 2], outward: (a) => [0, Math.max(0, a[1] - y1) * 6, a[2] - zc],
    });
    for (let i = 0; i <= n; i++) for (let j = 0; j <= 2; j++) {
      const q = cloth.x[P(i, j)].slice();
      pins.set(P(i, j), () => q);
    }
  }
  const h = opt.hook;
  return { cloth, opt: { ...opt, pins, fields: [{ sdf: layers }], hook: (x, t) => {
    h?.(x, t);
    tube(x, t);
  } } };
}

/** The palla: a wide mantle over both shoulders, open low on the breast, longest down the left side. */
export function palla(body, layers) {
  const { L, s, J } = body;
  const n = L.neckBase, sx = J.upperArmL[0], zc = body.axis(n);
  const line = spline(body, [
    over(body, sx * 0.66),
    body.surface(n - 0.08 * s, 55),
    body.surface(n - 0.135 * s, 95),
    body.surface(n - 0.08 * s, 128),
    over(body, -sx * 0.66),
    body.surface(n - 0.04 * s, 235),
    body.surface(n - 0.05 * s, 270),
    body.surface(n - 0.04 * s, 305),
  ], { out: 0.02 });
  const long = periodic({ 0: 0.98, 30: 0.86, 60: 0.6, 90: 0.52, 120: 0.56, 180: 0.62, 230: 0.8, 270: 0.9, 310: 0.9, 340: 0.96 });
  const deg = degOf(body);
  const { cloth, P } = hang(body, { line, closed: true, len: (p) => long(deg(p)) * s, gather: 1.25, flare: 2.1, slope: 0.6, seed: 13, folds: [8, 17], wave: 0.05, k: { bend: 0.025, bend2: 0.012, shear: 0.13 } });
  return { cloth, opt: { frames: 380, pins: P.pins, fields: [{ sdf: layers }, ...armsStill(body), cloakForm(body)], damp: settling(2.5, 5), friction: 0.1, thick: 0.008, self: 0.01 } };
}

/** Sagum and lacerna: a rectangle of wool round the shoulders, pinned on the right one, open down the right side. */
export function cloak(body, layers, { length, k, seed = 23 }) {
  const { L, s, J } = body;
  const n = L.neckBase, sx = J.upperArmL[0], zc = body.axis(n);
  const line = spline(body, [
    [-sx * 0.82, over(body, -sx * 0.82)[1] - 0.02 * s, zc + 0.05],
    body.surface(n - 0.08 * s, 120),
    body.surface(n - 0.075 * s, 90),
    body.surface(n - 0.045 * s, 45),
    over(body, sx * 0.72),
    body.surface(n - 0.02 * s, 315),
    body.surface(n - 0.03 * s, 270),
    body.surface(n - 0.02 * s, 225),
    [-sx * 0.86, over(body, -sx * 0.86)[1] - 0.012 * s, zc - 0.03],
  ], { closed: false, out: 0.02 });
  const { cloth, P } = hang(body, { line, closed: false, len: (p, f) => (length - 0.16 * Math.abs(f - 0.55) ** 2) * s, gather: 1.35, flare: 1.7, slope: 0.7, seed, folds: [9, 19], wave: 0.05, k });
  return { cloth, opt: { frames: 380, pins: P.pins, fields: [{ sdf: layers }, ...armsStill(body), cloakForm(body)], damp: settling(2.5, 5), friction: 0.1, thick: 0.008, self: 0.01 } };
}

/** The toga's lower part, settled first: wound round the hips to the instep, under the mantle. */
export function togaWrap(body) {
  const { L, s } = body;
  return skirt(body, { top: L.waist + 0.01 * s, hem: L.ankle + 0.012 * s, gather: 1.6, flare: 1.15, out: 0.016, pleats: 17, k: { bend: 0.04, bend2: 0.02 }, res: 0.014 });
}

/**
 * The Imperial toga's mantle: from the toga line (over the left shoulder, across the back, under the right arm, up over
 * the breast) the great curved sheet falls over the left arm, to the calves behind and, in front, in the sinus: there
 * the line is not tied and the cloth has length to spare between the hip and the shoulder, so it hangs in the swags.
 * `velata`: the back edge is drawn over the head, as for a sacrifice.
 */
export function toga(body, layers, { velata = false } = {}) {
  const { L, s, J } = body;
  const n = L.neckBase, sx = J.upperArmL[0], zc = body.axis(n), h = J.head;
  const keys = velata
    ? [
        over(body, sx * 0.66),
        [0.078 * s, h[1] - 0.03 * s, h[2] - 0.012 * s],
        [0.092 * s, h[1] + 0.075 * s, h[2] + 0.012 * s],
        [0, body.height - 0.006 * s, h[2] + 0.05 * s],
        [-0.092 * s, h[1] + 0.075 * s, h[2] + 0.012 * s],
        [-0.078 * s, h[1] - 0.03 * s, h[2] - 0.012 * s],
        over(body, -sx * 0.66),
        body.surface(L.chest + 0.01 * s, 125),
        body.surface(L.chest - 0.06 * s, 90),
        body.surface(n - 0.09 * s, 45),
      ]
    : [
        over(body, sx * 0.66),
        body.surface(n - 0.09 * s, 45),
        body.surface(L.chest - 0.06 * s, 90),
        body.surface(L.waist + 0.07 * s, 135),
        body.surface(L.waist + 0.01 * s, 180),
        body.surface(L.waist + 0.06 * s, 225),
        body.surface(L.chest - 0.03 * s, 270),
        body.surface(n - 0.07 * s, 315),
      ];
  const line = spline(body, keys, { out: velata ? 0.026 : 0.022 });
  const deg = degOf(body);
  const long = periodic(velata ? { 0: 0.8, 40: 0.74, 90: 0.88, 130: 0.84, 180: 0.62, 270: 0.95 } : { 0: 0.86, 40: 0.8, 90: 0.86, 130: 0.8, 175: 0.66, 225: 0.76, 270: 0.98, 320: 1.08 });
  const above = (p) => velata && p[1] > n + 0.035 * s;
  const len = (p) => (above(p) ? p[1] - (L.knee - 0.08 * s) : long(deg(p)) * s);
  const dir = velata
    ? (p) => {
        if (!above(p)) {
          const z = p[2] - zc, l = Math.hypot(p[0], z) || 1;
          return [p[0] / l, z / l];
        }
        const l = Math.hypot(p[0] * 0.6, 0.12) || 1;
        return [(p[0] * 0.6) / l, -0.12 / l];
      }
    : undefined;
  const tied = (f, p) => {
    if (velata) return true;
    const a = (deg(p) + 360) % 360;
    return !(a > 72 && a < 160);
  };
  const { cloth, P } = hang(body, { line, closed: true, len, gather: velata ? 1.15 : 1.3, flare: 1.5, slope: 0.7, seed: 11, folds: [8, 17], wave: 0.05, pin: tied, dir, res: 0.015, k: { bend: 0.03, bend2: 0.015, shear: 0.12 } });
  // The right arm is out of the way (it is free of the toga), the left one carries the cloth.
  return {
    cloth,
    opt: {
      frames: 420, pins: P.pins,
      fields: [{ sdf: layers }, { sdf: body.armField('L'), friction: 0.05 }, cloakForm(body, { side: 1 })],
      damp: settling(3, 5.5), friction: 0.15, thick: 0.008, self: 0.01,
    },
  };
}
