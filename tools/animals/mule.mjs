/** The mule (and, smaller, the mill's donkey): 1.42 m at the withers. Shapes, bones, paint, harness for build.mjs. */
import { ball, tube, smooth, V, clamp } from './sdf.mjs';

export const bones = [
  ['root', null, [0, 1.05, 0]],
  ['pelvis', 'root', [0, 1.22, -0.26]],
  ['chest', 'root', [0, 1.18, 0.1]],
  ['neck1', 'chest', [0, 1.2, 0.48]],
  ['neck2', 'neck1', [0, 1.45, 0.75]],
  ['head', 'neck2', [0, 1.635, 0.915]],
  ['jaw', 'head', [0, 1.52, 0.965]],
  ['ear#', 'head', [0.045, 1.735, 0.925]],
  ['lid', 'head', [0, 1.575, 1.07]],
  ['tail1', 'pelvis', [0, 1.29, -0.7]],
  ['tail2', 'tail1', [0, 1.1, -0.79]],
  ['tail3', 'tail2', [0, 0.88, -0.8]],
  ['tail4', 'tail3', [0, 0.68, -0.79]],
  ['dewlap', 'neck1', [0, 1.05, 0.7]],
  ['fUp#', 'chest', [0.125, 1.06, 0.5]],
  ['fLo#', 'fUp#', [0.14, 0.84, 0.37]],
  ['fCa#', 'fLo#', [0.125, 0.49, 0.415]],
  ['fPa#', 'fCa#', [0.12, 0.185, 0.41]],
  ['hUp#', 'pelvis', [0.11, 1.12, -0.45]],
  ['hLo#', 'hUp#', [0.15, 0.83, -0.3]],
  ['hCa#', 'hLo#', [0.125, 0.555, -0.595]],
  ['hPa#', 'hCa#', [0.115, 0.19, -0.55]],
];
export const feet = { f: [0.12, 0, 0.47], h: [0.115, 0, -0.495] };

const POLL = [0, 1.71, 0.92];
const HD = V.norm([0, -0.82, 0.57]);
const HU = V.norm([0, 0.57, 0.82]);
const H = (s, u, x = 0) => [x, POLL[1] + HD[1] * s + HU[1] * u, POLL[2] + HD[2] * s + HU[2] * u];
const hr = [Math.atan2(-HD[1], HD[2]), 0, 0];
const EYE = H(0.175, 0.0, 0.071);
const F = [0, 0, 1];

export const shapes = [
  tube({
    name: 'trunk', k: 0.05, flow: 1, soft: 0.03, sq: 2.15,
    st: [
      { p: [0, 1.1, 0.68], r: [0.08, 0.13, 0.16] },
      { p: [0, 1.09, 0.58], r: [0.145, 0.24, 0.27] },
      { p: [0, 1.08, 0.38], r: [0.185, 0.29, 0.35] },
      { p: [0, 1.06, 0.14], r: [0.225, 0.265, 0.35] },
      { p: [0, 1.06, -0.1], r: [0.235, 0.265, 0.33] },
      { p: [0, 1.1, -0.34], r: [0.215, 0.255, 0.28] },
      { p: [0, 1.13, -0.53], r: [0.175, 0.215, 0.24] },
      { p: [0, 1.15, -0.68], r: [0.085, 0.13, 0.16] },
    ],
    bones: ['chest', 'chest', 'chest', 'root', 'root', 'pelvis', 'pelvis'], mix: 0.5,
  }),
  // Withers, croup, hips, flank.
  tube({ name: 'withers', k: 0.1, flow: 1, st: [{ p: [0, 1.32, 0.5], r: [0.06, 0.06, 0.08] }, { p: [0, 1.35, 0.34], r: [0.06, 0.055, 0.08] }, { p: [0, 1.31, 0.1], r: [0.06, 0.035, 0.06] }], bones: ['chest'] }),
  ball({ at: [0.07, 1.25, -0.47], r: [0.12, 0.11, 0.2], bone: 'pelvis', k: 0.1, hair: [0, -0.2, -1] }),
  ball({ at: [0.145, 1.24, -0.33], r: [0.055, 0.05, 0.06], bone: 'pelvis', k: 0.12, hair: [0, 0, -1] }),
  ball({ at: [0.29, 1.18, -0.2], r: [0.07, 0.08, 0.1], cut: true, k: 0.1 }),
  ball({ at: [0.255, 0.95, 0.235], r: [0.04, 0.2, 0.04], cut: true, k: 0.08 }),
  // Shoulder, triceps, breast.
  tube({ name: 'blade', k: 0.1, st: [{ p: [0.08, 1.31, 0.33], r: [0.055, 0.08, 0.09] }, { p: [0.13, 1.16, 0.42], r: [0.06, 0.11, 0.11] }, { p: [0.14, 1.01, 0.51], r: [0.06, 0.08, 0.1] }], bones: ['chest', 'fUp#'], up: F, flow: 1 }),
  ball({ at: [0.145, 0.96, 0.35], r: [0.062, 0.14, 0.115], rot: [0.45, 0, 0], bones: { 'fUp#': 0.7, chest: 0.3 }, k: 0.08, hair: [0, -1, -0.3] }),
  ball({ at: [0.07, 0.95, 0.6], r: [0.085, 0.12, 0.09], bone: 'chest', k: 0.07, hair: [0, -1, 0] }),
  // Neck: up and forward out of the shoulder, thin at the throat.
  tube({
    name: 'neck', k: 0.09, flow: -1, soft: 0.025,
    st: [
      { p: [0, 1.17, 0.42], r: [0.135, 0.22, 0.27] },
      { p: [0, 1.29, 0.6], r: [0.1, 0.165, 0.2] },
      { p: [0, 1.45, 0.755], r: [0.077, 0.13, 0.14] },
      { p: [0, 1.61, 0.88], r: [0.066, 0.1, 0.1] },
      { p: [0, 1.67, 0.92], r: [0.055, 0.07, 0.08] },
    ],
    bones: ['neck1', 'neck1', 'neck2', 'neck2'], mix: 0.5,
  }),
  // The mane: a stiff brush along the crest, clipped short; the forelock.
  tube({
    name: 'mane', k: 0.018, flow: -1, up: V.norm([0, 0.8, -0.6]), sub: 6, soft: 0.02,
    st: [
      { p: [0, 1.4, 0.47], r: [0.018, 0.02, 0.05] },
      { p: [0, 1.5, 0.58], r: [0.02, 0.045, 0.05] },
      { p: [0, 1.63, 0.7], r: [0.022, 0.05, 0.05] },
      { p: [0, 1.745, 0.815], r: [0.022, 0.045, 0.05] },
      { p: [0, 1.785, 0.9], r: [0.02, 0.03, 0.05] },
      { p: H(0.05, 0.045), r: [0.02, 0.016, 0.03] },
    ],
    bones: ['chest', 'neck1', 'neck2', 'neck2', 'head'],
  }),
  // The long plain head: straight nose, deep jowl, soft muzzle.
  tube({
    name: 'skull', k: 0.03, flow: -1, up: HU, sq: 2.4,
    st: [
      { p: H(0.0, -0.045), r: [0.055, 0.06, 0.06] },
      { p: H(0.08, -0.045), r: [0.078, 0.07, 0.075] },
      { p: H(0.18, -0.05), r: [0.083, 0.072, 0.08] },
      { p: H(0.3, -0.055), r: [0.06, 0.062, 0.055] },
      { p: H(0.42, -0.06), r: [0.05, 0.052, 0.042] },
      { p: H(0.52, -0.066), r: [0.057, 0.05, 0.045] },
      { p: H(0.575, -0.078), r: [0.045, 0.036, 0.034] },
    ],
    bones: ['head'],
  }),
  ball({ at: H(0.15, 0.004, 0.06), r: [0.026, 0.018, 0.06], rot: hr, bone: 'head', k: 0.035, hair: V.mul(HD, -1) }),
  ball({ at: H(0.17, -0.105, 0.05), r: [0.03, 0.072, 0.095], rot: hr, bone: 'head', k: 0.045, hair: V.mul(HD, -1) }),
  tube({
    name: 'jaw', k: 0.028, flow: -1, up: HU,
    st: [
      { p: H(0.09, -0.15), r: [0.045, 0.045, 0.045] },
      { p: H(0.19, -0.155), r: [0.05, 0.045, 0.045] },
      { p: H(0.32, -0.13), r: [0.038, 0.034, 0.03] },
      { p: H(0.45, -0.115), r: [0.034, 0.026, 0.026] },
      { p: H(0.545, -0.118), r: [0.036, 0.028, 0.028] },
    ],
    bones: ['jaw'],
  }),
  // Cheekbone ridge, nostrils, eye, mouth.
  ball({ at: H(0.27, -0.035, 0.066), r: [0.012, 0.014, 0.07], rot: hr, bone: 'head', k: 0.03, hair: V.mul(HD, -1) }),
  ball({ at: V.add(EYE, [0.01, 0, 0]), r: [0.028, 0.018, 0.026], rot: hr, cut: true, k: 0.01 }),
  ball({ at: H(0.532, -0.035, 0.052), r: [0.013, 0.012, 0.026], rot: [hr[0] - 0.25, 0.25, 0], cut: true, k: 0.012 }),
  tube({ name: 'mouth', cut: true, k: 0.012, up: HU, sub: 3, st: [{ p: H(0.47, -0.1, 0.058), r: [0.01, 0.006, 0.006] }, { p: H(0.53, -0.102, 0.063), r: [0.015, 0.007, 0.007] }, { p: H(0.585, -0.104, 0.045), r: [0.016, 0.007, 0.007] }, { p: H(0.612, -0.104, 0), r: [0.016, 0.007, 0.007] }] }),
  ball({ at: V.add(EYE, V.add(V.mul(HU, 0.021), [-0.003, 0, 0])), r: [0.024, 0.0095, 0.032], rot: hr, bone: 'head', k: 0.011, hair: V.mul(HD, -1) }),
  ball({ at: V.add(EYE, V.add(V.mul(HU, -0.02), [-0.006, 0, 0])), r: [0.022, 0.007, 0.028], rot: hr, bone: 'head', k: 0.011, hair: V.mul(HD, -1) }),
  // The ears: as long as a hand and a half, a scoop open to the front and side.
  tube({
    name: 'ear', k: 0.02, up: [0.35, 0, 1], flow: 1, sub: 6,
    st: [
      { p: [0.04, 1.715, 0.915], r: [0.026, 0.024, 0.024] },
      { p: [0.052, 1.775, 0.918], r: [0.03, 0.022, 0.022] },
      { p: [0.066, 1.85, 0.928], r: [0.037, 0.019, 0.02] },
      { p: [0.078, 1.93, 0.945], r: [0.03, 0.015, 0.016] },
      { p: [0.085, 1.985, 0.962], r: [0.016, 0.012, 0.012] },
      { p: [0.088, 2.01, 0.97], r: [0.007, 0.007, 0.007] },
    ],
    bones: ['ear#'],
  }),
  tube({ name: 'earhollow', cut: true, k: 0.01, up: [0.35, 0, 1], sub: 4, st: [{ p: [0.061, 1.785, 0.942], r: [0.014, 0.012, 0.012] }, { p: [0.074, 1.855, 0.95], r: [0.022, 0.016, 0.016] }, { p: [0.085, 1.93, 0.963], r: [0.015, 0.011, 0.011] }, { p: [0.09, 1.975, 0.974], r: [0.006, 0.006, 0.006] }] }),

  tube({
    name: 'foreleg', k: 0.06, up: F, flow: 1,
    st: [
      { p: [0.13, 1.05, 0.46], r: [0.062, 0.1, 0.105] },
      { p: [0.14, 0.86, 0.375], r: [0.058, 0.075, 0.09] },
      { p: [0.137, 0.7, 0.395], r: [0.046, 0.056, 0.06] },
      { p: [0.126, 0.5, 0.415], r: [0.037, 0.04, 0.036] },
      { p: [0.123, 0.36, 0.41], r: [0.025, 0.024, 0.03] },
      { p: [0.12, 0.205, 0.408], r: [0.03, 0.03, 0.036] },
      { p: [0.12, 0.135, 0.432], r: [0.026, 0.025, 0.026] },
      { p: [0.12, 0.08, 0.455], r: [0.036, 0.038, 0.036] },
      { p: [0.12, 0.015, 0.47], r: [0.045, 0.056, 0.045] },
    ],
    bones: ['fUp#', 'fLo#', 'fLo#', 'fCa#', 'fCa#', 'fPa#', 'fPa#', 'fPa#'],
  }),
  tube({
    name: 'hindleg', k: 0.07, up: F, flow: 1,
    st: [
      { p: [0.1, 1.13, -0.46], r: [0.085, 0.15, 0.17] },
      { p: [0.12, 0.98, -0.43], r: [0.085, 0.155, 0.17] },
      { p: [0.13, 0.83, -0.4], r: [0.07, 0.12, 0.125] },
      { p: [0.13, 0.68, -0.5], r: [0.044, 0.062, 0.062] },
      { p: [0.125, 0.555, -0.585], r: [0.032, 0.042, 0.044] },
      { p: [0.12, 0.4, -0.578], r: [0.026, 0.028, 0.034] },
      { p: [0.115, 0.205, -0.553], r: [0.031, 0.032, 0.037] },
      { p: [0.115, 0.135, -0.527], r: [0.026, 0.025, 0.026] },
      { p: [0.115, 0.08, -0.507], r: [0.035, 0.037, 0.036] },
      { p: [0.115, 0.015, -0.493], r: [0.043, 0.053, 0.045] },
    ],
    bones: ['hUp#', 'hUp#', 'hLo#', 'hLo#', 'hCa#', 'hCa#', 'hPa#', 'hPa#', 'hPa#'],
  }),
  tube({ name: 'ham', k: 0.07, up: F, st: [{ p: [0.1, 1.05, -0.6], r: [0.07, 0.075, 0.07] }, { p: [0.12, 0.89, -0.57], r: [0.06, 0.075, 0.062] }, { p: [0.126, 0.73, -0.55], r: [0.034, 0.045, 0.04] }, { p: [0.125, 0.64, -0.595], r: [0.02, 0.024, 0.022] }], bones: ['hUp#', 'hLo#', 'hLo#'] }),
  tube({ name: 'tendon', k: 0.03, up: F, st: [{ p: [0.127, 0.7, -0.57], r: [0.018, 0.022, 0.022] }, { p: [0.125, 0.605, -0.628], r: [0.02, 0.02, 0.019] }, { p: [0.123, 0.51, -0.615], r: [0.018, 0.018, 0.015] }], bones: ['hLo#', 'hCa#'] }),
  ball({ at: [0.125, 0.85, -0.3], r: [0.055, 0.11, 0.09], bones: { 'hUp#': 0.6, 'hLo#': 0.4 }, k: 0.07, hair: [0, -1, 0] }),
  // Tail: a cord with a long tassel.
  tube({
    name: 'tail', k: 0.035, up: F, flow: 1, sub: 4,
    st: [
      { p: [0, 1.29, -0.64], r: [0.045, 0.045, 0.045] },
      { p: [0, 1.25, -0.74], r: [0.031, 0.031, 0.031] },
      { p: [0, 1.1, -0.79], r: [0.025, 0.025, 0.025] },
      { p: [0, 0.92, -0.8], r: [0.026, 0.026, 0.026] },
      { p: [0, 0.8, -0.8], r: [0.042, 0.038, 0.038] },
      { p: [0, 0.64, -0.79], r: [0.044, 0.038, 0.038] },
      { p: [0, 0.48, -0.785], r: [0.012, 0.012, 0.012] },
    ],
    bones: ['tail1', 'tail1', 'tail2', 'tail3', 'tail3', 'tail4'],
  }),
];

export const weight = (p) => (p[2] > 0.8 && p[1] > 1.1 ? 3.2 : p[1] < 0.2 ? 1.6 : 1);
export const box = [[-0.32, -0.02, -0.86], [0.32, 2.04, 1.34]];

export function paint(p, n) {
  const [x, y, z] = p;
  const q = V.sub(p, POLL);
  const s = V.dot(q, HD), u = V.dot(q, HU);
  const onHead = z > 0.84 && s > -0.06 && y > 1.0;
  let dark = 0, light = 0, pal = -1, rough = 0.76, hair = 1;
  if (onHead) {
    // Mealy muzzle and rings round the eyes, a dark tip to the nose.
    light = smooth(0.38, 0.52, s) * 0.8;
    dark = smooth(0.51, 0.59, s) * 0.8;
    if (dark > 0.3) ((light *= 0.4), (rough = 0.5), (hair = 0.4));
    dark = Math.max(dark, (1 - smooth(0.004, 0.012, Math.abs(u + 0.103))) * smooth(0.46, 0.5, s));
    dark = Math.max(dark, 1 - smooth(0.012, 0.026, V.len(V.sub([Math.abs(x), y, z], H(0.532, -0.035, 0.052)))));
    const e = V.len(V.sub([Math.abs(x), y, z], EYE));
    light = Math.max(light, (1 - smooth(0.03, 0.062, e)) * 0.3);
    dark = Math.max(dark, (1 - smooth(0.02, 0.034, e)) * 0.95);
  }
  const ear = y > 1.74 && Math.abs(x) > 0.028;
  if (ear) dark = Math.max(dark, smooth(1.9, 1.98, y) * 0.9, 0.25), (light = n[2] > 0.3 ? 0.5 * smooth(1.95, 1.8, y) : 0);
  // The mane, the line down the back and the cross over the shoulder, the legs, the tassel.
  if (Math.abs(x) < 0.03 && z > 0.42 && y > 1.36 + (z - 0.45) * 0.95 && !(onHead && s > 0.09)) ((dark = 1), (rough = 0.7));
  dark = Math.max(dark, (1 - smooth(0.018, 0.045, Math.abs(x))) * smooth(0.5, 0.9, n[1]) * (y > 1.2 && z < 0.5 ? 0.85 : 0));
  dark = Math.max(dark, (1 - smooth(0.02, 0.05, Math.abs(z - 0.36))) * smooth(1.0, 1.25, y) * (z < 0.5 ? 0.7 : 0));
  dark = Math.max(dark, smooth(0.66, 0.36, y) * (Math.abs(x) > 0.05 ? 0.92 : 0));
  if (z < -0.7 && y < 1.02 && Math.abs(x) < 0.07) dark = Math.max(dark, smooth(1.02, 0.86, y));
  light = Math.max(light, smooth(-0.2, -0.75, n[1]) * smooth(0.6, 0.68, y) * smooth(1.0, 0.8, y) * 0.9);
  if (y < 0.085 && Math.abs(x) > 0.04) ((pal = 1), (hair = 0), (rough = 0.45));
  return { dark: clamp(dark), light: clamp(light), pal, rough, hair };
}

export function extras(kit) {
  kit.eye({ at: V.add(EYE, [-0.005, 0, 0]), r: 0.024, axis: HD, up: HU, out: V.norm(V.add([1, 0, 0], V.mul(HD, 0.22))) });
}

/** Roman draught harness: breast strap, girth, a pad on the withers, breeching, and a halter. */
export function harness(kit) {
  const ring = (z, c, tilt = 0) => (u) => {
    const a = u * Math.PI * 2;
    const d = [Math.sin(a), -Math.cos(a), -Math.cos(a) * tilt];
    return { from: V.add([0, c, z], V.mul(d, 0.9)), dir: V.norm(V.mul(d, -1)) };
  };
  kit.strap({ name: 'girth', n: 28, width: 0.05, loop: true, path: ring(0.25, 1.06, -0.12) });
  // Pad (red wool, leather edge) over the withers, where the shafts hang.
  kit.strap({ name: 'pad', n: 12, width: 0.2, thick: 0.022, pal: kit.PAL.pad, path: (u) => {
    const a = (u - 0.5) * 2.5;
    const d = [Math.sin(a), Math.cos(a), 0];
    return { from: V.add([0, 1.1, 0.24], V.mul(d, 0.8)), dir: V.mul(d, -1) };
  } });
  kit.strap({ name: 'back', n: 12, width: 0.045, thick: 0.03, path: (u) => {
    const a = (u - 0.5) * 3.0;
    const d = [Math.sin(a), Math.cos(a), 0];
    return { from: V.add([0, 1.1, 0.24], V.mul(d, 0.8)), dir: V.mul(d, -1) };
  } });
  // Breast strap: from the girth forward round the chest and back.
  const round = (y, z0, a1, rise) => (u) => {
    const a = (u - 0.5) * 2 * a1;
    const d = [Math.sin(a), 0, Math.cos(a)];
    return { from: V.add([0, y + rise * Math.abs(Math.sin(a)), z0], V.mul(d, 0.9)), dir: V.mul(d, -1) };
  };
  kit.strap({ name: 'breast', n: 22, width: 0.07, thick: 0.012, path: round(1.02, 0.24, Math.PI / 2, 0.06), reach: 0.9 });
  // Far off the broad straps are enough.
  if (kit.seg >= 5) for (const sx of [1, -1]) kit.strap({ name: 'collar', n: 11, width: 0.03, flip: sx < 0, path: (u) => {
    const a = 0.19 + u * 1.68; // comes out from under the mane
    const d = V.norm([Math.sin(a) * sx, Math.cos(a), 0.15]);
    return { from: V.add([0, 1.12, 0.5 - u * 0.01], V.mul(d, 0.8)), dir: V.mul(d, -1) };
  } });
  // Breeching round the quarters and the strap that carries it.
  kit.strap({ name: 'breech', n: 22, width: 0.045, thick: 0.013, path: (u) => {
    const a = (u - 0.5) * Math.PI;
    const d = [Math.sin(a), 0, -Math.cos(a)];
    return { from: V.add([0, 1.0, -0.25], V.mul(d, 0.9)), dir: V.mul(d, -1) };
  }, reach: 0.9 });
  if (kit.seg < 5) return;
  kit.strap({ name: 'hip', n: 20, width: 0.03, path: (u) => {
    const a = (u - 0.5) * 3.7;
    const d = [Math.sin(a), Math.cos(a), 0];
    return { from: V.add([0, 1.08, -0.4], V.mul(d, 0.8)), dir: V.mul(d, -1) };
  } });
  // The trace along the side, from the pad to the breeching.
  for (const sx of [1, -1]) kit.strap({ name: 'trace', n: 10, width: 0.03, flip: sx < 0, path: (u) => ({ from: [sx * 0.8, 1.08 - u * 0.08, 0.24 - u * 0.52], dir: [-sx, 0, 0] }) });
  // Halter: noseband, cheek and brow.
  const band = (s, c, w, name) => kit.strap({ name, n: 16, width: w, loop: true, thick: 0.004, bone: 'head', path: (u) => {
    const a = u * Math.PI * 2;
    const d = V.add([Math.sin(a), 0, 0], V.mul(HU, -Math.cos(a)));
    return { from: V.add(H(s, c), V.mul(d, 0.3)), dir: V.mul(d, -1) };
  } });
  band(0.36, -0.075, 0.026, 'noseband');
  for (const sx of [1, -1]) kit.strap({ name: 'cheek', n: 6, width: 0.02, thick: 0.004, bone: 'head', flip: sx < 0, path: (u) => {
    const o = H(-0.035 + u * 0.395, -0.055 - u * 0.01);
    return { from: [sx * 0.3, o[1], o[2]], dir: [-sx, 0, 0] };
  } });
  kit.strap({ name: 'crown', n: 8, width: 0.022, thick: 0.004, bone: 'head', path: (u) => {
    const a = (u - 0.5) * 2.9, d = V.add([Math.sin(a), 0, 0], V.mul(HU, Math.cos(a)));
    return { from: V.add(H(-0.035, -0.055), V.mul(d, 0.3)), dir: V.mul(d, -1) };
  } });
  // The rings on the noseband.
  for (const sx of [1, -1]) {
    const c = H(0.36, -0.08, sx * 0.066);
    kit.grid(kit.seg >= 8 ? 10 : 5, 4, (u, v) => {
      const a = u * Math.PI * 2, b = v * Math.PI * 2;
      const e = V.add(V.mul(HD, Math.cos(a)), V.mul(HU, Math.sin(a)));
      const n = V.add(V.mul(e, Math.cos(b)), [sx * Math.sin(b), 0, 0]);
      return { p: V.add(c, V.add(V.mul(e, 0.018), V.mul(n, 0.004))), n, uv: [0, 0], w: [[kit.ix('head'), 1]], dark: 0, light: 0, patch: 0, ao: 1, pal: kit.PAL.bronze, rough: 0.35, hair: 0 };
    }, sx < 0);
  }
}
export const eye = EYE;
export const headSpan = 0.95;
export const hair = { axes: { body: [0, 0, 1], leg: [0, 1, 0], neck: V.norm([0, 0.75, 0.66]), head: HD } };
export const socket = { mouth: H(0.6, -0.1) };
export const headAxis = { HD, HU, POLL, H };
