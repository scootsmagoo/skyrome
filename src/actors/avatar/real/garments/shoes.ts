/**
 * Shoes measured on the feet of the body: calcei (a closed upper that hides the toes, up over the ankle), caligae
 * (a nailed sole, a closed heel, straps over the instep laced down the middle and tied round the ankle) and soleae (a
 * sole, a strap across the foot and one round the ankle). They used to be colours painted on the foot's vertices,
 * which showed the toes through the leather and saw-toothed every strap.
 *
 * Everything is built from rings: the outline of the foot in a plane, found by rays from outside it, drawn taut so
 * leather bridges the gaps between toes. The planes stand upright along the foot, turn about a line in front of the
 * ankle, and lie level round the leg. A shoe vertex takes the skin weights of the point of the foot under it. That is a
 * dozen milliseconds, so each kind is made once on the reference body; a person's pair follows their feet (`fitShoes`).
 */
import type * as THREE from 'three';
import { B, type Rig } from '../../rig';
import { SURF } from '../../SkinBuilder';
import { srgb } from '../../build/common';
import type { Sex } from '../../../appearance';
import type { BodyArrays } from '../morph';
import { refRig } from '../refs';
import { bodyTemplate } from './baked';
import { TriGrid, topFour, type NearestHit } from './bind';
import type { ShellPiece } from './fit';

export type Footwear = 'calcei' | 'caligae' | 'soleae';

/** Whether a LOD wears shoes of its own (farther off they stay painted on the foot: paint.ts). */
export function wearsShoes(footwear: string, lod: number): footwear is Footwear {
  return lod <= 1 && (footwear === 'calcei' || footwear === 'caligae' || footwear === 'soleae');
}

/** The foot in its own frame: x across, y up, a forward from the ankle joint (m). */
interface Foot {
  x: number;
  z: number;
  s: number;
  grid: TriGrid;
  /** The body triangle behind each of the grid's. */
  ids: number[];
  /** Tip of the toes and back of the heel (a), in metres before the ankle joint. */
  tip: number;
  heel: number;
  /** The underside of the foot (y). */
  low: number;
}

interface Ring {
  /** seg points (x, y, z), theta from the figure's left round over the top / front. */
  p: Float32Array;
  /** The plane's normal, along the foot and up the leg. */
  n: [number, number, number];
  c: [number, number, number];
}

const FOOT_BONES = new Set([B.footL, B.toeL, B.shinL, B.footR, B.toeR, B.shinR]);

function footOf(body: BodyArrays, index: ArrayLike<number>, rig: Rig, side: 1 | -1): Foot {
  const s = rig.s;
  const j = (side > 0 ? B.footL : B.footR) * 3;
  const top = rig.joints[j + 1] + 0.16 * s;
  const own = (v: number) => body.position[v * 3] * side > 0 && FOOT_BONES.has(body.skinIndex[v * 4]);
  const tri: number[] = [];
  const ids: number[] = [];
  let tip = -Infinity;
  let heel = Infinity;
  let low = Infinity;
  for (let t = 0; t < index.length; t += 3) {
    if (!own(index[t]) || !own(index[t + 1]) || !own(index[t + 2])) continue;
    // Any corner below the top: a far body's triangles reach over it, and the collar needs a leg all round.
    if (Math.min(...[0, 1, 2].map((k) => body.position[index[t + k] * 3 + 1])) > top) continue;
    tri.push(index[t], index[t + 1], index[t + 2]);
    ids.push(t / 3);
    if (body.position[index[t] * 3 + 1] < 0.05 * s) {
      const a = body.position[index[t] * 3 + 2] - rig.joints[j + 2];
      tip = Math.max(tip, a);
      heel = Math.min(heel, a);
      low = Math.min(low, body.position[index[t] * 3 + 1]);
    }
  }
  return { x: rig.joints[j], z: rig.joints[j + 2], s, grid: new TriGrid(body.position, tri, 0.02), ids, tip, heel, low };
}

/** The outline of the foot in the plane through `c` spanned by the across axis and `v`, `out` metres off the skin. */
function ring(f: Foot, c: [number, number, number], v: [number, number, number], seg: number, out: number, taut = true): Ring {
  const FAR = 0.2 * f.s;
  const r = new Float32Array(seg);
  for (let i = 0; i < seg; i++) {
    const th = (i / seg) * Math.PI * 2;
    const [co, si] = [Math.cos(th), Math.sin(th)];
    const d = [co, si * v[1], si * v[2]];
    const h = f.grid.raycast(c[0] + d[0] * FAR, c[1] + d[1] * FAR, c[2] + d[2] * FAR, -d[0], -d[1], -d[2], FAR);
    r[i] = h < 0 ? 0 : FAR - h;
  }
  const p = new Float32Array(seg * 3);
  for (let i = 0; i < seg; i++) {
    const th = (i / seg) * Math.PI * 2;
    let m = r[i];
    // Taut: never inside the chord between two other points of the outline.
    if (taut)
      for (let a = 1; a < seg / 2 - 1; a++)
        for (let b = 1; a + b < seg / 2; b++) {
          const ra = r[(i - a + seg) % seg], rb = r[(i + b) % seg];
          const [A, C] = [(a / seg) * Math.PI * 2, (b / seg) * Math.PI * 2];
          m = Math.max(m, (ra * rb * Math.sin(A + C)) / Math.max(1e-6, ra * Math.sin(A) + rb * Math.sin(C)));
        }
    m = Math.max(m, 0.006 * f.s) + out;
    p[i * 3] = c[0] + Math.cos(th) * m;
    p[i * 3 + 1] = Math.max(f.low + 0.001, c[1] + Math.sin(th) * m * v[1]);
    p[i * 3 + 2] = c[2] + Math.sin(th) * m * v[2];
  }
  return { p, n: [0, -v[2], v[1]], c };
}

/** The upright outline at `a` metres before the ankle joint. */
function across(f: Foot, a: number, seg: number, out: number, taut = true) {
  const z = f.z + a;
  const up = f.grid.raycast(f.x, 0.2 * f.s, z, 0, -1, 0, 0.2 * f.s);
  const h = up < 0 ? f.low + 0.02 * f.s : 0.2 * f.s - up;
  return ring(f, [f.x, (h + f.low) / 2, z], [0, 1, 0], seg, out, taut);
}

/** The outline in the plane turned `deg` about the line in front of the ankle: 0 stands upright, 90 lies level. */
function turned(f: Foot, deg: number, shift: number, seg: number, out: number) {
  const a = (deg * Math.PI) / 180;
  const d: [number, number, number] = [0, -Math.cos(a), -Math.sin(a)];
  // `shift` moves the plane along its own normal (up the leg, back along the foot).
  const n = [0, Math.sin(a), -Math.cos(a)];
  const q = [f.x, 0.115 * f.s + n[1] * shift, f.z + 0.065 * f.s + n[2] * shift];
  const near = f.grid.raycast(q[0], q[1], q[2], d[0], d[1], d[2], 0.25 * f.s);
  const far = f.grid.raycast(q[0] + d[0] * 0.25 * f.s, q[1] + d[1] * 0.25 * f.s, q[2] + d[2] * 0.25 * f.s, -d[0], -d[1], -d[2], 0.25 * f.s);
  const m = near < 0 || far < 0 ? 0.06 * f.s : (near + 0.25 * f.s - far) / 2;
  return ring(f, [q[0], q[1] + d[1] * m, q[2] + d[2] * m], [0, -d[1], -d[2]], seg, out);
}

class Builder {
  position: number[] = [];
  color: number[] = [];
  index: number[] = [];
  private shade: THREE.Color = srgb('#000000');
  paint(c: THREE.Color) {
    this.shade = c;
  }
  vertex(x: number, y: number, z: number) {
    this.position.push(x, y, z);
    this.color.push(this.shade.r, this.shade.g, this.shade.b);
    return this.position.length / 3 - 1;
  }
  /** Rows of points joined into a sheet; `loop` closes each row. Rows run along +n, points round from +x over the top. */
  loft(rows: Float32Array[], loop: boolean) {
    const m = rows[0].length / 3;
    const base = rows.map((r) => {
      const b = this.position.length / 3;
      for (let i = 0; i < m; i++) this.vertex(r[i * 3], r[i * 3 + 1], r[i * 3 + 2]);
      return b;
    });
    for (let j = 0; j + 1 < rows.length; j++)
      for (let i = 0; i < (loop ? m : m - 1); i++) {
        const k = (i + 1) % m;
        this.index.push(base[j] + i, base[j] + k, base[j + 1] + i, base[j] + k, base[j + 1] + k, base[j + 1] + i);
      }
  }
}

/** Points of a ring over part of its round: from `lo` to `hi` (fractions of the circle; may start below 0). */
function arc(r: Ring, lo: number, hi: number): Float32Array {
  const seg = r.p.length / 3;
  const a = Math.round(lo * seg), b = Math.round(hi * seg);
  const out = new Float32Array((b - a + 1) * 3);
  for (let i = a; i <= b; i++) for (let k = 0; k < 3; k++) out[(i - a) * 3 + k] = r.p[(((i % seg) + seg) % seg) * 3 + k];
  return out;
}

/** A strap: a ribbon between two outlines, its middle raised off the skin by the leather's thickness. */
function strap(b: Builder, edges: [Ring, Ring], mids: [Ring, Ring] | null, lo: number, hi: number, loop = false) {
  const cut = (r: Ring) => (loop ? r.p : arc(r, lo, hi));
  b.loft(mids ? [cut(edges[0]), cut(mids[0]), cut(mids[1]), cut(edges[1])] : [cut(edges[0]), cut(edges[1])], loop);
}

/** The sole: the outline of the foot on the ground, a little out, as a slab. */
function sole(b: Builder, f: Foot, seg: number, thick: number, out: number) {
  const P: [number, number][] = [];
  const mid = (f.tip + f.heel) / 2;
  // The hull of the foot near the ground: how far it reaches each way, and the outline those reaches leave.
  const reach = new Float32Array(72).fill(-Infinity);
  const { pos, index } = f.grid;
  const near = [...new Set(Array.from(index))].filter((v) => pos[v * 3 + 1] <= f.low + 0.04 * f.s);
  for (let j = 0; j < 72; j++) {
    const [c, d] = [Math.cos((j / 36) * Math.PI), Math.sin((j / 36) * Math.PI)];
    for (const v of near) reach[j] = Math.max(reach[j], (pos[v * 3] - f.x) * c + (pos[v * 3 + 2] - f.z - mid) * d);
  }
  for (let i = 0; i < seg; i++) {
    const th = (i / seg) * Math.PI * 2;
    let m = Infinity;
    for (let j = 0; j < 72; j++) {
      const c = Math.cos(th - (j / 36) * Math.PI);
      if (c > 0.1) m = Math.min(m, reach[j] / c);
    }
    m += out;
    P.push([f.x + Math.cos(th) * m, f.z + mid + Math.sin(th) * m]);
  }
  // The heel stands a little higher than the ball of the foot: the sole thickens under it.
  const under = f.grid.raycast(f.x, f.low - 0.05 * f.s, f.z + f.heel + 0.035 * f.s, 0, 1, 0, 0.1 * f.s);
  const rise = under < 0 ? 0 : Math.min(0.02 * f.s, Math.max(0, under - 0.05 * f.s - thick + 0.003 * f.s));
  const row = (y: number, k: number) => {
    const o = new Float32Array(seg * 3);
    P.forEach(([x, z], i) => {
      const zz = f.z + mid + (z - f.z - mid) * k;
      const back = Math.min(1, Math.max(0, (f.z + f.tip - 0.09 * f.s - zz) / (0.08 * f.s)));
      o.set([f.x + (x - f.x) * k, y > f.low ? y + rise * back : y, zz], i * 3);
    });
    return o;
  };
  // The underside, the wall, then the top as a fan to the middle. Points run from +x to +z, so upward rows face outward turned about.
  const flip = b.index.length;
  b.loft([row(f.low, 0.02), row(f.low, 0.985), row(f.low + 0.0005, 1), row(f.low + thick, 1), row(f.low + thick + 0.001, 0.97), row(f.low + thick + 0.0005, 0.02)], true);
  for (let t = flip; t < b.index.length; t += 3) [b.index[t + 1], b.index[t + 2]] = [b.index[t + 2], b.index[t + 1]];
}

interface Shoes {
  piece: ShellPiece;
  /** The skin of the feet they hide. */
  hide: Uint8Array;
  /** The body triangle under each vertex, and the weights of its 2nd and 3rd corner. */
  on: { tri: Uint32Array; uv: Float32Array };
}

const made = new Map<string, Shoes>();

/** A person's shoes: the reference pair moved with the skin under it (feet differ by size, and by girth up the ankle). */
export function fitShoes(kind: Footwear, sex: Sex, body: BodyArrays, rig: Rig, lod: number, fine: boolean, trousers: boolean): Omit<Shoes, 'on'> | null {
  const tpl = bodyTemplate(sex, lod);
  if (!tpl) return null;
  const ref = refRig(sex);
  const key = `${kind}:${sex}:${lod}:${fine}:${trousers}`;
  let shoes = made.get(key);
  if (!shoes) made.set(key, (shoes = buildShoes(kind, tpl.body, tpl.index, ref, lod, fine, trousers ? 0.012 * ref.s : 0)));
  const { piece, hide, on } = shoes;
  const k = rig.s / ref.s;
  const [from, to] = [tpl.body.position, body.position];
  const position = new Float32Array(piece.count * 3);
  for (let i = 0; i < piece.count; i++) {
    const t = on.tri[i] * 3;
    const [u, v] = [on.uv[i * 2], on.uv[i * 2 + 1]];
    const [a, b, c] = [tpl.index[t] * 3, tpl.index[t + 1] * 3, tpl.index[t + 2] * 3];
    for (let q = 0; q < 3; q++) position[i * 3 + q] = to[a + q] * (1 - u - v) + to[b + q] * u + to[c + q] * v + k * (piece.position[i * 3 + q] - from[a + q] * (1 - u - v) - from[b + q] * u - from[c + q] * v);
  }
  return { piece: { ...piece, position }, hide };
}

/**
 * Both shoes on a body as one garment piece. `tucked`: how far the trousers inside
 * a boot stand off the leg.
 */
export function buildShoes(kind: Footwear, body: BodyArrays, index: ArrayLike<number>, rig: Rig, lod: number, fine: boolean, tucked = 0): Shoes {
  const s = rig.s;
  const seg = lod === 0 ? 18 : 14;
  const b = new Builder();
  const hide = new Uint8Array(body.position.length / 3);
  const leather = srgb(kind === 'calcei' ? (fine ? '#6b3022' : '#5f4029') : kind === 'caligae' ? '#5f412a' : '#6e4c31');
  const soleC = srgb(kind === 'caligae' ? '#38291d' : kind === 'calcei' ? '#21160f' : '#43301f');
  const lace = srgb('#33221a');
  const own: { foot: Foot; from: number; to: number }[] = [];
  for (const side of [1, -1] as const) {
    const f = footOf(body, index, rig, side);
    if (!f.grid.index.length) continue;
    const from = b.position.length / 3;
    const T = 0.0028 * s;
    b.paint(soleC);
    sole(b, f, lod === 0 ? 20 : 12, (kind === 'caligae' ? 0.014 : 0.01) * s, (kind === 'calcei' ? 0.0095 : 0.004) * s);
    b.paint(leather);
    const pair = (at: (d: number, out: number) => Ring, w: number): [[Ring, Ring], [Ring, Ring] | null] => [
      // Without its thickness (farther off) the strap stands clear of the coarser foot instead.
      [at(-w / 2, (lod === 0 ? 0.0004 : 0.0045) * s), at(w / 2, (lod === 0 ? 0.0004 : 0.0045) * s)],
      lod === 0 ? [at(-w / 2 + 0.0015 * s, T), at(w / 2 - 0.0015 * s, T)] : null,
    ];
    if (kind === 'calcei') {
      const collar = 0.055 * s;
      const fold = 0.065 * s;
      const len = f.tip - fold;
      const rows: Ring[] = [];
      const t = 0.0045 * s;
      // The toe: the outline at the toes' roots drawn in to a round cap (at the tip itself there is only the big toe).
      const root = across(f, f.tip - 0.032 * s, seg, t);
      const cap = (a: number, kx: number, ky: number) => {
        const p = Float32Array.from(root.p);
        for (let i = 0; i < seg; i++) {
          p[i * 3] = root.c[0] + (p[i * 3] - root.c[0]) * kx;
          p[i * 3 + 1] = f.low + 0.001 + (p[i * 3 + 1] - f.low - 0.001) * ky;
          p[i * 3 + 2] = f.z + a;
        }
        return p;
      };
      const toe = [cap(f.tip + 0.007 * s, 0.05, 0.35), cap(f.tip + 0.006 * s, 0.5, 0.55), cap(f.tip - 0.005 * s, 0.82, 0.8)];
      rows.push(root);
      for (const k of lod === 0 ? [0.6, 0.4, 0.2] : [0.4]) rows.push(across(f, fold + len * k, seg, t));
      for (const d of lod === 0 ? [0, 22, 45, 68, 90] : [0, 45, 90]) rows.push(turned(f, d, 0, seg, t + tucked * Math.min(1, d / 60)));
      rows.push(turned(f, 90, collar * 0.5, seg, t + tucked));
      rows.push(turned(f, 90, collar, seg, t * 1.3 + tucked));
      const lip = turned(f, 90, collar - 0.002 * s, seg, 0);
      // Its underside lies flat on the sole.
      for (const r of [...toe, ...rows.map((q) => q.p)]) for (let i = 1; i < r.length; i += 3) if (r[i] < f.low + 0.026 * s) r[i] = f.low + 0.004 * s;
      const upper = b.position.length / 3;
      b.loft([...toe, ...rows.map((r) => r.p), lip.p], true);
      // Worn dark toward the welt: one even colour from sole to collar read as a sock.
      for (let v = upper; v < b.position.length / 3; v++) {
        const k = 0.5 + 0.5 * Math.min(1, Math.max(0, (b.position[v * 3 + 1] - f.low - 0.01 * s) / (0.035 * s)));
        for (let q = 0; q < 3; q++) b.color[v * 3 + q] *= k;
      }
      // The thongs: wound over the instep and round the ankle, knotted in front.
      b.paint(lace);
      for (const [d, w] of lod === 0 ? [[26, 0.009], [52, 0.009], [90, 0.012]] : [[90, 0.014]]) {
        const at = (x: number, out: number) => turned(f, d, x + (d === 90 ? collar * 0.62 : 0), seg, t + out + tucked * Math.min(1, d / 60));
        const [e, m] = pair(at, w * s);
        strap(b, e, m, -0.02, 0.52, d === 90);
      }
      for (let v = 0; v < hide.length; v++) if (body.position[v * 3] * side > 0 && body.position[v * 3 + 1] < 0.115 * s + collar - 0.03 * s && FOOT_BONES.has(body.skinIndex[v * 4])) hide[v] = 1;
    } else if (kind === 'caligae') {
      // Straps over the foot from the toes' roots to the instep, then two ties round the ankle.
      const ball = f.tip - 0.052 * s;
      const n = lod === 0 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const a0 = ball + ((0.07 * s - ball) * i) / n;
        const [e, m] = pair((x, out) => across(f, a0 + x, seg, out), 0.013 * s);
        strap(b, e, m, -0.08, 0.58);
      }
      for (const d of lod === 0 ? [18, 46] : [32]) {
        const [e, m] = pair((x, out) => turned(f, d, x, seg, out), 0.013 * s);
        strap(b, e, m, -0.16, 0.66);
      }
      for (const y of lod === 0 ? [0.0, 0.034] : [0.015]) {
        const [e, m] = pair((x, out) => turned(f, 90, x + y * s, seg, out), 0.013 * s);
        strap(b, e, m, 0, 1, true);
      }
      // The heel's leather, and the lace over the ridge of the foot.
      const back = [50, 64, 78, 90].map((d) => arc(turned(f, d, 0, seg, (d < 70 ? 0.0065 : 0.0045) * s), 0.55, 0.95));
      b.loft(back, false);
      if (lod === 0) {
        b.paint(lace);
        const ridge = [ball + 0.004 * s, 0.1 * s, 0.075 * s].map((a) => across(f, a, 40, T * 1.4)).concat([10, 32, 55, 80].map((d) => turned(f, d, 0, 40, T * 1.4)));
        b.loft(ridge.map((r) => arc(r, 0.225, 0.275)), false);
      }
    } else {
      const [e, m] = pair((x, out) => across(f, f.tip - 0.062 * s + x, seg, out), 0.02 * s);
      strap(b, e, m, -0.08, 0.58);
      const [e2, m2] = pair((x, out) => turned(f, 60, x, seg, out), 0.012 * s);
      strap(b, e2, m2, 0, 1, true);
      if (lod === 0) {
        const ridge = [f.tip - 0.06 * s, 0.1 * s, 0.075 * s].map((a) => across(f, a, 40, T)).concat([8, 32, 58].map((d) => turned(f, d, 0, 40, T)));
        b.loft(ridge.map((r) => arc(r, 0.225, 0.275)), false);
      }
    }
    own.push({ foot: f, from, to: b.position.length / 3 });
  }
  const count = b.position.length / 3;
  const skinIndex = new Uint8Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const row = new Float32Array(25);
  const hit: NearestHit = { tri: 0, u: 0, v: 0, d2: 0 };
  const on = { tri: new Uint32Array(count), uv: new Float32Array(count * 2) };
  for (const { foot, from, to } of own)
    for (let i = from; i < to; i++) {
      foot.grid.nearest(b.position[i * 3], b.position[i * 3 + 1], b.position[i * 3 + 2], 0.3 * s, hit);
      on.tri[i] = foot.ids[hit.tri];
      on.uv.set([hit.u, hit.v], i * 2);
      row.fill(0);
      [1 - hit.u - hit.v, hit.u, hit.v].forEach((w, c) => {
        const t = foot.grid.index[hit.tri * 3 + c];
        for (let q = 0; q < 4; q++) row[body.skinIndex[t * 4 + q]] += body.skinWeight[t * 4 + q] * w;
      });
      topFour(row, skinIndex, skinWeight, i);
    }
  const surf = new Uint8Array(count * 4);
  const cloth = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // A calceus is dressed leather: it takes a shine.
    surf[i * 4] = Math.round((kind === 'calcei' ? 0.42 : SURF.leather.rough) * 255);
    surf[i * 4 + 2] = SURF.leather.pattern;
    cloth[i * 4] = 9;
  }
  const position = Float32Array.from(b.position);
  const index2 = Uint32Array.from(b.index);
  return {
    piece: { count, position, normal: smoothNormals(position, index2), color: Float32Array.from(b.color), surf, skinIndex, skinWeight, cloth, trim: new Float32Array(count * 4), clavus: new Float32Array(count * 4), legs: new Float32Array(count * 4), index: index2 },
    hide,
    on,
  };
}

function smoothNormals(p: Float32Array, index: Uint32Array): Float32Array {
  const n = new Float32Array(p.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c]) {
      n[v] += x;
      n[v + 1] += y;
      n[v + 2] += z;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  return n;
}
