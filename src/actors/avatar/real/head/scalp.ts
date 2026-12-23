/**
 * The scalp hair grows on: the skin of the skull by direction from the middle of the head, so hair can be laid
 * and combed over the crown (the head's own table, frame.ts, goes by height and azimuth: it is a point at the
 * crown and stands up to a centimetre off the skin on the forehead and the top), and the hairline as a signed
 * distance, shared with the painted scalp (paintShader.ts draws the same line in GLSL).
 */
import * as THREE from 'three';
import type { HairStyle } from '../../../appearance';
import { B } from '../../rig';
import type { BodyArrays } from '../morph';
import type { HeadSurface } from './frame';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Hairline heights (fractions of the head, chin 0 ... crown 1). */
export interface Hairline {
  /** Middle of the forehead, the corner at the temple (30 to 50 degrees). */
  front: number;
  temple: number;
  /** End of the sideburn in front of the ear. */
  burn: number;
  /** Over the ear, and the nape. */
  side: number;
  nape: number;
  /** Bare crown (1: the ring of hair of a bald man). */
  bald: number;
}

export function hairlineOf(style: HairStyle, female: boolean, earTop: number): Hairline {
  const side = earTop + 0.02;
  const l: Hairline = female ? { front: 0.815, temple: 0.79, burn: 0.585, side, nape: 0.27, bald: 0 } : { front: 0.8, temple: 0.795, burn: 0.5, side, nape: 0.24, bald: 0 };
  if (style === 'receding') return { ...l, front: 1.3, temple: 1.3, burn: 0.53, bald: 1 };
  return l;
}

/** Height of the hairline at `deg` from the front (0 ... 180). paintShader.ts has the same knots. */
export function hairlineAt(l: Hairline, deg: number): number {
  if (deg < 30) return lerp(l.front, l.temple, smooth(8, 30, deg));
  if (deg < 48) return l.temple;
  if (deg < 72) return lerp(l.temple, l.burn, smooth(48, 72, deg));
  if (deg < 80) return l.burn;
  if (deg < 88) return lerp(l.burn, l.side, smooth(80, 88, deg));
  if (deg < 112) return l.side;
  return lerp(l.side, l.nape, smooth(112, 136, deg));
}

const NP = 22;
const NL = 36;
const PMAX = 2.75;
/** The skull's vertices and bone weights are the same for everyone of a sex: only the radii are kept per head. */
const weightTables = new WeakMap<object, Float32Array>();
const radii = new WeakMap<HeadSurface, Float32Array>();

export class Scalp {
  /** Middle of the head: directions are taken from here. */
  readonly c: THREE.Vector3;
  readonly line: Hairline;
  private r: Float32Array = new Float32Array(NP * NL);
  /** Weight of the head bone (the rest is the neck's) by direction. */
  private w: Float32Array | null = null;

  constructor(readonly H: HeadSurface, line: Hairline, body?: () => BodyArrays) {
    this.line = line;
    this.c = new THREE.Vector3(0, H.chin + 0.6 * H.H, H.cz);
    // A head's later hair levels find the skin measured for the first one.
    const hit = radii.get(H);
    if (hit) {
      this.r = hit;
      this.w = weightTables.get(H.measure) ?? null;
      return;
    }
    if (body) this.measure(body());
    else this.fromTable();
    radii.set(H, this.r);
  }

  private cell(j: number, k: number, out: THREE.Vector3) {
    const p = (j / (NP - 1)) * PMAX;
    const a = (k / NL) * Math.PI * 2;
    return out.set(Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a));
  }

  /** From the body's skin: every cell blends the tangent planes of the skull's vertices around its ray. */
  private measure(body: BodyArrays) {
    const { H, c } = this;
    const pos = body.position;
    const v: number[] = [];
    for (let i = 0; i < pos.length / 3; i++) {
      const y = pos[i * 3 + 1];
      const yf = (y - H.chin) / H.H;
      if (yf < 0.02 || yf > 1.05) continue;
      const x = pos[i * 3];
      const z = pos[i * 3 + 2];
      const deg = Math.abs(Math.atan2(x, z - H.cz)) * 57.2958;
      // The skull only: not the face, and not the ears.
      if (deg < 60 ? yf < 0.68 : deg < 118 && yf < 0.635 && (deg > 76 || yf < 0.42)) continue;
      let wh = 0;
      let wn = 0;
      for (let k = 0; k < 4; k++) {
        const s = body.skinWeight[i * 4 + k];
        if (body.skinIndex[i * 4 + k] === B.head) wh += s;
        else wn += s;
      }
      if (wh < 0.1) continue;
      const dx = x - c.x;
      const dy = y - c.y;
      const dz = z - c.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const nx = body.normal[i * 3];
      const ny = body.normal[i * 3 + 1];
      const nz = body.normal[i * 3 + 2];
      const dn = dx * nx + dy * ny + dz * nz;
      if (dn < 0.35 * d) continue;
      v.push(dx / d, dy / d, dz / d, d, nx, ny, nz, dn, wh / (wh + wn));
    }
    if (v.length < 9 * 40) return this.fromTable();
    const dir = new THREE.Vector3();
    let wt = weightTables.get(body.skinWeight);
    const fresh = !wt;
    wt ??= new Float32Array(NP * NL);
    this.w = wt;
    weightTables.set(body.skinWeight, wt);
    weightTables.set(H.measure, wt);
    for (let j = 0; j < NP; j++)
      for (let k = 0; k < NL; k++) {
        this.cell(j, k, dir);
        let sr = 0;
        let sw = 0;
        let s = 0;
        // Nothing near (over the ear): reach further.
        for (let sg = 0.13; s < 1e-3 && sg < 2; sg *= 2) {
          sr = sw = s = 0;
          for (let i = 0; i < v.length; i += 9) {
            const cs = v[i] * dir.x + v[i + 1] * dir.y + v[i + 2] * dir.z;
            const a2 = 2 * (1 - cs);
            if (a2 > 9 * sg * sg) continue;
            const g = Math.exp(-a2 / (sg * sg));
            const nd = dir.x * v[i + 4] + dir.y * v[i + 5] + dir.z * v[i + 6];
            const r = nd > 0.3 ? Math.min(1.15 * v[i + 3], Math.max(0.87 * v[i + 3], v[i + 7] / nd)) : v[i + 3];
            sr += r * g;
            sw += v[i + 8] * g;
            s += g;
          }
        }
        this.r[j * NL + k] = s > 0 ? sr / s : 0.09;
        if (fresh) wt[j * NL + k] = s > 0 ? sw / s : 1;
      }
  }

  /** Without a body (tests): the head's table, met by each ray. */
  private fromTable() {
    const { H, c } = this;
    const dir = new THREE.Vector3();
    for (let j = 0; j < NP; j++)
      for (let k = 0; k < NL; k++) {
        this.cell(j, k, dir);
        let lo = 0;
        let hi = 0.25 * H.hs;
        for (let i = 0; i < 18; i++) {
          const m = (lo + hi) / 2;
          const x = dir.x * m;
          const z = dir.z * m;
          const yf = (c.y + dir.y * m - H.chin) / H.H;
          if (yf < 1 && Math.hypot(x, z) < H.radius(yf, Math.atan2(x, z))) lo = m;
          else hi = m;
        }
        this.r[j * NL + k] = lo;
      }
  }

  private sample(t: Float32Array, d: THREE.Vector3): number {
    const p = Math.min(NP - 1.001, (Math.acos(Math.min(1, Math.max(-1, d.y))) / PMAX) * (NP - 1));
    let a = (Math.atan2(d.x, d.z) / (Math.PI * 2)) * NL;
    if (a < 0) a += NL;
    const j = Math.floor(p);
    const k = Math.floor(a) % NL;
    const k2 = (k + 1) % NL;
    const fp = p - j;
    const fa = a - Math.floor(a);
    return lerp(lerp(t[j * NL + k], t[j * NL + k2], fa), lerp(t[(j + 1) * NL + k], t[(j + 1) * NL + k2], fa), fp);
  }

  /** The skin in direction `d` (unit), `off` metres further out. */
  at(d: THREE.Vector3, off = 0, out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(d).multiplyScalar(this.sample(this.r, d) + off).add(this.c);
  }

  /** Outward normal of the skin in direction `d`. */
  normal(d: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    const a = tmpA.set(-d.y, d.x, 0);
    if (a.lengthSq() < 0.02) a.set(0, -d.z, d.y);
    a.addScaledVector(d, -a.dot(d)).normalize();
    const b = tmpB.crossVectors(d, a);
    const e = 0.09;
    const p1 = this.at(tmpD.copy(d).addScaledVector(a, e).normalize(), 0, tmp1);
    const p2 = this.at(tmpD.copy(d).addScaledVector(a, -e).normalize(), 0, tmp2);
    const p3 = this.at(tmpD.copy(d).addScaledVector(b, e).normalize(), 0, tmp3);
    const p4 = this.at(tmpD.copy(d).addScaledVector(b, -e).normalize(), 0, tmp4);
    out.crossVectors(p1.sub(p2), p3.sub(p4)).normalize();
    return out.dot(d) < 0 ? out.negate() : out;
  }

  /** Bone weights of hair rooted in direction `d`: the nape's goes with the neck as its skin does. */
  weights(d: THREE.Vector3): readonly number[] {
    const w = d.y > -0.1 || !this.w ? 1 : clamp01(this.sample(this.w, d));
    return [B.head, w, B.neck, 1 - w, 0, 0, 0, 0];
  }

  /** Height fraction and degrees from the front of the skin in direction `d`. */
  place(d: THREE.Vector3): { yf: number; deg: number } {
    const p = this.at(d, 0, tmpP);
    return { yf: (p.y - this.H.chin) / this.H.H, deg: Math.abs(Math.atan2(p.x, p.z - this.H.cz)) * 57.2958 };
  }

  /** Distance (m) of the skin in direction `d` inside the hairline (negative outside). */
  inside(d: THREE.Vector3): number {
    const { yf, deg } = this.place(d);
    const h = hairlineAt(this.line, deg);
    // The line runs steeply at the temple and behind the ear: the height above it is not the distance to it.
    const slope = ((hairlineAt(this.line, Math.min(180, deg + 2)) - hairlineAt(this.line, Math.max(0, deg - 2))) / 4) * 57.2958 * (this.H.H / (0.085 * this.H.hs));
    return ((yf - h) * this.H.H) / Math.sqrt(1 + slope * slope);
  }

  /** The direction of the skin point at height fraction `yf` and azimuth `th` (signed, + left). */
  dirOf(yf: number, th: number, out = new THREE.Vector3()): THREE.Vector3 {
    // Walk the polar angle until the skin is at that height.
    const y = this.H.chin + yf * this.H.H;
    let lo = 0;
    let hi = PMAX;
    for (let i = 0; i < 14; i++) {
      const p = (lo + hi) / 2;
      out.set(Math.sin(p) * Math.sin(th), Math.cos(p), Math.sin(p) * Math.cos(th));
      if (this.at(out, 0, tmpP).y > y) lo = p;
      else hi = p;
    }
    return out;
  }
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpD = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmp1 = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const tmp4 = new THREE.Vector3();

/** The great circle from a to b (unit vectors), at t. */
export function slerp(a: THREE.Vector3, b: THREE.Vector3, t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const c = Math.min(1, Math.max(-1, a.dot(b)));
  const w = Math.acos(c);
  if (w < 1e-4) return out.copy(a);
  const s = Math.sin(w);
  const ka = Math.sin((1 - t) * w) / s;
  const kb = Math.sin(t * w) / s;
  return out.set(a.x * ka + b.x * kb, a.y * ka + b.y * kb, a.z * ka + b.z * kb).normalize();
}
