/**
 * Whose face it is: every person's own nose, jaw, brow, cheeks and lips on the two baked heads.
 *
 * A face is about thirty numbers (`FACE_AXES`, each about -2..2, 0 = the sculpt), drawn from the person's
 * look (`faceOf`): a hash of what they are born with (sex, skin, hair colour, height, build), never of what
 * they wear or how the hair is cut, so a change of clothes keeps the face. Sex, age and build shift the
 * averages (a woman's softer jaw and brow, an old man's hollow temples and long ears, a heavy man's
 * cheeks), and so, loosely, does where the family comes from: Rome's people came from the whole
 * Mediterranean and beyond, and every shift is smaller than the spread inside any group.
 *
 * Each axis is a few smooth bumps (`Bump`): a direction times a Gaussian window, mirrored left and right,
 * optionally growing with the distance from the middle of the feature (width, fullness). `faceShapes`
 * evaluates them once per template LOD into sparse blend shapes (moves and first-order normal changes),
 * so a person costs one weighted sum over a few hundred vertices per axis. Everything that reads the head
 * afterwards (hair, beards, helmets, cloth) measures the morphed body, so it follows; the painted face
 * uses the position before the morph (`aFace`, RealBody) and lands on the features wherever they went.
 */
import { hashString, Rng } from '../../../../core/Rng';
import type { Appearance, Sex } from '../../../appearance';
import { B, type Rig } from '../../rig';
import type { BodyArrays } from '../morph';

/** Where the features are on a baked head, metres from the head joint (reference pose, after fitFace). */
interface Marks {
  eye: [number, number, number];
  /** Nose tip and wings, mouth, chin, brow, cheekbone, corner of the jaw, ear, crown, back of the skull. */
  nose: [number, number];
  wing: [number, number, number];
  mouth: [number, number, number];
  chin: [number, number];
  brow: [number, number];
  cheek: [number, number, number];
  jaw: [number, number, number];
  ear: [number, number, number];
  crown: number;
}
export const FACE_MARKS: Record<Sex, Marks> = {
  male: { eye: [0.0357, 0.0813, 0.0905], nose: [0.046, 0.136], wing: [0.0185, 0.037, 0.114], mouth: [0.0275, -0.0005, 0.124], chin: [-0.034, 0.114], brow: [0.1, 0.112], cheek: [0.055, 0.056, 0.07], jaw: [0.058, -0.02, 0.022], ear: [0.082, 0.057, 0.002], crown: 0.196 },
  female: { eye: [0.0338, 0.0712, 0.0826], nose: [0.038, 0.128], wing: [0.0165, 0.029, 0.106], mouth: [0.0245, -0.0007, 0.116], chin: [-0.031, 0.103], brow: [0.09, 0.101], cheek: [0.052, 0.047, 0.063], jaw: [0.051, -0.02, 0.022], ear: [0.077, 0.042, 0.002], crown: 0.178 },
};

/** One smooth bump. `x` >= 0 is mirrored to the other side (both ways, the push too); 0 is the middle. */
interface Bump {
  at: [number, number, number];
  /** Window half widths (m, one standard deviation). */
  s: [number, number, number];
  /** Move at the middle of the window (mm)... */
  d?: [number, number, number];
  /** ...and stretch about `at` (x: about the face's middle), per axis (fraction of the distance). */
  k?: [number, number, number];
  /** Not mirrored: the whole bump sits on the figure's left (faces are never quite even). */
  one?: boolean;
}

export const FACE_AXES = [
  'faceWide', 'jawWide', 'faceLong', 'chinForward', 'chinWide', 'jawDrop', // the frame of the face
  'noseLong', 'noseForward', 'noseWide', 'noseHump', 'noseUp', 'bridgeWide', // nose
  'browRidge', 'browLow', 'eyesApart', 'eyesDeep', // brow and eyes
  'lipsFull', 'mouthWide', 'mouthLow', // mouth
  'cheekbones', 'cheeksFull', 'foreheadSlope', 'skullWide', 'skullLong', 'skullHigh', // cheeks and skull
  'earsOut', 'earsLong', // ears
  'jowls', 'temples', 'underChin', 'eyeBags', // flesh and age
  'noseAside', 'jawAside', 'browAside', // the two halves differ
] as const;
export type FaceAxis = (typeof FACE_AXES)[number];
export type Face = Record<FaceAxis, number>;

/** How strongly each half-width of the eye region is left alone by everything but the eye axes (m). */
const EYE_KEEP = [0.0165, 0.027] as const;

function bumps(m: Marks): Record<FaceAxis, Bump[]> {
  const [ex, ey, ez] = m.eye;
  const [ny, nz] = m.nose;
  const [wx, wy, wz] = m.wing;
  const [mx, my, mz] = m.mouth;
  const [cy, cz] = m.chin;
  const [by, bz] = m.brow;
  return {
    faceWide: [{ at: [0, 0.03, 0.05], s: [0.09, 0.06, 0.07], k: [0.036, 0, 0] }],
    jawWide: [{ at: [m.jaw[0], m.jaw[1], m.jaw[2]], s: [0.024, 0.03, 0.04], d: [3.2, 0, 0] }],
    faceLong: [{ at: [0, cy - 0.008, cz - 0.02], s: [0.05, 0.028, 0.06], d: [0, -3.2, 0] }, { at: [0, my, mz], s: [0.035, 0.018, 0.03], d: [0, -0.8, 0] }],
    chinForward: [{ at: [0, cy + 0.004, cz], s: [0.022, 0.018, 0.032], d: [0, 0, 2.9] }],
    chinWide: [{ at: [0, cy, cz - 0.01], s: [0.032, 0.018, 0.035], k: [0.14, 0, 0] }],
    jawDrop: [{ at: [m.jaw[0] - 0.006, m.jaw[1] - 0.008, m.jaw[2] + 0.018], s: [0.024, 0.022, 0.036], d: [0, -3, 0] }],
    noseLong: [{ at: [0, ny - 0.002, nz - 0.01], s: [0.019, 0.015, 0.03], d: [0, -2.4, 0] }],
    noseForward: [{ at: [0, ny + 0.004, nz], s: [0.015, 0.021, 0.026], d: [0, 0, 2.7] }],
    noseWide: [{ at: [0, wy, wz], s: [0.022, 0.012, 0.02], k: [0.13, 0, 0] }],
    noseHump: [{ at: [0, ny + 0.021, nz - 0.013], s: [0.0085, 0.011, 0.024], d: [0, 0, 2.1] }],
    noseUp: [{ at: [0, ny - 0.002, nz], s: [0.0115, 0.01, 0.014], d: [0, 2, 0.4] }],
    bridgeWide: [{ at: [0, ey - 0.014, ez + 0.022], s: [0.016, 0.02, 0.02], k: [0.16, 0, 0] }],
    browRidge: [{ at: [0.022, by, bz], s: [0.026, 0.0115, 0.03], d: [0, -0.4, 2.1] }],
    browLow: [{ at: [ex, by + 0.003, bz - 0.01], s: [0.028, 0.012, 0.03], d: [0, -1.9, 0.3] }],
    eyesApart: [],
    eyesDeep: [],
    lipsFull: [{ at: [0, my, mz], s: [0.027, 0.0135, 0.02], k: [0, 0.16, 0], d: [0, 0, 1.1] }],
    mouthWide: [{ at: [0, my, mz - 0.01], s: [0.034, 0.012, 0.024], k: [0.075, 0, 0] }],
    mouthLow: [{ at: [0, my, mz], s: [0.034, 0.02, 0.03], d: [0, -1.5, 0] }],
    cheekbones: [{ at: [m.cheek[0], m.cheek[1], m.cheek[2]], s: [0.02, 0.015, 0.03], d: [1.7, 0, 1.6] }],
    cheeksFull: [{ at: [mx + 0.018, my + 0.012, 0.07], s: [0.02, 0.025, 0.034], d: [2.9, -0.3, 1.6] }],
    foreheadSlope: [{ at: [0, by + 0.05, bz - 0.022], s: [0.055, 0.03, 0.045], d: [0, 0, -3.2] }],
    skullWide: [{ at: [0, by + 0.02, 0], s: [0.12, 0.06, 0.09], k: [0.026, 0, 0] }],
    skullLong: [{ at: [0, by, -0.095], s: [0.08, 0.055, 0.045], d: [0, 0, -4] }],
    skullHigh: [{ at: [0, m.crown, 0], s: [0.09, 0.045, 0.09], d: [0, 3.4, 0] }],
    earsOut: [{ at: [m.ear[0] + 0.012, m.ear[1] + 0.008, m.ear[2] - 0.01], s: [0.01, 0.024, 0.013], d: [2.6, 0, 0.6] }],
    earsLong: [{ at: [m.ear[0] + 0.004, m.ear[1], m.ear[2]], s: [0.0125, 0.04, 0.022], k: [0, 0.085, 0.05] }],
    jowls: [{ at: [mx + 0.012, my - 0.024, 0.082], s: [0.014, 0.014, 0.024], d: [1.5, -2.2, 0.9] }, { at: [mx + 0.007, my + 0.017, 0.1], s: [0.0085, 0.013, 0.014], d: [0.6, -0.8, 1.3] }],
    temples: [{ at: [0.068, by + 0.004, 0.06], s: [0.016, 0.022, 0.026], d: [-2, 0, -0.4] }],
    underChin: [{ at: [0, cy - 0.024, 0.062], s: [0.036, 0.015, 0.032], d: [0, -3.6, 0.8] }],
    eyeBags: [{ at: [ex, ey - 0.021, ez + 0.012], s: [0.013, 0.006, 0.012], d: [0, -0.4, 1.1] }],
    noseAside: [{ at: [0, ny, nz], s: [0.014, 0.02, 0.022], d: [1.1, 0, 0], one: true }],
    jawAside: [{ at: [0, cy, cz], s: [0.045, 0.028, 0.045], d: [1.3, 0, 0], one: true }, { at: [mx, my, mz - 0.01], s: [0.014, 0.011, 0.02], d: [0, 0.8, 0], one: true }],
    browAside: [{ at: [ex, by, bz - 0.01], s: [0.026, 0.012, 0.03], d: [0, 1.1, 0], one: true }],
  };
}

/** The eye axes move the ball and its lids as one: apart (x, mm) and deep (z, mm) per unit. */
const EYES_APART = 1.0;
const EYES_DEEP = -1.1;

/** Where a face's eyes went: the move of the left eye's centre (m); the right one mirrors x. */
export function eyeShift(f: Face): [number, number, number] {
  return [(f.eyesApart * EYES_APART) / 1000, 0, (f.eyesDeep * EYES_DEEP) / 1000];
}

// ---------------------------------------------------------------- who has which face

/** What the averages shift by, on top of a spread of 1. */
const SHIFT = {
  female: { jawWide: -0.9, chinWide: -0.9, faceLong: -0.4, jawDrop: -0.5, browRidge: -1.3, browLow: -0.7, noseForward: -0.5, noseWide: -0.35, noseHump: -0.4, noseUp: 0.4, lipsFull: 0.6, cheeksFull: 0.5, foreheadSlope: -0.7, earsLong: -0.6, earsOut: -0.5, temples: -0.4 },
  child: { jawWide: -1.2, faceLong: -1.7, jawDrop: -1, chinForward: -0.8, browRidge: -1.8, noseLong: -1, noseForward: -1.7, noseHump: -1.4, noseUp: 0.9, noseWide: -0.4, cheeksFull: 1.5, cheekbones: -1, foreheadSlope: -1.1, earsLong: -0.6, mouthWide: -1, temples: -0.8 },
  young: { cheeksFull: 0.35, jowls: -0.5, earsLong: -0.3, noseLong: -0.2 },
  adult: {},
  middle: { jowls: 0.7, cheeksFull: -0.2, underChin: 0.4, eyeBags: 0.8, temples: 0.4, earsLong: 0.4, noseLong: 0.25, lipsFull: -0.4, browLow: 0.3 },
  old: { jowls: 1.7, cheeksFull: -1.2, underChin: 0.7, eyeBags: 1.8, temples: 1.6, earsLong: 1.4, noseLong: 0.8, lipsFull: -1.2, browLow: 0.8, eyesDeep: 0.9, cheekbones: 0.4 },
  slight: { cheeksFull: -0.8, jawWide: -0.5, underChin: -0.4, faceWide: -0.4 },
  average: {},
  stocky: { cheeksFull: 0.5, jawWide: 0.6, faceWide: 0.6, underChin: 0.3 },
  muscular: { jawWide: 0.8, jawDrop: 0.4, cheeksFull: -0.3, chinWide: 0.5 },
  heavy: { cheeksFull: 1.9, jowls: 1, underChin: 1.9, jawWide: 0.8, faceWide: 0.7, cheekbones: -0.6 },
  dark: { noseWide: 1.5, noseForward: -0.7, noseHump: -0.8, bridgeWide: 0.7, lipsFull: 1.3, foreheadSlope: -0.3 },
  olive: { noseHump: 0.4, noseLong: 0.25, browRidge: 0.15 },
  fair: { noseWide: -0.35, bridgeWide: -0.3, browRidge: 0.2, faceLong: 0.2 },
} as const satisfies Record<string, Partial<Face>>;

/** Axes that belong to age and flesh vary less from person to person of one age and build. */
const SPREAD: Partial<Record<FaceAxis, number>> = { jowls: 0.45, temples: 0.6, underChin: 0.5, eyeBags: 0.5, skullHigh: 0.8 };

function luma(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255;
}

/** The part of a look a face is drawn from: what one is born with. */
export function faceKey(app: Pick<Appearance, 'sex' | 'skin' | 'height' | 'build' | 'hair'>): string {
  return `${app.sex}|${app.skin}|${app.hair.color}|${Math.round(app.height * 1000)}|${app.build}`;
}

/** The face of a look (deterministic). */
export function faceOf(app: Pick<Appearance, 'sex' | 'skin' | 'height' | 'build' | 'hair' | 'age'>): Face {
  const rng = new Rng(hashString('face|' + faceKey(app)));
  const l = luma(app.skin);
  const from = l < 0.43 ? SHIFT.dark : l < 0.61 ? SHIFT.olive : l > 0.76 ? SHIFT.fair : {};
  const child = app.age === 'child';
  const shifts: Partial<Face>[] = [from, SHIFT[app.age], SHIFT[app.build]];
  if (app.sex === 'female' && !child) shifts.push(SHIFT.female);
  const out = {} as Face;
  for (const k of FACE_AXES) {
    // Draw for every axis in turn, so one person's numbers never depend on another axis' range.
    let v = Math.max(-2, Math.min(2, rng.gauss())) * (SPREAD[k] ?? 1) * (child ? 0.6 : 1);
    for (const s of shifts) v += s[k] ?? 0;
    out[k] = Math.max(-3, Math.min(3, v));
  }
  return out;
}

/** How far the lids rest shut (0 wide open as fitted ... 1 shut): some look sleepy, the old most of all. */
export function restingLids(app: Pick<Appearance, 'sex' | 'skin' | 'height' | 'build' | 'hair' | 'age'>): number {
  const u = new Rng(hashString('lids|' + faceKey(app))).next();
  return (app.age === 'child' ? 0 : app.age === 'old' ? 0.12 : app.age === 'middle' ? 0.06 : 0.02) + 0.14 * u * u;
}

// ---------------------------------------------------------------- blend shapes

/** The axes of one template LOD as sparse shapes: per axis the vertices it moves, and 6 floats each (move, normal change). */
export interface FaceShapes {
  axes: { v: Uint16Array; d: Float32Array }[];
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Evaluate the axes on a template LOD (reference pose). A few milliseconds; RealBody keeps the result per template. */
export function faceShapes(body: BodyArrays, sex: Sex, ref: Rig): FaceShapes {
  const m = FACE_MARKS[sex];
  const table = bumps(m);
  const J = [ref.joints[B.head * 3], ref.joints[B.head * 3 + 1], ref.joints[B.head * 3 + 2]];
  const P = body.position;
  const N = body.normal;
  // The head's vertices, relative to its joint, with how far each belongs to the head and to an eye.
  const head: { v: number; w: number; p: [number, number, number]; eye: number; g: [number, number, number] }[] = [];
  for (let v = 0; v < P.length / 3; v++) {
    let w = 0;
    for (let k = 0; k < 4; k++) if (body.skinIndex[v * 4 + k] === B.head) w += body.skinWeight[v * 4 + k];
    if (w < 0.02) continue;
    const p: [number, number, number] = [P[v * 3] - J[0], P[v * 3 + 1] - J[1], P[v * 3 + 2] - J[2]];
    const r = Math.hypot(Math.abs(p[0]) - m.eye[0], p[1] - m.eye[1], p[2] - m.eye[2]);
    head.push({ v, w: Math.min(1, w * 1.4), p, eye: 1 - smooth(EYE_KEEP[0], EYE_KEEP[1], r), g: [0, 0, 0] });
  }
  const axes = FACE_AXES.map((axis) => {
    const vs: number[] = [];
    const ds: number[] = [];
    for (const h of head) {
      const [x, y, z] = h.p;
      const ax = Math.abs(x);
      const sx = x < 0 ? -1 : 1;
      const o = h.v * 3;
      let dx = 0, dy = 0, dz = 0;
      // Normal change, first order: n' = n - (grad D)^T n.
      let gx = 0, gy = 0, gz = 0;
      if (axis === 'eyesApart' || axis === 'eyesDeep') {
        if (h.eye <= 0) continue;
        if (axis === 'eyesApart') dx = sx * EYES_APART * h.eye;
        else dz = EYES_DEEP * h.eye;
      } else {
        const keep = 1 - h.eye;
        if (keep <= 0) continue;
        for (const b of table[axis]) {
          const mirror = !b.one;
          const px = mirror ? ax : x;
          const ux = (px - b.at[0]) / b.s[0];
          const uy = (y - b.at[1]) / b.s[1];
          const uz = (z - b.at[2]) / b.s[2];
          const q = ux * ux + uy * uy + uz * uz;
          if (q > 12) continue;
          const w = Math.exp(-0.5 * q) * h.w * keep;
          const side = mirror ? sx : 1;
          // A mirrored sideways push fades to nothing at the middle of the face.
          const mid = mirror && b.at[0] > 0 ? smooth(0, 0.01, ax) : 1;
          const wx = (-ux / b.s[0]) * w * side;
          const wy = (-uy / b.s[1]) * w;
          const wz = (-uz / b.s[2]) * w;
          const k = b.k ?? [0, 0, 0];
          const d = b.d ?? [0, 0, 0];
          // Push of each component (mm) and its own slope along itself.
          const ex = d[0] * side * mid + k[0] * x * 1000;
          const ey = d[1] + k[1] * (y - b.at[1]) * 1000;
          const ez = d[2] + k[2] * (z - b.at[2]) * 1000;
          dx += ex * w;
          dy += ey * w;
          dz += ez * w;
          const along = (ex * N[o] + ey * N[o + 1] + ez * N[o + 2]) / 1000;
          gx += along * wx + k[0] * w * N[o];
          gy += along * wy + k[1] * w * N[o + 1];
          gz += along * wz + k[2] * w * N[o + 2];
        }
      }
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 0.02) continue;
      vs.push(h.v);
      ds.push(dx / 1000, dy / 1000, dz / 1000, -gx, -gy, -gz);
    }
    return { v: Uint16Array.from(vs), d: Float32Array.from(ds) };
  });
  return { axes };
}

/** Lay a face on a template LOD: `position` and `normal` (reference pose copies) are edited in place. */
export function applyFace(shapes: FaceShapes, face: Face, position: Float32Array, normal: Float32Array): void {
  const touched = new Set<number>();
  FACE_AXES.forEach((axis, i) => {
    const a = face[axis];
    if (Math.abs(a) < 1e-3) return;
    const { v, d } = shapes.axes[i];
    for (let k = 0; k < v.length; k++) {
      const o = v[k] * 3;
      const j = k * 6;
      position[o] += a * d[j];
      position[o + 1] += a * d[j + 1];
      position[o + 2] += a * d[j + 2];
      normal[o] += a * d[j + 3];
      normal[o + 1] += a * d[j + 4];
      normal[o + 2] += a * d[j + 5];
      touched.add(o);
    }
  });
  for (const o of touched) {
    const l = Math.sqrt(normal[o] ** 2 + normal[o + 1] ** 2 + normal[o + 2] ** 2) || 1;
    normal[o] /= l;
    normal[o + 1] /= l;
    normal[o + 2] /= l;
  }
}
