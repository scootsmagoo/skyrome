/** What is baked for each sex, in the order it is worn (`over`: the garments it is settled on top of; `aside`: only for that). */
import { top, skirt, paenula, stola, palla, cloak, toga, togaWrap } from './patterns.mjs';

const FOLDS = { gather: 1.75, flare: 1.05 };
const man = (hem) => (b) => skirt(b, { top: b.L.belt + 0.015 * b.s, hem: b.L[hem], ...FOLDS });
/** A woman's belt sits high, under the bust. */
const high = (b) => b.L.chest - 0.045 * b.s;

export const WARDROBE = {
  male: {
    top: { tris: [2200, 1000, 300], make: (b) => top(b, { width: 0.84, slit: 0.27, beltY: b.L.belt }) },
    tunic_short: { tris: [1500, 700, 220], make: man('hemShort') },
    tunic_knee: { tris: [1800, 850, 260], make: man('hemKnee') },
    tunic_long: { tris: [2200, 1000, 300], make: man('hemLong') },
    paenula: { tris: [2800, 1300, 360], over: ['tunic_knee', 'top'], make: paenula },
    sagum: { tris: [2200, 1000, 300], over: ['tunic_knee', 'top'], make: (b, l) => cloak(b, l, { length: 0.98, k: { bend: 0.04, bend2: 0.025, shear: 0.15 } }) },
    lacerna: { tris: [2400, 1100, 320], over: ['tunic_knee', 'top'], make: (b, l) => cloak(b, l, { length: 1.16, seed: 29, k: { bend: 0.025, bend2: 0.012, shear: 0.13 } }) },
    palla: { tris: [2600, 1200, 340], over: ['tunic_knee', 'top'], make: palla },
    toga_wrap: { aside: true, make: togaWrap },
    toga: { tris: [3400, 1600, 440], over: ['toga_wrap', 'top'], with: 'toga_wrap', make: (b, l) => toga(b, l) },
    toga_velata: { tris: [3600, 1700, 460], over: ['toga_wrap', 'top'], with: 'toga_wrap', make: (b, l) => toga(b, l, { velata: true }) },
  },
  female: {
    top: { tris: [2200, 1000, 300], make: (b) => top(b, { width: 0.78, slit: 0.28, beltY: high(b), spare: 0.03 }) },
    tunic_long: { tris: [2300, 1050, 320], make: (b) => skirt(b, { top: high(b) + 0.015 * b.s, hem: b.L.hemLong, ...FOLDS }) },
    // The tunic under a stola, drawn in where the stola's bodice lies on it.
    slip: { tris: [1900, 900, 280], gap: 0.008, make: (b) => top(b, { width: 0.73, slit: 0.27, beltY: high(b), spare: 0, snug: b.L.armpit + 0.03 * b.s }) },
    stola: { tris: [2800, 1300, 380], over: ['slip'], overParts: [3], make: stola },
    palla: { tris: [2600, 1200, 340], over: ['stola', 'slip'], make: palla },
  },
};
