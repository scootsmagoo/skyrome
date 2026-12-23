/**
 * Baked garments on a person: which baked garments an outfit wears (`bakedPlan`), the rules each follows
 * (bones its cloth may follow, the skirt rule below the hips, the skin it hides), and the fit to the person's
 * morphed body with colours, borders, clavi and the leg data the cloth material uses to keep legs inside skirts.
 *
 * Output per garment: plain typed arrays in the shell geometry's layout (shells.ts merges them with the
 * procedural pieces that remain: belts, armour skirts, aprons):
 *   position, normal, color, surf (u8: roughness, occlusion, pattern 12 wool / 13 linen, rim flag),
 *   skinIndex (u8), skinWeight, index, and
 *   cloth  (vec4: distance to the bordered edge (m), the height of the elbow where an arm pushes, of the knee where a leg does, pattern u, pattern v)
 *   trim   (vec4: border colour (linear), band width (m); 0 = no band)
 *   clavus (vec4: signed distance along the cloth from the middle of front or back (m), the stripes' distance from it, half width, 2 = draw)
 *   legs   (vec4: limb axis |x| and z, distance to keep, 1 thigh / 2 shin / 3 left arm / 5 right arm / 0 none; + 0.25 on an
 *           outer layer, which a limb lifts over a wider stretch than the cloth under it)
 */
import type { Sex } from '../../../appearance';
import { B, PARENT_INDEX, type BoneName, type Rig } from '../../rig';
import { levels, type Levels } from '../../build/body';
import { resolveOutfit, type Outfit } from '../../build/outfit';
import { srgb } from '../../build/common';
import type { Surf } from '../../SkinBuilder';
import { refRig } from '../refs';
import type { BodyArrays } from '../morph';
import type { RealContext } from '../types';
import { fitGarment, topFour, type WeightPolicy } from './bind';
import { boundGarment, coveredVertices, tuckUnder, hasBaked, registerGarmentRules, type BakedId, type BakedMesh, type GarmentRules } from './baked';

/** Pattern ids of the baked cloth in the avatar material's surf contract (see clothMaterial.ts). */
export const PATTERN_BAKED_WOOL = 12;
export const PATTERN_BAKED_LINEN = 13;

/** A piece of clothing in the shell geometry's layout. */
export interface ShellPiece {
  count: number;
  position: Float32Array;
  normal: Float32Array;
  color: Float32Array;
  surf: Uint8Array;
  skinIndex: Uint8Array;
  skinWeight: Float32Array;
  cloth: Float32Array;
  trim: Float32Array;
  clavus: Float32Array;
  legs: Float32Array;
  index: Uint32Array;
}

export interface FittedGarment extends ShellPiece {
  id: BakedId;
}

/** Which garments of an outfit come from the baked library (the rest stay procedural). */
export interface BakedPlan {
  ids: BakedId[];
  toga: boolean;
  stola: boolean;
  tunic: boolean;
  /** The tunic above the belt (shoulders, sleeves, kolpos): worn with a tunic's skirt, under a toga or a stola. */
  top: boolean;
  palla: boolean;
  cloak: boolean;
}

interface Spec {
  fabric: 'wool' | 'linen';
  rough: number;
  /** Bones the cloth may follow. */
  bones: BoneName[];
  /** Weight smoothing passes over the garment. */
  passes: number;
  /** Skirt rule: from `top` down the weights blend to hips + thighs (+ shins) by the side of the body. */
  skirt?: (L: Levels, sex: Sex) => { top: number; hem: number; legK: number; shinK: number; parts?: number[]; below?: number; strength: number };
  /** Bones whose skin may be hidden under the cloth, and how far above the hem hiding stops. */
  hide: BoneName[];
  hideMax: number;
  hideAboveHem?: (L: Levels, sex: Sex) => number;
  /** The arm is hidden no further than this below the shoulder joint (m at s = 1). */
  hideArmAbove?: number;
  /** Legs push the cloth (vertices below the crotch). */
  legs: boolean;
  /** Arms push the cloth beside them too (the left arm under a toga's mantle, both under a cloak or palla). */
  arms?: 'left' | 'both';
  /**
   * Clearance (m at s = 1) the legs keep from this cloth, by part: outer layers (a toga's mantle over its
   * wrap, a cloak over a tunic) keep more, so a leg pushing both never presses them into one surface.
   */
  clear?: (part: number) => number;
  /** Border band width (m at s = 1). */
  band: number;
  hangsOn?: GarmentRules['hangsOn'];
}

const LEG_BONES: BoneName[] = ['thighL', 'thighR', 'shinL', 'shinR'];
const ARMS = [B.upperArmL, B.forearmL, B.upperArmR, B.forearmR];
const LEGS = LEG_BONES.map((b) => B[b]);
const TORSO: BoneName[] = ['hips', 'spine', 'chest'];

function tunicTop(L: Levels, sex: Sex) {
  return sex === 'female' ? L.chest - 0.045 * L.s : L.belt;
}

const skirtSpec = (hem: 'short' | 'knee' | 'long'): Spec => ({
  fabric: 'wool',
  rough: 0.93,
  bones: [...TORSO, ...LEG_BONES],
  passes: 4,
  skirt: (L, sex) => ({
    top: tunicTop(L, sex),
    hem: hem === 'short' ? L.hemShort : hem === 'knee' ? L.hemKnee : L.hemLong,
    legK: hem === 'long' ? 0.62 : 0.6,
    shinK: hem === 'long' ? 0.4 : 0,
    strength: 1,
  }),
  // Under a long skirt the knees and shins are hidden too (down to a hand above the hem): the leg push keeps
  // them under the cloth, and where it cannot (a knee driven through the cloth in a sprint) a dent shows, not skin.
  hide: hem === 'long' ? ['hips', 'spine', 'chest', 'thighL', 'thighR', 'shinL', 'shinR'] : ['hips', 'spine', 'thighL', 'thighR'],
  hideMax: hem === 'long' ? 0.25 : 0.2,
  hideAboveHem: (L) => (hem === 'short' ? 0.1 : 0.16) * L.s,
  legs: true,
  band: 0.025,
});

/** The tunic from the shoulders to the belt; `slip` is the same drawn in to lie under a stola's bodice. */
const TOP: Spec = {
  fabric: 'wool',
  rough: 0.93,
  bones: [...TORSO, 'neck', 'shoulderL', 'shoulderR', 'upperArmL', 'upperArmR', 'forearmL', 'forearmR'],
  passes: 4,
  hide: ['hips', 'spine', 'chest', 'shoulderL', 'shoulderR', 'upperArmL', 'upperArmR'],
  hideMax: 0.12,
  legs: false,
  band: 0.02,
  // Part 4 is the sleeves, 3 the body of the tunic.
  hangsOn: (part) => (part === 4 ? 'arm' : 'trunk'),
};

const SPECS: Record<BakedId, Spec> = {
  top: TOP,
  slip: TOP,
  tunic_short: skirtSpec('short'),
  tunic_knee: skirtSpec('knee'),
  tunic_long: skirtSpec('long'),
  stola: {
    fabric: 'linen',
    rough: 0.86,
    bones: [...TORSO, 'neck', 'shoulderL', 'shoulderR', ...LEG_BONES],
    passes: 4,
    skirt: (L) => ({ top: L.chest - 0.045 * L.s, hem: L.hemLong, legK: 0.62, shinK: 0.4, strength: 1 }),
    hide: ['hips', 'spine', 'chest', 'thighL', 'thighR', 'shinL', 'shinR'],
    hideMax: 0.25,
    hideAboveHem: (L) => 0.16 * L.s,
    legs: true,
    band: 0.03,
  },
  toga: {
    fabric: 'wool',
    rough: 0.95,
    bones: [...TORSO, 'neck', 'shoulderL', 'upperArmL', ...LEG_BONES],
    passes: 6,
    // Part 0 is the lower wrap (a skirt from the waist); every other part hangs free below the crotch.
    skirt: (L) => ({ top: L.waist, hem: L.hemLong, legK: 0.58, shinK: 0.35, parts: [0], below: L.crotch, strength: 1 }),
    hide: ['hips', 'spine', 'chest', 'shoulderL', 'upperArmL', 'thighL', 'thighR', 'shinL', 'shinR'],
    hideMax: 0.12,
    hideAboveHem: (L) => 0.16 * L.s,
    legs: true,
    arms: 'left',
    clear: (part) => (part === 0 ? 0.012 : 0.032),
    band: 0.06,
  },
  toga_velata: {
    fabric: 'wool',
    rough: 0.95,
    // The drape from the head also covers the right shoulder and upper arm.
    bones: [...TORSO, 'neck', 'head', 'shoulderL', 'upperArmL', 'shoulderR', 'upperArmR', ...LEG_BONES],
    passes: 6,
    skirt: (L) => ({ top: L.waist, hem: L.hemLong, legK: 0.58, shinK: 0.35, parts: [0], below: L.crotch, strength: 1 }),
    hide: ['hips', 'spine', 'chest', 'shoulderL', 'upperArmL', 'thighL', 'thighR', 'shinL', 'shinR'],
    hideMax: 0.12,
    hideAboveHem: (L) => 0.16 * L.s,
    legs: true,
    arms: 'left',
    clear: (part) => (part === 0 ? 0.012 : 0.032),
    band: 0.06,
  },
  palla: {
    fabric: 'wool',
    rough: 0.94,
    bones: [...TORSO, 'neck', 'shoulderL', 'shoulderR', 'upperArmL', 'upperArmR', 'forearmL', ...LEG_BONES],
    passes: 6,
    // Below the hips an outer layer moves exactly like the skirt it hangs over (the stola's rule for a woman, the
    // tunic's for a man): with weaker leg weights the skirt underneath strode through it.
    skirt: (L, sex) => (sex === 'female' ? { top: L.chest - 0.045 * L.s, hem: L.hemLong, legK: 0.62, shinK: 0.4, below: L.crotch, strength: 1 } : { top: L.belt, hem: L.hemKnee, legK: 0.6, shinK: 0, below: L.crotch, strength: 1 }),
    hide: ['spine', 'chest'],
    hideMax: 0.1,
    legs: true,
    arms: 'both',
    clear: () => 0.035,
    band: 0.03,
  },
  paenula: {
    fabric: 'wool',
    rough: 0.95,
    bones: [...TORSO, 'neck', 'shoulderL', 'shoulderR', 'upperArmL', 'upperArmR', ...LEG_BONES],
    passes: 8,
    skirt: (L) => ({ top: L.belt, hem: L.hemKnee, legK: 0.6, shinK: 0, below: L.crotch, strength: 1 }),
    // The shoulders too: raised arms draw the painted tunic there through the cloak.
    hide: ['spine', 'chest', 'shoulderL', 'shoulderR', 'upperArmL', 'upperArmR'],
    hideArmAbove: 0.12,
    hideMax: 0.12,
    legs: true,
    arms: 'both',
    clear: () => 0.035,
    band: 0,
  },
  sagum: {
    fabric: 'wool',
    rough: 0.95,
    bones: [...TORSO, 'neck', 'shoulderL', 'shoulderR', 'upperArmL', 'upperArmR', ...LEG_BONES],
    passes: 8,
    skirt: (L) => ({ top: L.belt, hem: L.hemKnee, legK: 0.6, shinK: 0, below: L.crotch, strength: 1 }),
    hide: [],
    hideMax: 0.1,
    legs: true,
    arms: 'both',
    clear: () => 0.035,
    band: 0,
  },
  lacerna: {
    fabric: 'wool',
    rough: 0.92,
    bones: [...TORSO, 'neck', 'shoulderL', 'shoulderR', 'upperArmL', 'upperArmR', ...LEG_BONES],
    passes: 8,
    skirt: (L) => ({ top: L.belt, hem: L.hemKnee, legK: 0.6, shinK: 0, below: L.crotch, strength: 1 }),
    hide: [],
    hideMax: 0.1,
    legs: true,
    arms: 'both',
    clear: () => 0.035,
    band: 0,
  },
};

/** Smoothstep; e0 may be the larger (then it falls). */
function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * The skirt rule (as the procedural skirts, skirt.ts): hips at the top, the thighs ramping in down the skirt,
 * blended across the front and back centre by the side of the body; long skirts also follow the shins near
 * the hem. Writes 25 weights into `w`.
 */
export function skirtRule(x: number, y: number, top: number, hem: number, halfWidth: number, legK: number, shinK: number, w: Float32Array) {
  w.fill(0);
  const t = Math.min(1, Math.max(0, (top - y) / Math.max(1e-3, top - hem)));
  const long = shinK > 0;
  const wt = smooth(0.05, long ? 0.4 : 0.65, t) * legK;
  const wl = smooth(-0.75, 0.75, x / Math.max(halfWidth, 1e-3));
  const ws = shinK * smooth(0.35, 0.95, t);
  const hipsW = 1 - wt;
  const sp = t < 0.2 ? 0.3 * (1 - smooth(0, 0.2, t)) : 0;
  w[B.spine] = hipsW * sp;
  w[B.hips] = hipsW * (1 - sp);
  w[B.thighL] = wt * wl * (1 - ws);
  w[B.thighR] = wt * (1 - wl) * (1 - ws);
  w[B.shinL] = wt * wl * ws;
  w[B.shinR] = wt * (1 - wl) * ws;
}

const ruleCache = new Map<string, GarmentRules>();

export function rulesFor(id: BakedId, sex: Sex): GarmentRules {
  const k = `${sex}:${id}`;
  let r = ruleCache.get(k);
  if (r) return r;
  const spec = SPECS[id];
  const L = levels(refRig(sex));
  const allowed = new Set(spec.bones.map((b) => B[b]));
  const hideBones = spec.hide.map((b) => B[b]);
  const rule = new Float32Array(25);
  const half = 0.17 * L.s;
  const jy = (b: number) => refRig(sex).joints[b * 3 + 1];
  const [elbow, hipY, spineY, chestY] = [jy(B.forearmL), jy(B.hips), jy(B.spine), jy(B.chest)];
  const shoulderY = jy(B.upperArmL);
  r = {
    hangsOn: spec.hangsOn,
    weights: (_body: BodyArrays, mesh: BakedMesh): WeightPolicy => ({
      allowed: (b) => allowed.has(b),
      parent: PARENT_INDEX,
      passes: spec.passes,
      adjust: (i, x, y, _z, w) => {
        if (spec.arms) {
          // Only the cloth on top of the shoulder goes with the arm. Down its length the cloth hangs from there: the
          // trunk carries it and the arm, when it moves, pushes it (the shell material). Left on the arm's bones it
          // swung like a board, and the cloth before the ribs was drawn into them by an arm swinging back.
          const free = 1 - smooth(elbow + 0.02 * L.s, shoulderY, y) * smooth(0.1 * L.s, 0.2 * L.s, Math.abs(x));
          const up = smooth(spineY, chestY, y);
          const low = smooth(hipY, spineY, y);
          for (const b of ARMS) {
            const d = w[b] * free;
            w[b] -= d;
            w[B.chest] += d * up;
            w[B.spine] += d * (1 - up) * low;
            w[B.hips] += d * (1 - up) * (1 - low);
          }
        }
        if (id === 'toga_velata') {
          // Cloth on the head goes with the head. Smoothing mixes in the chest and the hips up to the crown, the more the
          // coarser the mesh: the head turned and nodded inside its cloth and came out through it.
          const chin = refRig(sex).height - refRig(sex).headH;
          const k = smooth(chin - 0.04 * L.s, chin + 0.1 * L.s, y);
          for (let b = 0; b < 25; b++) w[b] *= 1 - k;
          w[B.head] += k;
        }
        const sk = spec.skirt?.(L, sex);
        if (!sk) return;
        // Cloth in front of the hip joints is the trunk's: only the skirt rule below gives it to the legs.
        for (const b of LEGS) {
          w[B.hips] += w[b];
          w[b] = 0;
        }
        const own = !sk.parts || sk.parts.includes(mesh.part[i]);
        // A skirt part follows the rule from its top down; any other part only where it hangs below `below`.
        const k = own ? smooth(sk.top + 0.02 * L.s, sk.top - 0.08 * L.s, y) : sk.below !== undefined ? smooth(sk.below + 0.04 * L.s, sk.below - 0.14 * L.s, y) * sk.strength : 0;
        if (k <= 0) return;
        skirtRule(x, y, sk.top, sk.hem, half, sk.legK, sk.shinK, rule);
        for (let b = 0; b < 25; b++) w[b] = w[b] * (1 - k) + rule[b] * k;
      },
    }),
    cover: (body: BodyArrays, mesh: BakedMesh) => {
      // The arm inside a wide sleeve is seen from below: it stays for a hand's breadth above the sleeve's hem.
      let sleeve = Infinity;
      if (spec.hangsOn) for (let v = 0; v < mesh.part.length; v++) if (spec.hangsOn(mesh.part[v]) === 'arm') sleeve = Math.min(sleeve, mesh.position[v * 3 + 1]);
      const armLow = spec.hideArmAbove === undefined ? -Infinity : jy(B.upperArmL) - spec.hideArmAbove * L.s;
      const low = spec.hideAboveHem ? (spec.skirt?.(L, sex).hem ?? 0) + spec.hideAboveHem(L, sex) : -Infinity;
      // The skin just inside a neckline is seen from above, between neck and cloth: it stays.
      const collar: number[] = [];
      for (let v = 0; v < mesh.rim.length; v++) if (mesh.rim[v] && mesh.position[v * 3 + 1] > jy(B.neck) - 0.14 * L.s && Math.abs(mesh.position[v * 3]) < 0.17 * L.s) collar.push(v * 3);
      const near = (v: number) => {
        const [x, y, z] = [body.position[v * 3], body.position[v * 3 + 1], body.position[v * 3 + 2]];
        return y > jy(B.neck) - 0.2 * L.s && collar.some((c) => (mesh.position[c] - x) ** 2 + (mesh.position[c + 1] - y) ** 2 + (mesh.position[c + 2] - z) ** 2 < (0.04 * L.s) ** 2);
      };
      return {
        maxDist: spec.hideMax,
        eligible: (v: number) => {
          if (!hideBones.length || near(v)) return false;
          if (body.position[v * 3 + 1] < low) return false;
          if (body.position[v * 3 + 1] < armLow) for (let q = 0; q < 4; q++) if (body.skinWeight[v * 4 + q] > 0 && ARMS.includes(body.skinIndex[v * 4 + q])) return false;
          let t = 0;
          for (let q = 0; q < 4; q++) if (hideBones.includes(body.skinIndex[v * 4 + q])) t += body.skinWeight[v * 4 + q];
          if (sleeve < Infinity && body.position[v * 3 + 1] < sleeve + 0.09 * L.s) for (let q = 0; q < 4; q++) if (body.skinWeight[v * 4 + q] > 0.3 && ARMS.includes(body.skinIndex[v * 4 + q])) return false;
          return t > 0.97;
        },
      };
    },
  };
  ruleCache.set(k, r);
  return r;
}

registerGarmentRules((sex, id) => rulesFor(id, sex));

/** The baked garments an appearance wears (those available for its sex and LOD), and what they replace. */
export function bakedPlan(rc: RealContext, outfit: Outfit = resolveOutfit(rc.app)): BakedPlan {
  const plan: BakedPlan = { ids: [], toga: false, stola: false, tunic: false, top: false, palla: false, cloak: false };
  const has = (id: BakedId) => hasBaked(rc.sex, id, rc.lod);
  const top: BakedId = outfit.stola && !outfit.toga ? 'slip' : 'top';
  // Under a paenula, which covers it all, the tunic's upper part stays paint (two sheets a finger apart would show
  // through each other in every stride).
  if (outfit.tunic && !outfit.armor.body && has(top) && !(outfit.cloak?.kind === 'paenula' && has('paenula'))) {
    plan.ids.push(top);
    plan.top = true;
  }
  if (outfit.toga) {
    const velata = rc.app.hair.style === 'veiled' && has('toga_velata');
    if (velata || has('toga')) {
      plan.ids.push(velata ? 'toga_velata' : 'toga');
      plan.toga = true;
    }
  } else if (outfit.stola) {
    if (has('stola')) {
      plan.ids.push('stola');
      plan.stola = true;
    }
  } else if (outfit.tunic) {
    const id = `tunic_${outfit.tunic.hem}` as BakedId;
    // A leather cuirass hangs strips of its own over the tunic: the procedural skirt goes with them.
    if (has(id) && outfit.armor.body?.kind !== 'leather') {
      plan.ids.push(id);
      plan.tunic = true;
    }
  }
  if (outfit.palla && !outfit.toga && has('palla')) {
    plan.ids.push('palla');
    plan.palla = true;
  }
  if (outfit.cloak && has(outfit.cloak.kind)) {
    plan.ids.push(outfit.cloak.kind);
    plan.cloak = true;
  }
  return plan;
}

const axisTmp = new Float32Array(2);

/** Leg radius per height (2 cm slabs), measured on the morphed body (cached per body). */
const legCache = new WeakMap<Float32Array, ReturnType<typeof measureLegs>>();
function legRadii(body: BodyArrays, rig: Rig) {
  let r = legCache.get(body.position);
  if (!r) {
    r = measureLegs(body, rig);
    legCache.set(body.position, r);
  }
  return r;
}

function measureLegs(body: BodyArrays, rig: Rig) {
  const J = rig.joints;
  const top = J[B.thighL * 3 + 1];
  const dy = 0.02;
  const n = Math.ceil(top / dy) + 2;
  const r = new Float32Array(n);
  const count = body.position.length / 3;
  for (let v = 0; v < count; v++) {
    let w = 0;
    for (let q = 0; q < 4; q++) {
      const b = body.skinIndex[v * 4 + q];
      if (b === B.thighL || b === B.shinL || b === B.thighR || b === B.shinR || b === B.footL || b === B.footR) w += body.skinWeight[v * 4 + q];
    }
    if (w < 0.5) continue;
    const x = body.position[v * 3];
    const y = body.position[v * 3 + 1];
    const z = body.position[v * 3 + 2];
    legAxis(rig, y, axisTmp);
    const d = Math.hypot(Math.abs(x) - axisTmp[0], z - axisTmp[1]);
    const i = Math.min(n - 1, Math.max(0, Math.round(y / dy)));
    if (d > r[i]) r[i] = d;
  }
  // Fill gaps and take the max of each slab and its neighbours (cloth must clear the widest point near it).
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(r[Math.max(0, i - 1)], r[i], r[Math.min(n - 1, i + 1)]);
  return { dy, r: out };
}

/** Arm radius per height (2 cm slabs) from the wrist up to the shoulder, measured on the morphed body (cached per body). */
const armCache = new WeakMap<Float32Array, ReturnType<typeof measureArms>>();
function armRadii(body: BodyArrays, rig: Rig) {
  let r = armCache.get(body.position);
  if (!r) {
    r = measureArms(body, rig);
    armCache.set(body.position, r);
  }
  return r;
}

function measureArms(body: BodyArrays, rig: Rig) {
  const J = rig.joints;
  const top = J[B.upperArmL * 3 + 1] + 0.06;
  const dy = 0.02;
  const n = Math.ceil(top / dy) + 2;
  const r = new Float32Array(n);
  const count = body.position.length / 3;
  for (let v = 0; v < count; v++) {
    let w = 0;
    for (let q = 0; q < 4; q++) {
      const b = body.skinIndex[v * 4 + q];
      if (b === B.upperArmL || b === B.forearmL || b === B.upperArmR || b === B.forearmR) w += body.skinWeight[v * 4 + q];
    }
    if (w < 0.5) continue;
    const x = body.position[v * 3];
    const y = body.position[v * 3 + 1];
    const z = body.position[v * 3 + 2];
    armAxis(rig, y, axisTmp);
    const d = Math.hypot(Math.abs(x) - axisTmp[0], z - axisTmp[1]);
    const i = Math.min(n - 1, Math.max(0, Math.round(y / dy)));
    if (d > r[i]) r[i] = d;
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(r[Math.max(0, i - 1)], r[i], r[Math.min(n - 1, i + 1)]);
  return { dy, r: out };
}

/** The arm axis (|x|, z) at height y in the bind pose (the arms hang straight: shoulder to elbow to wrist). */
function armAxis(rig: Rig, y: number, out: Float32Array) {
  const J = rig.joints;
  const elbowY = J[B.forearmL * 3 + 1];
  const a = y > elbowY ? B.forearmL : B.handL;
  const b = y > elbowY ? B.upperArmL : B.forearmL;
  const ya = J[a * 3 + 1];
  const t = Math.min(1, Math.max(0, (y - ya) / Math.max(1e-3, J[b * 3 + 1] - ya)));
  out[0] = Math.abs(J[a * 3]) + (Math.abs(J[b * 3]) - Math.abs(J[a * 3])) * t;
  out[1] = J[a * 3 + 2] + (J[b * 3 + 2] - J[a * 3 + 2]) * t;
}

/** The leg axis (|x|, z) at height y (hip joint to knee to ankle, averaged over both legs), written into out. */
function legAxis(rig: Rig, y: number, out: Float32Array) {
  const J = rig.joints;
  const kneeY = J[B.shinL * 3 + 1];
  const a = y > kneeY ? B.shinL : B.footL;
  const b = y > kneeY ? B.thighL : B.shinL;
  const ya = J[a * 3 + 1];
  const t = Math.min(1, Math.max(0, (y - ya) / Math.max(1e-3, J[b * 3 + 1] - ya)));
  out[0] = Math.abs(J[a * 3]) + (Math.abs(J[b * 3]) - Math.abs(J[a * 3])) * t;
  out[1] = J[a * 3 + 2] + (J[b * 3 + 2] - J[a * 3 + 2]) * t;
}

const tmpColor = { r: 0, g: 0, b: 0 };

/** Fit the plan's garments to the person (ctx.body is already morphed to their rig). */
export function fitBaked(rc: RealContext, plan: BakedPlan, outfit: Outfit = resolveOutfit(rc.app)): { garments: FittedGarment[]; hide: Uint8Array } {
  const n = rc.body.position.length / 3;
  const hide = new Uint8Array(n);
  const garments: FittedGarment[] = [];
  const L = levels(rc.rig);
  const s = rc.rig.s;
  let legs: ReturnType<typeof legRadii> | null = null;
  let arms: ReturnType<typeof armRadii> | null = null;
  for (const id of plan.ids) {
    const bg = boundGarment(rc.sex, id, rc.lod, rulesFor(id, rc.sex));
    if (!bg) continue;
    const spec = SPECS[id];
    const m = bg.mesh;
    const count = m.position.length / 3;
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    // A cloak worn over body armour stands off it: the armour's plates sit a few centimetres out from the skin.
    let extra: Float32Array | undefined;
    if (outfit.armor.body && (id === 'sagum' || id === 'lacerna' || id === 'paenula' || id === 'palla')) {
      extra = new Float32Array(count);
      extra.fill(0.04 * s);
    }
    fitGarment(bg.binding, rc.body, bg.bodyIndex, { position, normal }, undefined, extra, s / refRig(rc.sex).s);
    const over = layersOver(plan, id);
    const tuck = over && tuckUnder(rc.sex, id, rc.lod, over.ids, over.parts);
    if (tuck) for (let i = 0; i < tuck.length; i++) position[i] += (tuck[i] * s) / refRig(rc.sex).s;
    levelHang(bg.binding.rest, position, refRig(rc.sex), rc.rig);
    for (let v = 0; v < n; v++) if (bg.hide[v]) hide[v] = 1;
    // Colours.
    const isTunic = id === 'top' || id === 'slip' || id.startsWith('tunic');
    const cloth = isTunic ? outfit.tunic : id.startsWith('toga') ? outfit.toga : id === 'stola' ? outfit.stola : id === 'palla' ? outfit.palla : outfit.cloak;
    const base = cloth?.color ?? srgb('#cfc6b4');
    const trimC = cloth?.trim && !(isTunic && outfit.tunic?.clavi) ? cloth.trim : null;
    const color = new Float32Array(count * 3);
    const surf = new Uint8Array(count * 4);
    const pat = spec.fabric === 'linen' ? PATTERN_BAKED_LINEN : PATTERN_BAKED_WOOL;
    tmpColor.r = base.r;
    tmpColor.g = base.g;
    tmpColor.b = base.b;
    const clothA = new Float32Array(count * 4);
    const trim = new Float32Array(count * 4);
    const clavus = new Float32Array(count * 4);
    const legsA = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      color[i * 3] = tmpColor.r;
      color[i * 3 + 1] = tmpColor.g;
      color[i * 3 + 2] = tmpColor.b;
      surf[i * 4] = Math.round(spec.rough * 255);
      surf[i * 4 + 1] = Math.round(Math.min(1, Math.max(0, m.ao[i])) * 255);
      surf[i * 4 + 2] = pat;
      surf[i * 4 + 3] = m.rim[i] ? 255 : 0;
      clothA[i * 4] = m.border[i] * s;
      clothA[i * 4 + 2] = m.pattern[i * 2];
      clothA[i * 4 + 3] = m.pattern[i * 2 + 1];
      if (trimC && spec.band > 0) {
        trim[i * 4] = trimC.r;
        trim[i * 4 + 1] = trimC.g;
        trim[i * 4 + 2] = trimC.b;
        trim[i * 4 + 3] = spec.band * s;
      }
    }
    // Clavi down the tunic skirt: the stripes at |x| = 0.07 s where the cloth leaves the belt, followed down the
    // cloth by its pattern u (a stripe woven into the cloth runs into the folds).
    if (isTunic && outfit.tunic?.clavi && !outfit.armor.body) clavi(m, position, count, s, outfit.tunic.clavi, clavus);
    // An outer layer is marked all over, but not at the neck, where chin and hair lie on it (LAYER_DEPTH in clothMaterial.ts).
    const outerFlag = (i: number) => (spec.clear && spec.clear(m.part[i]) > 0.02 ? (position[i * 3 + 1] < rc.rig.joints[B.upperArmL * 3 + 1] - 0.06 * s ? 0.25 : 0.125) : 0);
    for (let i = 0; i < count; i++) legsA[i * 4 + 3] = outerFlag(i);
    if (spec.legs) {
      legs ??= legRadii(rc.body, rc.rig);
      for (let i = 0; i < count; i++) {
        const y = position[i * 3 + 1];
        // Up to the hip joint: a thigh swung forward lifts the cloth from there down.
        if (y > L.hip + 0.06 * s) continue;
        legAxis(rc.rig, y, axisTmp);
        const k = Math.min(legs.r.length - 1, Math.max(0, Math.round(y / legs.dy)));
        legsA[i * 4] = axisTmp[0];
        legsA[i * 4 + 1] = axisTmp[1];
        // Never more than the cloth's own distance from the leg as it hangs at rest: the push answers a moving leg
        // and leaves the standing drape alone (it used to shove whole hems out into shelves).
        const rest = Math.hypot(Math.abs(position[i * 3]) - axisTmp[0], position[i * 3 + 2] - axisTmp[1]);
        legsA[i * 4 + 2] = Math.min(legs.r[k] * 1.08 + (spec.clear ? spec.clear(m.part[i]) : 0.016) * s, rest * 0.98) * (1 - smooth(L.hip - 0.02 * s, L.hip + 0.06 * s, y));
        // A calf swung back reaches the cloth behind the thigh: the outer layer, which ends there, goes by the shin from
        // higher up, or the skirt under it (longer, and so lifted) came through.
        const outer = !!spec.clear && spec.clear(m.part[i]) > 0.02;
        const knee = L.knee + (outer && position[i * 3 + 2] < axisTmp[1] ? 0.25 : 0.04) * s;
        legsA[i * 4 + 3] = (y > knee ? 1 : 2) + (outer ? 0.25 : 0);
        clothA[i * 4 + 1] = L.knee;
      }
    }
    if (spec.arms) {
      // Cloth over or beside an arm is pushed out of the moving arm after skinning (clothMaterial.ts): the arm's
      // axis at rest, the distance to keep (never more than the cloth has at rest, or it stands out in wings) and,
      // in cloth.y, the elbow's height. Codes 3 = the left arm, 5 = the right.
      arms ??= armRadii(rc.body, rc.rig);
      const J = rc.rig.joints;
      const wrist = J[B.handL * 3 + 1] - 0.04 * s;
      const shoulder = J[B.upperArmL * 3 + 1];
      const elbow = J[B.forearmL * 3 + 1];
      const thick = arms.r[Math.round((elbow + 0.1 * s) / arms.dy)] * 1.05 + (spec.clear ? spec.clear(1) : 0.016) * s;
      for (let i = 0; i < count; i++) {
        const x = position[i * 3];
        const y = position[i * 3 + 1];
        if (y > shoulder + 0.05 * s) continue;
        // The arm hangs outside the toga's inner wrap: pushed by it, the wrap came out through the mantle.
        if (spec.clear && spec.clear(m.part[i]) < 0.02) continue;
        // Below the crotch the cloth out at the sides hangs by the hands, the rest by the legs.
        if (y <= L.crotch && (y < wrist - 0.45 * s || Math.abs(x) < 0.19 * s)) continue;
        const side = x >= 0 ? 1 : -1;
        if (spec.arms === 'left' && side < 0) continue;
        armAxis(rc.rig, Math.max(wrist, Math.min(shoulder, y)), axisTmp);
        const rest = Math.hypot(Math.abs(x) - axisTmp[0], position[i * 3 + 2] - axisTmp[1]);
        legsA[i * 4] = axisTmp[0];
        legsA[i * 4 + 1] = axisTmp[1];
        // Over the shoulder the cloth lies on the arm and turns with it: nothing to push there.
        legsA[i * 4 + 2] = Math.min(thick, rest * 0.98) * (1 - smooth(shoulder - 0.08 * s, shoulder + 0.02 * s, y));
        legsA[i * 4 + 3] = (side > 0 ? 3 : 5) + outerFlag(i);
        clothA[i * 4 + 1] = elbow;
      }
    }
    const covered = over && coveredVertices(rc.sex, id, rc.lod, over.ids, over.parts);
    // Covered cloth (what stays for whoever sits down, and the rows that hang from it) lies behind the cloak until then
    // (LAYER_DEPTH). Nothing above the ribs: the tunic's breast, seen in a mantle's neckline, would go behind the skin.
    if (covered) for (let i = 0; i < count; i++) if (covered[i] && m.position[i * 3 + 1] < 1.1) legsA[i * 4 + 3] += 0.03;
    garments.push({
      id,
      count,
      position,
      normal,
      color,
      surf,
      skinIndex: bg.skinIndex,
      skinWeight: bg.skinWeight,
      cloth: clothA,
      trim,
      clavus,
      legs: legsA,
      index: visibleTriangles(m.index, covered),
    });
  }
  return { garments, hide };
}

/**
 * Hanging cloth keeps its level: below the hips a vertex's height comes from the person's own heights of hip, knee and
 * ankle, not from the bit of leg it happened to be bound to (a hand's breadth away and turned a little on another
 * body, it pulled a boy's hem 10 cm into the ground).
 */
export function levelHang(rest: ArrayLike<number>, position: Float32Array, ref: Rig, rig: Rig) {
  const h = (r: Rig) => [0, r.joints[B.footL * 3 + 1], r.joints[B.shinL * 3 + 1], r.joints[B.thighL * 3 + 1]];
  const a = h(ref);
  const b = h(rig);
  const lo = a[3] - 0.1 * ref.s;
  for (let i = 0; i < position.length; i += 3) {
    const y = rest[i + 1];
    if (y >= a[3]) continue;
    let k = 1;
    while (k < 3 && y > a[k]) k++;
    const to = b[k - 1] + ((y - a[k - 1]) / (a[k] - a[k - 1])) * (b[k] - b[k - 1]);
    position[i + 1] += (to - position[i + 1]) * smooth(a[3], lo, y);
  }
}

/** The layers worn over a garment of the plan (tools/characters/drape/wardrobe.mjs), or its own outer parts. */
function layersOver(plan: BakedPlan, id: BakedId): { ids: BakedId[]; parts?: number } | null {
  if (id === 'toga' || id === 'toga_velata') return { ids: [], parts: 1 };
  const ids = plan.ids.filter((o) => (id.startsWith('tunic') && o !== id && (o === 'paenula' || o === 'sagum' || o === 'lacerna' || o === 'palla')) || (id === 'stola' && o === 'palla') || ((id === 'top' || id === 'slip') && o !== id && !o.startsWith('tunic')));
  return ids.length ? { ids } : null;
}

/**
 * An apron: the front of a fitted tunic skirt over again, a little out from it, cut along straight lines (`keep` is
 * positive inside). It has the tunic's own folds and moves with it, so the two can never cross. `surf`: of something
 * other than linen (the skirt of a mail shirt).
 */
export function apronOver(skirt: ShellPiece, keep: (x: number, y: number, z: number) => number, out: number, color: { r: number; g: number; b: number }, surf?: Surf): ShellPiece {
  const f = new Float32Array(skirt.count);
  for (let i = 0; i < skirt.count; i++) f[i] = keep(skirt.position[i * 3], skirt.position[i * 3 + 1], skirt.position[i * 3 + 2]);
  const from: [number, number, number][] = [];
  const at = new Map<number, number>();
  const vertex = (a: number, b: number) => {
    const key = Math.min(a, b) * 65536 + Math.max(a, b);
    let v = at.get(key);
    if (v === undefined) {
      at.set(key, (v = from.length));
      from.push([a, b, a === b ? 0 : f[a] / (f[a] - f[b])]);
    }
    return v;
  };
  const index: number[] = [];
  for (let t = 0; t < skirt.index.length; t += 3) {
    const tri = [skirt.index[t], skirt.index[t + 1], skirt.index[t + 2]];
    // The turned hem stays the tunic's.
    if (tri.some((v) => skirt.surf[v * 4 + 3] > 0)) continue;
    const poly: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3];
      if (f[a] >= 0) poly.push(vertex(a, a));
      if (f[a] >= 0 !== f[b] >= 0) poly.push(f[a] >= 0 ? vertex(a, b) : vertex(b, a));
    }
    for (let k = 2; k < poly.length; k++) index.push(poly[0], poly[k - 1], poly[k]);
  }
  const count = from.length;
  const mix = <T extends Float32Array | Uint8Array>(src: T, size: number, dst: T): T => {
    from.forEach(([a, b, w], i) => {
      for (let k = 0; k < size; k++) dst[i * size + k] = src[a * size + k] * (1 - w) + src[b * size + k] * w;
    });
    return dst;
  };
  const F = (size: number) => new Float32Array(count * size);
  const piece: ShellPiece = {
    count,
    position: mix(skirt.position, 3, F(3)),
    normal: mix(skirt.normal, 3, F(3)),
    color: F(3),
    surf: mix(skirt.surf, 4, new Uint8Array(count * 4)),
    skinIndex: new Uint8Array(count * 4),
    skinWeight: F(4),
    cloth: mix(skirt.cloth, 4, F(4)),
    trim: F(4),
    clavus: F(4),
    legs: mix(skirt.legs, 4, F(4)),
    index: Uint32Array.from(index),
  };
  const row = new Float32Array(25);
  from.forEach(([a, b, w], i) => {
    row.fill(0);
    for (let q = 0; q < 4; q++) {
      row[skirt.skinIndex[a * 4 + q]] += skirt.skinWeight[a * 4 + q] * (1 - w);
      row[skirt.skinIndex[b * 4 + q]] += skirt.skinWeight[b * 4 + q] * w;
    }
    topFour(row, piece.skinIndex, piece.skinWeight, i);
    for (let k = 0; k < 3; k++) piece.position[i * 3 + k] += piece.normal[i * 3 + k] * out;
    piece.color.set([color.r, color.g, color.b], i * 3);
    piece.cloth[i * 4] = 9;
    if (surf) {
      piece.surf.set([surf.rough * 255, surf.metal * 255, surf.pattern, surf.emissive * 255], i * 4);
      piece.cloth[i * 4] = 0;
    } else piece.surf[i * 4 + 2] = PATTERN_BAKED_LINEN;
    // The nearer end's limb (codes do not mix); it keeps its distance from the tunic under it.
    const n = w < 0.5 ? a : b;
    piece.legs[i * 4 + 3] = skirt.legs[n * 4 + 3];
    if (piece.legs[i * 4 + 2] > 0) piece.legs[i * 4 + 2] += out;
  });
  return piece;
}

/** The triangles not wholly under another layer. */
function visibleTriangles(index: ArrayLike<number>, covered: Uint8Array | null): Uint32Array {
  if (!covered) return Uint32Array.from(index);
  const out: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    if (covered[a] === 1 && covered[b] === 1 && covered[c] === 1) continue;
    out.push(a, b, c);
  }
  return Uint32Array.from(out);
}

/**
 * The clavi: per vertex its signed distance along the cloth (pattern u) from the middle of the front or the back, whichever
 * piece it is on, and how far to either side of that middle the stripes run; the material draws them. (The distance to
 * the nearest stripe itself has a fold in the middle of the stripe, and a triangle across it lost the stripe.)
 */
export function clavi(m: BakedMesh, position: Float32Array, count: number, s: number, kind: 'wide' | 'narrow', out: Float32Array) {
  const cx = 0.07 * s;
  const half = ((kind === 'wide' ? 0.05 : 0.026) * s) / 2;
  let W = 0;
  for (let i = 0; i < count; i++) W = Math.max(W, m.pattern[i * 2]);
  // The tunic's upper part is two sheets side by side on the pattern (0.1 m between them); a skirt is one tube.
  const sheets = m.part.some((p) => p === 3);
  const mids: { u: number; c: number }[] = [];
  if (sheets) {
    const w = (W - 0.1) / 2;
    mids.push({ u: w / 2, c: cx }, { u: w * 1.5 + 0.1, c: cx });
  } else {
    // Where the stripes leave the belt: the pattern u of the top-row vertex closest to x = +-cx, front and back.
    for (const front of [true, false]) {
      const at = [1, -1].map((sx) => {
        let best = Infinity;
        let u = 0;
        for (let i = 0; i < count; i++) {
          if (m.pattern[i * 2 + 1] > 0.06) continue;
          if (position[i * 3 + 2] > 0 !== front) continue;
          const d = Math.abs(position[i * 3] - sx * cx);
          if (d < best) {
            best = d;
            u = m.pattern[i * 2];
          }
        }
        return u;
      });
      let d = at[1] - at[0];
      if (d > W / 2) d -= W;
      if (d < -W / 2) d += W;
      mids.push({ u: at[0] + d / 2, c: Math.abs(d) / 2 });
    }
  }
  for (let i = 0; i < count; i++) {
    let v = Infinity;
    let c = cx;
    for (const mid of mids) {
      let d = m.pattern[i * 2] - mid.u;
      if (!sheets) d -= Math.round(d / W) * W;
      if (Math.abs(d) < Math.abs(v)) {
        v = d;
        c = mid.c;
      }
    }
    out[i * 4] = v;
    out[i * 4 + 1] = c;
    out[i * 4 + 2] = half;
    // None near the sides, where front turns into back.
    out[i * 4 + 3] = Math.abs(v) < c + 0.12 * s ? 2 : 0;
  }
}
