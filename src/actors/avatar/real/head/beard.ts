/**
 * Beards for the realistic heads (men only; stubble is painted in skin.ts, not built here): a layer of hair on
 * the jaw, chin and cheeks that thins out hair by hair at its edge, locks over it (or clumps of curls for a man
 * with curly hair), and a moustache of small locks combed out along the lip. `full` is longer and goes below the chin.
 */
import * as THREE from 'three';
import { Rng } from '../../../../core/Rng';
import type { BeardStyle } from '../../../appearance';
import type { HeadSurface } from './frame';
import type { BodyArrays } from '../morph';
import { B } from '../../rig';
import { HairBuilder, sheetU } from './cards';
import { CURLS, LOCKS } from './hairTexture';

const DOWN = new THREE.Vector3(0, -1, 0);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Mouth line and lip heights as fractions of the head (see frame.ts mouthY). */
export const MOUTH = { line: 0.245, upperLip: 0.285, lowerLip: 0.205 } as const;

/** Top edge (height fraction) of the beard at azimuth magnitude a (0 chin front ... 1.45 sideburn); pt_beardTop in paintShader.ts. */
function beardTop(a: number): number {
  if (a < 0.3) return 0.185;
  if (a < 0.62) return lerp(0.185, 0.335, smooth(0.28, 0.62, a));
  return lerp(0.335, 0.56, smooth(0.62, 1.4, a));
}

/**
 * The face's own skin near the beard (head-weighted vertices of the body, in the same frame as H): the
 * beard is laid on it rather than on the head's polar table, which is the outermost silhouette and stands
 * a centimetre off the jaw and the cheeks.
 */
function skinSnap(body: BodyArrays | undefined, H: HeadSurface) {
  if (!body) return null;
  const pts: number[] = [];
  const nrm: number[] = [];
  const pos = body.position;
  const top = H.chin + 0.7 * H.H;
  for (let v = 0; v < pos.length / 3; v++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (body.skinIndex[v * 4 + k] === B.head) w += body.skinWeight[v * 4 + k];
    const y = pos[v * 3 + 1];
    if (w < 0.3 || y > top || y < H.chin - 0.06 * H.hs || pos[v * 3 + 2] < H.cz - 0.03 * H.hs) continue;
    pts.push(pos[v * 3], y, pos[v * 3 + 2]);
    nrm.push(body.normal[v * 3], body.normal[v * 3 + 1], body.normal[v * 3 + 2]);
  }
  if (pts.length < 30) return null;
  const n = pts.length / 3;
  const best = [0, 0, 0, 0];
  const bd = [0, 0, 0, 0];
  /** The skin point under p (inverse-distance blend of the four nearest vertices) pushed out by `off` along its normal. */
  return (p: THREE.Vector3, off: number): THREE.Vector3 => {
    bd.fill(Infinity);
    for (let i = 0; i < n; i++) {
      const d = (pts[i * 3] - p.x) ** 2 + (pts[i * 3 + 1] - p.y) ** 2 + (pts[i * 3 + 2] - p.z) ** 2;
      if (d >= bd[3]) continue;
      let k = 3;
      while (k > 0 && bd[k - 1] > d) {
        bd[k] = bd[k - 1];
        best[k] = best[k - 1];
        k--;
      }
      bd[k] = d;
      best[k] = i;
    }
    let sw = 0;
    const q = new THREE.Vector3();
    const qn = new THREE.Vector3();
    for (let k = 0; k < 4; k++) {
      const w = 1 / (Math.sqrt(bd[k]) + 1e-4);
      const i = best[k];
      q.x += pts[i * 3] * w;
      q.y += pts[i * 3 + 1] * w;
      q.z += pts[i * 3 + 2] * w;
      qn.x += nrm[i * 3] * w;
      qn.y += nrm[i * 3 + 1] * w;
      qn.z += nrm[i * 3 + 2] * w;
      sw += w;
    }
    q.divideScalar(sw);
    qn.normalize();
    return q.addScaledVector(qn, off);
  };
}

export function buildBeard(H: HeadSurface, style: BeardStyle, color: THREE.Color, rng: Rng, lod: 0 | 1 | 2, body?: BodyArrays, curly = false): { geometry: THREE.BufferGeometry; triangles: number } | null {
  if (style === 'none' || style === 'stubble') return null;
  const hs = H.hs;
  const mm = 0.001 * hs;
  const full = style === 'full';
  const b = new HairBuilder();
  const base = color.clone().multiplyScalar(1.35).addScalar(0.006);
  const jitter = (k = 0.16, m = 1) => base.clone().multiplyScalar(m * (1 + (rng.next() * 2 - 1) * k));
  const count = (n: number) => Math.round(n * (lod === 0 ? 1 : lod === 1 ? 0.34 : 0.12));
  const wide = lod === 0 ? 1 : lod === 1 ? 1.5 : 2.2;
  const thick = (full ? 7 : 3) * mm;
  const below = (full ? 20 : 4) * mm;
  const A = 1.5;

  const snap = skinSnap(body, H);
  const P = (yf: number, th: number, off: number) => {
    // On the skin itself where it is measured (the jaw, chin and cheeks), else on the head's surface table.
    if (yf >= 0) return snap ? snap(H.at(yf, th), off + 0.4 * mm) : H.at(yf, th).addScaledVector(H.normalAt(yf, th), off);
    // Below the chin the beard hangs on, jutting forward a little.
    const p = snap ? snap(H.at(0.04, th), off + 0.4 * mm) : H.at(0.04, th).addScaledVector(H.normalAt(0.04, th), off);
    p.y = Math.min(p.y, H.chin + 0.03 * H.H) + yf * H.H;
    p.z += -yf * H.H * 0.12 * Math.max(0, Math.cos(th));
    return p;
  };
  /** How dense the beard is at (yf, a): thin over the last centimetre and a half to the cheek and the ear. */
  const dense = (yf: number, a: number) => smooth(-2 * mm, (a < 0.4 ? 7 : 15) * mm, (beardTop(a) - yf) * H.H) * smooth(A, A - 0.38, a + 0.09 * Math.sin(yf * 47) + 0.05 * Math.sin(yf * 113));

  // The layer on the skin: hair hanging from the cheek line, thinning out hair by hair at its edges.
  {
    const NC = lod === 0 ? 31 : lod === 1 ? 19 : 13;
    const band = lod === 0 ? [-3, 2, 7, 12, 18] : [-3, 6, 16];
    const inner = lod === 0 ? 5 : lod === 1 ? 3 : 2;
    const R = band.length + inner;
    b.sheet(NC, R, (i, j) => {
      const th = lerp(-A, A, i / (NC - 1));
      const a = Math.abs(th);
      const top = beardTop(a);
      const bottom = (-below * (1 - smooth(0.2, 0.9, a))) / H.H;
      const total = (top - bottom) * H.H;
      const down = Math.min(total, j < band.length ? band[j] * mm : lerp(band[band.length - 1] * mm, total, (j - band.length + 1) / inner));
      const yf = top - down / H.H;
      const last = j === R - 1 ? 0.75 : j === R - 2 ? 0.2 : 0;
      const d = dense(yf, a);
      const c = base.clone().multiplyScalar(0.76 + 0.1 * Math.sin(i * 2.3 + j));
      return { p: P(yf, th, thick * d * (j === R - 1 ? 0.35 : 1)), n: H.normalAt(Math.max(0.03, yf), th), u: sheetU(i), v: (down / hs) * 11, c, t: DOWN, f: Math.max(1 - d, last) };
    });
  }

  // Locks (or clumps of curls) over it, evenly over the beard, longest at the chin.
  const n = count(full ? 210 : 170);
  const M = lod === 0 && full ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const s = ((i * 0.7548777) % 1) * 2 - 1;
    const th = s * A * 0.93 + rng.range(-0.03, 0.03);
    const a = Math.abs(th);
    const top = beardTop(a) - (4 * mm) / H.H;
    const yf0 = lerp(top, (-below * 0.35 * (1 - smooth(0.2, 0.9, a))) / H.H + 0.015, (i * 0.5698403) % 1);
    const d = dense(yf0, a);
    if (rng.next() > d * 1.15 + 0.1) continue;
    const front = 1 - smooth(0.25, 1.1, a);
    const shade = rng.range(0.9, 1.14);
    const normal = (yf: number, t: number) => H.normalAt(Math.min(0.9, Math.max(0.04, yf)), t);
    if (curly && rng.chance(0.75)) {
      const w = (full ? 19 : 13) * mm * Math.sqrt(wide) * rng.range(0.85, 1.2);
      const h = (w / H.H) * 0.5;
      const lift = thick * d * rng.range(0.9, 1.7) + 1 * mm;
      const nn = normal(yf0, th);
      const path = [P(yf0 + h, th, lift * 0.6), P(yf0, th, lift + 2 * mm), P(yf0 - h, th, lift * 0.8)];
      const up = new THREE.Vector3(0, 0.4, 0);
      b.card(path, () => w, [nn.clone().add(up).normalize(), nn, nn.clone().sub(up).normalize()], jitter(0.18, shade), CURLS[rng.int(0, 2)], { shade: () => 1, round: 0.4, flip: rng.chance(0.5), rnd: rng.next() });
      continue;
    }
    const len = (full ? 17 + 12 * front : 11) * mm * rng.range(0.75, 1.15);
    const w = (full ? 14 : 10) * mm * wide * rng.range(0.8, 1.2) * (0.6 + 0.4 * d);
    const drift = rng.range(-0.05, 0.05) - 0.05 * Math.sign(th) * smooth(0.5, 1.1, a);
    const lift = thick * d * rng.range(0.7, 1.25) + 0.8 * mm;
    const path: THREE.Vector3[] = [];
    const nrm: THREE.Vector3[] = [];
    for (let k = 0; k < M; k++) {
      const t = k / (M - 1);
      const yf = yf0 - (t * len) / H.H;
      const at = th + drift * t;
      path.push(P(yf, at, lift * (0.35 + 0.8 * t) + (full ? 2.5 : 1) * mm * t));
      nrm.push(normal(yf, at));
    }
    b.card(path, (t) => w * (1 - 0.25 * t), nrm, jitter(0.16, shade), LOCKS[d < 0.75 ? 2 : rng.int(0, 1)], { shade: (t) => 0.78 + 0.26 * t, flip: rng.chance(0.5), rnd: rng.next(), v1: 0.98 });
  }

  // Moustache: short hairs from under the nose, combed out and down along the lip to the corner of the mouth.
  const nM = count(full ? 26 : 22);
  for (const side of [1, -1])
    for (let k = 0; k < nM; k++) {
      const s = (k + rng.next() * 0.7) / nM;
      // The first ones fall straight, over the groove under the nose.
      const mid = s < 0.25 ? 0.3 : 1;
      const th0 = side * (0.21 * s - 0.006);
      const y0 = lerp(0.362, 0.325, s) - 0.05 * rng.next();
      const run = (full ? 0.15 : 0.11) * rng.range(0.8, 1.15) * mid;
      const y1 = Math.max(0.262 - 0.09 * smooth(0.18, 0.34, Math.abs(th0) + run), y0 - rng.range(0.045, 0.07) - 0.05 * s);
      const path: THREE.Vector3[] = [];
      const nrm: THREE.Vector3[] = [];
      for (let q = 0; q < 3; q++) {
        const t = q / 2;
        const th = th0 + side * run * t;
        const yf = lerp(y0, y1, t * (0.7 + 0.3 * t));
        path.push(P(yf, th, (0.3 + (full ? 2.8 : 1.6) * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.6)) * mm));
        nrm.push(H.normalAt(yf, th));
      }
      b.card(path, (t) => (full ? 8 : 7) * mm * wide * (1 - 0.3 * t), nrm, jitter(0.1, 1), LOCKS[rng.pick([0, 1, 2])], { shade: (t) => 0.75 + 0.3 * t, flip: rng.chance(0.5), rnd: rng.next(), v1: 0.98 });
    }

  const geometry = b.build();
  geometry.name = `real:beard:${style}:${lod}`;
  return { geometry, triangles: b.triangleCount };
}
