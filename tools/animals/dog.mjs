/** The street dog: a lean, short-haired cur of no breed, half a metre at the withers. Shapes, bones, paint for build.mjs. */
import { ball, tube, smooth, V, clamp } from './sdf.mjs';

export const bones = [
  ['root', null, [0, 0.37, 0]],
  ['pelvis', 'root', [0, 0.42, -0.12]],
  ['chest', 'root', [0, 0.41, 0.04]],
  ['neck1', 'chest', [0, 0.43, 0.175]],
  ['neck2', 'neck1', [0, 0.505, 0.25]],
  ['head', 'neck2', [0, 0.572, 0.3]],
  ['jaw', 'head', [0, 0.528, 0.326]],
  ['ear#', 'head', [0.036, 0.612, 0.3]],
  ['lid', 'head', [0, 0.5715, 0.3715]],
  ['tail1', 'pelvis', [0, 0.445, -0.24]],
  ['tail2', 'tail1', [0, 0.43, -0.3]],
  ['tail3', 'tail2', [0, 0.445, -0.36]],
  ['tail4', 'tail3', [0, 0.5, -0.41]],
  ['dewlap', 'neck1', [0, 0.42, 0.24]],
  ['fUp#', 'chest', [0.05, 0.4, 0.175]],
  ['fLo#', 'fUp#', [0.056, 0.275, 0.11]],
  ['fCa#', 'fLo#', [0.053, 0.13, 0.135]],
  ['fPa#', 'fCa#', [0.052, 0.045, 0.128]],
  ['hUp#', 'pelvis', [0.045, 0.425, -0.165]],
  ['hLo#', 'hUp#', [0.06, 0.29, -0.1]],
  ['hCa#', 'hLo#', [0.052, 0.155, -0.232]],
  ['hPa#', 'hCa#', [0.05, 0.042, -0.21]],
];
export const feet = { f: [0.052, 0, 0.15], h: [0.05, 0, -0.188] };
export const voxel = 0.0038;
/** Hairs and patches are smaller than on an ox. */
export const fine = 2.2;
export const levels = [
  { tris: 3600, seg: 8 },
  { tris: 1000, seg: 5 },
  { tris: 320, seg: 4 },
];

const POLL = [0, 0.612, 0.296];
const HD = V.norm([0, -0.4, 0.917]);
const HU = V.norm([0, 0.917, 0.4]);
const H = (s, u, x = 0) => [x, POLL[1] + HD[1] * s + HU[1] * u, POLL[2] + HD[2] * s + HU[2] * u];
const hr = [Math.atan2(-HD[1], HD[2]), 0, 0];
const EYE = H(0.0835, -0.0115, 0.0265);
const OUT = V.norm(V.add([0.72, 0, 0], V.mul(HD, 0.7)));
const F = [0, 0, 1];

export const shapes = [
  // Deep narrow chest, the belly tucked up, a flat loin, a sloping croup.
  tube({
    name: 'trunk', k: 0.02, flow: 1, soft: 0.012, sq: 2.15,
    st: [
      { p: [0, 0.385, 0.225], r: [0.028, 0.045, 0.05] },
      { p: [0, 0.385, 0.18], r: [0.055, 0.082, 0.1] },
      { p: [0, 0.385, 0.08], r: [0.075, 0.093, 0.13] },
      { p: [0, 0.39, -0.02], r: [0.078, 0.082, 0.115] },
      { p: [0, 0.402, -0.11], r: [0.062, 0.066, 0.068] },
      { p: [0, 0.405, -0.19], r: [0.056, 0.066, 0.06] },
      { p: [0, 0.4, -0.245], r: [0.028, 0.044, 0.04] },
    ],
    bones: ['chest', 'chest', 'chest', 'root', 'pelvis', 'pelvis'], mix: 0.5,
  }),
  ball({ at: [0, 0.47, 0.13], r: [0.026, 0.026, 0.07], bone: 'chest', k: 0.04, hair: [0, 0, -1] }),
  ball({ at: [0.032, 0.455, -0.165], r: [0.022, 0.018, 0.03], bone: 'pelvis', k: 0.04, hair: [0, 0, -1] }),
  ball({ at: [0.1, 0.38, -0.095], r: [0.028, 0.05, 0.035], cut: true, k: 0.03 }),
  // Shoulder and upper arm, breastbone.
  tube({ name: 'blade', k: 0.035, st: [{ p: [0.03, 0.465, 0.12], r: [0.02, 0.03, 0.03] }, { p: [0.052, 0.41, 0.165], r: [0.024, 0.036, 0.036] }, { p: [0.056, 0.35, 0.165], r: [0.026, 0.034, 0.04] }], bones: ['chest', 'fUp#'], up: F, flow: 1 }),
  ball({ at: [0.057, 0.325, 0.12], r: [0.026, 0.05, 0.038], rot: [0.5, 0, 0], bones: { 'fUp#': 0.75, chest: 0.25 }, k: 0.028, hair: [0, -1, -0.3] }),
  ball({ at: [0, 0.36, 0.225], r: [0.034, 0.05, 0.03], bone: 'chest', k: 0.03, hair: [0, -1, 0] }),
  // Neck.
  tube({
    name: 'neck', k: 0.045, flow: -1, soft: 0.012,
    st: [
      { p: [0, 0.415, 0.14], r: [0.05, 0.068, 0.075] },
      { p: [0, 0.465, 0.205], r: [0.042, 0.054, 0.056] },
      { p: [0, 0.53, 0.262], r: [0.038, 0.045, 0.043] },
      { p: [0, 0.566, 0.292], r: [0.032, 0.028, 0.03] },
    ],
    bones: ['neck1', 'neck1', 'neck2'], mix: 0.5,
  }),
  // Head: domed skull, a stop, a straight middling muzzle.
  tube({
    name: 'skull', k: 0.012, flow: -1, up: HU, sq: 2.3,
    st: [
      { p: H(-0.012, -0.034), r: [0.03, 0.026, 0.028] },
      { p: H(0.03, -0.034), r: [0.049, 0.036, 0.036] },
      { p: H(0.07, -0.036), r: [0.045, 0.034, 0.034] },
      { p: H(0.1, -0.043), r: [0.033, 0.027, 0.024] },
      { p: H(0.14, -0.048), r: [0.027, 0.0225, 0.019] },
      { p: H(0.178, -0.051), r: [0.0225, 0.0185, 0.015] },
      { p: H(0.193, -0.052), r: [0.016, 0.014, 0.011] },
    ],
    bones: ['head'],
  }),
  ball({ at: H(0.197, -0.043), r: [0.0115, 0.0085, 0.0085], rot: hr, bone: 'head', k: 0.004 }),
  ball({ at: H(0.066, -0.009, 0.02), r: [0.013, 0.008, 0.018], rot: hr, bone: 'head', k: 0.014, hair: V.mul(HD, -1) }),
  ball({ at: H(0.06, -0.052, 0.036), r: [0.014, 0.018, 0.03], rot: hr, bone: 'head', k: 0.018, hair: V.mul(HD, -1) }),
  tube({
    name: 'jaw', k: 0.008, flow: -1, up: HU,
    st: [
      { p: H(0.045, -0.072), r: [0.028, 0.016, 0.016] },
      { p: H(0.09, -0.075), r: [0.024, 0.014, 0.014] },
      { p: H(0.14, -0.072), r: [0.019, 0.012, 0.011] },
      { p: H(0.176, -0.07), r: [0.013, 0.009, 0.008] },
    ],
    bones: ['jaw'],
  }),
  ball({ at: V.add(EYE, V.mul(OUT, 0.005)), r: [0.0095, 0.0075, 0.0105], rot: [hr[0], 0.75, 0], cut: true, k: 0.004 }),
  ball({ at: H(0.2055, -0.044, 0.0062), r: [0.0028, 0.003, 0.004], cut: true, k: 0.002 }),
  // Ears: pricked, broad at the root and drawn to a point that nods a little forward. (Some four voxels thick: the
  // finer leather it had, folded over, came out of the thinning in rags.)
  tube({
    name: 'ear', k: 0.012, up: [0.3, -0.2, 1], flow: 1, sub: 6,
    st: [
      { p: H(0.016, -0.012, 0.031), r: [0.027, 0.015, 0.015] },
      { p: [0.043, 0.625, 0.301], r: [0.026, 0.01, 0.01] },
      { p: [0.0485, 0.639, 0.302], r: [0.021, 0.0085, 0.0085] },
      { p: [0.0535, 0.652, 0.3065], r: [0.0135, 0.0075, 0.0075] },
      { p: [0.0565, 0.6625, 0.3135], r: [0.006, 0.006, 0.006] },
    ],
    bones: ['ear#'],
  }),
  tube({ name: 'earhollow', cut: true, k: 0.006, up: [0.3, -0.2, 1], sub: 4, st: [{ p: [0.045, 0.618, 0.317], r: [0.014, 0.0085, 0.0085] }, { p: [0.0495, 0.632, 0.314], r: [0.0135, 0.0075, 0.0075] }, { p: [0.0545, 0.6465, 0.3145], r: [0.0065, 0.004, 0.004] }] }),
  tube({
    name: 'foreleg', k: 0.02, up: F, flow: 1,
    st: [
      { p: [0.054, 0.38, 0.155], r: [0.022, 0.034, 0.036] },
      { p: [0.056, 0.28, 0.115], r: [0.021, 0.027, 0.03] },
      { p: [0.055, 0.21, 0.122], r: [0.0165, 0.019, 0.021] },
      { p: [0.053, 0.13, 0.133], r: [0.0135, 0.0145, 0.0145] },
      { p: [0.052, 0.075, 0.13], r: [0.0125, 0.012, 0.014] },
      { p: [0.052, 0.038, 0.135], r: [0.016, 0.017, 0.017] },
    ],
    bones: ['fUp#', 'fLo#', 'fLo#', 'fCa#', 'fPa#'],
  }),
  ball({ at: [0.052, 0.019, 0.15], r: [0.021, 0.019, 0.032], bone: 'fPa#', k: 0.012, hair: F }),
  tube({
    name: 'hindleg', k: 0.024, up: F, flow: 1,
    st: [
      { p: [0.042, 0.425, -0.17], r: [0.032, 0.052, 0.058] },
      { p: [0.05, 0.36, -0.15], r: [0.033, 0.054, 0.058] },
      { p: [0.055, 0.295, -0.128], r: [0.027, 0.04, 0.043] },
      { p: [0.054, 0.225, -0.175], r: [0.017, 0.022, 0.023] },
      { p: [0.052, 0.158, -0.222], r: [0.0125, 0.0155, 0.0165] },
      { p: [0.051, 0.09, -0.217], r: [0.0115, 0.012, 0.0135] },
      { p: [0.05, 0.04, -0.203], r: [0.014, 0.015, 0.016] },
    ],
    bones: ['hUp#', 'hUp#', 'hLo#', 'hLo#', 'hCa#', 'hPa#'],
  }),
  ball({ at: [0.05, 0.018, -0.188], r: [0.02, 0.018, 0.03], bone: 'hPa#', k: 0.012, hair: F }),
  tube({ name: 'ham', k: 0.022, up: F, st: [{ p: [0.044, 0.37, -0.215], r: [0.024, 0.025, 0.022] }, { p: [0.052, 0.3, -0.2], r: [0.02, 0.025, 0.02] }, { p: [0.054, 0.235, -0.2], r: [0.011, 0.014, 0.012] }], bones: ['hUp#', 'hLo#'] }),
  tube({ name: 'tendon', k: 0.01, up: F, st: [{ p: [0.053, 0.225, -0.2], r: [0.007, 0.008, 0.008] }, { p: [0.052, 0.175, -0.244], r: [0.0085, 0.0085, 0.008] }, { p: [0.052, 0.135, -0.234], r: [0.007, 0.007, 0.006] }], bones: ['hLo#', 'hCa#'] }),
  // Toes.
  ...[0.0435, 0.052, 0.0605].map((x, i) => ball({ at: [x, 0.02, i === 1 ? 0.18 : 0.174], r: [0.0014, 0.018, 0.014], cut: true, k: 0.003 })),
  ...[0.042, 0.05, 0.058].map((x, i) => ball({ at: [x, 0.018, i === 1 ? -0.16 : -0.165], r: [0.0014, 0.017, 0.013], cut: true, k: 0.003 })),
  tube({
    name: 'tail', k: 0.016, up: F, flow: 1, sub: 4,
    st: [
      { p: [0, 0.44, -0.215], r: [0.022, 0.022, 0.022] },
      { p: [0, 0.438, -0.255], r: [0.0165, 0.0165, 0.0165] },
      { p: [0, 0.43, -0.305], r: [0.0145, 0.0155, 0.0155] },
      { p: [0, 0.448, -0.36], r: [0.013, 0.0145, 0.0145] },
      { p: [0, 0.498, -0.408], r: [0.011, 0.012, 0.012] },
      { p: [0, 0.55, -0.42], r: [0.004, 0.004, 0.004] },
    ],
    bones: ['tail1', 'tail1', 'tail2', 'tail3', 'tail4'],
  }),
];

export const weight = (p) => (p[2] > 0.27 && p[1] > 0.48 ? 3.4 : p[1] < 0.05 ? 1.6 : 1);
export const box = [[-0.13, -0.005, -0.44], [0.13, 0.7, 0.51]];

export function paint(p, n) {
  const [x, y, z] = p;
  const q = V.sub(p, POLL);
  const s = V.dot(q, HD), u = V.dot(q, HU);
  const onHead = z > 0.27 && y > 0.48;
  let dark = 0, light = 0, pal = -1, rough = 0.74, hair = 1;
  if (onHead) {
    // Dark mask and lips, pale cheeks, throat and a spot over each eye.
    const e = V.len(V.sub([Math.abs(x), y, z], EYE));
    dark = Math.max(smooth(0.11, 0.17, s) * 0.55, (1 - smooth(0.0095, 0.018, e)) * 0.95, (1 - smooth(0.002, 0.006, Math.abs(u + 0.064))) * smooth(0.09, 0.12, s) * 0.9);
    light = Math.max(smooth(-0.055, -0.08, u) * smooth(0.18, 0.12, s) * smooth(0.262, 0.31, z) * 0.7, (1 - smooth(0.004, 0.012, V.len(V.sub([Math.abs(x), y, z], H(0.068, 0.006, 0.018))))) * 0.6);
    if (s > 0.187 && u > -0.056) ((pal = 3), (hair = 0), (rough = 0.28));
    if (y > 0.625 && Math.abs(x) > 0.025) ((dark = Math.max(dark, 0.45)), (light = n[2] > 0.35 ? 0.35 : 0));
  } else {
    dark = smooth(0.2, 0.9, n[1]) * smooth(0.4, 0.46, y) * 0.45;
    light = Math.max(smooth(-0.1, -0.7, n[1]) * smooth(0.2, 0.24, y) * 0.85, smooth(0.19, 0.24, z) * smooth(0.46, 0.38, y) * 0.8, smooth(0.075, 0.035, y) * 0.8);
    if (z < -0.37) dark = Math.max(dark, smooth(-0.37, -0.41, z) * 0.6);
  }
  return { dark: clamp(dark), light: clamp(light), pal, rough, hair };
}

export function extras(kit) {
  kit.eye({ at: V.add(EYE, V.mul(OUT, -0.0015)), r: 0.0088, axis: HD, up: HU, out: OUT });
}
export const eye = EYE;
export const headSpan = 0.34;
export const hair = { axes: { body: [0, 0, 1], leg: [0, 1, 0], neck: V.norm([0, 0.66, 0.75]), head: HD } };
export const socket = { mouth: H(0.155, -0.066), collar: [0, 0.412, 0.262] };
export const headAxis = { HD, HU, POLL, H };
