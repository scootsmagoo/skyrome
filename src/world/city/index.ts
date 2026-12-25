/**
 * The city fabric of Rome (AD 113): streets, blocks of insulae / domus / shops / horrea, Servian
 * wall remnants and gates, aqueduct arcades, gardens and trees, street furniture, and the street
 * graph for NPC navigation (`game.streets`).
 *
 * Pipeline: plan.ts (pure planning over a class raster) → far massing for every block (massing.ts)
 * → street work per cell (roads.ts) → walls / gates / aqueducts (monuments.ts) → trees and grass
 * → street graph (network.ts) → CityStreamer (lazy detail near the player).
 *
 * Every block and street of the city is built in full near the player, wherever they walk
 * (`wholeCity`); the open country beyond the core keeps the terrain's own dressing. Colliders of the
 * trees, walls and arcades exist only near the player (ProximityColliders), a building's with its
 * full level. The city tells the terrain dressing which ground it dresses itself
 * (`coversGround`, `ownsTrees`).
 */
import { FountainSpray, clearSpray } from './spray';
import * as THREE from 'three';
import type { Game } from '../../core/Game';
import type * as Atlas from '../../data/atlas';
import { interiorLamp, whenTexturesLoaded } from '../../gfx/materials';
import { GrassField } from '../../arch/vegetation/Grass';
import { vegetation } from '../../arch/vegetation/system';
import type { Spot } from '../../arch/fabric/types';
import { WORLD_SCALE, toGame } from '../coords';
import type { Heightmap } from '../terrain/heightmap';
import { BatchPool } from './batches';
import { renderBreakdown } from './debug';
import { auditReach, auditRoadEnds, summarizeRoadEnds } from './audit';
import { COATED, FlatSoup, blockFarGeometry, layoutBlock, ribbon } from './massing';
import { buildMonuments } from './monuments';
import { buildStreetGraph, type StreetGraph } from './network';
import { detailArea, inRects, planCity, rectsBounds, scaleBounds, type Bounds, type CityPlan } from './plan';
import { K } from './raster';
import { drawBurnedShop } from './burnedShop';
import { commonsDiscs, planOpenGround } from './commons';
import { houseFronts, PIECE_R, planPieces, plotDiscs } from './forecourtPieces';
import { drawPiece, pieceSpots, pieceTrees } from './forecourtsDraw';
import { drawFence, drawPlot, drawRock, drawTerrace, plotTrees } from './commonsDraw';
import { BURNED_SHOP, shopPoint } from './data';
import { cellAdder, cellKey, cityPavedAt, countryVerge, pavedLines, streetWork, townGround } from './roads';
import { CityLamps } from './lamps';
import { lifeWork, torchFlames, torchLamp } from './life';
import { CityStreamer, addColliders, type BlockRec, type CellRec } from './streamer';
import type { ColliderSpec } from '../../gfx/MeshBuilder';
import type { RAPIER } from '../../core/Physics';
import { ProximityColliders, type ColliderHost } from './proximity';
import { TreeLayer } from './trees';
import { placeTrees } from './vegetation';
import { quayTest } from '../terrain/riverbanks';
import { lite } from '../../gfx/mobileLite';
import { clearUp, collectSoon } from '../../gfx/collect';
import { uploadBatchesNow } from './uploadNow';

export interface CityService {
  plan: CityPlan;
  pool: BatchPool;
  streamer: CityStreamer;
  lamps: CityLamps;
  trees: TreeLayer;
  grass: GrassField | null;
  /** Exact NPC spots of a block once its full detail has been built (else null). */
  blockSpots(blockId: string): Spot[] | null;
  /** Ground class at a game position (see raster.ts `K`). */
  classAt(x: number, z: number): number;
  /**
   * Does the city dress this ground itself (streets, squares, aprons, yards, blocks and walls, and
   * in its detail area also the grass and trees of the open ground)? The terrain dressing
   * (terrain/dress.ts) plants no grass, stones, kerbs or trees there. Landmark footprints and the
   * river are left to their own builders.
   */
  coversGround(x: number, z: number): boolean;
  /** The grassy side of a paved country road (roads.ts `countryVerge`): covered ground, but tufts grow there. */
  verge(x: number, z: number): boolean;
  /** Does the city plant the trees here (gardens, slopes and scraps of its regions)? */
  ownsTrees(x: number, z: number): boolean;
  /** Live city colliders near the player (debug / tests). */
  colliders(): { trees: number; monuments: number };
  /** Build everything due around a position now (after a teleport). */
  prime(pos: THREE.Vector3Like): void;
  stats: Record<string, number>;
}

declare module '../../core/Game' {
  interface Game {
    city: CityService;
    streets: StreetGraph;
  }
}

export type { StreetGraph } from './network';

/**
 * The game's plan. Every block of it is detailed and every street is laid: all of it is built lazily near the player
 * (streamer.ts), so how far the detail reaches costs the boot next to nothing (the plan's work items are closures).
 * `bounds`: plan only this much of the city (phones). `inHome`: round the core and along the golden path (+ 60 m), where the
 * city plants the open ground too, thicker (grass, trees); beyond, the gardens, slopes and the countryside are the
 * terrain dressing's (terrain/dress.ts).
 */
export function wholeCity(atlas: typeof Atlas, hm: Heightmap, opts: { bounds?: Bounds; detourRoads?: boolean; closeStubs?: boolean } = {}) {
  const area = opts.bounds ?? scaleBounds(atlas.CITY_BOUNDS);
  const plan = planCity(atlas, hm, { detailBounds: area, corridorDetail: null, detourRoads: opts.detourRoads, closeStubs: opts.closeStubs, bounds: opts.bounds });
  const homeRects = detailArea(scaleBounds(atlas.CORE_BOUNDS, 150), 150, (atlas.DETAIL_REGIONS ?? []).map((r) => scaleBounds(r)))
    .map((b) => ({ minX: b.minX - 60, minZ: b.minZ - 60, maxX: b.maxX + 60, maxZ: b.maxZ + 60 }));
  return {
    plan,
    area,
    homeRects,
    inHome: (x: number, z: number) => inRects(homeRects, x, z),
    inPlan: (x: number, z: number) => x >= area.minX && x <= area.maxX && z >= area.minZ && z <= area.maxZ,
  };
}

export async function buildCity(
  game: Game,
  atlas: typeof Atlas,
  hm: Heightmap,
  opts: { extent: 'core' | 'city'; onProgress?: (f: number, label: string) => void; spawn?: THREE.Vector3Like; /** Where people stand and quests happen (game m): kept clear of street furniture. */ places?: readonly [number, number][] },
): Promise<void> {
  const report = opts.onProgress ?? (() => {});
  // `?city=0` skips the fabric (for measuring the rest of the world without it).
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('city') === '0') return;
  const T = performance.now();
  const stats: Record<string, number> = {};
  const H = (x: number, z: number) => hm.heightAt(x, z);
  const cityBounds = scaleBounds(atlas.CITY_BOUNDS);

  // ---- 1. plan
  // ?detour=0: the atlas roads as they are, through the buildings (A/B for the M5a road work).
  const detourRoads = typeof location === 'undefined' || new URLSearchParams(location.search).get('detour') !== '0';
  // Phones (gfx/mobileLite `area`): the plan, and so the far massing and streets, only within 450 m of the core.
  const { plan, area, inPlan, inHome, homeRects } = wholeCity(atlas, hm, { bounds: opts.extent === 'core' && lite.area ? scaleBounds(atlas.CORE_BOUNDS, 450) : undefined, detourRoads });
  // What is on the open ground between the blocks (the ground's wear follows its paths).
  const commons = planOpenGround(plan, opts.places);
  stats.commons = commons.plots.length;
  // Trodden earth wherever the town stands: the terrain paints the ground between streets and houses.
  game.terrain?.markTown(townGround(plan));
  game.terrain?.markRoads(pavedLines(plan));
  stats.planMs = performance.now() - T;
  report(0.2, 'Laying out the vici');
  await tick();

  // ---- 2. far massing for every block
  // Batches start small: half of the ~90 hold a few hundred to a few thousand vertices, and at the
  // old 8192 they were 8 MB of empty capacity on the CPU and the GPU (memory audit, phase 3).
  const pool = new BatchPool(game.scene, { verts: 2048, streetEdge: true, tinted: COATED });
  const farMat = massingMaterial();
  const farBatch = pool.get(farMat, false, true);
  const blocks: BlockRec[] = [];
  let t = performance.now();
  for (const blk of plan.blocks) {
    const layout = blk.kind === 'built' || blk.walled ? layoutBlock(blk, H) : null;
    const geo = blockFarGeometry(blk, layout, H);
    const far = geo.getAttribute('position').count ? pool.handle([farBatch.add(geo)]) : null;
    blocks.push({ blk, layout, far, levels: {}, colliders: null, spots: null, center: new THREE.Vector3(blk.centroid[0], H(blk.centroid[0], blk.centroid[1]), blk.centroid[1]), d: Infinity });
    collectSoon();
    if (performance.now() - t > 40) {
      report(0.2 + 0.3 * (blocks.length / plan.blocks.length), 'Raising the insulae');
      await tick();
      t = performance.now();
    }
  }
  stats.massingMs = performance.now() - T - stats.planMs;
  // Colliders of the walls and the trees exist only near the player (ProximityColliders): thousands of colliders minutes
  // away only cost Rapier time every step. (A building's come with its full level, streamer.ts.)
  const host: ColliderHost<RAPIER.Collider> = {
    add: (spec, owner) => addColliders(game, [spec], owner)[0],
    remove: (c) => game.physics.removeCollider(c),
  };

  // ---- 3. streets: the work items of every cell (built near the player), and a flat ribbon per street for afar
  const work = streetWork(plan, H, area, STREET_CELL);
  // Street life: stalls, goods, benches, statues and trees on the landmark frontages, washing
  // lines over the lanes (built with the street cells).
  const addWork = cellAdder(work.cells, STREET_CELL, inPlan);
  const life = lifeWork(plan, H, inPlan, addWork);
  work.spots.push(...life.spots);
  // The paved ground between the streets and the walls: what stands on it, clear of the story's places and of house fronts.
  const court = planPieces(plan, { clear: opts.places ?? [], busy: life.placed, fronts: houseFronts(blocks.flatMap((r) => r.layout?.lots ?? [])) });
  const pieces = court.pieces.filter((p) => inPlan(p.x, p.z)), trades = court.plots.filter((p) => inPlan(p.x, p.z));
  for (const p of trades) addWork(p.x, p.z, (b) => drawPlot(b, p, H), 'detail');
  for (const p of pieces) addWork(p.x, p.z, (b) => drawPiece(b, p, H), 'detail');
  work.spots.push(...pieceSpots(pieces, H));
  stats.forecourtPieces = pieces.length + trades.length;
  { // The burned shop of chapter 2 is no house of the blocks: a shell drawn with the street.
    const [x, z] = shopPoint(0, BURNED_SHOP.d / 2);
    if (inPlan(x, z)) addWork(x, z, (b) => drawBurnedShop(b, H), 'base');
  }
  for (const p of commons.plots) addWork(p.x, p.z, (b) => drawPlot(b, p, H), 'detail');
  for (const t of commons.terraces) addWork(t.line[0][0], t.line[0][1], (b) => drawTerrace(b, t, H), 'detail');
  for (const f of commons.fences) addWork(f.line[0][0], f.line[0][1], (b) => drawFence(b, f, H), 'detail');
  for (const r of commons.rocks) addWork(r.x, r.z, (b) => drawRock(b, r, H), 'detail');
  stats.lifeItems = Object.values(life.counts).reduce((a, b) => a + b, 0);
  const cells: CellRec[] = [];
  const size = STREET_CELL;
  const ribbons = new Map<string, FlatSoup>();
  for (const st of plan.streets) {
    if (st.kind === 'alley') continue; // trodden earth: the terrain itself
    const mid = st.points[Math.floor(st.points.length / 2)];
    const key = cellKey(mid[0], mid[1], size);
    let s = ribbons.get(key);
    if (!s) ribbons.set(key, (s = new FlatSoup()));
    s.color(st.kind === 'vicus' ? 'paving_basalt' : st.kind === 'lane' ? 'cobbles' : 'gravel', 0.95);
    ribbon(s, st.points, st.width, H, 0.2);
  }
  const keys = new Set([...work.cells.keys(), ...ribbons.keys()]);
  for (const key of keys) {
    const [ix, iz] = key.split(',').map(Number);
    const w = work.cells.get(key) ?? { key, cx: (ix + 0.5) * size, cz: (iz + 0.5) * size, items: [], detail: [] };
    const rib = ribbons.get(key);
    const far = rib && !rib.empty ? pool.handle([farBatch.add(rib.geometry())]) : null;
    cells.push({
      work: w, far, near: null, detail: null, d: Infinity,
      bounds: { minX: ix * size, minZ: iz * size, maxX: (ix + 1) * size, maxZ: (iz + 1) * size },
      y: H(w.cx, w.cz),
    });
  }
  // The far batch is complete: blocks and ribbons only show and hide from here on. Shrink it to its
  // live size and let its arrays go once uploaded (23 MB at the Forum, memory audit phase 3).
  farBatch.finish();
  await clearUp(); // (phones: the plan and the layouts leave half a gigabyte of small change)
  if (lite.flush) await uploadBatchesNow(game, [[farBatch.mesh]]);
  stats.streetWorkMs = performance.now() - T - stats.planMs - stats.massingMs;
  report(0.55, 'Paving the streets');
  await tick();

  // ---- 4. walls, gates, aqueducts
  // Wall, gate and arcade colliders near the player only (per ~120 m chunk).
  const monColliders = new ProximityColliders(host, { near: 90, far: 125 });
  const mon = buildMonuments(game, plan, hm, pool, {
    inDetail: (x, z) => plan.inDetail(x, z),
    colliders: (x, z, r, specs) => monColliders.add(x, z, r, () => specs, { city: 'monuments' }),
  });
  stats.monuments = mon.pieces;
  report(0.65, 'Raising the aqueducts');
  await tick();

  // ---- 5. trees and grass (vegetation materials clone the textured library materials)
  await whenTexturesLoaded().catch(() => {});
  const trees = new TreeLayer({ near: 45, far: 1000, thinFrom: 200, minKeep: 0.12 });
  const onQuay = quayTest(hm.features?.rivers ?? [], hm.features?.quays ?? []);
  for (const sp of placeTrees(plan, cityBounds, hm.waterLevelY, 31, inHome, inHome)) {
    if (sp.species === 'reeds' && onQuay(sp.x / WORLD_SCALE, sp.z / WORLD_SCALE)) continue; // (they came up through the paving)
    trees.add(sp.species, sp.x, H(sp.x, sp.z), sp.z, { scale: sp.scale });
  }
  for (const sp of [...life.trees, ...commons.trees, ...[...commons.plots, ...trades].flatMap(plotTrees), ...pieceTrees(pieces)]) trees.add(sp.species, sp.x, H(sp.x, sp.z), sp.z, { scale: sp.scale });
  const yardSpecies = ['fig', 'laurel', 'umbrella_pine', 'cypress', 'olive', 'fig'] as const;
  for (const r of blocks) {
    if (!r.layout) continue;
    r.layout.trees.forEach(([x, z], k) => trees.add(yardSpecies[(r.blk.seed + k) % yardSpecies.length], x, H(x, z), z, { scale: 0.7 + ((r.blk.seed >> (k + 3)) % 30) / 100 }));
  }
  game.scene.add(trees.build());
  // Trunk colliders near the player only (per 32 m cell of trees).
  const treeColliders = new ProximityColliders(host, { near: 60, far: 85 });
  for (const tg of trees.trunkGroups(32)) treeColliders.add(tg.x, tg.z, tg.r, tg.specs, { city: 'trees' });
  stats.trees = trees.total;
  const g = plan.grid;
  // A scrap beside a monument's margin or a square lies under their slabs.
  const bySlabs = (x: number, z: number) => [[-4, 0], [4, 0], [0, -4], [0, 4], [-3, -3], [3, 3], [3, -3], [-3, 3]].some(([a, b]) => ([K.MARGIN, K.PLAZA, K.PIAZZA] as number[]).includes(g.at(x + a, z + b)));
  const country = countryVerge(plan);
  const onVerge = (x: number, z: number) => country[g.index(x, z)] === 1 && !cityPavedAt(x, z);
  const grass = new GrassField(rectsBounds(homeRects), {
    heightAt: H,
    mask: (x, z) => {
      if (!inHome(x, z)) return false;
      const c = g.at(x, z);
      // Not on the paved landmark margins, nor in the town's scraps along the golden path.
      const grassy = c === K.GARDEN || c === K.STEEP || c === K.OUTSIDE || (c === K.SCRAP && (!plan.corridor(x, z) || commons.worn.has(g.index(x, z))) && !bySlabs(x, z)) || c === K.WALL || c === K.AQUEDUCT || (c === K.MARGIN && commons.worn.has(g.index(x, z))) || onVerge(x, z);
      if (commons.taken[g.index(x, z)] || plan.forecourts?.paved[g.index(x, z)]) return false;
      // Thinning out with the grass the terrain draws.
      return grassy && (!game.terrain || game.terrain.grassAt(x, z) > 0.25 + 0.5 * Math.abs(Math.sin(x * 12.9898 + z * 78.233)));
    },
    density: 1.0,
    flowers: 0.2,
    dryness: 0.5,
    fadeStart: 16,
    fadeEnd: 28,
  });
  game.scene.add(grass.build());
  const veg = vegetation(game);
  veg.addGrass(grass);
  game.addSystem({
    name: 'cityTrees',
    priority: 106,
    lateUpdate: () => {
      const scale = game.world?.distanceScale ?? 1;
      trees.update(game.camera, scale);
      // Colliders follow the player (the camera when there is none).
      const who = (game as Game & { player?: { position: THREE.Vector3 } }).player?.position ?? game.camera.position;
      treeColliders.update(who);
      monColliders.update(who);
      // Lamplit windows in the far massing follow the sky's lamp factor.
      const sky = (game as Game & { sky?: { lampFactor?: number } }).sky;
      farMat.userData.uLamp.value = sky?.lampFactor ?? 0;
      interiorLamp.value = sky?.lampFactor ?? 0;
      // Wall torches burn from dusk to dawn only.
      torchFlames().visible = (sky?.lampFactor ?? 1) > 0.05;
    },
  });
  report(0.8, 'Planting the gardens');
  await tick();

  // ---- 6. street graph. Its links are checked against the static colliders (landmarks, bridges,
  // quays, walls): Rapier only sees colliders in ray casts after a step, and nothing has stepped the
  // world during the load yet (no bodies exist, so one step moves nothing).
  game.physics.step(1 / 60);
  const graph = buildStreetGraph(plan, work, game, inPlan, { obstacles: [...trees.trunkDiscs(), ...pieces.filter((p) => PIECE_R[p.kind] > 0).map((p) => ({ x: p.x, z: p.z, r: PIECE_R[p.kind] })), ...[...commons.plots, ...trades].flatMap(plotDiscs), ...commonsDiscs(commons)] });
  game.streets = graph;
  stats.graphNodes = graph.nodes.length;
  await clearUp();

  // ---- 7. lamps (wall torches of the detailed blocks, shrine and fountain lamps, stall lamps)
  const lamps = game.addSystem(new CityLamps(game));
  for (const r of blocks) if (r.blk.detailed && r.layout) for (const t of r.layout.torches) lamps.add(torchLamp(t));
  for (const l of work.lamps) lamps.add(l);
  for (const l of life.lamps) lamps.add(l);
  stats.lamps = lamps.total;
  clearSpray();
  game.addSystem(new FountainSpray(game));

  // ---- 8. streamer
  // Dev overrides: ?cityNear=<m>&cityMid=<m>&cityLow=<m>&cityFar=<m>&cityMidShadows=0.
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const num = (k: string) => (q.get(k) ? Number(q.get(k)) : undefined);
  const streamer = game.addSystem(new CityStreamer(game, pool, blocks, cells, H, {
    ...(num('cityNear') ? { nearR: num('cityNear') } : {}),
    ...(num('cityMid') ? { midR: num('cityMid') } : {}),
    ...(num('cityLow') ? { lowR: num('cityLow') } : {}),
    ...(num('cityFar') ? { farMax: num('cityFar') } : {}),
    ...(q.get('cityMidShadows') === '0' ? { midShadows: false } : {}),
  }));
  const byId = new Map(blocks.map((b) => [b.blk.id, b]));
  const service: CityService = {
    plan, pool, streamer, lamps, trees, grass, stats,
    blockSpots: (id) => byId.get(id)?.spots ?? null,
    classAt: (x, z) => g.at(x, z),
    coversGround: (x, z) => coversGround(plan, inHome, x, z),
    verge: onVerge,
    ownsTrees: (x, z) => ownsTrees(plan, inHome, x, z),
    prime: (p) => {
      streamer.prime(new THREE.Vector3(p.x, p.y, p.z));
      treeColliders.update(p, 1, true);
      monColliders.update(p, 1, true);
    },
    colliders: () => ({ trees: treeColliders.live, monuments: monColliders.live }),
  };
  game.city = service;
  // Build the detail around the expected spawn now, so the first frames do not pop.
  const spawn = opts.spawn ?? guessSpawn(atlas, H);
  if (spawn) {
    const t1 = performance.now();
    await streamer.primeInPeace(new THREE.Vector3(spawn.x, spawn.y, spawn.z));
    service.prime(spawn); // (what stands on the ground there; the streamer has nothing left to do)
    stats.primeMs = performance.now() - t1;
    await clearUp();
  }
  stats.totalMs = performance.now() - T;
  stats.blocks = plan.blocks.length;
  stats.streets = plan.streets.length;
  console.info('[city]', JSON.stringify(Object.fromEntries(Object.entries({ ...plan.stats, ...stats }).map(([k, v]) => [k, Math.round(v)]))));
  report(1, 'The city wakes');
  const w = window as unknown as { __city?: CityService; __cityBreakdown?: () => unknown; __streetAudit?: () => unknown };
  w.__city = service;
  // In-game audit: what the street graph reaches from the Forum, and the road ends that stop at nothing (M5a).
  w.__streetAudit = () => ({ reach: auditReach(game.streets, 0, 0), roadEnds: summarizeRoadEnds(auditRoadEnds(plan)), dead: auditRoadEnds(plan).filter((e) => e.verdict === 'dead') });
  w.__cityBreakdown = () =>
    renderBreakdown(game, {
      terrain: () => (game.terrain ? [game.terrain.group] : []),
      landmarks: () => game.scene.children.filter((o) => o.name.startsWith('landmark:')),
      cityBlocksStreets: () => [pool.group],
      trees: () => [trees.group],
      grass: () => [grass.group],
    });
}

/**
 * Where the game will put the player: `?at=<landmark>` (18 m out from its facade), else the Porta
 * Capena (the new-game spawn, 16 m out on the Via Appia; the title screen stands there too).
 */
function guessSpawn(atlas: typeof Atlas, H: (x: number, z: number) => number): THREE.Vector3 | null {
  if (typeof location === 'undefined') return null;
  const p = new URLSearchParams(location.search);
  const at = p.get('at');
  const id = at ?? (p.get('scene') === 'rome' || !p.get('scene') ? 'porta-capena' : null);
  const lm = id ? atlas.LANDMARK_BY_ID[id] : null;
  if (!lm) return null;
  const [gx, gz] = toGame(lm.center[0], lm.center[1]);
  const th = (lm.rotation * Math.PI) / 180;
  const f = at ? 18 : 16;
  const x = gx + Math.sin(th) * f, z = gz - Math.cos(th) * f;
  return new THREE.Vector3(x, H(x, z), z);
}

/**
 * Flat vertex-coloured material of the far massing (colours are linear bytes). Walls with facade
 * coordinates get a procedural pattern of shop openings on the ground floor and window rows above
 * (faded out where a window would be smaller than a pixel), so distant blocks read as buildings at
 * no geometry cost. From dusk to dawn (`uLamp`, the sky's lamp factor) about one window in six and
 * a few shop fronts glow with lamplight, so the city twinkles from the hills before sunrise.
 */
function massingMaterial(): THREE.MeshStandardMaterial & { userData: { uLamp: { value: number } } } {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
  m.name = 'city:massing';
  const uLamp = { value: 0 };
  m.userData.uLamp = uLamp;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLamp = uLamp;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 facade;\nvarying vec2 vFacade;\nvarying vec2 vCityXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacade = facade;\nvCityXZ = position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFacade;\nvarying vec2 vCityXZ;\nuniform float uLamp;\nfloat cityHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
float cityLit = 0.0;
{
  vec2 f = vFacade;
  if (f.y > 0.0) {
    vec2 fw = fwidth(f);
    float aa = clamp(1.6 - max(fw.x, fw.y) * 1.4, 0.0, 1.0);
    float w = 0.0;
    vec2 cellId;
    if (f.y < 4.3) {
      float bx = fract(f.x / 3.9);
      w = step(0.13, bx) * step(bx, 0.87) * step(0.15, f.y) * step(f.y, 3.0) * 0.72;
      cellId = vec2(floor(f.x / 3.9), -1.0);
    } else {
      float bx = fract(f.x / 3.3 + 0.5);
      float by = fract((f.y - 4.3) / 3.0);
      w = step(0.36, bx) * step(bx, 0.64) * step(0.3, by) * step(by, 0.74) * 0.68;
      cellId = vec2(floor(f.x / 3.3 + 0.5), floor((f.y - 4.3) / 3.0));
      w = max(w, step(by, 0.06) * 0.1);
    }
    diffuseColor.rgb *= 1.0 - w * aa;
    // Lamplight in some openings (seeded by the window and the ~14 m patch of city it is in).
    float h = cityHash(cellId + floor(vCityXZ / 14.0) * 17.0);
    float lit = step(h, cellId.y < 0.0 ? 0.22 : 0.16);
    cityLit = lit * step(0.5, w) * uLamp * max(aa, 0.35);
  }
}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.56, 0.24) * 1.6 * cityLit;');
  };
  m.customProgramCacheKey = () => 'city:massing:2';
  return m as THREE.MeshStandardMaterial & { userData: { uLamp: { value: number } } };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/** Ground the city dresses itself (see CityService.coversGround). */
export function coversGround(plan: CityPlan, inHome: (x: number, z: number) => boolean, x: number, z: number): boolean {
  const g = plan.grid;
  const i = g.index(x, z);
  if (i < 0) return false;
  const c = g.cls[i];
  if (c === K.LANDMARK || c === K.WATER) return false;
  if (inHome(x, z)) return true;
  // Beyond it, what the city stands on: blocks, roads and streets, squares, walls, the aqueducts' pier lines, fora. (Its
  // gardens, slopes and open country are dressed as the terrain draws them.)
  return c === K.STREET || c === K.ROAD || c === K.PIAZZA || c === K.WALL || c === K.AQUEDUCT || c === K.PLAZA || (c === K.FREE && g.owner[i] >= 2_000_000);
}

/** Ground whose trees the city plants (placeTrees / yard trees): its regions, and the open country round the core. */
export function ownsTrees(plan: CityPlan, inHome: (x: number, z: number) => boolean, x: number, z: number): boolean {
  const g = plan.grid;
  const i = g.index(x, z);
  if (i < 0) return false;
  const c = g.cls[i];
  if (c === K.LANDMARK || c === K.WATER) return false;
  return c !== K.OUTSIDE || inHome(x, z);
}

/** Street work is built per 128 m cell (one culling instance per material each). */
const STREET_CELL = 128;

export { WORLD_SCALE };
