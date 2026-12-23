/**
 * The baked faces, put at rest (pure maths, once per body template, in the reference bind pose).
 *
 * The two sculpts were posed with wide eyes and parted lips, and every person inherited that alarm:
 *   - the eyeballs were 8 % too big for their sockets and stood out through the lids (white all round);
 *   - the lower lid hung well below the iris, the upper lid (hers) stood above it;
 *   - the lips were 5 mm apart, with a dark hole between them and a painted lip line on the chin side.
 * `fitFace` shrinks the ball to what the lids can cover, turns the lids about the eye's centre until the
 * opening is an almond that rests on the iris (`EyeOpening`, one formula the eye and skin shaders share),
 * and brings the lips together along one line. The same fields run on every LOD.
 *
 * It also says which vertices are lids (`FaceFit.lids`: real/deform.ts closes them in a blink) and which
 * are below the parted lips (`FaceFit.lowerLip`: the jaw must not take the upper lip along).
 */
import { B } from '../../rig';
import type { BodyArrays } from '../morph';
import { LID_AZ, measureLids, rayDepth } from './faceRig';

const D = Math.PI / 180;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The eyeball of the fitted face against the baked one. */
export const EYE_FIT = 0.92;
/** Where the lid edges rest in front of the pupil's axis (elevation, rad): the upper covers the top of the iris (28 degrees). */
const REST = { male: { up: 18 * D, lo: -25 * D }, female: { up: 20.5 * D, lo: -25.5 * D } } as const;

/**
 * An eye's opening seen from the eye's centre: the corners (azimuth, + outward, and elevation) and how far
 * the upper and lower edges stand from the line between them. All rad.
 */
export interface EyeOpening {
  azIn: number;
  azOut: number;
  elIn: number;
  elOut: number;
  up: number;
  lo: number;
}

/** Elevation of the upper (or lower) lid edge at azimuth `az`. Keep in step with LID_GLSL. */
export function lidEdge(o: EyeOpening, az: number, upper: boolean): number {
  const t = Math.min(1, Math.max(0, (az - o.azIn) / (o.azOut - o.azIn)));
  const s = 4 * t * (1 - t);
  const base = o.elIn + (o.elOut - o.elIn) * t;
  return upper ? base + o.up * Math.pow(s, 0.62) * (1 + 0.3 * (0.5 - t)) : base - o.lo * Math.pow(s, 0.7) * (1 - 0.3 * (0.5 - t));
}

/** The same in the shaders: `lid_edge(opening, vec2(up, lo), az, upper)`, opening = azIn, azOut, elIn, elOut. */
export const LID_GLSL = /* glsl */ `
float lid_edge(vec4 o, vec2 h, float az, bool upper) {
  float t = clamp((az - o.x) / (o.y - o.x), 0.0, 1.0);
  float s = 4.0 * t * (1.0 - t);
  float base = mix(o.z, o.w, t);
  return upper ? base + h.x * pow(s, 0.62) * (1.15 - 0.3 * t) : base - h.y * pow(s, 0.7) * (0.85 + 0.3 * t);
}
`;

/** One lid vertex: how far it turns (rad, + up) about the eye's x axis when the lids shut. */
export interface LidVertex {
  eye: 0 | 1;
  close: number;
}

export interface FaceFit {
  eye: EyeOpening;
  /** Radius of the fitted eyeball (m). */
  eyeR: number;
  /** Lid vertices of LOD 0. */
  lids: Map<number, LidVertex>;
  /** LOD 0 vertices of the lower lip and what hangs from it, measured while the lips were still parted. */
  lowerLip: Set<number>;
  /** The line where the lips meet: height in the middle and at the corners (y), half width (m), front (z). */
  mouth: { y: number; cornerY: number; half: number; z: number };
}

/** The parts of a fitted face the paint needs (one per sex, set when the bodies load). */
export type FaceRest = Pick<FaceFit, 'eye' | 'mouth'> & { eyeR: number };
const rests: Record<'male' | 'female', FaceRest> = {
  // Until the bodies are loaded (tests, tools): what fitFace finds on them.
  male: { eye: { azIn: -0.82, azOut: 1.152, elIn: -0.153, elOut: -0.087, up: 0.437, lo: 0.325 }, mouth: { y: 1.5543, cornerY: 1.5533, half: 0.0277, z: 0.1194 }, eyeR: 0.0127 },
  female: { eye: { azIn: -0.995, azOut: 1.152, elIn: -0.153, elOut: -0.052, up: 0.46, lo: 0.344 }, mouth: { y: 1.4408, cornerY: 1.4398, half: 0.0217, z: 0.1118 }, eyeR: 0.0115 },
};
export const setFaceRest = (sex: 'male' | 'female', f: FaceRest) => {
  rests[sex] = { eye: f.eye, mouth: f.mouth, eyeR: f.eyeR };
};
export const faceRest = (sex: 'male' | 'female'): FaceRest => rests[sex];

/** Where the lids meet in a blink, between the lower edge (0) and the upper one (1). */
export const LID_MEET = 0.28;

/** Per column of the mouth: the upper and lower lips' edges (y). */
interface Gap {
  x: number[];
  up: number[];
  lo: number[];
  half: number;
}

/** The gap between the lips, by looking at the face from the front along columns (both halves averaged). */
function measureGap(body: BodyArrays, index: ArrayLike<number>, yMid: number, zLips: number): Gap {
  const depth = rayDepth(body, index, (x, y, z) => Math.abs(x) < 0.05 && Math.abs(y - yMid) < 0.03 && z > zLips - 0.06);
  const x: number[] = [];
  const up: number[] = [];
  const lo: number[] = [];
  let half = 0;
  for (let k = 0; k <= 16; k++) {
    const px = k * 0.002 + 0.0002;
    let u = 0;
    let l = 0;
    let n = 0;
    for (const s of [1, -1]) {
      // The widest run of points that look past the lips into the mouth.
      let run = 0;
      let best = 0;
      let a = 0;
      let b = 0;
      for (let y = yMid - 0.013; y <= yMid + 0.013; y += 0.00025) {
        const open = depth(s * px, y) < zLips - 0.018 - 6 * px * px;
        run = open ? run + 1 : 0;
        if (run > best) {
          best = run;
          b = y;
          a = y - (run - 1) * 0.00025;
        }
      }
      if (best < 2) continue;
      u += b;
      l += a;
      n++;
    }
    if (!n) break;
    x.push(px);
    up.push(u / n);
    lo.push(l / n);
    half = px;
  }
  return { x, up, lo, half };
}

const table = (xs: number[], ys: number[], x: number) => {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
  return ys[ys.length - 1];
};

/**
 * Put the face at rest: edits the LODs' head vertices in place (positions and normals) and the eyes'
 * positions. `centers`: the two eyes' centres (left, right); `mouthY`, `lipZ`: about where the mouth is.
 */
export function fitFace(sex: 'male' | 'female', lods: BodyArrays[], index0: ArrayLike<number>, eyes: BodyArrays, centers: readonly (readonly number[])[], eyeRadius: number, mouthY: number, lipZ: number): FaceFit {
  // ---- eyeballs
  const R = eyeRadius * EYE_FIT;
  for (let i = 0; i < eyes.position.length; i += 3) {
    const c = centers[eyes.position[i] > 0 ? 0 : 1];
    for (let k = 0; k < 3; k++) eyes.position[i + k] = c[k] + (eyes.position[i + k] - c[k]) * EYE_FIT;
    // Beside the iris the white spreads a little into the corners: the lids are a slit there, and a round
    // ball falls away behind them.
    const dx = eyes.position[i] - c[0];
    const side = Math.atan2(Math.abs(dx), eyes.position[i + 2] - c[2]);
    const inner = dx * c[0] < 0;
    eyes.position[i] = c[0] + dx * (1 + (inner ? 0.14 : 0.06) * smooth(38 * D, 72 * D, side));
  }

  // ---- the opening as baked, and at rest
  const baked = measureLids(lods[0], index0, centers[0].slice(), R, 1);
  const edge = (t: number[], az: number) => table(baked.az, t, az);
  const mid = LID_AZ.indexOf(0);
  let a = mid;
  let b = mid;
  while (a > 0 && baked.upper[a] - baked.lower[a] > 0.05) a--;
  while (b < LID_AZ.length - 1 && baked.upper[b] - baked.lower[b] > 0.05) b++;
  const rest = REST[sex];
  const eye: EyeOpening = { azIn: baked.az[a] + 3 * D, azOut: baked.az[b] - 4 * D, elIn: baked.upper[a], elOut: baked.upper[b] + 6 * D, up: 0, lo: 0 };
  // Heights so that the edges stand at `rest` in front of the pupil.
  const flat = lidEdge(eye, 0, true);
  eye.up = 1;
  eye.lo = 1;
  const ku = lidEdge(eye, 0, true) - flat;
  const kl = flat - lidEdge(eye, 0, false);
  eye.up = (rest.up - flat) / ku;
  eye.lo = (flat - rest.lo) / kl;

  // ---- the lips as baked
  const gap = measureGap(lods[0], index0, mouthY, lipZ);
  const n = gap.x.length;
  const cornerY = n ? (gap.up[n - 1] + gap.lo[n - 1]) / 2 : mouthY;
  // They meet nearer the lower lip (the upper one comes down over the teeth), a little bowed.
  const meet = (x: number) => {
    const u = table(gap.x, gap.up, x);
    const l = table(gap.x, gap.lo, x);
    return l + (u - l) * 0.38;
  };
  const mouth = { y: n ? meet(0) : mouthY, cornerY, half: gap.half + 0.0015, z: lipZ };

  const lids = new Map<number, LidVertex>();
  const lowerLip = new Set<number>();
  for (let lod = 0; lod < lods.length; lod++) {
    const { position: p, normal: nor, skinIndex, skinWeight } = lods[lod];
    for (let v = 0; v < p.length / 3; v++) {
      let hw = 0;
      for (let k = 0; k < 4; k++) if (skinIndex[v * 4 + k] === B.head) hw += skinWeight[v * 4 + k];
      if (hw < 0.5) continue;
      const x = p[v * 3];
      const y = p[v * 3 + 1];
      const z = p[v * 3 + 2];

      // Lips: the upper one down, the lower one up, to the line where they meet.
      const ax = Math.abs(x);
      if (n && ax < mouth.half + 0.004 && z > lipZ - 0.045 && Math.abs(y - mouth.y) < 0.03) {
        const u = table(gap.x, gap.up, ax);
        const l = table(gap.x, gap.lo, ax);
        const side = smooth(mouth.half + 0.004, mouth.half - 0.002, ax);
        const below = y < (u + l) / 2;
        const m = meet(ax);
        const depth = smooth(lipZ - 0.045, lipZ - 0.025, z);
        p[v * 3 + 1] = y + (below ? (m - l) * smooth(0.013, 0, l - y) : (m - u) * smooth(0.016, 0, y - u)) * side * depth;
        if (lod === 0 && below && ax < mouth.half) lowerLip.add(v);
        continue;
      }

      // Lids: turned about the eye's centre so their edges lie on the opening.
      const e = x > 0 ? 0 : 1;
      const s = e ? -1 : 1;
      const c = centers[e];
      const dx = (x - c[0]) * s;
      const dy = y - c[1];
      const dz = z - c[2];
      const r = Math.hypot(dx, dy, dz);
      if (r > eyeRadius * 1.75 || r < 1e-5 || dz < 0) continue;
      const az = Math.atan2(dx, dz);
      const el = Math.asin(dy / r);
      const bu = edge(baked.upper, az);
      const bl = edge(baked.lower, az);
      const tu = lidEdge(eye, az, true);
      const tl = lidEdge(eye, az, false);
      const upper = el > (bu + bl) / 2;
      const away = upper ? el - bu : bl - el;
      // Whole at the edge (and inside it: the lid's thickness), gone at the crease and the cheek.
      const reach = upper ? 34 * D : 30 * D;
      const near = smooth(reach, 0, away) * smooth(eyeRadius * 1.75, eyeRadius * 1.3, r);
      const turn = (upper ? tu - bu : tl - bl) * near;
      // Clear of the ball: the rim's outer side stands off it, its inner side lies on it.
      let rr = r;
      if (away < 14 * D && away > -12 * D) rr = r > R * 0.97 ? Math.max(r, R + 0.0009) : Math.max(r, R - 0.0002);
      const el2 = el + turn;
      const h = rr * Math.cos(el2);
      p[v * 3] = c[0] + s * h * Math.sin(az);
      p[v * 3 + 1] = c[1] + rr * Math.sin(el2);
      p[v * 3 + 2] = c[2] + h * Math.cos(az);
      // The normal turns with it (about the horizontal axis across the line of sight).
      rotate(nor, v * 3, Math.cos(az), 0, -s * Math.sin(az), -turn);
      if (lod === 0 && near > 0.01) {
        const at = lidEdge(eye, az, false) + LID_MEET * (tu - tl);
        const close = (upper ? at - tu : at - tl) * near;
        // The blink turns about the x axis through the eye: a point beside it moves by the cosine.
        if (Math.abs(close) > 0.01) lids.set(v, { eye: e as 0 | 1, close: close / Math.max(0.5, Math.cos(az)) });
      }
    }
  }
  return { eye, eyeR: R, lids, lowerLip, mouth };
}

/** Turn the vector at `i` by `a` about the unit axis k (right-handed). */
function rotate(v: Float32Array, i: number, kx: number, ky: number, kz: number, a: number) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const x = v[i];
  const y = v[i + 1];
  const z = v[i + 2];
  const d = (kx * x + ky * y + kz * z) * (1 - c);
  v[i] = x * c + (ky * z - kz * y) * s + kx * d;
  v[i + 1] = y * c + (kz * x - kx * z) * s + ky * d;
  v[i + 2] = z * c + (kx * y - ky * x) * s + kz * d;
}
