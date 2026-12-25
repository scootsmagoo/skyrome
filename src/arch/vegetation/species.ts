/**
 * Mediterranean plant species of Rome's gardens, hills and riverbanks. Each `makeTree(species,
 * variant)` returns a near mesh (bark, and leaves) and a far LOD (one cheap merged part), modelled at 1:1 with
 * the origin at the base of the trunk.
 *
 * A tree is boughs that carry bunches of leaves: the trunk divides, a branch runs to every bunch (`grow`), and each bunch is a
 * few dozen sprays of the leaf atlas (leaves.ts). Nothing in a broad crown is solid, so its outline is broken and the sky shows
 * through. The far stand-in has the same bunches at the same places in fewer, larger sprays: the crown keeps its shape and its
 * gaps where one takes over from the other.
 *
 * - umbrella_pine (Pinus pinea): tall bare leaning trunk, a few limbs splaying out, and the broad
 *   flat-topped "umbrella" canopy — the signature tree of the Roman skyline.
 * - cypress (Cupressus sempervirens): narrow dark flame.
 * - plane (Platanus orientalis): big rounded crown, pale mottled bark (shade trees of porticoes).
 * - olive: short gnarled twin trunks, open silvery crown.
 * - laurel (bay), fig: dense rounded small trees.
 * - oleander: flowering shrub; reeds (Arundo donax): riverbank canes.
 */
import * as THREE from 'three';
import { mergeVertices } from '../../gfx/weld';
import { Rng } from '../../core/Rng';
import { MATERIAL_BASE, type MaterialId } from '../../gfx/materialIds';
import { mergeParts, noise3, taperedTube, tintGeometry } from './geom';
import { foliage, LeafBuilder, type Cluster, type FoliageSpec, type LeafKind } from './leaves';

export const TREE_SPECIES = ['umbrella_pine', 'cypress', 'plane', 'olive', 'laurel', 'fig', 'oleander', 'reeds'] as const;
export type TreeSpecies = (typeof TREE_SPECIES)[number];

export const TREE_VARIANTS = 3;

export type WindKind = 'tree' | 'shrub' | 'reed' | 'flower';

export interface TreePart {
  geometry: THREE.BufferGeometry;
  material: MaterialId;
  wind: WindKind;
  /** Per-vertex flower heads (aHead attribute) — rendered with per-instance colour. */
  heads?: boolean;
  /**
   * A far stand-in: bark and leaves in one draw (the bark's colour is in its vertices), bending in the wind as one.
   */
  baked?: boolean;
  /** Leaf sprays (leaves.ts) of this kind: the material is the leaf atlas's. */
  cards?: LeafKind;
}

export interface TreeModel {
  species: TreeSpecies;
  variant: number;
  near: TreePart[];
  /** Low-detail stand-in (single part); empty = cull beyond the near distance. */
  far: TreePart[];
  height: number;
  /** Trunk collider radius (0 = no collider). */
  trunkRadius: number;
  /** Canopy radius (for bounds / spacing). */
  radius: number;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function bend(a: THREE.Vector3, b: THREE.Vector3, n: number, sag: THREE.Vector3): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push(a.clone().lerp(b, t).addScaledVector(sag, Math.sin(t * Math.PI)));
  }
  return out;
}

const radii = (n: number, r0: number, r1: number, pow = 1) => Array.from({ length: n + 1 }, (_, i) => r0 + (r1 - r0) * Math.pow(i / n, pow));

/** A real trunk's furrows lie in their own shade; a smooth stand-in is as much darker. */
const RELIEF = 0.62;

/**
 * Multiply a part's vertex colours by a library material's flat colour (linear), for `baked` far
 * LODs. MATERIAL_BASE is the documented flat / LOD colour of each id; at far-LOD range the
 * textured near materials average out to about that colour.
 */
function bakeAlbedo(g: THREE.BufferGeometry, id: MaterialId, k: [number, number, number] = [1, 1, 1]): THREE.BufferGeometry {
  const c = new THREE.Color(MATERIAL_BASE[id].color);
  return tintGeometry(g, c.r * k[0] * RELIEF, c.g * k[1] * RELIEF, c.b * k[2] * RELIEF);
}

/** Bark, as multiples of the library's (a red-brown pine): what brings it to each tree's own. */
const PINE_BARK: [number, number, number] = [2.0, 1.95, 2.1];

/**
 * The branches that carry the bunches: one from the nearest place on a limb to the middle of each, arched, three-sided.
 * `rise` keeps a branch from starting above its bunch (they go up and out).
 */
function grow(bunches: readonly Cluster[], limbs: readonly THREE.Vector3[][], r0: number, r: Rng, rise = 0.6): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const b of bunches) {
    let best = limbs[0][0], bd = Infinity;
    for (const l of limbs) for (let i = 1; i < l.length; i++) for (const t of [0, 0.5]) {
      const p = l[i - 1].clone().lerp(l[i], 1 - t);
      const d = p.distanceTo(b.center) + Math.max(0, p.y - b.center.y) * rise;
      if (d < bd) { bd = d; best = p; }
    }
    if (bd < 0.25) continue;
    const mid = V(r.range(-0.12, 0.12), 0.1, r.range(-0.12, 0.12)).multiplyScalar(bd);
    out.push(taperedTube(bend(best, b.center, 2, mid), [r0 * 1.2, r0 * 0.8, r0 * 0.3], 3, () => 0.68));
  }
  return out;
}

// ------------------------------------------------------------------ umbrella pine

function umbrellaPine(r: Rng): Omit<TreeModel, 'species' | 'variant'> {
  const H = r.range(12.5, 17.5);
  const cd = r.range(2.8, 3.8); // canopy depth
  const R = r.range(5.2, 7.4); // canopy radius
  const yb = H - cd;
  const leanA = r.range(0, Math.PI * 2), lean = r.range(0.06, 0.2);
  const hs = yb - r.range(1.6, 2.8);
  const split = V(Math.cos(leanA) * Math.sin(lean) * hs, hs, Math.sin(leanA) * Math.sin(lean) * hs);
  const trunkPath = bend(V(0, -0.3, 0), split, 6, V(-Math.cos(leanA) * 0.35, 0, -Math.sin(leanA) * 0.35));
  const bark = (t: number) => 0.55 + 0.45 * t;
  const near: THREE.BufferGeometry[] = [];
  const r0 = r.range(0.3, 0.4);
  near.push(taperedTube(trunkPath, radii(6, r0 * 1.15, r0 * 0.62, 0.7), 8, bark, 0.12, r.int(0, 999)));
  // Canopy centre sits over the split, nudged toward the lean.
  const cc = V(split.x + Math.cos(leanA) * 0.6, yb + cd * 0.45, split.z + Math.sin(leanA) * 0.6);
  const crad = V(R, cd * 0.6, R);
  // Limbs: 4-6 splaying out and up from the split.
  const nl = r.int(4, 6);
  const limbs: THREE.Vector3[][] = [];
  for (let i = 0; i < nl; i++) {
    const a = (i / nl) * Math.PI * 2 + r.range(-0.3, 0.3);
    const rr = R * r.range(0.42, 0.68);
    const path = bend(split.clone().setY(split.y - 0.35), V(cc.x + Math.cos(a) * rr, yb + cd * r.range(0.22, 0.38), cc.z + Math.sin(a) * rr), 4, V(Math.cos(a) * 0.4, -0.35, Math.sin(a) * 0.4));
    limbs.push(path);
    near.push(taperedTube(path, radii(4, r0 * 0.55, 0.07), 6, (t) => 0.62 + 0.3 * t));
  }
  // Canopy: a broad mat of flat cushions, each on its own branch, gently domed, with a ragged rim and gaps between; seen from
  // below it is boughs and the dark undersides of the cushions.
  const cushions: Cluster[] = [];
  const n = Math.round(R * R * 0.85);
  for (let i = 0; i < n; i++) {
    // (a sunflower's spiral, shaken: even, and never a ring)
    const rr = R * Math.sqrt((i + 0.6) / n) * r.range(0.9, 1.02), a = i * 2.39996 + r.range(-0.35, 0.35);
    const rn = Math.min(1, rr / R), k = r.range(0.8, 1.2) * (R / 6.2);
    cushions.push({ center: V(cc.x + Math.cos(a) * rr, yb + cd * (0.42 + 0.34 * (1 - rn * rn)) + r.range(-0.22, 0.22), cc.z + Math.sin(a) * rr), radius: V(1.4 * k, cd * 0.24, 1.4 * k) });
  }
  const twigs = grow(cushions, limbs, 0.05, r, 0.35);
  const spec: FoliageSpec = { kind: 'pine', length: [0.8, 1.15], out: 0.55, up: 0.4, heart: 0.7 };
  const leaves = new LeafBuilder();
  // A cushion's floor: needles in its own shade, lying flat, or the sky shows through where no stone pine lets it.
  const floor = (b: LeafBuilder, n: number, seg: number) => {
    const up = V(0, 1, 0);
    for (const k of cushions) {
      const a0 = r.range(0, 6.3);
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * Math.PI * 2 + r.range(-0.2, 0.2), g = V(Math.cos(a), 0, Math.sin(a));
        const at = k.center.clone().addScaledVector(g, -0.18 * k.radius.x).add(V(0, r.range(-0.5, 0.1) * k.radius.y, 0));
        b.spray({ kind: 'pine', base: at, grow: g, face: up, length: k.radius.x * r.range(1.15, 1.4), aspect: seg, segments: 1, id: r.next(), flip: r.chance(0.5) }, (_, along, out) => {
          out.copy(g).multiplyScalar(0.5).add(up).normalize();
          return 0.42 + 0.3 * along;
        });
      }
    }
  };
  floor(leaves, 6, 0.75);
  foliage(leaves, cushions, cc, crad, spec, 30, 1, () => r.next());
  const far = new LeafBuilder();
  far.solid(bakeAlbedo(taperedTube([V(0, -0.3, 0), split.clone().multiplyScalar(0.5), split], [r0 * 1.1, r0 * 0.9, r0 * 0.7], 5, () => 0.85), 'bark', PINE_BARK));
  for (const l of limbs) far.solid(bakeAlbedo(taperedTube([l[0], l[l.length - 1]], [r0 * 0.5, 0.09], 3, () => 0.7), 'bark', PINE_BARK));
  floor(far, 2, 1.4);
  foliage(far, cushions, cc, crad, spec, 3, 1, () => r.next(), 2.05, 0.85);
  return {
    near: [{ geometry: mergeParts([...near, ...twigs].map((g) => tintGeometry(g, ...PINE_BARK)), 1, true), material: 'bark', wind: 'tree' }, { geometry: leaves.build({ wind: true }), material: 'foliage_leaves', wind: 'tree', cards: 'pine' }],
    far: [{ geometry: far.build(), material: 'foliage_leaves', wind: 'tree', baked: true }],
    height: H,
    trunkRadius: r0,
    radius: R,
  };
}

// ------------------------------------------------------------------ cypress

/** The flame's half width at height t (0..1): full from a fifth up, then drawn to a point. */
const flame = (t: number) => (0.62 + 0.38 * THREE.MathUtils.smoothstep(t, 0, 0.22)) * (t < 0.25 ? 1 : Math.pow((1 - t) / 0.75, 0.75));

/** A cypress is dense: sprays that all reach up, over a dark core that no light comes through. */
function cypressModel(r: Rng): Omit<TreeModel, 'species' | 'variant'> {
  r = new Rng(r.int(0, 1e6));
  const H = r.range(9, 16), rmax = H * r.range(0.052, 0.068);
  const seed = r.int(0, 9999);
  const crownC = V(0, H * 0.5, 0), crownR = V(rmax, H * 0.5, rmax);
  // The outline swells and narrows: whole boughs stand out from it.
  const at = (y: number, a: number) => rmax * flame(y) * (0.8 + 0.44 * noise3(Math.cos(a) * 1.4 + 3, y * H * 0.55, Math.sin(a) * 1.4 + 3, seed));
  const core = (rings: number, seg: number, k: number) => {
    const c = MATERIAL_BASE.foliage_cypress.color;
    const g = taperedTube(Array.from({ length: rings + 1 }, (_, i) => V(0, 0.45 + (i / rings) * (H * 0.96 - 0.45), 0)), Array.from({ length: rings + 1 }, (_, i) => rmax * flame(i / rings) * k + 0.01), seg, () => 1);
    const col = new THREE.Color(c).multiplyScalar(0.42);
    return tintGeometry(g, col.r, col.g, col.b);
  };
  const trunk = () => bakeAlbedo(taperedTube([V(0, -0.3, 0), V(0, 1.0, 0)], [0.17, 0.13], 6, () => 0.75), 'bark');
  const skin = (b: LeafBuilder, n: number, len: number, seg: 1 | 2) => {
    const p = new THREE.Vector3(), g = new THREE.Vector3(), f = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      // Even over the surface: as many at a height as it is wide there.
      let t = r.next();
      for (let k = 0; k < 6 && r.next() > flame(t); k++) t = r.next();
      const a = i * 2.39996 + r.range(-0.5, 0.5), l = len * r.range(0.75, 1.25) * (0.55 + 0.45 * flame(t)), rr = at(t, a);
      const deep = r.range(0.5, 0.8);
      f.set(Math.cos(a), r.range(0.1, 0.4), Math.sin(a)).normalize();
      // Foot in the dark, tip out: one sees the tips, not the feet, or the tree is shingled like a roof.
      const lean = r.range(0.2, 0.42) * Math.min(1, 1.4 / len); // (the far tree's long ones closer in, or it bristles)
      g.set(Math.cos(a) * lean + r.range(-0.2, 0.2), 1, Math.sin(a) * lean + r.range(-0.2, 0.2));
      g.normalize();
      f.addScaledVector(g, -f.dot(g)).normalize();
      p.set(Math.cos(a) * rr * deep, 0.35 + t * (H - 0.45 - l), Math.sin(a) * rr * deep);
      const own = 1.2 * r.range(0.92, 1.06) * (0.55 + 0.45 * ((deep - 0.5) / 0.3));
      b.spray({ kind: 'cypress', base: p, grow: g, face: f, length: l, aspect: 0.42, segments: seg, id: r.next(), flip: r.chance(0.5) }, (q, along, out) => {
        out.set(q.x, 0.22 * rmax, q.z).normalize();
        return own * (0.6 + 0.5 * along) * (0.72 + 0.28 * t);
      });
    }
  };
  const near = new LeafBuilder();
  near.solid(core(9, 7, 0.68));
  near.solid(trunk());
  skin(near, Math.round(H * rmax * 66), 1.02, 1);
  const far = new LeafBuilder();
  far.solid(core(5, 3, 0.72));
  skin(far, 34, 2.55, 1);
  return {
    near: [{ geometry: near.build({ wind: true }), material: 'foliage_leaves', wind: 'tree', cards: 'cypress' }],
    far: [{ geometry: far.build(), material: 'foliage_leaves', wind: 'tree', baked: true }],
    height: H,
    trunkRadius: 0.2,
    radius: crownR.x,
  };
}

// ------------------------------------------------------------------ broadleaf (plane, olive, laurel, fig)

interface BroadSpec {
  H: number;
  trunkR: number;
  /** Height where the trunk divides. */
  splitH: number;
  limbs: number;
  crownC: THREE.Vector3;
  crownR: THREE.Vector3;
  /** Bunches of leaves, and how big one is (m). */
  bunches: number;
  bunchR: [number, number];
  /** 0 = bunches fill the crown, 1 = only on its shell. */
  shell: number;
  barkTint: [number, number, number];
  twinTrunk?: boolean;
  gnarl?: number;
  leaf: FoliageSpec;
  /** Sprays on a bunch, near and far. */
  sprays: [number, number];
}

/** What a far bunch would need of sprays 1.9 times as long: with fewer they are longer yet, so they cover as much. */
const FAR_SPRAYS = 5;

function broadleaf(r: Rng, s: BroadSpec): Omit<TreeModel, 'species' | 'variant'> {
  const parts: THREE.BufferGeometry[] = [];
  const lean = V(r.range(-0.4, 0.4), 0, r.range(-0.4, 0.4));
  const split = V(lean.x, s.splitH, lean.z);
  const g = s.gnarl ?? 0.1;
  const stems = s.twinTrunk ? 2 : 1;
  const far = new LeafBuilder();
  const limbs: THREE.Vector3[][] = [];
  const turn = r.range(0, Math.PI);
  for (let k = 0; k < stems; k++) {
    const ka = turn + k * Math.PI;
    const off = stems > 1 ? V(Math.cos(ka) * s.trunkR * 0.42, 0, Math.sin(ka) * s.trunkR * 0.42) : V(0, 0, 0);
    // Two stems grown together: they lean apart as they rise instead of meeting again.
    const top = split.clone().add(off.clone().multiplyScalar(stems > 1 ? 1.8 : 0));
    const path = bend(V(off.x, -0.3, off.z), top, 5, V(r.range(-1, 1) * g * 1.6, 0, r.range(-1, 1) * g * 1.6));
    const rad = radii(5, s.trunkR * (stems > 1 ? 0.78 : 1), s.trunkR * (stems > 1 ? 0.5 : 0.66));
    rad[0] *= 1.35; // the foot spreads into the roots
    rad[1] *= 1.05;
    parts.push(tintGeometry(taperedTube(path, rad, 8, (t) => 0.7 + 0.3 * t, 0.12 + g * 2, r.int(0, 999)), ...s.barkTint));
    if (!k) far.solid(bakeAlbedo(taperedTube([path[0], path[2], split], [s.trunkR * 1.15, s.trunkR * 0.95, s.trunkR * 0.7], 5, () => 0.85), 'bark', s.barkTint));
    const from = top.clone().lerp(path[4], 0.45); // (inside the trunk's end, so no joint shows)
    const mine = Math.max(2, Math.round(s.limbs / stems));
    for (let i = 0; i < mine; i++) {
      const a = (stems > 1 ? ka + ((i + 0.5) / mine - 0.5) * Math.PI * 1.1 : (i / mine) * Math.PI * 2) + r.range(-0.35, 0.35);
      const reach = r.range(0.42, 0.68), up = r.range(-0.1, 0.5) + (i % 2 ? 0.12 : -0.08);
      const end = V(s.crownC.x + Math.cos(a) * s.crownR.x * reach, s.crownC.y + up * s.crownR.y, s.crownC.z + Math.sin(a) * s.crownR.z * reach);
      const l = bend(from, end, 4, V(r.range(-1, 1) * g * 3 + Math.cos(a) * 0.15 * s.crownR.x * 0.5, -0.04 * s.crownR.y, r.range(-1, 1) * g * 3 + Math.sin(a) * 0.15 * s.crownR.z * 0.5));
      limbs.push(l);
      parts.push(tintGeometry(taperedTube(l, radii(4, s.trunkR * (0.62 - 0.05 * i), Math.max(0.025, s.trunkR * 0.13), 0.8), 5, () => 0.8, 0.1, i), ...s.barkTint));
      far.solid(bakeAlbedo(taperedTube([l[0], l[4]], [s.trunkR * 0.52, s.trunkR * 0.12], 3, () => 0.72), 'bark', s.barkTint));
    }
    // And one that goes on up the middle.
    if (!k) {
      const lead = bend(from, s.crownC.clone().add(V(r.range(-0.15, 0.15) * s.crownR.x, 0.5 * s.crownR.y, r.range(-0.15, 0.15) * s.crownR.z)), 4, V(r.range(-1, 1) * g * 3, 0, r.range(-1, 1) * g * 3));
      limbs.push(lead);
      parts.push(tintGeometry(taperedTube(lead, radii(4, s.trunkR * 0.6, Math.max(0.025, s.trunkR * 0.12), 0.8), 5, () => 0.8), ...s.barkTint));
    }
  }
  // The bunches: each the farthest from the others of a dozen tries, inside an outline that bulges here and draws in there.
  const bunches: Cluster[] = [];
  const seed = r.int(0, 9999);
  const q = new THREE.Vector3();
  for (let i = 0; i < s.bunches; i++) {
    let best: THREE.Vector3 | null = null, bd = -1;
    for (let k = 0; k < 12; k++) {
      const dir = V(r.gauss(), r.gauss() * 0.85 + 0.2, r.gauss()).normalize();
      const edge = 0.68 + 0.52 * noise3(dir.x * 1.7 + 5, dir.y * 1.7 + 5, dir.z * 1.7 + 5, seed);
      const dist = (s.shell + (1 - s.shell) * Math.cbrt(r.next())) * edge;
      const c = dir.multiply(s.crownR).multiplyScalar(dist * 0.86);
      let d = 9;
      for (const b of bunches) d = Math.min(d, q.copy(b.center).sub(s.crownC).sub(c).divide(s.crownR).length());
      if (d > bd) { bd = d; best = c; }
    }
    const cr = r.range(s.bunchR[0], s.bunchR[1]);
    bunches.push({ center: best!.add(s.crownC), radius: V(cr, cr * r.range(0.68, 0.88), cr) });
  }
  for (const b of grow(bunches, limbs, Math.max(0.022, s.trunkR * 0.14), r)) parts.push(tintGeometry(b, ...s.barkTint));
  const leaves = new LeafBuilder();
  foliage(leaves, bunches, s.crownC, s.crownR, s.leaf, s.sprays[0], 2, () => r.next());
  foliage(far, bunches, s.crownC, s.crownR, s.leaf, s.sprays[1], 1, () => r.next(), 1.9 * Math.sqrt(FAR_SPRAYS / s.sprays[1]), 0.8);
  return {
    near: [
      { geometry: mergeParts(parts, 1, true), material: 'bark', wind: 'tree' },
      { geometry: leaves.build({ wind: true }), material: 'foliage_leaves', wind: 'tree', cards: s.leaf.kind },
    ],
    far: [{ geometry: far.build(), material: 'foliage_leaves', wind: 'tree', baked: true }],
    height: s.H,
    trunkRadius: s.trunkR,
    radius: Math.max(s.crownR.x, s.crownR.z),
  };
}

function plane(r: Rng) {
  const H = r.range(14, 20);
  return broadleaf(r, {
    H, trunkR: r.range(0.42, 0.55), splitH: r.range(3.2, 4.8), limbs: r.int(4, 5),
    crownC: V(r.range(-0.6, 0.6), H * 0.64, r.range(-0.6, 0.6)), crownR: V(H * 0.36, H * 0.33, H * 0.36),
    bunches: r.int(42, 48), bunchR: [1.5, 2.1], shell: 0.5, barkTint: [2.9, 4.0, 4.7],
    leaf: { kind: 'plane', length: [1.05, 1.42], out: 0.45, up: 0.05, droop: 0.22 }, sprays: [25, 3],
  });
}

function olive(r: Rng) {
  const H = r.range(4.5, 6.5);
  return broadleaf(r, {
    H, trunkR: r.range(0.22, 0.32), splitH: r.range(1.1, 1.7), limbs: r.int(4, 5),
    crownC: V(r.range(-0.4, 0.4), H * 0.62, r.range(-0.4, 0.4)), crownR: V(H * 0.46, H * 0.36, H * 0.46),
    bunches: r.int(24, 29), bunchR: [0.5, 0.8], shell: 0.5, barkTint: [1.9, 2.5, 3.1], twinTrunk: true, gnarl: 0.18,
    leaf: { kind: 'olive', length: [0.5, 0.75], out: 0.5, up: 0.3, droop: 0.14, heart: 0.6 }, sprays: [18, 3],
  });
}

function laurel(r: Rng) {
  const H = r.range(5, 8);
  return broadleaf(r, {
    H, trunkR: r.range(0.15, 0.22), splitH: r.range(1.0, 1.6), limbs: 4,
    crownC: V(0, H * 0.55, 0), crownR: V(H * 0.28, H * 0.45, H * 0.28),
    bunches: r.int(28, 34), bunchR: [0.6, 0.9], shell: 0.4, barkTint: [1.4, 1.85, 2.2],
    leaf: { kind: 'laurel', length: [0.55, 0.8], out: 0.45, up: 0.3, droop: 0.08 }, sprays: [18, 3],
  });
}

function fig(r: Rng) {
  const H = r.range(4, 5.5);
  return broadleaf(r, {
    H, trunkR: r.range(0.18, 0.25), splitH: r.range(0.7, 1.1), limbs: 6,
    crownC: V(0, H * 0.6, 0), crownR: V(H * 0.52, H * 0.38, H * 0.52),
    bunches: r.int(22, 26), bunchR: [0.65, 0.95], shell: 0.45, barkTint: [2.5, 3.5, 4.6], twinTrunk: true, gnarl: 0.1,
    leaf: { kind: 'fig', length: [0.75, 1.0], out: 0.5, up: 0.15, droop: 0.16 }, sprays: [16, 3],
  });
}

// ------------------------------------------------------------------ shrubs & reeds

function oleander(r: Rng): Omit<TreeModel, 'species' | 'variant'> {
  const H = r.range(2.0, 2.8);
  const stems: THREE.BufferGeometry[] = [];
  const cc = V(0, H * 0.58, 0), cr = V(H * 0.5, H * 0.45, H * 0.5);
  // Many stems from one foot, each with its bunches; the flowers stand at the ends of the outer ones.
  const bunches: Cluster[] = [];
  for (let i = 0; i < 13; i++) {
    const a = i * 2.39996 + r.range(-0.3, 0.3), out = Math.sqrt((i + 0.5) / 13);
    const top = V(Math.cos(a) * H * 0.42 * out, H * (0.9 - 0.42 * out * out) + r.range(-0.12, 0.12), Math.sin(a) * H * 0.42 * out);
    stems.push(taperedTube(bend(V(Math.cos(a) * 0.12 * out, -0.1, Math.sin(a) * 0.12 * out), top, 2, V(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08)), [0.03, 0.022, 0.01], 3, () => 0.8));
    const s = r.range(0.32, 0.44);
    bunches.push({ center: top.clone().multiplyScalar(0.92), radius: V(s, s * 1.05, s) });
    bunches.push({ center: V(top.x * 0.8, top.y * r.range(0.42, 0.62), top.z * 0.8), radius: V(s, s, s) });
  }
  const leaves = new LeafBuilder();
  foliage(leaves, bunches, cc, cr, { kind: 'oleander', length: [0.5, 0.75], out: 0.5, up: 0.5, droop: 0.1 }, 9, 2, () => r.next());
  const f = new THREE.Vector3(), grow = new THREE.Vector3();
  for (let i = 0; i < 30; i++) {
    const dir = V(r.gauss(), Math.abs(r.gauss()) * 0.9 + 0.25, r.gauss()).normalize();
    const w = r.range(0.17, 0.26);
    f.copy(dir).addScaledVector(V(r.gauss(), r.gauss(), r.gauss()), 0.2).normalize();
    grow.set(-f.x * f.y, 1 - f.y * f.y, -f.z * f.y);
    if (grow.lengthSq() < 0.01) grow.set(1, 0, 0);
    grow.normalize();
    const p = cc.clone().add(dir.clone().multiply(cr).multiplyScalar(r.range(0.82, 1.0))).addScaledVector(grow, -w / 2);
    leaves.spray({ kind: 'flower', base: p, grow: grow.clone(), face: f.clone(), length: w, segments: 1, id: r.next() }, (_, __, out) => { out.copy(dir); out.y += 0.3; out.normalize(); return 1; });
  }
  return {
    near: [
      { geometry: tintGeometry(mergeParts(stems, 1, true), 1.6, 1.9, 2.0), material: 'bark', wind: 'shrub' },
      { geometry: leaves.build({ wind: true, heads: true }), material: 'foliage_leaves', wind: 'shrub', cards: 'oleander', heads: true },
    ],
    far: [],
    height: H,
    trunkRadius: 0,
    radius: cr.x,
  };
}

function reeds(r: Rng): Omit<TreeModel, 'species' | 'variant'> {
  // Canes (three-sided, straight, a little out from the foot) with their long leaves standing off them.
  const b = new LeafBuilder();
  const n = r.int(15, 20);
  const cane = new THREE.Color(0x8d8a4e), face = new THREE.Vector3(), g = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = r.range(0, Math.PI * 2), d = Math.sqrt(r.next()) * 0.6;
    const foot = V(Math.cos(a) * d, -0.05, Math.sin(a) * d);
    const h = r.range(1.7, 2.8);
    const top = foot.clone().add(V(foot.x * 0.5 + r.range(-0.25, 0.25), h, foot.z * 0.5 + r.range(-0.25, 0.25)));
    b.solid(tintGeometry(taperedTube([foot, foot.clone().lerp(top, 0.5), top], [0.014, 0.011, 0.004], 3, (t) => 0.55 + 0.45 * t), cane.r, cane.g, cane.b));
    for (let k = 0; k < 3; k++) {
      const t = [0.28, 0.5, 0.66][k] + r.range(-0.06, 0.06), la = r.range(0, Math.PI * 2);
      g.set(Math.cos(la) * 0.32, 1, Math.sin(la) * 0.32).normalize();
      face.set(-Math.sin(la), r.range(-0.2, 0.3), Math.cos(la));
      face.addScaledVector(g, -face.dot(g)).normalize();
      const shade = 0.75 + 0.4 * t;
      b.spray({ kind: 'oleander', base: foot.clone().lerp(top, t).addScaledVector(g, -0.1), grow: g.clone(), face: face.clone(), length: r.range(0.8, 1.15), aspect: 0.3, droop: 0.2, segments: 2, id: r.next(), flip: r.chance(0.5), tint: [1.45, 1.25, 0.9] }, (p, along, out) => {
        out.set(p.x * 0.5, 0.8, p.z * 0.5).normalize();
        return shade * (0.8 + 0.3 * along);
      });
    }
  }
  return { near: [{ geometry: b.build({ wind: true }), material: 'foliage_leaves', wind: 'reed', cards: 'oleander' }], far: [], height: 2.8, trunkRadius: 0, radius: 0.9 };
}

// ------------------------------------------------------------------ registry

const cache = new Map<string, TreeModel>();

function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (g.index) return g;
  const m = mergeVertices(g);
  m.boundingBox = g.boundingBox;
  m.boundingSphere = g.boundingSphere;
  g.dispose();
  return m;
}

export function makeTree(species: TreeSpecies, variant = 0): TreeModel {
  const v = ((variant % TREE_VARIANTS) + TREE_VARIANTS) % TREE_VARIANTS;
  const key = `${species}#${v}`;
  let m = cache.get(key);
  if (!m) {
    const r = new Rng(key);
    const body =
      species === 'umbrella_pine' ? umbrellaPine(r)
      : species === 'cypress' ? cypressModel(r)
      : species === 'plane' ? plane(r)
      : species === 'olive' ? olive(r)
      : species === 'laurel' ? laurel(r)
      : species === 'fig' ? fig(r)
      : species === 'oleander' ? oleander(r)
      : reeds(r);
    m = { species, variant: v, ...body };
    // The builders emit one vertex per triangle corner: share the identical ones (same triangles,
    // about half the vertex shader runs, which carry the wind sway).
    for (const part of [...m.near, ...m.far]) part.geometry = indexed(part.geometry);
    cache.set(key, m);
  }
  return m;
}
