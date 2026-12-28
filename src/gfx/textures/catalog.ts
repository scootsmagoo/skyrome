/**
 * How each material id is textured: which photo set (public/textures/<set>/) or procedural
 * canvas generator it uses, how big one texture repeat is in the real world, and how much
 * large-scale variation the shader adds. Pure data — no DOM, safe to import in tests.
 */
import type { MaterialId } from '../materialIds';
import type { AshlarSpec } from './stonePatch';
import statsJson from './stats.gen.json';

/**
 * Geometry UVs are world-scale: `boxProjectUVs` (MeshBuilder's default `uvScale` of 2) gives one
 * UV unit per 2 m. Generators that write their own UVs ('keep') must use the same convention.
 */
export const UV_METERS = 2;

/** Photo texture sets downloaded by tools/fetch-textures.mjs. */
export type TextureSetId =
  | 'marble'
  | 'marble_veined'
  | 'tufa'
  | 'peperino'
  | 'basalt'
  | 'rock'
  | 'concrete'
  | 'plaster'
  | 'roof_tile'
  | 'wood'
  | 'wood_dark'
  | 'paving_basalt'
  | 'paving_travertine'
  | 'cobbles'
  | 'gravel'
  | 'dirt'
  | 'grass'
  | 'dry_grass'
  | 'sand'
  | 'mud'
  | 'bark'
  | 'wall_decal'
  | 'leaves';

/** Canvas generators in procedural.ts. */
export type ProceduralId = 'fabric' | 'mosaic' | 'stucco' | 'gilded' | 'bronze' | 'metal' | 'porphyry' | 'reticulatum' | 'testaceum' | 'travertine' | 'foliage';

export interface MaterialRecipe {
  set?: TextureSetId;
  proc?: ProceduralId;
  /** Real-world meters covered by one texture repeat: a number, or [u, v] for anisotropic tiling. */
  tile?: number | [number, number];
  /** Normal map strength (Three's normalScale). Default 1. */
  normal?: number;
  /** Amplitude of the world-space albedo variation that breaks up tiling (0 = off). */
  macro?: number;
  /** Blend a second, rotated sample of the albedo map by a noise mask (natural ground only). */
  detile?: boolean;
  /** Scale the tint so the texture's average albedo matches MATERIAL_BASE's color. Default true. */
  normalize?: boolean;
  /** Override the base roughness from MATERIAL_BASE. */
  roughness?: number;
  /** Strength of the ARM map's ambient occlusion. Default 1. */
  ao?: number;
  /** Albedo-map contrast around its mean (1 = as scanned). Photo sets only. */
  contrast?: number;
  /** Weathering on walls: street grime at the foot, rain streaks (0 = off; ~1 for plaster). */
  weather?: number;
  /** Detail-normal layer (the normal map again at ~5x, fading past ~18 m). Default 0.9 with a normal map. */
  detail?: number;
  /** Per-stone albedo mottling amplitude. Default 1.4 × macro. */
  mottle?: number;
  /** Polished, lightened traffic-wear patches on flat paving (0 = off). */
  wear?: number;
  /** Fine courses: how much of the picture's contrast is gone by 45 m, where they are thinner than a pixel (0 = off). */
  calm?: number;
  /** Fine grain bump near the camera (0 = off; ~1 for rough stone and plaster). */
  grain?: number;
  /** Street paving: earth fills the joints and creeps over the edges where the paving comes down to the ground (0 = off). */
  edge?: number;
  /** A house front: its paint fades high up (needs `weather`). */
  facade?: boolean;
  /** What the wall is built of, for what its sheet cannot hold: bricks, courses and repairs, or the trowel's waves (needs `weather`). */
  wall?: 'plaster' | 'brick';
  /** Marble: how much of its polish it has kept (0..1). It goes matt and honey-coloured where weather has worked on it. */
  polish?: number;
  /** Polished by use: the roughness map's value of a worn stone and of a dull one, the polish's roughness, strength 0..1. */
  shine?: readonly [number, number, number, number];
  /** A decal cut from the `wall_decal` atlas: a lit patch of wall, or a stain that only darkens. */
  decal?: 'damage' | 'stain';
  /** Leaf sprays cut out of the `leaves` atlas (leafPatch.ts): colour and outline, no other map. */
  leaf?: boolean;
  /** Damp patches, clear puddles and smudges on flat ground (0 = off; ~1 for streets). */
  puddle?: number;
  /** Cut into blocks with joints, each block its own piece of the stone (stonePatch.ts). */
  ashlar?: AshlarSpec;
  /** Colour (sRGB hex) and strength of the albedo map's dark veins. Photo sets only. */
  vein?: { color: number; amount: number };
}

/** sRGB of the trodden earth of the town: the terrain's dirt layer and the earth between the street stones. */
export const STREET_EARTH = 0x877760;

export const MATERIAL_RECIPES: Record<MaterialId, MaterialRecipe> = {
  // stone
  // White marble's scanned veining is softened (contrast) so forms in shade read before the veins.
  marble: { set: 'marble', tile: 2.4, normal: 0.6, macro: 0.05, contrast: 0.55, weather: 0.15, mottle: 0.05, grain: 0.2, polish: 1 },
  // The same stone as wall masonry (Luna blocks in 0.6 m courses): MeshBuilder.box picks it for wall-sized boxes.
  marble_ashlar: { set: 'marble', tile: 2.4, normal: 0.6, macro: 0.05, contrast: 0.6, weather: 0.2, mottle: 0.04, grain: 0.25, polish: 0.6, ashlar: { block: [1.5, 0.6], joint: 0.012, tone: 0.1 } },
  // (a vein of no strength: the three veined marbles share their programs)
  marble_veined: { set: 'marble_veined', tile: 2.4, normal: 0.6, macro: 0.05, contrast: 0.6, weather: 0.15, polish: 1, vein: { color: 0, amount: 0 } },
  marble_giallo: { set: 'marble_veined', tile: 1.6, normal: 0.6, macro: 0.08, contrast: 0.7, weather: 0.1, polish: 1, vein: { color: 0x9c4a2c, amount: 0.7 } },
  marble_pavonazzetto: { set: 'marble_veined', tile: 2.0, normal: 0.6, macro: 0.05, contrast: 0.6, weather: 0.1, polish: 1, vein: { color: 0x5e3350, amount: 0.8 } },
  porphyry: { proc: 'porphyry', tile: 0.8, macro: 0.04 },
  // Procedural travertine (laminae, voids along the bedding), drawn for a 2.4 × 1.2 m repeat and cut
  // into blocks by the shader: smooth as in AD 113 (the pockmarks are medieval).
  travertine: { proc: 'travertine', tile: [2.4, 1.2], normal: 0.5, macro: 0.07, weather: 0.35, grain: 0.5, ashlar: { block: [1.5, 0.6], joint: 0.01, tone: 0.09 } },
  tufa: { set: 'tufa', tile: 2.0, macro: 0.08, contrast: 0.6, weather: 0.45, grain: 1, ashlar: { block: [1.3, 0.6], joint: 0.018, tone: 0.13 } },
  peperino: { set: 'peperino', tile: 1.6, macro: 0.06, contrast: 0.7, weather: 0.45, grain: 1, ashlar: { block: [1.4, 0.6], joint: 0.014, tone: 0.1 } },
  basalt: { set: 'basalt', tile: 2.0, macro: 0.08, weather: 0.4, grain: 1 },
  rock: { set: 'rock', tile: 3.5, macro: 0.12, detile: true, grain: 1.2 },
  // masonry / plaster
  // Procedural opus testaceum (long thin bricks in thick mortar); the photo set was modern brick.
  // Not normalised: a tint would turn the grey mortar red. MATERIAL_BASE.brick is the texture's mean.
  brick: { proc: 'testaceum', tile: 2.4, normalize: false, macro: 0.1, mottle: 0, calm: 0.6, normal: 0.65, weather: 0.8, detail: 0, grain: 0.4, facade: true, wall: 'brick' },
  reticulatum: { proc: 'reticulatum', tile: 0.85, macro: 0.08, weather: 0.6 },
  concrete: { set: 'concrete', tile: 2.2, macro: 0.1, weather: 0.8, grain: 1 },
  plaster_white: { set: 'plaster', tile: 2.5, macro: 0.06, normal: 0.1, contrast: 0.4, detail: 0, mottle: 0.03, weather: 1, grain: 0.08, facade: true, wall: 'plaster' },
  plaster_cream: { set: 'plaster', tile: 2.5, macro: 0.07, normal: 0.1, contrast: 0.4, detail: 0, mottle: 0.03, weather: 1, grain: 0.08, facade: true, wall: 'plaster' },
  plaster_ochre: { set: 'plaster', tile: 2.5, macro: 0.08, normal: 0.1, contrast: 0.4, detail: 0, mottle: 0.03, weather: 1, grain: 0.08, facade: true, wall: 'plaster' },
  plaster_red: { set: 'plaster', tile: 2.5, macro: 0.08, normal: 0.1, contrast: 0.4, detail: 0, mottle: 0.03, weather: 0.9, grain: 0.08, facade: true, wall: 'plaster' },
  plaster_dark: { set: 'plaster', tile: 2.5, macro: 0.06, normal: 0.1, contrast: 0.4, detail: 0, mottle: 0.03, weather: 0.6, grain: 0.08, facade: true, wall: 'plaster' },
  stucco_painted: { proc: 'stucco', tile: [3.2, 3.2], macro: 0.04, normalize: false, weather: 0.8 },
  // roofs & metal
  // Drawn by tools/roof-tiles.py in step with the ribs and courses of arch/fabric/roof.ts.
  roof_tile: { set: 'roof_tile', tile: 3.36, macro: 0.12, detail: 0, grain: 0.5 },
  gilded_bronze: { proc: 'gilded', tile: 1.2, normalize: false, roughness: 0.23 },
  bronze: { proc: 'bronze', tile: 1.2, normalize: false, roughness: 0.3 },
  iron: { proc: 'metal', tile: 1.0 },
  lead: { proc: 'metal', tile: 1.5 },
  terracotta: { set: 'plaster', tile: 1.5, normal: 0.5, macro: 0.16, roughness: 0.92 },
  // wood & fabric
  wood: { set: 'wood', tile: 1.8, macro: 0.08, weather: 0.4, detail: 0 },
  wood_dark: { set: 'wood_dark', tile: 2.0, macro: 0.06, weather: 0.3, detail: 0 },
  wood_painted: { set: 'wood', tile: 1.8, macro: 0.06, weather: 0.5, detail: 0 },
  fabric_white: { proc: 'fabric', tile: 0.6 },
  fabric_red: { proc: 'fabric', tile: 0.6 },
  fabric_purple: { proc: 'fabric', tile: 0.6 },
  fabric_ochre: { proc: 'fabric', tile: 0.6 },
  fabric_blue: { proc: 'fabric', tile: 0.6 },
  // ground
  // paving_basalt (blocks of 45-90 cm, 5 m repeat) and paving_travertine (slabs of 1.2-2.7 m, 7.5 m repeat) are made by
  // tools/ground-textures.py; not normalised: their colours are as meant. Cobbles are fist-and-a-half stones (2.4 m repeat).
  paving_basalt: { set: 'paving_basalt', tile: 5, normalize: false, roughness: 0.62, macro: 0.1, mottle: 0.05, wear: 0.4, grain: 0.35, detail: 0.35, puddle: 0.5, edge: 1, shine: [0.6, 0.78, 0.32, 0.9] },
  // The slabs' polish and wear are drawn per slab, so no streaky shader wear.
  paving_travertine: { set: 'paving_travertine', tile: 7.5, normalize: false, macro: 0.09, mottle: 0.05, grain: 0.4, detail: 0.4, puddle: 0.12, shine: [0.58, 0.8, 0.3, 0.9] },
  cobbles: { set: 'cobbles', tile: 2.4, macro: 0.1, wear: 0.5, grain: 0.7, puddle: 0.5, edge: 1, shine: [0.45, 0.7, 0.4, 0.7] },
  gravel: { set: 'gravel', tile: 3, macro: 0.1, detile: true, puddle: 0.4, edge: 1 },
  dirt: { set: 'dirt', tile: 2.8, macro: 0.12, detile: true, puddle: 0.3, edge: 1 },
  grass: { set: 'grass', tile: 2.4, macro: 0.14, detile: true },
  dry_grass: { set: 'dry_grass', tile: 2.2, macro: 0.12, detile: true },
  bank_grass: { set: 'dry_grass', tile: 3.4, macro: 0.14, detile: true },
  sand: { set: 'sand', tile: 1.8, macro: 0.08, detile: true },
  mud: { set: 'mud', tile: 1.5, macro: 0.1, detile: true, puddle: 0.6 },
  // nature
  bark: { set: 'bark', tile: 1.4, macro: 0.06 },
  foliage_pine: { proc: 'foliage', tile: 1.2, macro: 0.12 },
  foliage_cypress: { proc: 'foliage', tile: 1.0, macro: 0.1 },
  foliage_broad: { proc: 'foliage', tile: 1.4, macro: 0.12 },
  foliage_olive: { proc: 'foliage', tile: 1.2, macro: 0.12 },
  // misc
  water: {},
  mosaic: { proc: 'mosaic', tile: 2.0, normalize: false, macro: 0.03 },
  black: {},
  interior: {},
  glow_fire: {},
  wall_damage: { decal: 'damage', weather: 1 },
  wall_stain: { decal: 'stain' },
  foliage_leaves: { leaf: true },
};

export interface TextureStats {
  source: string;
  /** Average albedo in linear RGB. */
  albedo: number[];
  /** Average roughness (ARM green channel). */
  roughness: number;
}

export const TEXTURE_STATS = statsJson as Record<TextureSetId, TextureStats>;

/** Texture repeat (per UV unit) that makes a recipe appear at its real-world size. */
export function repeatFor(recipe: MaterialRecipe): [number, number] {
  const t = recipe.tile ?? UV_METERS;
  const [tu, tv] = typeof t === 'number' ? [t, t] : t;
  return [UV_METERS / tu, UV_METERS / tv];
}

/**
 * Per-channel multiplier (linear RGB) that maps a texture whose average albedo is `avg` onto the
 * target base colour `target` (also linear). Clamped so near-black channels can't explode.
 */
export function tintFor(avg: readonly number[], target: readonly number[], lo = 0.15, hi = 6): [number, number, number] {
  const f = (i: number) => Math.min(hi, Math.max(lo, target[i] / Math.max(1e-4, avg[i])));
  return [f(0), f(1), f(2)];
}

/** Base roughness scaled by the inverse of the roughness map's mean, so the average matches. */
export function roughnessFactor(baseRoughness: number, mapMean: number): number {
  return Math.min(3, baseRoughness / Math.max(0.05, mapMean));
}
