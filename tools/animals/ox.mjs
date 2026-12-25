/** The draught ox (and, smaller, the cow): an Italian grey, 1.42 m at the withers. Shapes, bones, paint and extras for build.mjs. */
import { ball, tube, smooth, V, clamp } from './sdf.mjs';

/** Joints: name, parent, where it turns. `#` makes a left and a right one. */
export const bones = [
  ['root', null, [0, 1.02, 0]],
  ['pelvis', 'root', [0, 1.2, -0.3]],
  ['chest', 'root', [0, 1.15, 0.12]],
  ['neck1', 'chest', [0, 1.2, 0.56]],
  ['neck2', 'neck1', [0, 1.31, 0.88]],
  ['head', 'neck2', [0, 1.43, 1.12]],
  ['jaw', 'head', [0, 1.325, 1.2]],
  ['ear#', 'head', [0.1, 1.47, 1.13]],
  ['lid', 'head', [0, 1.412, 1.262]],
  ['tail1', 'pelvis', [0, 1.33, -0.83]],
  ['tail2', 'tail1', [0, 1.12, -0.93]],
  ['tail3', 'tail2', [0, 0.86, -0.945]],
  ['tail4', 'tail3', [0, 0.62, -0.94]],
  ['dewlap', 'neck1', [0, 1.0, 0.8]],
  ['fUp#', 'chest', [0.17, 1.06, 0.56]],
  ['fLo#', 'fUp#', [0.185, 0.78, 0.43]],
  ['fCa#', 'fLo#', [0.165, 0.43, 0.47]],
  ['fPa#', 'fCa#', [0.16, 0.155, 0.465]],
  ['hUp#', 'pelvis', [0.15, 1.1, -0.52]],
  ['hLo#', 'hUp#', [0.2, 0.77, -0.36]],
  ['hCa#', 'hLo#', [0.165, 0.51, -0.68]],
  ['hPa#', 'hCa#', [0.155, 0.155, -0.625]],
];
/** Where each hoof stands. */
export const feet = { f: [0.16, 0, 0.52], h: [0.155, 0, -0.565] };

// The head is drawn along its own axis: poll → muzzle.
const POLL = [0, 1.5, 1.14];
const HD = V.norm([0, -0.77, 0.64]);
const HU = V.norm([0, 0.64, 0.77]); // out of the forehead
/** A point of the head: s along it from the poll, u out of its front, x to the side. */
const H = (s, u, x = 0) => [x, POLL[1] + HD[1] * s + HU[1] * u, POLL[2] + HD[2] * s + HU[2] * u];
const hr = [Math.atan2(-HD[1], HD[2]), 0, 0]; // turns +z onto the head's axis
const EYE = H(0.155, 0.022, 0.112);

const F = [0, 0, 1];
export const shapes = [
  // Trunk: high withers, a level back, the barrel slung lower than the elbow, square pins.
  tube({
    name: 'trunk', k: 0.05, flow: 1, soft: 0.03, sq: 2.3,
    st: [
      { p: [0, 1.06, 0.79], r: [0.1, 0.16, 0.24] },
      { p: [0, 1.05, 0.66], r: [0.185, 0.3, 0.39] },
      { p: [0, 1.04, 0.45], r: [0.235, 0.355, 0.43] },
      { p: [0, 1.01, 0.18], r: [0.295, 0.345, 0.41] },
      { p: [0, 1.0, -0.12], r: [0.325, 0.345, 0.405] },
      { p: [0, 1.04, -0.38], r: [0.285, 0.31, 0.36] },
      { p: [0, 1.1, -0.6], r: [0.23, 0.26, 0.3] },
      { p: [0, 1.14, -0.8], r: [0.12, 0.17, 0.2] },
    ],
    bones: ['chest', 'chest', 'chest', 'root', 'root', 'pelvis', 'pelvis'], mix: 0.5,
  }),
  // Withers and crest of the neck: the hump the yoke lies in front of.
  ball({ at: [0, 1.31, 0.4], r: [0.1, 0.135, 0.34], bone: 'chest', k: 0.14, hair: [0, 0, -1] }),
  // Hook bones, loin, pin bones, the hollow of the flank and the one in front of the tail.
  ball({ at: [0.17, 1.265, -0.42], r: [0.09, 0.06, 0.11], bone: 'pelvis', k: 0.13, hair: [0, 0, -1] }),
  ball({ at: [0.08, 1.2, -0.79], r: [0.05, 0.06, 0.05], bone: 'pelvis', k: 0.1, hair: [0, -0.5, -1] }),
  ball({ at: [0.392, 1.19, -0.25], r: [0.09, 0.1, 0.15], cut: true, k: 0.13 }),
  ball({ at: [0.33, 0.9, 0.3], r: [0.05, 0.22, 0.05], cut: true, k: 0.09 }),
  // Shoulder blade, point of the shoulder, brisket.
  tube({ name: 'blade', k: 0.13, st: [{ p: [0.13, 1.3, 0.42], r: [0.07, 0.09, 0.1] }, { p: [0.19, 1.12, 0.5], r: [0.075, 0.12, 0.12] }, { p: [0.2, 0.97, 0.57], r: [0.075, 0.09, 0.11] }], bones: ['chest', 'fUp#'], up: F, flow: 1 }),
  ball({ at: [0.2, 0.93, 0.4], r: [0.08, 0.15, 0.13], rot: [0.4, 0, 0], bones: { 'fUp#': 0.7, chest: 0.3 }, k: 0.12, hair: [0, -1, -0.3] }),
  tube({ name: 'brisket', k: 0.09, st: [{ p: [0, 0.78, 0.72], r: [0.09, 0.09, 0.1] }, { p: [0, 0.685, 0.6], r: [0.11, 0.09, 0.08] }, { p: [0, 0.65, 0.42], r: [0.1, 0.06, 0.05] }], bones: ['chest'], flow: 1 }),
  // Neck: thick, carried a little above the back; its lower edge runs into the dewlap.
  tube({
    name: 'neck', k: 0.09, flow: -1, soft: 0.025,
    st: [
      { p: [0, 1.17, 0.5], r: [0.17, 0.27, 0.3] },
      { p: [0, 1.23, 0.72], r: [0.135, 0.215, 0.24] },
      { p: [0, 1.32, 0.94], r: [0.12, 0.175, 0.185] },
      { p: [0, 1.42, 1.12], r: [0.1, 0.12, 0.13] },
    ],
    bones: ['neck1', 'neck1', 'neck2'], mix: 0.5,
  }),
  tube({ name: 'dewlap', k: 0.05, flow: 1, soft: 0.02, sub: 6, st: [{ p: [0, 1.23, 1.08], r: [0.028, 0.05, 0.05] }, { p: [0, 1.08, 0.97], r: [0.028, 0.08, 0.085] }, { p: [0, 0.92, 0.85], r: [0.03, 0.1, 0.09] }, { p: [0, 0.76, 0.75], r: [0.035, 0.09, 0.075] }, { p: [0, 0.65, 0.62], r: [0.04, 0.06, 0.05] }], bones: ['neck2', 'dewlap', 'dewlap', 'chest'], up: [0, 0.3, 1] }),

  // Skull: broad flat brow, straight nose, wide wet muzzle.
  tube({
    name: 'skull', k: 0.035, flow: -1, up: HU, sq: 2.7,
    st: [
      { p: H(-0.01, -0.035), r: [0.08, 0.08, 0.085] },
      { p: H(0.07, -0.03), r: [0.112, 0.09, 0.095] },
      { p: H(0.16, -0.025), r: [0.113, 0.082, 0.1] },
      { p: H(0.27, -0.025), r: [0.088, 0.075, 0.075] },
      { p: H(0.37, -0.025), r: [0.078, 0.07, 0.062] },
      { p: H(0.46, -0.028), r: [0.09, 0.066, 0.056] },
      { p: H(0.52, -0.034), r: [0.07, 0.052, 0.042] },
    ],
    bones: ['head'],
  }),
  // The broad pad of the nose, brow ridge over the eye, cheek, the poll between the horns.
  ball({ at: H(0.497, -0.002), r: [0.08, 0.05, 0.04], rot: hr, bone: 'head', k: 0.03 }),
  ball({ at: H(0.128, 0.04, 0.09), r: [0.04, 0.024, 0.06], rot: hr, bone: 'head', k: 0.045, hair: V.mul(HD, -1) }),
  ball({ at: H(0.2, -0.06, 0.07), r: [0.04, 0.07, 0.11], rot: hr, bone: 'head', k: 0.05, hair: V.mul(HD, -1) }),
  ball({ at: H(-0.012, 0.03, 0), r: [0.095, 0.04, 0.05], rot: hr, bone: 'head', k: 0.05, hair: HD }),
  // Lower jaw: deep at the angle, thin at the chin.
  tube({
    name: 'jaw', k: 0.03, flow: -1, up: HU,
    st: [
      { p: H(0.09, -0.125), r: [0.072, 0.055, 0.06] },
      { p: H(0.2, -0.125), r: [0.075, 0.055, 0.052] },
      { p: H(0.32, -0.1), r: [0.062, 0.045, 0.044] },
      { p: H(0.42, -0.092), r: [0.062, 0.036, 0.038] },
      { p: H(0.488, -0.088), r: [0.055, 0.03, 0.03] },
    ],
    bones: ['jaw'],
  }),
  // Hollows: the eye, the nostril, the corner of the mouth, the cheek under the eye.
  ball({ at: V.add(EYE, [0.012, 0, 0]), r: [0.032, 0.021, 0.031], rot: hr, cut: true, k: 0.012 }),
  ball({ at: H(0.512, 0.006, 0.055), r: [0.015, 0.014, 0.024], rot: [hr[0] + 0.5, 0.55, 0], cut: true, k: 0.01 }),
  ball({ at: H(0.3, 0.005, 0.125), r: [0.03, 0.035, 0.08], rot: hr, cut: true, k: 0.06 }),
  tube({ name: 'mouth', cut: true, k: 0.01, up: HU, sub: 3, st: [{ p: H(0.38, -0.07, 0.09), r: [0.012, 0.006, 0.006] }, { p: H(0.46, -0.072, 0.096), r: [0.019, 0.009, 0.009] }, { p: H(0.52, -0.071, 0.074), r: [0.018, 0.008, 0.008] }, { p: H(0.558, -0.071, 0), r: [0.018, 0.008, 0.008] }] }),
  // Lids round the eye.
  ball({ at: V.add(EYE, V.add(V.mul(HU, 0.021), [-0.004, 0, 0])), r: [0.026, 0.008, 0.034], rot: hr, bone: 'head', k: 0.012, hair: V.mul(HD, -1) }),
  ball({ at: V.add(EYE, V.add(V.mul(HU, -0.022), [-0.008, 0, 0])), r: [0.026, 0.008, 0.032], rot: hr, bone: 'head', k: 0.012, hair: V.mul(HD, -1) }),
  // Ear: sideways and a little down, a leaf with a hollow face.
  tube({
    name: 'ear', k: 0.02, up: [0, -0.35, 1], flow: 1, sub: 6,
    st: [
      { p: H(0.045, -0.01, 0.075), r: [0.028, 0.022, 0.022] },
      { p: H(0.05, -0.022, 0.13), r: [0.042, 0.017, 0.018] },
      { p: H(0.062, -0.034, 0.195), r: [0.052, 0.015, 0.015] },
      { p: H(0.085, -0.045, 0.255), r: [0.036, 0.013, 0.013] },
      { p: H(0.1, -0.052, 0.29), r: [0.012, 0.01, 0.01] },
    ],
    bones: ['ear#'],
  }),
  tube({ name: 'earhollow', cut: true, k: 0.012, up: [0, -0.35, 1], sub: 4, st: [{ p: V.add(H(0.05, -0.02, 0.115), [0, 0, 0.018]), r: [0.016, 0.01, 0.01] }, { p: V.add(H(0.062, -0.034, 0.185), [0, 0, 0.016]), r: [0.034, 0.012, 0.012] }, { p: V.add(H(0.082, -0.044, 0.245), [0, 0, 0.014]), r: [0.018, 0.008, 0.008] }] }),

  // Foreleg: a strong forearm, a flat knee, a short cannon, the fetlock, the cloven hoof.
  tube({
    name: 'foreleg', k: 0.06, up: F, flow: 1,
    st: [
      { p: [0.19, 1.0, 0.52], r: [0.085, 0.13, 0.13] },
      { p: [0.19, 0.79, 0.43], r: [0.075, 0.09, 0.115] },
      { p: [0.18, 0.63, 0.45], r: [0.058, 0.066, 0.075] },
      { p: [0.165, 0.43, 0.468], r: [0.048, 0.05, 0.045] },
      { p: [0.162, 0.3, 0.463], r: [0.034, 0.032, 0.036] },
      { p: [0.16, 0.17, 0.462], r: [0.04, 0.038, 0.044] },
      { p: [0.16, 0.105, 0.485], r: [0.036, 0.034, 0.036] },
      { p: [0.16, 0.06, 0.508], r: [0.045, 0.05, 0.05] },
      { p: [0.16, 0.018, 0.525], r: [0.052, 0.066, 0.055] },
    ],
    bones: ['fUp#', 'fLo#', 'fLo#', 'fCa#', 'fCa#', 'fPa#', 'fPa#', 'fPa#'],
  }),
  // Hind leg: the round of the thigh, the stifle well forward, the gaskin, the hock standing out behind.
  tube({
    name: 'hindleg', k: 0.07, up: F, flow: 1,
    st: [
      { p: [0.14, 1.12, -0.55], r: [0.11, 0.17, 0.2] },
      { p: [0.17, 0.93, -0.5], r: [0.105, 0.17, 0.2] },
      { p: [0.18, 0.77, -0.47], r: [0.088, 0.14, 0.15] },
      { p: [0.172, 0.62, -0.575], r: [0.056, 0.078, 0.078] },
      { p: [0.165, 0.51, -0.665], r: [0.041, 0.05, 0.052] },
      { p: [0.16, 0.36, -0.655], r: [0.034, 0.036, 0.042] },
      { p: [0.155, 0.17, -0.628], r: [0.041, 0.04, 0.045] },
      { p: [0.155, 0.105, -0.602], r: [0.036, 0.034, 0.036] },
      { p: [0.155, 0.06, -0.578], r: [0.044, 0.05, 0.05] },
      { p: [0.155, 0.018, -0.56], r: [0.05, 0.065, 0.055] },
    ],
    bones: ['hUp#', 'hUp#', 'hLo#', 'hLo#', 'hCa#', 'hCa#', 'hPa#', 'hPa#', 'hPa#'],
  }),
  tube({ name: 'ham', k: 0.08, up: F, st: [{ p: [0.14, 1.0, -0.72], r: [0.085, 0.08, 0.075] }, { p: [0.16, 0.84, -0.69], r: [0.075, 0.08, 0.07] }, { p: [0.168, 0.69, -0.655], r: [0.042, 0.05, 0.045] }, { p: [0.166, 0.6, -0.68], r: [0.028, 0.03, 0.03] }], bones: ['hUp#', 'hLo#', 'hLo#'] }),
  // Point of the hock and its tendon; back of the thigh; stifle.
  tube({ name: 'tendon', k: 0.035, up: F, st: [{ p: [0.168, 0.68, -0.62], r: [0.024, 0.03, 0.03] }, { p: [0.165, 0.565, -0.71], r: [0.026, 0.026, 0.024] }, { p: [0.163, 0.48, -0.7], r: [0.024, 0.024, 0.02] }], bones: ['hLo#', 'hCa#'] }),
  ball({ at: [0.15, 0.98, -0.72], r: [0.095, 0.2, 0.1], rot: [-0.15, 0, 0], bones: { 'hUp#': 0.7, pelvis: 0.3 }, k: 0.07, hair: [0, -1, 0] }),
  ball({ at: [0.17, 0.78, -0.33], r: [0.07, 0.13, 0.12], bones: { 'hUp#': 0.6, 'hLo#': 0.4 }, k: 0.07, hair: [0, -1, 0] }),
  // Dew claws, the cleft.
  ball({ at: [0.18, 0.125, 0.42], r: [0.012, 0.02, 0.014], bone: 'fPa#', k: 0.012 }),
  ball({ at: [0.14, 0.125, 0.42], r: [0.012, 0.02, 0.014], bone: 'fPa#', k: 0.012 }),
  ball({ at: [0.175, 0.125, -0.67], r: [0.012, 0.02, 0.014], bone: 'hPa#', k: 0.012 }),
  ball({ at: [0.135, 0.125, -0.67], r: [0.012, 0.02, 0.014], bone: 'hPa#', k: 0.012 }),
  ball({ at: [0.16, 0.0, 0.595], r: [0.006, 0.075, 0.075], cut: true, k: 0.012 }),
  ball({ at: [0.155, 0.0, -0.488], r: [0.006, 0.075, 0.075], cut: true, k: 0.012 }),
  // Tail and its tuft.
  tube({
    name: 'tail', k: 0.04, up: F, flow: 1, sub: 4,
    st: [
      { p: [0, 1.285, -0.74], r: [0.05, 0.045, 0.045] },
      { p: [0, 1.255, -0.865], r: [0.034, 0.034, 0.034] },
      { p: [0, 1.12, -0.93], r: [0.022, 0.022, 0.022] },
      { p: [0, 0.86, -0.945], r: [0.016, 0.016, 0.016] },
      { p: [0, 0.64, -0.94], r: [0.017, 0.017, 0.017] },
      { p: [0, 0.54, -0.935], r: [0.045, 0.04, 0.04] },
      { p: [0, 0.42, -0.935], r: [0.042, 0.036, 0.036] },
      { p: [0, 0.31, -0.94], r: [0.01, 0.01, 0.01] },
    ],
    bones: ['tail1', 'tail1', 'tail2', 'tail3', 'tail4', 'tail4', 'tail4'],
  }),
  ball({ at: [0, 0.68, -0.2], r: [0.06, 0.05, 0.12], bone: 'root', k: 0.08, hair: [0, 0, -1] }), // sheath
];

/** Triangles are spent where the eye goes: the head, then the feet. */
export const weight = (p) => (p[2] > 1.0 && p[1] > 0.95 ? 3.2 : p[1] < 0.2 ? 1.6 : 1);

export const box = [[-0.42, -0.02, -1.02], [0.42, 1.62, 1.56]];

/** Paint of the coat at a point: how far to the dark points (0–1), to the pale parts, and what is bare. */
export function paint(p, n) {
  const [x, y, z] = p;
  const q = V.sub(p, POLL);
  const s = V.dot(q, HD), u = V.dot(q, HU);
  const onHead = z > 1.0 && s > -0.08;
  let dark = 0, light = 0, bare = 0, rough = 0.78, hair = 1, pal = -1, tuft = 0;
  if (onHead) {
    // Black pad of the nose inside a white ring; dark round the eyes and on the brow.
    const nose = smooth(0.485, 0.5, s + Math.max(0, u - 0.01) * 0.7 - Math.max(0, Math.abs(x) - 0.045) * 0.9) * smooth(-0.066, -0.05, u);
    light = Math.max(light, smooth(0.36, 0.44, s) * 0.9);
    dark = Math.max(dark, (1 - smooth(0.02, 0.06, V.len(V.sub([Math.abs(x), y, z], EYE)))) * 0.95, smooth(0.36, 0.2, s) * smooth(-0.02, 0.05, u) * 0.4, smooth(0.14, 0.22, Math.abs(x)) * 0.3);
    dark = Math.max(dark, (1 - smooth(0.004, 0.013, Math.abs(u + 0.071))) * smooth(0.37, 0.42, s));
    if (nose > 0.5) ((pal = 3), (bare = 1), (rough = 0.3), (hair = 0));
  }
  // Smoky neck, shoulder and dewlap; the lower legs and the tuft of the tail dark; a pale line under the belly.
  dark = Math.max(dark, smooth(0.45, 0.85, z) * smooth(1.4, 0.9, y) * smooth(1.15, 0.95, z) * 0.5);
  dark = Math.max(dark, smooth(0.48, 0.26, y) * (y < 0.6 && Math.abs(x) > 0.05 ? 0.65 : 0));
  dark = Math.max(dark, smooth(0.5, 0.42, y) * smooth(0.36, 0.44, y) * (Math.abs(x) > 0.08 ? 0.5 : 0));
  if (z < -0.86 && y < 0.62 && Math.abs(x) < 0.07) ((dark = 1), (tuft = 1), (rough = 0.65));
  light = Math.max(light, smooth(-0.3, -0.8, n[1]) * smooth(0.55, 0.62, y) * smooth(0.9, 0.7, y) * 0.8);
  if (y < 0.075 && Math.abs(x) > 0.05) ((pal = 1), (hair = 0), (rough = 0.5));
  return { dark: clamp(dark), light: clamp(light), pal, rough, hair, tuft, bare };
}

/** Parts that are not skin: horns, eyes, lids. */
export function extras(kit) {
  // The lyre horn of the Italian greys: out, then up and forward, the tips black.
  const h = (s, u, x) => H(s, u, x);
  kit.tube({ name: 'horn', bone: 'head', pal: 0, rough: 0.42, darkFrom: 0.62, both: true,
    st: [
      { p: h(0.0, 0.0, 0.055), r: 0.036 }, { p: h(-0.01, 0.005, 0.11), r: 0.034 }, { p: h(-0.02, 0.02, 0.19), r: 0.031 },
      { p: h(-0.06, 0.05, 0.27), r: 0.026 }, { p: h(-0.13, 0.08, 0.315), r: 0.019 }, { p: h(-0.2, 0.1, 0.325), r: 0.011 }, { p: h(-0.255, 0.105, 0.315), r: 0.003 },
    ] });
  kit.eye({ at: V.add(EYE, [-0.006, 0, 0]), r: 0.0265, axis: HD, up: HU, out: V.norm(V.add([1, 0, 0], V.mul(HD, 0.2))) });
}
export const eye = EYE;
export const hair = { axes: { body: [0, 0, 1], leg: [0, 1, 0], neck: V.norm([0, 0.42, 0.9]), head: HD } };
export const socket = { mouth: H(0.51, -0.065) };
export const headAxis = { HD, HU, POLL, H };
