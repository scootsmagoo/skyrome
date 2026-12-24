/**
 * City-specific data that is not in the atlas: local quarter character (overrides of the Augustan
 * regions' density / wealth), open spaces that must stay free of insulae, the landmarks whose
 * sightlines keep nearby blocks low, and which atlas landmarks are district markers rather than
 * buildings. All coordinates are REAL meters (atlas frame).
 */
import type { ShopKind } from '../../arch/fabric/shops';
import type { P2 } from '../terrain/heightmap';
import { WORLD_SCALE } from '../coords';

export interface Quarter {
  id: string;
  /** Polygon (real m) or a circle. */
  polygon?: readonly P2[];
  center?: P2;
  r?: number;
  density?: number;
  wealth?: number;
  /** Max storeys of insulae (Trajan's 60-foot limit allows 5–6). */
  maxStoreys?: number;
  horrea?: boolean;
  /** Yard surface. */
  yard?: 'dirt' | 'cobbles' | 'gravel';
}

/**
 * Quarters with a character of their own (sources: docs/research/topography-terrain.md §8,
 * society.md; the Augustan regions are too coarse for these).
 */
export const QUARTERS: Quarter[] = [
  // The Subura: the densest, noisiest tenements of the city (atlas district polygon).
  {
    id: 'subura', density: 0.97, wealth: 0.15, maxStoreys: 6, yard: 'dirt',
    polygon: [[200, -200], [330, -130], [520, -200], [700, -260], [760, -380], [900, -620], [820, -660], [640, -450], [520, -560], [380, -480], [250, -360]],
  },
  // The Carinae: old aristocratic houses on the Oppian's west slope.
  { id: 'carinae', center: [600, -30], r: 140, density: 0.55, wealth: 0.85, maxStoreys: 4, yard: 'gravel' },
  // Velabrum and the Vicus Tuscus: shops, warehouses (Horrea Agrippiana), oil and grain dealers.
  { id: 'velabrum', center: [-70, 330], r: 150, density: 0.9, wealth: 0.5, horrea: true, yard: 'cobbles' },
  // Argiletum backstreets: booksellers and cobblers.
  { id: 'argiletum', center: [330, -170], r: 110, density: 0.95, wealth: 0.35, maxStoreys: 6, yard: 'dirt' },
  // Riverside below the Aventine and the Emporium: warehouses and dockers.
  { id: 'emporium', center: [-780, 1250], r: 420, density: 0.8, wealth: 0.25, horrea: true, yard: 'dirt' },
  { id: 'portus', center: [-380, 300], r: 120, density: 0.85, wealth: 0.35, horrea: true, yard: 'cobbles' },
  // The Janiculum's lower slope: garden villas and vineyards above Transtiberim, not tenements.
  { id: 'janiculum-villas', center: [-1470, 480], r: 260, density: 0.35, wealth: 0.65, maxStoreys: 3, yard: 'gravel' },
  // The Vatican plain: imperial gardens, tombs along the roads, brick kilns and the (notoriously
  // bad) Vatican vineyards; suburban villas and farmsteads, not tenements.
  { id: 'ager-vaticanus', center: [-2050, -950], r: 760, density: 0.25, wealth: 0.5, maxStoreys: 2, yard: 'gravel' },
  // Transtiberim: the multi-ethnic port quarter of tanners, potters, millers and sailors.
  { id: 'transtiberim', center: [-860, 560], r: 420, density: 0.85, wealth: 0.3, maxStoreys: 5, yard: 'dirt' },
  // Aventine top: aristocrats and old temples (Trajan's own house).
  { id: 'aventine', center: [-180, 1020], r: 300, density: 0.55, wealth: 0.8, maxStoreys: 4, yard: 'gravel' },
  // Caelian: quiet, wealthy, domus with gardens.
  { id: 'caelian', center: [950, 700], r: 380, density: 0.5, wealth: 0.85, maxStoreys: 4, yard: 'gravel' },
  // Transtiberim riverside: tanners, potters, sailors; dense.
  { id: 'transtiberim', center: [-850, 500], r: 450, density: 0.9, wealth: 0.3, maxStoreys: 6, yard: 'dirt' },
  // Campus Martius insulae in the river bend.
  { id: 'campus-bend', center: [-1150, -350], r: 380, density: 0.85, wealth: 0.4, yard: 'cobbles' },
];

/**
 * The burned shop of chapter 2, in the row on the west side of the Vicus Tuscus (burnedShop.ts builds it, src/content places
 * the people and the things in it). Game m: `o` the middle of its front on the property line, `u` along the street (south),
 * `v` in from it. The shell is 2 x `w` wide and `d` deep; a passage beside it goes through to the yard behind, and an alley
 * from there to the lane at the block's back. `ground`: all of that, cut out of the block, in (u, v).
 */
export const BURNED_SHOP = {
  o: [-21.83, 169.78] as P2, u: [-0.4657, 0.885] as P2, v: [-0.885, -0.4657] as P2, w: 4.4, d: 8.6,
  ground: [[-4.5, -2.5], [6.5, -2.5], [6.5, 32], [3.1, 32], [3.1, 14.6], [-4.5, 14.6]] as P2[],
};
/** A point of the burned shop's frame in the world (game m): `a` along the street, `b` in from it. */
export function shopPoint(a: number, b: number): P2 {
  const { o, u, v } = BURNED_SHOP;
  return [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b];
}
/** Where the Mouse sits ('taberna-collapsa'), in the shop's frame. */
export const SHOP_SEAT: P2 = [0, 4.2];
/** From 'taberna-collapsa' to a point of the shop's frame, as the world offset the content's places take. */
export function fromSeat(a: number, b: number): { dx: number; dz: number } {
  const p = shopPoint(a, b), q = shopPoint(...SHOP_SEAT);
  return { dx: p[0] - q[0], dz: p[1] - q[1] };
}

/**
 * Ground the story stands on: the places where an actor of the golden path spawns or waits on the
 * street side, not inside a landmark (the burned taberna where Mus and his knife-men wait, the Marii's
 * house where Festus' mother is). Real m, radius in game m. The planner leaves each as open ground
 * (no block, so no house stands on the spot) whatever the streets round it do: the street layout
 * moves when a road is bent, and a spawn inside a house wall is a fight that never starts.
 */
export const PINNED_OPEN: { id: string; at: P2; r: number; poly?: P2[] }[] = [
  { id: 'taberna-collapsa', at: [shopPoint(...SHOP_SEAT)[0] / WORLD_SCALE, shopPoint(...SHOP_SEAT)[1] / WORLD_SCALE], r: 3, poly: BURNED_SHOP.ground.map(([a, b]) => shopPoint(a, b)) },
  { id: 'insula-mariorum', at: [-82, 345], r: 8 },
];

/**
 * Shops the story names, in the city's own shop rooms: the open shop whose front's middle is within `r` of the
 * place is of this kind, whatever the dice say (tests/city-named-shops.test.ts holds the places against the plan).
 * Game metres. `sit`: where its keeper sits, on the shop's floor, and the way he faces.
 */
export const NAMED_SHOPS: { id: string; kind: ShopKind; x: number; z: number; r: number; sit: { x: number; y: number; z: number; heading: number } }[] = [
  { id: 'taberna-tryphonis', kind: 'bookseller', x: -2.9, z: 100.7, r: 1.5, sit: { x: -4.63, y: 8.07, z: 99.7, heading: 1.15 } },
];

export function namedShop(x: number, z: number): ShopKind | undefined {
  return NAMED_SHOPS.find((s) => Math.hypot(s.x - x, s.z - z) < s.r)?.kind;
}

/**
 * Places of the story set back from their street (a shrine, a bakery's door, a bench of litter-bearers): each has a
 * small square of its own, open to the nearest street, cut out of the block (plan.ts). Without it a house stands on the
 * place (tests/content-world.test.ts holds everything the content places against the houses). Real m; half the width in game m.
 */
export const STORY_GROUND: { id: string; at: P2; r: number }[] = [
  { id: 'compitum-circi', at: [304, 755], r: 4 },
  { id: 'compitum-velabri', at: [-125, 355], r: 4.5 },
  { id: 'compitum-acili', at: [455, 125], r: 3.5 },
  { id: 'excubitorium-velabri', at: [-110, 300], r: 5 },
  { id: 'pistrinum-velabri', at: [-95, 395], r: 5 },
  { id: 'fullonica-velabri', at: [-150, 320], r: 5 },
  { id: 'fullonica-suburana', at: [620, -250], r: 5 },
  { id: 'caupona-carcerum', at: [-175, 520], r: 5 },
  { id: 'taberna-armorum', at: [478, 268], r: 4 },
  { id: 'lectica-statio-metae', at: [540, 300], r: 4 },
  { id: 'domus-vettii', at: [545, -30], r: 4 },
  { id: 'via-augur', at: [-25, 511], r: 3.5 },
  { id: 'temple-mercury', at: [232, 978], r: 6 },
  { id: 'forum-boarium', at: [-272.4, 310], r: 3 },
  { id: 'portus-tiberinus', at: [-460, 259], r: 3 },
  { id: 'forum-holitorium', at: [-285.6, 126.2], r: 3.5 },
  { id: 'ctn-moneta-metae', at: [533, 260.3], r: 2.5 },
  { id: 'ctn-moneta-velabri', at: [-140.3, 379], r: 2.5 },
  // (stations of the crowd: the lamp-seller, the popina's keeper, the baker at the mill, the end of the dole's queue)
  { id: 'st-circus-figlinae', at: [352.4, 790.8], r: 2 },
  { id: 'st-subura-thermopolium', at: [300, -131], r: 2.5 },
  { id: 'st-subura-pistrinum', at: [1009.3, -701.5], r: 2.5 },
  { id: 'st-minucia-frumentatio', at: [-529.6, -318.1], r: 1.5 },
];

/**
 * Open spaces with no insulae (polygons in REAL m): the Forum basin and the open ground of the
 * imperial fora. Landmarks stand inside them; the rest is paving for the landmark crews.
 */
export const OPEN_SPACES: { id: string; kind: 'plaza' | 'grove'; polygon: readonly P2[] }[] = [
  { id: 'forum-romanum', kind: 'plaza', polygon: [[-30, -40], [60, -75], [150, -40], [250, 40], [330, 150], [250, 180], [150, 150], [60, 150], [0, 90], [-40, 40]] },
  { id: 'trajan-forum', kind: 'plaza', polygon: [[-60, -430], [90, -470], [200, -330], [150, -230], [20, -200], [-80, -290]] },
  // Area Capitolina and the Arx: temple precincts and the sacred groves ("inter duos lucos").
  { id: 'area-capitolina', kind: 'grove', polygon: [[-250, 120], [-220, 140], [-160, 125], [-125, 90], [-115, 50], [-120, 30], [-150, 20], [-175, -5], [-215, -12], [-245, 10], [-252, 45]] },
  { id: 'arx', kind: 'grove', polygon: [[-35, -180], [-60, -215], [-90, -220], [-120, -205], [-140, -160], [-130, -140], [-90, -95], [-60, -105], [-45, -120]] },
  // The Janiculum crest round the Aqua Traiana's castellum and the head of the mill race: pines,
  // cypresses and open ground, the city spread out below.
  { id: 'janiculum-crest', kind: 'grove', polygon: [[-1780, 330], [-1700, 300], [-1600, 330], [-1560, 420], [-1580, 520], [-1660, 560], [-1760, 530], [-1800, 430]] },
];

/** Atlas landmarks that are district anchors (areas full of ordinary houses), not buildings. */
export const DISTRICT_LANDMARKS = new Set(['subura', 'jewish-transtiberim']);

/**
 * What a district anchor does build (the Subura's crossroads shrine, basin and notice board; the
 * synagogue's court) stands among the houses: its ground, game m along the landmark's own axes, is kept
 * clear of them (plan.ts), or it ends up inside an insula.
 */
export const MARKER_GROUND: Readonly<Record<string, { w: number; d: number }>> = { subura: { w: 8, d: 8 }, 'jewish-transtiberim': { w: 24, d: 28 } };

/** Atlas landmarks whose ground stays wild / wooded rather than paved. */
export const WILD_LANDMARKS = new Set(['tarpeian-rock', 'asylum', 'monte-testaccio', 'vatican-necropolis', 'lucus-furrinae', 'camenae-grove', 'adonaea']);

/**
 * Landmarks whose sightlines must survive (GDD §12.3): within 150 game m, blocks stay 2–4 storeys.
 * Every priority-1 landmark taller than 20 m (real) also counts.
 */
export const SIGHTLINE_LANDMARKS = new Set([
  'temple-jupiter-capitolinus', 'colosseum', 'column-trajan', 'colossus-sol', 'domus-augustana', 'basilica-ulpia', 'circus-maximus',
]);

/** GDD §12.3 radius (game m) around a major landmark inside which blocks stay ≤ 4 storeys. */
export const SIGHTLINE_RADIUS = 150;

/** Aqueducts left out on purpose (GDD E1: no Janiculum water-mills in 113). */
export const SKIPPED_AQUEDUCTS = new Set(['janiculum-mill-race']);

/**
 * Streets the city adds where the atlas has a gap the game needs (REAL meters, atlas Road shape).
 * The atlas ends the Via Appia at the Porta Capena and starts the valley roads ~150 m inside it,
 * so nothing led from the gate (the spawn) into the city: the road through the gate forks to the
 * street under the Palatine (N side of the Circus, and the triumphal road to the Colosseum) and to
 * the street under the Aventine (S side of the Circus).
 */
export const EXTRA_ROADS: { id: string; name: string; kind: 'via' | 'clivus' | 'vicus' | 'street'; width: number; paving: 'basalt' | 'gravel' | 'dirt'; points: readonly P2[] }[] = [
  { id: 'porta-capena-intra', name: 'Road inside the Porta Capena', kind: 'street', width: 8, paving: 'basalt', points: [[507, 955], [472, 912], [436, 868], [410, 835]] },
  { id: 'porta-capena-circus-south', name: 'Road from the Porta Capena to the Aventine side of the Circus', kind: 'street', width: 5, paving: 'basalt', points: [[472, 912], [420, 940], [370, 968], [330, 990]] },
];

/**
 * The golden path (GDD §17.2: Porta Capena → Circus valley → Velabrum → Vicus Tuscus → Forum)
 * and the Via Appia outside the gate where the player spawns. Blocks within `r` (real m) of these
 * lines are always built (no garden lots), packed with shops, and dressed with more lamps, stalls
 * and street furniture: the first minutes of the game must never cross empty ground.
 */
export const CORRIDORS: { id: string; points: readonly P2[]; r: number; density: number; wealth: number }[] = [
  { id: 'via-appia-suburb', points: [[507, 955], [560, 1030], [620, 1110], [700, 1185]], r: 70, density: 0.92, wealth: 0.35 },
  { id: 'capena-valley', points: [[507, 955], [472, 912], [436, 868], [406, 840], [156, 657], [-96, 471], [-180, 398]], r: 75, density: 0.95, wealth: 0.45 },
  { id: 'circus-south', points: [[472, 912], [370, 968], [330, 990], [239, 949], [119, 855], [-1, 773], [-70, 703], [-150, 640]], r: 60, density: 0.9, wealth: 0.4 },
  { id: 'velabrum-tuscus', points: [[-150, 560], [-73, 452], [-45, 311], [45, 140], [66, 131], [97, 62]], r: 75, density: 0.95, wealth: 0.5 },
  { id: 'velabrum-pons-aemilius', points: [[-60, 380], [-150, 368], [-260, 362], [-340, 352]], r: 55, density: 0.92, wealth: 0.45 },
  { id: 'triumphal-road', points: [[410, 835], [490, 459], [501, 432], [512, 330]], r: 55, density: 0.85, wealth: 0.5 },
];
