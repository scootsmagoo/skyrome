/** How each kind moves (pose.ts): footfalls, joints, habits. Speeds and lengths in metres for the size in tools/animals. */
import type { AnimalKind } from './asset';
import type { Traits } from './pose';

/** Four-beat walk: near hind, near fore, off hind, off fore. */
const WALK: [number, number, number, number] = [0, 0.25, 0.5, 0.75];
/** Two-beat trot: the diagonals together. */
const TROT: [number, number, number, number] = [0, 0.5, 0.5, 0];

export const TRAITS: Record<AnimalKind, Traits> = {
  // Heavy and slow, the head low and swinging, always chewing.
  ox: {
    gaits: [
      { from: 0, at: WALK, duty: 0.66, stride: [0.62, 0.46], lift: 0.085 },
      { from: 2.4, at: TROT, duty: 0.48, stride: [0.9, 0.42], lift: 0.12 },
    ],
    fore: [0.5, 1.55], hind: [1, 1.05], glide: 0.36,
    carry: [0.05, 0.02, 0.02], feed: [0.16, 1.2], tail: 0.34, swish: 7, cud: true, nod: 0.045, slack: true, toe: 0.055,
  },
  mule: {
    gaits: [
      { from: 0, at: WALK, duty: 0.63, stride: [0.7, 0.48], lift: 0.095 },
      { from: 2.2, at: TROT, duty: 0.46, stride: [1.0, 0.45], lift: 0.13 },
    ],
    fore: [0.5, 1.6], hind: [1, 1.05], glide: 0.36,
    carry: [0.12, 0.06, -0.06], feed: [0.12, 1.15], tail: 0.3, swish: 9, cud: false, nod: 0.05, slack: true, toe: 0.045,
  },
  dog: {
    gaits: [
      { from: 0, at: WALK, duty: 0.6, stride: [0.3, 0.32], lift: 0.05 },
      { from: 1.5, at: TROT, duty: 0.42, stride: [0.42, 0.3], lift: 0.07 },
      { from: 4.2, at: [0, 0.52, 0.12, 0.64], duty: 0.27, stride: [0.8, 0.2], lift: 0.1, spine: 0.24 },
    ],
    fore: [0.6, 1.3], hind: [1, 1.05], glide: 0.3,
    carry: [0, 0, 0], feed: [0.03, 0.42], tail: 0.2, swish: 5, cud: false, nod: 0.03, slack: false, toe: 0.03, wag: 0.3,
  },
};
