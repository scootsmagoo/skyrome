/**
 * City planning (pure, no Three.js): turns the atlas and the heightmap into a street network and
 * city blocks over a class raster (see raster.ts).
 *
 *   1. Ground classes: outside the 14 regions, river and banks, slopes too steep to build on,
 *      horti and groves, open fora, landmark footprints with a walkable margin, atlas roads,
 *      standing stretches of the Servian wall (and the agger promenade), aqueduct arcades.
 *   2. Minor streets: every buildable component is split recursively by organic streets (vici,
 *      lanes, angiportus) until blocks reach a size that suits the quarter. On slopes the splits
 *      follow the contours (terraces); streets that climb the fall line turn into stairs.
 *   3. Small piazzas at junctions (a lacus fountain every ~90 m, compital shrines at crossroads).
 *   4. The remaining components become blocks: traced, simplified, with frontage edges, sidewalk
 *      heights, density / wealth / height limits from the regions and quarters, and the GDD §12.3
 *      sightline rule (≤ 4 storeys within 150 m of a major landmark). Thin quarters with low
 *      density turn into gardens.
 *
 * Everything is in GAME meters (atlas real meters × WORLD_SCALE). Deterministic.
 */
import { Rng, hash2 } from '../../core/Rng';
import type * as Atlas from '../../data/atlas';
import { bearingToRotationY } from '../../core/math';
import { WORLD_SCALE } from '../coords';
import { footprintPolygon, segDist2, signedDistance, type P2, type TerrainQuay, type TerrainRiver } from '../terrain/heightmap';
import { chain, footOn, resolveQuays, type ChainedLine, type ResolvedQuay } from '../terrain/riverbanks';
import { OUTWORKS } from './outworks';
import { CORRIDORS, DISTRICT_LANDMARKS, EXTRA_ROADS, MARKER_GROUND, OPEN_SPACES, PINNED_OPEN, QUARTERS, SIGHTLINE_LANDMARKS, SIGHTLINE_RADIUS, SKIPPED_AQUEDUCTS, STORY_GROUND, WILD_LANDMARKS, type Quarter } from './data';
import { segmentsIntersect } from '../../arch/fabric/polygon';
import { SIDEWALK } from './datum';
import { vectorOutline, type Feature } from './outline';
import { auditRoadEnds, probeEnd } from './audit';
import { closeRoadEnds, closeStubs } from './stubs';
import { BLOCKING, CUT_MIN, blockerGap, detourRoad, repairJoints, revertSplitting, roadJoints, type Detour } from './detour';
import { Grid, K, cleanRing, components, distToPoly, pointInPoly, polyBounds, polyCentroid, signedArea, simplifyRing, splitCells, traceLoops, type Pt } from './raster';

const S = WORLD_SCALE;
/** Raster margin on each side of a minor street's surface (the block outline never reaches the street). */
const STREET_MARGIN = 0.9;

export type PlanAtlas = Pick<typeof Atlas, 'ROADS' | 'WALLS' | 'GATES' | 'AQUEDUCTS' | 'REGIONS' | 'LANDMARKS' | 'RIVERS' | 'ISLANDS' | 'CORE_BOUNDS' | 'CITY_BOUNDS'> & Partial<Pick<typeof Atlas, 'BRIDGES' | 'DETAIL_REGIONS'>>;

export interface HeightSource {
  heightAt(x: number, z: number): number;
  waterLevelY: number;
  /** A Heightmap's lattice and profile (terrain v2: `heightAt` is linear on the b–c triangles of this lattice). */
  minX?: number;
  minZ?: number;
  spacing?: number;
  profile?: string;
  /** A Heightmap's grid heights (row-major by z) and size. */
  heights?: ArrayLike<number>;
  nx?: number;
  nz?: number;
  /** A Heightmap's features; their `retaining` runs (terrain v2, GROUND) are read when present. */
  features?: object | null;
}

/** A stretch of atlas road edge over ground steeper than 38° (heightmap.ts, terrain v2), game m: the streets build a retaining wall along it. */
export interface RetainingRun {
  road: string;
  /** 1 = right of the road's direction of travel, −1 = left. */
  side: 1 | -1;
  points: readonly { x: number; z: number; y: number; ground: number; grade: number }[];
}

export interface Bounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface PlanOptions {
  /** Planned area (game m). Default: the atlas CITY_BOUNDS. */
  bounds?: Bounds;
  /** Blocks whose centroid lies inside get full detail (game m). Default: CORE_BOUNDS + 150 m real. */
  detailBounds?: Bounds;
  /**
   * Also detail the golden-path corridors (data.ts CORRIDORS) with this margin (REAL m) round
   * them, so the way in from the spawn is never far massing. Default 150; null = core only.
   */
  corridorDetail?: number | null;
  /** Raster cell (game m). */
  cell?: number;
  seed?: number;
  /** Merge cell size for far massing (game m). */
  mergeCell?: number;
  /** Streets added to the atlas roads (default data.ts EXTRA_ROADS). */
  extraRoads?: typeof EXTRA_ROADS;
  /** Extend the minor-street stubs to the next street and open courts (default true; false = the pre-rework plan, for the audit). */
  closeStubs?: boolean;
  /** Bend the atlas roads round solid footprints they run through (default true; false = the plan before M5a, for the audit). */
  detourRoads?: boolean;
  /** Keep the blocks off what the landmarks stand outside their footprints (outworks.ts; false = to measure it). */
  outworks?: boolean;
}

export type RoadStyle = 'paved' | 'rural' | 'gravel' | 'dirt' | 'stairs' | 'path';

export interface PlanRoad {
  id: string;
  index: number;
  name: string;
  kind: string;
  style: RoadStyle;
  points: Pt[];
  /** Carriageway (or lane) width, game m. */
  carriage: number;
  /** Sidewalk width on each side where urban (0 = none). */
  sidewalk: number;
  /** Half of the full surface width (carriage + sidewalks). */
  half: number;
}

export type StreetKind = 'vicus' | 'lane' | 'alley';

export interface PlanStreet {
  id: string;
  index: number;
  points: Pt[];
  /** Surface width (game m). */
  width: number;
  kind: StreetKind;
  level: number;
  /** Per segment: a flight of steps (grade too steep for a ramp). */
  steps: boolean[];
  density: number;
  wealth: number;
  corridor: boolean;
}

export interface PlanBlock {
  id: string;
  index: number;
  /** Property line (outer edge of the sidewalks), positive orientation. */
  outline: Pt[];
  /** Islands inside the block that stay clear (landmarks, rocks…). */
  holes: Pt[][];
  area: number;
  centroid: Pt;
  /** Radius of a circle around the centroid containing the outline. */
  radius: number;
  kind: 'built' | 'garden';
  /** A garden behind its wall (level enough for one, and on a street); the others are open hillside. */
  walled?: boolean;
  region: string;
  quarter: string | null;
  density: number;
  wealth: number;
  maxStoreys: number;
  allowHorrea: boolean;
  yard: 'dirt' | 'cobbles' | 'gravel';
  frontEdges: number[];
  /** Those of `frontEdges` that look on open ground (a square, a monument's margin), not a street: built last. */
  openEdges: number[];
  /** Raised sidewalk height in front of each outline edge. */
  sidewalk: number[];
  /** Inside the detail area (full / mid detail is built near the player). */
  detailed: boolean;
  /** Key of the far-massing merge cell. */
  cell: string;
  seed: number;
  /** Mean terrain slope (rise / run) under the block. */
  slope: number;
  /** On the golden path (data.ts CORRIDORS): always built, dressed with more lamps and stalls. */
  corridor: boolean;
}

export interface PlanPiazza {
  id: string;
  center: Pt;
  r: number;
  kind: 'lacus' | 'compitum';
  /** Heading (model +Z convention) from the piazza toward the street it opens on. */
  facing: number;
  /** The junction point on the street network. */
  junction: Pt;
}

export interface PlanWall {
  id: string;
  points: Pt[];
  height: number;
  thickness: number;
  state: string;
  /** Agger: earth bank on the city side, game m wide (sign: side of the left normal). */
  agger?: { width: number; side: number };
}

export interface PlanGate {
  id: string;
  name: string;
  at: Pt;
  /** Three.js rotation.y of the gate (local −z faces outward, like a landmark facade). */
  rotationY: number;
  kind: 'arch' | 'ruin';
  /** Passage width (game m), wide enough for the road through it. */
  passage: number;
}

export interface PlanAqueduct {
  id: string;
  name: string;
  points: Pt[];
  /** Game y of the channel top at each point. */
  channelY: number[];
  kind: 'arcade' | 'mixed';
}

export interface CityPlan {
  grid: Grid;
  /** Cell-centre terrain heights (game y). */
  hy: Float32Array;
  /** Region index per cell (255 = none). */
  region: Uint8Array;
  roads: PlanRoad[];
  streets: PlanStreet[];
  blocks: PlanBlock[];
  piazzas: PlanPiazza[];
  walls: PlanWall[];
  gates: PlanGate[];
  aqueducts: PlanAqueduct[];
  /** Bridges (built by the bridges module; the street graph walks over them). */
  bridges: { id: string; a: Pt; b: Pt; width: number }[];
  /** Open spaces / plazas (game polygons) for paving, markets and the street graph. */
  plazas: { id: string; polygon: Pt[]; kind: string }[];
  /** The core detail rectangle (game m). */
  detailBounds: Bounds;
  /** Every detail rectangle: the core and the corridors' boxes (game m). */
  detailRects: Bounds[];
  /** Inside the detail area (grown by `grow` m)? */
  inDetail(x: number, z: number, grow?: number): boolean;
  mergeCell: number;
  /** Category of each atlas landmark (raster owner ids of LANDMARK / MARGIN / PLAZA cells index this). */
  landmarkCategory: string[];
  /** Footprints (game m) of the solid landmarks (buildings with a walkable margin round them). */
  landmarkPolys: { index: number; id: string; category: string; poly: Pt[] }[];
  /** On the golden path (data.ts CORRIDORS)? Game coordinates. */
  corridor(x: number, z: number): boolean;
  /** Atlas roads that ran through a solid footprint and were bent round it or cut at it (detour.ts), by road id. */
  roadDetours: { road: string; detour: Detour }[];
  /** The terrain's lattice when `heightAt` is linear on its b–c triangles (terrain v2), else null: the streets conform to it exactly. */
  ground?: { x0: number; z0: number; s: number } | null;
  /** Road edges that need a retaining wall (terrain v2; empty under v1). */
  retaining?: readonly RetainingRun[];
  /** Where a minor street was cut short at ground too steep for it (trimSteepStreets): its new ends. */
  cliffEnds?: Pt[];
  /** How far (m) the drawn terrain lies under `heightAt` (9 cm under the atlas roads and the pads, terrainMaterial.ts), or null. */
  drop?: ((x: number, z: number) => number) | null;
  /** Open cells spoken for: the ground of the story's places and what the landmarks stand outside their walls. */
  kept?: ReadonlySet<number>;
  /** What is on the open ground between the blocks (commons.ts), once it has been planned. */
  commons?: import('./commons').Commons;
  /** The ground paved between the kerbs and the walls (forecourts.ts), once it has been planned. */
  forecourts?: import('./forecourts').Forecourts;
  stats: Record<string, number>;
}

// ---------------------------------------------------------------- helpers

const g2 = (p: readonly [number, number]): Pt => [p[0] * S, p[1] * S];
const gpoly = (pts: readonly (readonly [number, number])[]): Pt[] => pts.map(g2);
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The detail rectangles: the core, plus each golden-path corridor's box grown by `margin` real m. */
export function detailArea(core: Bounds, margin: number | null, extra: readonly Bounds[] = []): Bounds[] {
  const out = [core, ...extra];
  if (margin === null) return out;
  for (const c of CORRIDORS) {
    const b = polyBounds(c.points as Pt[]);
    const g = c.r + margin;
    const r = { minX: (b.minX - g) * S, minZ: (b.minZ - g) * S, maxX: (b.maxX + g) * S, maxZ: (b.maxZ + g) * S };
    // Only what sticks out of the core needs a rectangle of its own.
    if (r.minX >= core.minX && r.maxX <= core.maxX && r.minZ >= core.minZ && r.maxZ <= core.maxZ) continue;
    out.push(r);
  }
  return out;
}

export function inRects(rects: readonly Bounds[], x: number, z: number, grow = 0): boolean {
  for (const b of rects) if (x >= b.minX - grow && x <= b.maxX + grow && z >= b.minZ - grow && z <= b.maxZ + grow) return true;
  return false;
}

/** Bounding box of rectangles (grown). */
export function rectsBounds(rects: readonly Bounds[], grow = 0): Bounds {
  return {
    minX: Math.min(...rects.map((b) => b.minX)) - grow, minZ: Math.min(...rects.map((b) => b.minZ)) - grow,
    maxX: Math.max(...rects.map((b) => b.maxX)) + grow, maxZ: Math.max(...rects.map((b) => b.maxZ)) + grow,
  };
}

export function scaleBounds(b: Bounds, grow = 0): Bounds {
  return { minX: (b.minX - grow) * S, minZ: (b.minZ - grow) * S, maxX: (b.maxX + grow) * S, maxZ: (b.maxZ + grow) * S };
}

/** Road surface dimensions (game m) from an atlas road. */
export function roadDims(r: { kind: string; width: number; paving: string }): { style: RoadStyle; carriage: number; sidewalk: number } {
  const w = r.width * S;
  if (r.kind === 'stairs') return { style: 'stairs', carriage: Math.max(2.6, w), sidewalk: 0 };
  if (r.kind === 'path') return { style: 'path', carriage: Math.max(2.2, w), sidewalk: 0 };
  if (r.paving === 'gravel') return { style: 'gravel', carriage: Math.min(5, Math.max(3, w)), sidewalk: 0 };
  if (r.paving === 'dirt') return { style: 'dirt', carriage: Math.min(5, Math.max(3, w)), sidewalk: 0 };
  return { style: 'paved', carriage: Math.min(6.5, Math.max(3.2, w)), sidewalk: Math.min(2.2, Math.max(1.2, 0.9 + r.width * 0.12)) };
}

/** Quarter weight at a real-meter point (1 inside, fading out at circle edges). */
function quarterWeight(q: Quarter, x: number, z: number): number {
  if (q.polygon) return pointInPoly(x, z, q.polygon as Pt[]) ? 1 : 0;
  const d = Math.hypot(x - q.center![0], z - q.center![1]);
  return 1 - smooth(q.r! * 0.7, q.r!, d);
}

// ---------------------------------------------------------------- main

export function planCity(atlas: PlanAtlas, hm: HeightSource, opts: PlanOptions = {}): CityPlan {
  const t0 = now();
  const stats: Record<string, number> = {};
  const cell = opts.cell ?? 2;
  const bounds = opts.bounds ?? scaleBounds(atlas.CITY_BOUNDS);
  const detailBounds = opts.detailBounds ?? scaleBounds(atlas.CORE_BOUNDS, 150);
  // The core, the regions built to the same detail (atlas.DETAIL_REGIONS), the golden-path corridors.
  const extra = opts.corridorDetail === null ? [] : (atlas.DETAIL_REGIONS ?? []).map((r) => scaleBounds(r));
  const detailRects = detailArea(detailBounds, opts.corridorDetail === undefined ? 150 : opts.corridorDetail, extra);
  const inDetail = (x: number, z: number, grow = 0) => inRects(detailRects, x, z, grow);
  const mergeCell = opts.mergeCell ?? 256;
  const seed = opts.seed ?? 113;
  const g = Grid.over(bounds, cell);
  const { nx, nz } = g;
  const N = nx * nz;
  const cls = g.cls;
  cls.fill(K.OUTSIDE);

  // Terrain heights at cell centres.
  const hy = new Float32Array(N);
  for (let iz = 0; iz < nz; iz++) {
    const z = g.cz(iz);
    for (let ix = 0; ix < nx; ix++) hy[iz * nx + ix] = hm.heightAt(g.cx(ix), z);
  }
  stats.heightsMs = now() - t0;

  // 1. Regions → buildable.
  const region = new Uint8Array(N).fill(255);
  atlas.REGIONS.forEach((r, ri) =>
    g.scanPolygon(gpoly(r.polygon), (i) => {
      if (region[i] === 255) region[i] = ri;
      cls[i] = K.FREE;
    }),
  );

  // 2. Water: the Tiber and the Euripus with their banks; the island rises out of it.
  for (const r of atlas.RIVERS) {
    const cl = r.centerline;
    const bank = r.kind === 'canal' ? 2.5 : 5;
    for (let k = 0; k + 1 < cl.length; k++) {
      const half = (Math.max(r.width[k] ?? 0, r.width[k + 1] ?? r.width[k] ?? 0) / 2 + bank) * S;
      g.scanSegment(g2(cl[k]), g2(cl[k + 1]), half, (i) => (cls[i] = K.WATER));
    }
  }
  const tiberRegion = atlas.REGIONS.findIndex((r) => r.id === 'regio-xiv');
  for (const isl of atlas.ISLANDS) {
    g.scanPolygon(gpoly(isl.outline), (i) => {
      cls[i] = K.FREE;
      if (region[i] === 255) region[i] = tiberRegion;
    });
  }

  // 3. Slopes too steep to build on (> ~28°).
  const steepTan = Math.tan((28 * Math.PI) / 180);
  for (let iz = 1; iz < nz - 1; iz++) {
    for (let ix = 1; ix < nx - 1; ix++) {
      const i = iz * nx + ix;
      if (cls[i] !== K.FREE) continue;
      const gx = (hy[i + 1] - hy[i - 1]) / (2 * cell), gz = (hy[i + nx] - hy[i - nx]) / (2 * cell);
      if (gx * gx + gz * gz > steepTan * steepTan) cls[i] = K.STEEP;
    }
  }

  // 4. Gardens, groves and open fora (landmarks are stamped over them afterwards).
  const plazas: CityPlan['plazas'] = [];
  const soft = (c: number) => c === K.FREE || c === K.STEEP || c === K.OUTSIDE;
  for (const os of OPEN_SPACES) {
    const poly = gpoly(os.polygon);
    g.fillPolygon(poly, os.kind === 'plaza' ? K.PLAZA : K.GARDEN, soft);
    if (os.kind === 'plaza') plazas.push({ id: os.id, polygon: poly, kind: 'forum' });
  }
  const lmPolys: { lm: (typeof atlas.LANDMARKS)[number]; poly: Pt[]; solid: boolean; index: number }[] = [];
  atlas.LANDMARKS.forEach((lm, index) => {
    if (DISTRICT_LANDMARKS.has(lm.id) || lm.siting === 'underground') return;
    const poly = gpoly(footprintPolygon(lm.center, lm.rotation, lm.footprint as never));
    const garden = (lm.category === 'garden' && lm.height === 0) || WILD_LANDMARKS.has(lm.id);
    if (garden) {
      g.fillPolygon(poly, K.GARDEN, soft);
      return;
    }
    const open = lm.siting === 'open';
    lmPolys.push({ lm, poly, solid: !open, index });
  });
  for (const l of lmPolys) {
    if (l.solid) continue;
    g.fillPolygon(l.poly, K.PLAZA, (c) => soft(c) || c === K.GARDEN, l.index);
    plazas.push({ id: l.lm.id, polygon: l.poly, kind: l.lm.category });
  }
  for (const l of lmPolys) if (l.solid) g.fillPolygon(l.poly, K.LANDMARK, (c) => c !== K.WATER, l.index);
  const MARGIN = 6;
  for (const l of lmPolys) {
    if (!l.solid) continue;
    const p = l.poly;
    for (let k = 0; k < p.length; k++) {
      g.scanSegment(p[k], p[(k + 1) % p.length], MARGIN, (i) => {
        if (cls[i] === K.FREE || cls[i] === K.STEEP) {
          cls[i] = K.MARGIN;
          g.owner[i] = l.index;
        }
      });
    }
  }
  stats.groundMs = now() - t0;

  // 5. Atlas roads.
  const roads: PlanRoad[] = [];
  const roadable = (c: number) => c === K.FREE || c === K.STEEP || c === K.OUTSIDE || c === K.GARDEN || c === K.MARGIN || c === K.PLAZA;
  const roadDetours: CityPlan['roadDetours'] = [];
  let roadLinks = 0;
  const slopeAt = (x: number, z: number) => {
    const i = g.index(x, z);
    if (i < 0) return 0;
    const ix = i % nx, iz = (i - ix) / nx;
    if (ix < 1 || iz < 1 || ix >= nx - 1 || iz >= g.nz - 1) return 0;
    const gx = (hy[i + 1] - hy[i - 1]) / (2 * cell), gz = (hy[i + nx] - hy[i - nx]) / (2 * cell);
    return Math.hypot(gx, gz);
  };
  // (A building that stands inside a forum or an open square — the temple at the end of the Forum of Nerva, Venus Genetrix in the
  // Forum of Caesar — is part of that precinct's own layout: the roads there are the landmark crews' streets, not bent.)
  const forums = lmPolys.filter((l) => l.lm.category === 'forum').map((l) => l.poly);
  const inPrecinct = (poly: Pt[]) => {
    const c = polyCentroid(poly);
    const near = (pg: readonly Pt[]) => pointInPoly(c[0], c[1], pg) || poly.some((q) => pointInPoly(q[0], q[1], pg)) || distToPoly(c[0], c[1], pg) < 15;
    return plazas.some((pl) => near(pl.polygon)) || forums.some(near);
  };
  // Ground a way round a building should avoid when it has the choice: a bank (the slope), a square's paving, a wall band.
  const hard = (x: number, z: number) => (g.at(x, z) === K.PLAZA || g.at(x, z) === K.WALL ? 1 : slopeAt(x, z));
  const blockers = lmPolys.filter((l) => l.solid && BLOCKING.has(l.lm.category) && !inPrecinct(l.poly)).map((l) => ({ id: l.lm.id, poly: l.poly, gap: blockerGap(l.poly, slopeAt) }));
  const atlasRoads = [...atlas.ROADS, ...(opts.extraRoads ?? EXTRA_ROADS)].filter((r) => r.points.length >= 2).map((r) => ({ r, d: roadDims(r), pts: gpoly(r.points) }));
  if (opts.detourRoads !== false) {
    // A road through a building (the atlas centrelines are historical, the buildings stand on their
    // own footprints) goes round it, keeping its joints with the other roads (detour.ts).
    const origPts = atlasRoads.map((a) => a.pts);
    const joints = roadJoints(origPts);
    const changed: number[] = [];
    const dets = new Map<number, Detour[]>();
    atlasRoads.forEach((a, i) => {
      if (a.r.kind === 'stairs') return;
      const bent = detourRoad(a.pts, blockers, a.d.carriage / 2 + a.d.sidewalk, joints.filter((j) => j.i === i || j.j === i).map((j) => j.p), CUT_MIN, hard);
      if (!bent.detours.length) return;
      a.pts = bent.points;
      dets.set(i, bent.detours);
      changed.push(i);
    });
    // Roads that met inside a building, or in a span a detour replaced, are joined again by a short link.
    const links = repairJoints(atlasRoads.map((a) => a.pts), joints, blockers);
    // A bend that still leaves the network split (a road's only way in was through the building) is undone.
    const now = [...atlasRoads.map((a) => a.pts), ...links.map((l) => l.points)];
    const reverted = new Set(revertSplitting(origPts, now, changed));
    for (const i of reverted) atlasRoads[i].pts = origPts[i];
    atlasRoads.forEach((a, i) => {
      if (!changed.includes(i) || reverted.has(i)) return;
      for (const dt of dets.get(i)!) roadDetours.push({ road: a.r.id, detour: dt });
    });
    for (const l of links) {
      if (reverted.has(l.i) || reverted.has(l.j)) continue;
      const A = atlasRoads[l.i], B = atlasRoads[l.j];
      const narrow = A.d.carriage <= B.d.carriage ? A : B;
      atlasRoads.push({ r: { ...narrow.r, id: `${A.r.id}~${B.r.id}`, name: `${A.r.name} link`, kind: 'street', points: [] } as (typeof atlasRoads)[number]['r'], d: narrow.d, pts: l.points });
      roadLinks++;
    }
    stats.roadsReverted = reverted.size;
  }
  stats.roadLinks = roadLinks;
  atlasRoads.forEach(({ r, d, pts }) => {
    const road: PlanRoad = { id: r.id, index: roads.length, name: r.name, kind: r.kind, style: d.style, points: pts, carriage: d.carriage, sidewalk: d.sidewalk, half: d.carriage / 2 + d.sidewalk };
    roads.push(road);
    g.fillBand(pts, road.half + 0.7, K.ROAD, roadable, 1_000_000 + road.index);
  });

  // 6. Servian wall remnants (standing stretches), the agger promenade, and gates.
  const walls: PlanWall[] = [];
  for (const w of atlas.WALLS) {
    if (w.height <= 0) continue;
    const pts = gpoly(w.points);
    const wall: PlanWall = { id: w.id, points: pts, height: w.height * S, thickness: w.thickness * S, state: w.state };
    if (w.rampartWidth) {
      // The bank lies on the city side: the side of the polyline facing the Forum (origin).
      let side = 0;
      for (let k = 0; k + 1 < pts.length; k++) {
        const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
        const nxv = -(bz - az), nzv = bx - ax;
        side += nxv * -(ax + bx) / 2 + nzv * -(az + bz) / 2;
      }
      wall.agger = { width: w.rampartWidth * S, side: side >= 0 ? 1 : -1 };
      const off = offsetLine(pts, (wall.thickness / 2 + wall.agger.width / 2) * wall.agger.side);
      g.fillBand(off, wall.agger.width / 2, K.GARDEN, (c) => c === K.FREE || c === K.STEEP || c === K.OUTSIDE || c === K.MARGIN);
    }
    walls.push(wall);
    if (w.state !== 'built-over') g.fillBand(pts, wall.thickness / 2 + 0.8, K.WALL, (c) => c === K.FREE || c === K.STEEP || c === K.OUTSIDE || c === K.GARDEN || c === K.MARGIN);
  }
  const gates: PlanGate[] = [];
  for (const gt of atlas.GATES) {
    if (gt.landmarkId) continue;
    const st = gt.state.toLowerCase();
    if (/site only|vanished|no structure/.test(st)) continue;
    const kind = /fragment/.test(st) ? 'ruin' : 'arch';
    const at = g2(gt.at);
    // Widest road through the gate (if any) sets the passage.
    let passage = 3.6;
    for (const r of roads) {
      for (let k = 0; k + 1 < r.points.length; k++) {
        if (distSeg(at, r.points[k], r.points[k + 1]) < 8) passage = Math.max(passage, r.carriage + 0.8);
      }
    }
    gates.push({ id: gt.id, name: gt.name, at, rotationY: -(gt.rotation * Math.PI) / 180, kind, passage });
  }

  // 7. Aqueduct arcades (where the channel stands clear of the ground).
  const aqueducts: PlanAqueduct[] = [];
  for (const a of atlas.AQUEDUCTS) {
    if (a.kind === 'underground') continue;
    const pts = gpoly(a.points);
    // Built by a landmark (the Janiculum mill race): keep its line clear of blocks, draw nothing.
    if (SKIPPED_AQUEDUCTS.has(a.id)) {
      for (let k = 0; k + 1 < pts.length; k++) g.fillBand([pts[k], pts[k + 1]], 9, K.AQUEDUCT, (c) => c === K.FREE || c === K.STEEP || c === K.OUTSIDE || c === K.GARDEN || c === K.MARGIN);
      continue;
    }
    const ys = a.channelElevation.map((e) => e * S);
    aqueducts.push({ id: a.id, name: a.name, points: pts, channelY: ys, kind: a.kind as 'arcade' | 'mixed' });
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
      const L = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.ceil(L / 4));
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 1) / n;
        const p0: Pt = [ax + (bx - ax) * t0, az + (bz - az) * t0], p1: Pt = [ax + (bx - ax) * t1, az + (bz - az) * t1];
        const y = ys[k] + (ys[k + 1] - ys[k]) * (t0 + t1) / 2;
        const gy = hm.heightAt((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
        if (y - gy < 1.2) continue;
        g.fillBand([p0, p1], 3.2, K.AQUEDUCT, (c) => c === K.FREE || c === K.STEEP || c === K.OUTSIDE || c === K.GARDEN || c === K.MARGIN);
      }
    }
  }
  stats.featuresMs = now() - t0;

  // 8. Minor streets: recursive organic subdivision of the buildable components.
  const quarterAt = (gx: number, gz: number) => {
    const x = gx / S, z = gz / S;
    let best: Quarter | null = null, bw = 0;
    for (const q of QUARTERS) {
      const w = quarterWeight(q, x, z);
      if (w > bw) { bw = w; best = q; }
    }
    return { q: best, w: bw };
  };
  const corridorAt = (gx: number, gz: number) => {
    const x = gx / S, z = gz / S;
    let best: (typeof CORRIDORS)[number] | null = null, bw = 0;
    for (const c of CORRIDORS) {
      let d = Infinity;
      for (let k = 0; k + 1 < c.points.length; k++) d = Math.min(d, distSeg([x, z], c.points[k] as Pt, c.points[k + 1] as Pt));
      const w = 1 - smooth(c.r * 0.6, c.r, d);
      if (w > bw) { bw = w; best = c; }
    }
    return { c: best, w: bw };
  };
  const character = (gx: number, gz: number) => {
    const i = g.index(gx, gz);
    const ri = i >= 0 ? region[i] : 255;
    const reg = ri !== 255 ? atlas.REGIONS[ri] : null;
    let density = reg?.density ?? 0.5, wealth = reg?.wealth ?? 0.5;
    const { q, w } = quarterAt(gx, gz);
    if (q && w > 0) {
      density += ((q.density ?? density) - density) * w;
      wealth += ((q.wealth ?? wealth) - wealth) * w;
    }
    // The golden path is packed with shops whatever the region (the Palatine's and Regio I's
    // averages would leave it half gardens).
    const cor = corridorAt(gx, gz);
    if (cor.c && cor.w > 0) {
      density = Math.max(density, density + (cor.c.density - density) * cor.w);
      wealth += (cor.c.wealth - wealth) * cor.w;
      // A corridor block is packed (the blend alone left a block at the corridor's edge, where the weight is 0.5, at 0.54).
      if (cor.w > 0.5) density = Math.max(density, 0.72);
    }
    return { reg, density, wealth, q: w > 0.5 ? q : null, corridor: cor.w > 0.5 };
  };

  const lmByIndex = new Map(lmPolys.map((l) => [l.index, l]));
  const streets: PlanStreet[] = [];
  // Scratch grids for the street extraction below. `let`, because the plan's returned closures share
  // this function's V8 context: left alone, these 4 x 8.6 MB would live as long as the plan does.
  let lab = new Int32Array(N).fill(-1);
  let mark = new Int32Array(N);
  let depthGrid = new Int32Array(N);
  let bfsQueue = new Int32Array(N);
  let stamp = 1;
  let nextId = 0;
  interface Comp { id: number; cells: Int32Array; level: number }
  const queue: Comp[] = [];
  const finals: Comp[] = [];
  for (const cells of components(g, (i) => cls[i] === K.FREE).comps) {
    const id = nextId++;
    for (let q = 0, i = cells[0]; q < cells.length; i = cells[++q]) lab[i] = id;
    queue.push({ id, cells, level: 0 });
  }
  const rng = new Rng(seed);
  const cellArea = cell * cell;
  let guard = 0;
  while (queue.length && guard++ < 200000) {
    const c = queue.pop()!;
    const area = c.cells.length * cellArea;
    if (area < 150) {
      for (let q = 0, i = c.cells[0]; q < c.cells.length; i = c.cells[++q]) if (cls[i] === K.FREE) cls[i] = K.SCRAP;
      continue;
    }
    // Shape statistics: centroid and principal axes.
    let sx = 0, sz = 0;
    for (let q = 0, i = c.cells[0]; q < c.cells.length; i = c.cells[++q]) { sx += i % nx; sz += (i / nx) | 0; }
    const n = c.cells.length;
    const mx = sx / n, mz = sz / n;
    let cxx = 0, czz = 0, cxz = 0;
    for (let q = 0, i = c.cells[0]; q < c.cells.length; i = c.cells[++q]) {
      const dx = (i % nx) - mx, dz = ((i / nx) | 0) - mz;
      cxx += dx * dx; czz += dz * dz; cxz += dx * dz;
    }
    const ang = 0.5 * Math.atan2(2 * cxz, cxx - czz);
    const u: Pt = [Math.cos(ang), Math.sin(ang)], v: Pt = [-u[1], u[0]];
    const ext = (dir: Pt) => {
      let lo = Infinity, hi = -Infinity;
      for (let q = 0, i = c.cells[0]; q < c.cells.length; i = c.cells[++q]) {
        const p = (i % nx) * dir[0] + ((i / nx) | 0) * dir[1];
        if (p < lo) lo = p;
        if (p > hi) hi = p;
      }
      return { lo: lo * cell, hi: hi * cell, len: (hi - lo + 1) * cell };
    };
    const eu = ext(u), ev = ext(v);
    const cxw = g.cx(Math.round(mx)), czw = g.cz(Math.round(mz));
    const ch = character(cxw, czw);
    const A = 1350 + (1 - ch.density) * 2600 + ch.wealth * 1600;
    const side = Math.sqrt(A);
    // Terrain gradient over the component (coarse: finite differences over ±10 m at the centroid).
    const gxv = (hm.heightAt(cxw + 10, czw) - hm.heightAt(cxw - 10, czw)) / 20;
    const gzv = (hm.heightAt(cxw, czw + 10) - hm.heightAt(cxw, czw - 10)) / 20;
    const slope = Math.hypot(gxv, gzv);
    let split: Pt | null = null; // street direction
    const meanW = area / eu.len; // mean width across the long axis
    if (slope > 0.08) {
      // Hillside: long terraces along the contours, occasional stairs up the fall line.
      const gd: Pt = [gxv / slope, gzv / slope], cd: Pt = [-gd[1], gd[0]];
      const ec = ext(cd);
      const depth = area / ec.len; // mean terrace depth across the contours
      if (depth > Math.max(30, side * 1.25)) split = cd;
      else if (ec.len > side * 2.4) split = gd;
    }
    if (!split) {
      if (eu.len > side * 1.45 || (area > A * 1.35 && eu.len >= meanW * 1.2)) split = v;
      else if (area > A * 1.35 && meanW > side * 1.1) split = u;
    }
    if (!split || meanW < 20) {
      finals.push(c);
      continue;
    }
    // Street hierarchy: big components get vici, smaller ones lanes and alleys.
    const level = c.level;
    const width = area > A * 5 ? 5.4 + ch.wealth * 0.6 : area > A * 2.2 ? 4.2 : 3.2;
    const kind: StreetKind = width >= 5 ? 'vicus' : width >= 4 ? 'lane' : 'alley';
    // Depth of each cell (4-neighbour steps to the component's edge), for good split starts.
    cellDepth(c.cells, c.id);
    let made: Pt[] | null = null;
    for (let attempt = 0; attempt < 6 && !made; attempt++) {
      // Split point: around the middle across the street direction (the other way after 3 tries).
      const sd: Pt = attempt < 3 ? split : [-split[1], split[0]];
      const across: Pt = [-sd[1], sd[0]];
      const ea = ext(across);
      const f = rng.range(0.38, 0.62);
      const along = (ea.lo + ea.len * f) / cell;
      // Start at the deepest component cell in a band around the split position (the centroid may
      // lie outside a C-shaped component, and a start on its rim gives a stub).
      const band = Math.max(3, (ea.len / cell) * 0.12);
      let start = -1, bd = -1;
      for (let q = 0; q < c.cells.length; q++) {
        const i = c.cells[q];
        const pa = (i % nx) * across[0] + ((i / nx) | 0) * across[1];
        if (Math.abs(pa - along) > band) continue;
        if (depthGrid[i] > bd) { bd = depthGrid[i]; start = i; }
      }
      if (start < 0 || bd < 3) continue;
      const p0: Pt = [g.cx(start % nx), g.cz((start / nx) | 0)];
      const jitter = rng.range(-0.18, 0.18) * ((attempt % 3) + 1);
      const dir: Pt = rot(sd, jitter);
      const contour = slope > 0.08 && Math.abs(dir[0] * gxv + dir[1] * gzv) / slope < 0.5;
      const fwd = march(p0, dir, c.id, contour);
      const back = march(p0, [-dir[0], -dir[1]], c.id, contour);
      const line = [...back.reverse(), p0, ...fwd];
      if (polylineLen(line) < 14) continue;
      made = line;
    }
    if (!made) {
      finals.push(c);
      continue;
    }
    // Stamp the street band (only inside this component).
    const pts = simplifyOpen(made, 0.35);
    const si = streets.length;
    g.scanPolyline(pts, width / 2 + STREET_MARGIN, (i) => {
      if (lab[i] === c.id && cls[i] === K.FREE) {
        cls[i] = K.STREET;
        g.owner[i] = si;
        lab[i] = -1;
      }
    });
    // Minor streets never get flights: a straight flight laid between two points of a curved
    // slope stood out of the ground (or into it), and stubs led nowhere where the lane beyond was
    // not built. A steep lane is a ramp that follows the ground (the character climbs 50°); the
    // atlas's own stairways (scalae) keep their steps (roads.ts stairsRoad).
    const steps: boolean[] = pts.slice(1).map(() => false);
    streets.push({ id: `st${si}`, index: si, points: pts, width, kind, level, steps, density: ch.density, wealth: ch.wealth, corridor: ch.corridor });
    // Re-label the pieces.
    const pieces = splitCells(g, c.cells, (i) => lab[i] === c.id && cls[i] === K.FREE, mark, stamp);
    stamp += 2;
    for (const p of pieces) {
      const id = nextId++;
      for (let q = 0, i = p[0]; q < p.length; i = p[++q]) lab[i] = id;
      queue.push({ id, cells: p, level: level + 1 });
    }
  }
  // 8b. Stubs: streets the marcher stopped at a sliver, an apron or a slope reach the nearest
  // road / street / square within 15 m; the ones with nothing in reach get a court (step 9).
  const stubFix = opts.closeStubs === false ? { extended: 0, orphans: [] } : closeStubs(g, streets, STREET_MARGIN);
  // 8c. No minor street climbs a cliff: it ends where the ground gets too steep for it.
  const trim = trimSteepStreets(streets, (x, z) => hm.heightAt(x, z));
  const cliffEnds = trim.ends;
  stats.steepStreetsCut = trim.cut;
  stats.steepStreetsDropped = trim.dropped;
  stats.steepStreetMetres = Math.round(trim.metres);

  // Ground the story stands on stays open (no house on the spot where Mus waits), whatever the streets did.
  for (const pin of PINNED_OPEN) {
    const c = g2(pin.at);
    if (pin.poly) g.scanPolygon(pin.poly as Pt[], (i) => { if (cls[i] === K.FREE) cls[i] = K.SCRAP; });
    else g.fillBand([c, c], pin.r, K.SCRAP, (v) => v === K.FREE);
  }
  stats.roadEnds = 0;
  // A road that ends in the open (the atlas stops some at a hill's top or a gate that is gone) is carried on to the next road, street, square or building (after the streets are planned: the audit counts them).
  if (opts.detourRoads !== false) {
    const dead = auditRoadEnds({ grid: g, roads, gates, landmarkPolys: lmPolys.filter((l) => l.solid).map((l) => ({ index: l.index, id: l.lm.id, category: l.lm.category, poly: l.poly })) })
      .filter((e) => e.verdict === 'dead')
      .map((e) => ({ road: e.index, end: e.end }));
    const closed = closeRoadEnds(g, roads, dead, roadable);
    stats.roadEnds = closed.extended;
    // The way on from a stairway's foot or head: a plain path of its own.
    for (const l of closed.links) {
      const from = roads[l.road];
      roads.push({ id: `${from.id}~path`, index: roads.length, name: `${from.name} path`, kind: 'path', style: 'path', points: l.points, carriage: 2.4, sidewalk: 0, half: 1.2 });
    }
  }

  for (const s of streets) while (s.steps.length < s.points.length - 1) s.steps.push(false);
  stats.stubsClosed = stubFix.extended;
  stats.streets = streets.length;
  stats.subdivideMs = now() - t0;

  /** Multi-source BFS distance (in cells) from the component's boundary, written into `depthGrid`. */
  function cellDepth(cells: Int32Array, id: number) {
    const queue = bfsQueue;
    let tail = 0;
    for (let q = 0, i = cells[0]; q < cells.length; i = cells[++q]) {
      const ix = i % nx;
      if (ix === 0 || ix === nx - 1 || lab[i - 1] !== id || lab[i + 1] !== id || lab[i - nx] !== id || lab[i + nx] !== id) {
        depthGrid[i] = 0;
        queue[tail++] = i;
      } else depthGrid[i] = -1;
    }
    for (let h = 0; h < tail; h++) {
      const i = queue[h];
      const di = depthGrid[i] + 1;
      if (lab[i - 1] === id && depthGrid[i - 1] < 0) { depthGrid[i - 1] = di; queue[tail++] = i - 1; }
      if (lab[i + 1] === id && depthGrid[i + 1] < 0) { depthGrid[i + 1] = di; queue[tail++] = i + 1; }
      if (lab[i - nx] === id && depthGrid[i - nx] < 0) { depthGrid[i - nx] = di; queue[tail++] = i - nx; }
      if (lab[i + nx] === id && depthGrid[i + nx] < 0) { depthGrid[i + nx] = di; queue[tail++] = i + nx; }
    }
  }

  /** Walk from p along dir while inside component `id`; contour streets keep to their level. */
  function march(p: Pt, dir0: Pt, id: number, contour: boolean): Pt[] {
    const out: Pt[] = [];
    let x = p[0], z = p[1];
    let dx = dir0[0], dz = dir0[1];
    const step = cell * 0.5;
    const y0 = hm.heightAt(x, z);
    let drift = 0;
    for (let k = 0; k < 1200; k++) {
      if (contour) {
        // Follow the local contour, nudged back toward the starting level.
        const ex = (hm.heightAt(x + 3, z) - hm.heightAt(x - 3, z)) / 6, ez = (hm.heightAt(x, z + 3) - hm.heightAt(x, z - 3)) / 6;
        const gl = Math.hypot(ex, ez);
        if (gl > 0.03) {
          let cx = -ez / gl, cz = ex / gl;
          if (cx * dx + cz * dz < 0) { cx = -cx; cz = -cz; }
          const dy = hm.heightAt(x, z) - y0;
          // Move down-gradient when above the start level, up when below.
          const corr = Math.max(-0.4, Math.min(0.4, -dy * 0.25));
          cx += (ex / gl) * corr; cz += (ez / gl) * corr;
          const nl = Math.hypot(cx, cz);
          dx = dx * 0.6 + (cx / nl) * 0.4; dz = dz * 0.6 + (cz / nl) * 0.4;
        }
      } else {
        drift += (rng.next() - 0.5) * 0.02;
        drift = Math.max(-0.012, Math.min(0.012, drift));
        const c = Math.cos(drift), s = Math.sin(drift);
        [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
      }
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const nxp = x + dx * step, nzp = z + dz * step;
      const i = g.index(nxp, nzp);
      if (i < 0 || lab[i] !== id) {
        // Reach a little past the edge so the street meets what lies beyond.
        out.push([nxp + dx * 0.6, nzp + dz * 0.6]);
        break;
      }
      x = nxp; z = nzp;
      if (k % 2 === 1) out.push([x, z]);
    }
    return out;
  }

  // 9. Piazzas at junctions: a lacus every ~90 m, compital shrines at crossroads.
  const piazzas: PlanPiazza[] = [];
  {
    const prng = new Rng(seed ^ 0x51ed);
    const ends: { p: Pt; dir: Pt; s: PlanStreet }[] = [];
    for (const s of streets) {
      const p = s.points;
      if (p.length < 2) continue;
      ends.push({ p: p[0], dir: unit(p[0][0] - p[1][0], p[0][1] - p[1][1]), s });
      const m = p.length - 1;
      ends.push({ p: p[m], dir: unit(p[m][0] - p[m - 1][0], p[m][1] - p[m - 1][1]), s });
    }
    prng.shuffle(ends);
    for (const e of ends) {
      const beyond = g.at(e.p[0] + e.dir[0] * 1.5, e.p[1] + e.dir[1] * 1.5);
      if (beyond !== K.ROAD && beyond !== K.STREET) continue;
      const kind: PlanPiazza['kind'] = piazzas.filter((q) => q.kind === 'lacus').length <= piazzas.length / 2 ? 'lacus' : 'compitum';
      const minSame = kind === 'lacus' ? 85 : 65;
      if (piazzas.some((q) => Math.hypot(q.junction[0] - e.p[0], q.junction[1] - e.p[1]) < (q.kind === kind ? minSame : 40))) continue;
      const r = 4.2;
      const sideSign = prng.chance(0.5) ? 1 : -1;
      const nrm: Pt = [-e.dir[1] * sideSign, e.dir[0] * sideSign];
      const off = e.s.width / 2 + STREET_MARGIN + r * 0.85;
      const center: Pt = [e.p[0] - e.dir[0] * (r + 1.2) + nrm[0] * off, e.p[1] - e.dir[1] * (r + 1.2) + nrm[1] * off];
      // Needs free ground under most of the disc.
      let free = 0, tot = 0;
      g.scanSegment(center, center, r, (i) => { tot++; if (cls[i] === K.FREE) free++; });
      if (tot === 0 || free / tot < 0.85) continue;
      g.scanSegment(center, center, r, (i) => { if (cls[i] === K.FREE) cls[i] = K.PIAZZA; });
      // Face the street the piazza opens on.
      const facing = Math.atan2(-nrm[0], -nrm[1]);
      piazzas.push({ id: `pz${piazzas.length}`, center, r, kind, facing, junction: e.p });
    }
  }
  // Courts: a street with nothing within reach ends in a small square (a compital shrine or a
  // lacus) straight ahead of it, so the lane stops somewhere (a wall, the river or a boundary
  // is reason enough to stop without one).
  {
    const crng = new Rng(seed ^ 0xc0a7);
    let courts = 0;
    for (const o of stubFix.orphans) {
      const s = streets[o.street];
      const pr = probeEnd(g, s, o.end);
      if (pr.beyond === K.OUTSIDE) continue;
      const r = 4.2;
      // Straight ahead of the end if the ground allows, else drawn back into the lane itself
      // (a wall, the river or an arcade just beyond): no building, wall, river, pier or road
      // under the disc.
      let center: Pt | null = null;
      for (const off of [r - 0.8, 0, -2, -3.5, -5.5]) {
        const c0: Pt = [pr.p[0] + pr.dir[0] * off, pr.p[1] + pr.dir[1] * off];
        if (piazzas.some((q) => Math.hypot(q.center[0] - c0[0], q.center[1] - c0[1]) < q.r + r + 8)) continue;
        let ok = 0, bad = 0, tot = 0;
        g.scanSegment(c0, c0, r, (i) => {
          tot++;
          const c = cls[i];
          if (c === K.FREE || c === K.SCRAP || c === K.STEEP || c === K.MARGIN || c === K.GARDEN || (c === K.STREET && g.owner[i] === s.index)) ok++;
          else bad++;
        });
        if (tot > 0 && bad === 0 && ok / tot >= 0.9) { center = c0; break; }
      }
      if (!center) continue;
      g.scanSegment(center, center, r, (i) => { if (cls[i] === K.FREE || cls[i] === K.SCRAP || cls[i] === K.STEEP) cls[i] = K.PIAZZA; });
      const kind: PlanPiazza['kind'] = crng.chance(0.5) ? 'lacus' : 'compitum';
      piazzas.push({ id: `pz${piazzas.length}`, center, r, kind, facing: Math.atan2(-pr.dir[0], -pr.dir[1]), junction: pr.p });
      courts++;
    }
    stats.courts = courts;
  }
  stats.piazzas = piazzas.length;
  // The houses stand round a piazza on straight lines: what is left of its square beyond the disc (and the nib between
  // it and the crossing street) stays open.
  const squares = piazzas.map((q) => {
    const f: Pt = [Math.sin(q.facing), Math.cos(q.facing)], t: Pt = [-f[1], f[0]];
    const at = (a: number, b: number): Pt => [q.center[0] + t[0] * a + f[0] * b, q.center[1] + t[1] * a + f[1] * b];
    const h = q.r + 0.3;
    const j = (q.junction[0] - q.center[0]) * t[0] + (q.junction[1] - q.center[1]) * t[1];
    const [a0, a1] = Math.abs(j) > h && Math.abs(j) < h + 5 ? [Math.min(-h, j), Math.max(h, j)] : [-h, h];
    return [at(a0, -h), at(a1, -h), at(a1, h), at(a0, h)] as Pt[];
  });
  const squareOf = new Map<number, number>();
  squares.forEach((sq, k) => g.scanPolygon(sq, (i) => {
    if (cls[i] === K.FREE) cls[i] = K.SCRAP;
    if (cls[i] === K.SCRAP || cls[i] === K.PIAZZA) squareOf.set(i, k);
  }));

  // 9a. The seams between the regions' polygons (the atlas draws them a few metres to a street's width apart, one by the
  // Colosseum) belong to the city: blocks like the rest, cut where the roads run through.
  for (const cells of seams()) {
    const id = nextId++;
    for (let q = 0, i = cells[0]; q < cells.length; i = cells[++q]) { cls[i] = K.FREE; lab[i] = id; }
    finals.push({ id, cells, level: 9 });
  }
  /** Ground of no region in a gap of at most 56 m between two, along a row or a column of the raster. */
  function seams(): Int32Array[] {
    const max = Math.round(56 / cell);
    const mark = new Uint8Array(N);
    const line = (start: number, step: number, n: number) => {
      let last = -1;
      for (let k = 0, i = start; k < n; k++, i += step) {
        if (region[i] === 255) continue;
        if (last >= 0 && k - last > 1 && k - last <= max) for (let q = last + 1, j = start + q * step; q < k; q++, j += step) if (cls[j] === K.OUTSIDE) mark[j] = 1 + region[i];
        last = k;
      }
    };
    for (let iz = 0; iz < nz; iz++) line(iz * nx, 1, nx);
    for (let ix = 0; ix < nx; ix++) line(ix, nx, nz);
    const comps = components(g, (i) => mark[i] > 0 && cls[i] === K.OUTSIDE).comps.filter((c) => c.length * cellArea >= 150);
    for (const c of comps) for (let q = 0, i = c[0]; q < c.length; i = c[++q]) region[i] = mark[i] - 1;
    return comps;
  }

  // 9b. Ground the landmarks stand things on beyond their own (outworks.ts), and the district anchors' own corners
  // (`MARKER_GROUND`, out to the nearest street): open town ground. After the streets, so no street moves for it (nor is it a
  // landmark's margin: the roads beside it would change their kerbs).
  const outworks: Pt[][] = [];
  const outworkOf = new Map<number, number>();
  if (opts.outworks !== false) {
    for (const [index, lm] of atlas.LANDMARKS.entries()) {
      const mk = MARKER_GROUND[lm.id];
      const [cx, cz] = g2(lm.center);
      const ry = bearingToRotationY(lm.rotation), cos = Math.cos(ry), sin = Math.sin(ry);
      const at = (x: number, z: number): Pt => [cx + x * cos + z * sin, cz - x * sin + z * cos];
      const rects = mk ? [toStreet([-mk.w / 2, -mk.d / 2, mk.w / 2, mk.d / 2], at)] : OUTWORKS[lm.id] ?? [];
      const mine: number[] = [];
      for (const [x0, z0, x1, z1] of rects) {
        const poly = [at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)];
        const k = outworks.push(signedArea(poly) > 0 ? poly : poly.reverse()) - 1;
        g.scanPolygon(poly, (i) => {
          if (cls[i] !== K.FREE) return;
          cls[i] = K.SCRAP;
          outworkOf.set(i, k);
          mine.push(i);
        });
      }
      // Slots a house could not stand in, between them and the landmark's own margin.
      const own = (i: number) => ((cls[i] === K.MARGIN || cls[i] === K.LANDMARK) && g.owner[i] === index) || outworkOf.has(i);
      for (const step of [1, nx]) for (const i of mine) for (const dir of [step, -step]) {
        let k = 1;
        while (k <= 4 && cls[i + dir * k] === K.FREE) k++;
        if (k > 1 && k <= 4 && own(i + dir * k)) for (let q = 1; q < k; q++) { cls[i + dir * q] = K.SCRAP; outworkOf.set(i + dir * q, outworkOf.get(i)!); }
      }
    }
  }
  // The story's places: a square from the place out to the nearest street.
  for (const pin of [...PINNED_OPEN, ...STORY_GROUND] as readonly { at: readonly [number, number]; r: number; poly?: readonly (readonly [number, number])[] }[]) {
    if (pin.poly) {
      pave(pin.poly as Pt[]);
      continue;
    }
    const c = g2(pin.at);
    let to = null as Pt | null, bd = 30;
    const near = (pts: readonly Pt[], half: number) => {
      for (let k = 0; k + 1 < pts.length; k++) {
        const a = pts[k], b = pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        const q: Pt = [a[0] + dx * t, a[1] + dz * t], d = Math.hypot(q[0] - c[0], q[1] - c[1]) - half;
        if (d < bd) { bd = d; to = q; }
      }
    };
    for (const s of streets) near(s.points, s.width / 2);
    for (const r of roads) if (r.style !== 'stairs') near(r.points, r.half);
    if (!to) continue;
    const L = Math.hypot(to[0] - c[0], to[1] - c[1]) || 1, u: Pt = [(to[0] - c[0]) / L, (to[1] - c[1]) / L], v: Pt = [-u[1], u[0]];
    const at = (a: number, b: number): Pt => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b];
    pave([at(-pin.r, -pin.r), at(L, -pin.r), at(L, pin.r), at(-pin.r, pin.r)]);
  }
  function pave(poly: Pt[]) {
    const k = outworks.push(signedArea(poly) > 0 ? poly : poly.slice().reverse()) - 1;
    g.scanPolygon(poly, (i) => {
      if (cls[i] === K.FREE) cls[i] = K.SCRAP;
      if (cls[i] === K.SCRAP && !squareOf.has(i)) outworkOf.set(i, k);
    });
  }
  /** A marker's ground, carried out to the nearest street or square on one side. */
  function toStreet(r: [number, number, number, number], at: (x: number, z: number) => Pt): [number, number, number, number] {
    const mx = (r[0] + r[2]) / 2, mz = (r[1] + r[3]) / 2;
    for (let d = 0; d < 30; d += 1) for (const s of [0, 1, 2, 3]) {
      const p = s === 0 ? at(r[0] - d, mz) : s === 1 ? at(mx, r[1] - d) : s === 2 ? at(r[2] + d, mz) : at(mx, r[3] + d);
      const c = g.at(p[0], p[1]);
      if (c !== K.STREET && c !== K.ROAD && c !== K.PIAZZA) continue;
      const out = [...r] as [number, number, number, number];
      out[s] += s < 2 ? -d - 1 : d + 1;
      return out;
    }
    return r;
  }

  // 10. Blocks.
  const features = new Map<string, Feature>();
  const feature = (key: string, line: readonly Pt[], closed: boolean, off: number): Feature => {
    let f = features.get(key);
    if (!f) features.set(key, (f = { key, line, closed, off }));
    return f;
  };
  /** What a block's boundary runs along at a cell outside it (outline.ts). */
  const featureAt = (i: number, x: number, z: number): Feature | null => {
    if (i < 0) return null;
    const o = g.owner[i];
    const sq = squareOf.get(i);
    if (sq !== undefined) return feature(`pz${sq}`, squares[sq], true, 0);
    const ow = outworkOf.get(i);
    if (ow !== undefined) return feature(`ow${ow}`, outworks[ow], true, 0);
    switch (cls[i]) {
      case K.STREET: return streets[o] ? feature(`st${o}`, streets[o].points, false, streets[o].width / 2 + STREET_MARGIN) : null;
      case K.ROAD: { const r = roads[o - 1_000_000]; return r ? feature(`rd${r.index}`, r.points, false, r.half + 0.7) : null; }
      case K.MARGIN: { const l = lmByIndex.get(o); return l ? feature(`lm${o}`, l.poly, true, MARGIN) : null; }
      case K.PLAZA: { const l = lmByIndex.get(o); return l ? feature(`pl${o}`, l.poly, true, 0) : null; }
      case K.AQUEDUCT: {
        let best: PlanAqueduct | null = null, bd = 6;
        for (const a of aqueducts) for (let k = 0; k + 1 < a.points.length; k++) { const d = distSeg([x, z], a.points[k], a.points[k + 1]); if (d < bd) { bd = d; best = a; } }
        return best ? feature(`aq${best.id}`, best.points, false, 3.2) : null;
      }
      default: return null;
    }
  };
  const blocks: PlanBlock[] = [];
  const streetByIndex = new Map(streets.map((st) => [st.index, st]));
  const majors = atlas.LANDMARKS.filter((l) => SIGHTLINE_LANDMARKS.has(l.id) || (l.priority === 1 && l.height >= 20 && l.siting !== 'open'));
  const majorGeo = majors.map((l) => ({ c: g2(l.center), r: footprintR(l.footprint, l.center) * S }));
  for (const fc of finals) {
    const pieces = splitCells(g, fc.cells, (i) => lab[i] === fc.id && cls[i] === K.FREE, mark, stamp);
    stamp += 2;
    for (const cells of pieces) {
      const area = cells.length * cellArea;
      if (area < 150) {
        for (let q = 0, i = cells[0]; q < cells.length; i = cells[++q]) cls[i] = K.SCRAP;
        continue;
      }
      for (let q = 0, i = cells[0]; q < cells.length; i = cells[++q]) mark[i] = -7;
      const loops = traceLoops(g, cells, (i) => mark[i] === -7);
      for (let q = 0, i = cells[0]; q < cells.length; i = cells[++q]) mark[i] = 0;
      const outers = loops.filter((l) => signedArea(l) > 0).sort((a, b) => signedArea(b) - signedArea(a));
      if (!outers.length) continue;
      const outline = vectorOutline(g, outers[0], featureAt);
      const holes = loops.filter((l) => signedArea(l) < 0 && Math.abs(signedArea(l)) > 12).map((h) => cleanRing(simplifyRing(h.slice().reverse(), 0.8), 0.3)).filter((h) => h.length >= 3);
      const oa = signedArea(outline);
      if (outline.length < 3 || oa < 120) {
        for (let q = 0, i = cells[0]; q < cells.length; i = cells[++q]) cls[i] = K.SCRAP;
        continue;
      }
      let perim = 0;
      for (let k = 0; k < outline.length; k++) {
        const a = outline[k], b = outline[(k + 1) % outline.length];
        perim += Math.hypot(b[0] - a[0], b[1] - a[1]);
      }
      if ((2 * oa) / perim < 6.5) {
        for (let q = 0, i = cells[0]; q < cells.length; i = cells[++q]) cls[i] = K.SCRAP;
        continue;
      }
      const centroid = polyCentroid(outline);
      let radius = 0;
      for (const p of outline) radius = Math.max(radius, Math.hypot(p[0] - centroid[0], p[1] - centroid[1]));
      const ch = character(centroid[0], centroid[1]);
      // Frontages and sidewalk heights from what lies outside each edge.
      const frontEdges: number[] = [], openEdges: number[] = [], sidewalk: number[] = [];
      for (let k = 0; k < outline.length; k++) {
        const a = outline[k], b = outline[(k + 1) % outline.length];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ox = (b[1] - a[1]) / (L || 1), oz = -(b[0] - a[0]) / (L || 1);
        let road = 0, street = 0, vicus = 0, open = 0;
        for (const t of [0.2, 0.5, 0.8]) {
          let x = a[0] + (b[0] - a[0]) * t + ox * 1.6, z = a[1] + (b[1] - a[1]) * t + oz * 1.6;
          let c = outworkOf.has(g.index(x, z)) ? K.PIAZZA : g.at(x, z);
          // (over the open scrap of a corner cut square, or of a square's rim, to the street beyond)
          for (let far = 3.2; far < 9 && (c === K.SCRAP || (c === K.FREE && g.ownerAt(x, z) < 2_000_000)); far += 1.6) {
            x = a[0] + (b[0] - a[0]) * t + ox * far;
            z = a[1] + (b[1] - a[1]) * t + oz * far;
            c = g.at(x, z);
          }
          if (c === K.ROAD) road++;
          else if (c === K.STREET) {
            street++;
            if (streetByIndex.get(g.ownerAt(x, z))?.kind === 'vicus') vicus++;
          } else if (c === K.PIAZZA || c === K.PLAZA || c === K.MARGIN || c === K.AQUEDUCT) open++;
        }
        // One datum per edge (datum.ts): the sidewalk of the street it fronts (only a vicus has one:
        // lanes and alleys are flush), else flush with the paving.
        const sw = road >= 2 ? SIDEWALK.road : street >= 2 ? (vicus * 2 >= street ? SIDEWALK.street : SIDEWALK.lane) : SIDEWALK.other;
        sidewalk.push(sw);
        if (L >= 3 && road + street + open >= 2) {
          frontEdges.push(k);
          if (road + street < 2) openEdges.push(k);
        }
      }
      // Slope under the block.
      const bb = polyBounds(outline);
      const sl = Math.hypot(
        (hm.heightAt(bb.maxX, centroid[1]) - hm.heightAt(bb.minX, centroid[1])) / Math.max(1, bb.maxX - bb.minX),
        (hm.heightAt(centroid[0], bb.maxZ) - hm.heightAt(centroid[0], bb.minZ)) / Math.max(1, bb.maxZ - bb.minZ),
      );
      const index = blocks.length;
      const bseed = hash2(Math.round(centroid[0]), Math.round(centroid[1]), seed);
      const brng = new Rng(bseed);
      let pGarden = smooth(0.62, 0.1, ch.density) * 0.85 + (sl > 0.28 ? 0.35 : 0);
      if (ch.corridor) pGarden = 0;
      if (!frontEdges.length) pGarden = 1;
      const garden = brng.chance(Math.min(1, pGarden));
      let maxStoreys = ch.q?.maxStoreys ?? (ch.density > 0.85 ? 6 : 5);
      for (const m of majorGeo) {
        if (Math.hypot(m.c[0] - centroid[0], m.c[1] - centroid[1]) - m.r - radius * 0.5 < SIGHTLINE_RADIUS) {
          maxStoreys = Math.min(maxStoreys, 4);
          break;
        }
      }
      const typical = ch.reg?.typical ?? [];
      const allowHorrea = !!ch.q?.horrea || ((typical.includes('warehouse') || typical.includes('horrea')) && ch.density > 0.6);
      const detailed = inDetail(centroid[0], centroid[1]);
      const blk: PlanBlock = {
        id: `b${index}`, index, outline, holes, area: oa, centroid, radius,
        kind: garden ? 'garden' : 'built', openEdges,
        region: ch.reg?.id ?? 'none', quarter: ch.q?.id ?? null,
        density: ch.density, wealth: ch.wealth, maxStoreys, allowHorrea,
        // The golden path's yards are paved (no bare earth on the first walk of the game).
        yard: 'dirt', // the terrain's own trodden earth (roads.ts townGround): a sheet of cobbles or gravel ended at the block's outline
        frontEdges, sidewalk, detailed,
        cell: `${Math.floor(centroid[0] / mergeCell)},${Math.floor(centroid[1] / mergeCell)}`,
        seed: bseed, slope: sl, corridor: ch.corridor,
      };
      if (garden && frontEdges.length) {
        const steep = outline.some((a, k) => {
          const b = outline[(k + 1) % outline.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 6));
          for (let q = 0; q < n; q++) {
            const h = (t: number) => hm.heightAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
            if (Math.abs(h((q + 1) / n) - h(q / n)) > 0.42 * (L / n) + 0.3) return true;
          }
          return false;
        });
        // (nor where it runs on into a grove or a park: a wall there would cut across the grass)
        let open = 0;
        outline.forEach((a, k) => {
          const b = outline[(k + 1) % outline.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          for (let s = 1; s < L; s += 2) if (g.at(a[0] + ((b[0] - a[0]) * s + (b[1] - a[1]) * 2.4) / L, a[1] + ((b[1] - a[1]) * s - (b[0] - a[0]) * 2.4) / L) === K.GARDEN) open += 2;
        });
        blk.walled = !steep && open < perim * 0.12;
      }
      blocks.push(blk);
      for (let q = 0, i = cells[0]; q < cells.length; i = cells[++q]) {
        if (garden) cls[i] = K.GARDEN;
        g.owner[i] = 2_000_000 + index;
      }
    }
  }
  stats.blocks = blocks.length;
  stats.builtBlocks = blocks.filter((b) => b.kind === 'built').length;
  stats.totalMs = now() - t0;
  lab = mark = depthGrid = bfsQueue = new Int32Array(0);
  // The flights of steps in the steep vici, where the blocks left their ground open.
  stats.streetFlights = 0;
  for (const f of trim.flights) {
    const cells = new Set<number>();
    let open = true;
    for (let i = 0; i + 1 < f.points.length && open; i++) {
      const [ax, az] = f.points[i], [bx, bz] = f.points[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L);
      for (let k = 0; k <= n && open; k++) for (const s of [-f.width / 2, 0, f.width / 2]) {
        const ix = g.ix(ax + ((bx - ax) * k) / n - ((bz - az) / L) * s), iz = g.iz(az + ((bz - az) * k) / n + ((bx - ax) / L) * s), c = iz * g.nx + ix;
        const cls = g.inside(ix, iz) ? g.cls[c] : K.OUTSIDE;
        if (cls === K.FREE || cls === K.SCRAP || cls === K.STEEP) cells.add(c);
        else if (cls !== K.STREET && cls !== K.ROAD && cls !== K.PIAZZA) { open = false; break; }
      }
    }
    // (an alley is earth: steps in it only between houses, not up an open hillside)
    if (open && f.kind === 'alley') {
      const [ax, az] = f.points[0], [bx, bz] = f.points[f.points.length - 1], L = Math.hypot(bx - ax, bz - az) || 1, r = f.width / 2 + 3;
      open = [-r, r].some((s) => g.cls[g.index((ax + bx) / 2 - ((bz - az) / L) * s, (az + bz) / 2 + ((bx - ax) / L) * s)] === K.FREE);
    }
    if (!open) continue;
    const index = streets.length;
    streets.push({ ...f, id: `st${index}`, index });
    for (const c of cells) { g.cls[c] = K.STREET; g.owner[c] = index; }
    stats.streetFlights++;
  }
  return { grid: g, hy, region, roads, streets, blocks, piazzas, walls, gates, aqueducts, bridges: (atlas.BRIDGES ?? []).map((b) => ({ id: b.id, a: g2(b.a), b: g2(b.b), width: Math.max(3, b.width * S) })), plazas, detailBounds, detailRects, inDetail, mergeCell, landmarkCategory: atlas.LANDMARKS.map((l) => l.category), landmarkPolys: lmPolys.filter((l) => l.solid).map((l) => ({ index: l.index, id: l.lm.id, category: l.lm.category, poly: l.poly })), corridor: (x, z) => corridorAt(x, z).w > 0.5, roadDetours, ground: groundGrid(hm), retaining: retainingOf(hm), cliffEnds, drop: drawnDrop(hm, roads), kept: new Set([...outworkOf.keys(), ...squareOf.keys()]), stats };
}

/** The heightmap's retaining runs (GROUND's `features.retaining`, terrain v2), or none. */
function retainingOf(hm: HeightSource): readonly RetainingRun[] {
  const r = (hm.features as { retaining?: unknown } | null | undefined)?.retaining;
  return Array.isArray(r) ? (r as RetainingRun[]) : [];
}

/** How deep the drawn terrain sinks under paved roads and pads (terrainMaterial.ts), and over what signed distance to their edge it fades. */
const DRAWN_DROP = 0.09;
const DROP_FROM = 0.75, DROP_TO = -0.25;

/**
 * The drawn terrain's drop under `heightAt`, as terrainMaterial.ts draws the leaf level: at every
 * lattice vertex DRAWN_DROP × smoothstep(0.75, −0.25, d) of its signed distance d to the nearest
 * basalt road's band (or flight of steps), or to the nearest pad (landmark pads, unpaved roads, quay
 * tops) — the fields terrainData.ts bakes —, linear over the lattice triangles the mesh draws (b–c
 * under terrain v2, a–d under v1). Computed per vertex on demand. (The one unpaved desire path, also
 * a pad in terrainData, is left out.) Null without features.
 */
export function drawnDrop(hm: HeightSource, planRoads?: readonly PlanRoad[]): ((x: number, z: number) => number) | null {
  const feat = hm.features as { roads?: readonly { points: readonly P2[]; width: number; paving?: string }[]; pads?: readonly { polygon: readonly P2[] }[]; rivers?: readonly TerrainRiver[]; quays?: readonly TerrainQuay[] } | null | undefined;
  if (!feat || typeof hm.minX !== 'number' || typeof hm.minZ !== 'number' || typeof hm.spacing !== 'number') return null;
  const S = WORLD_SCALE, x0 = hm.minX, z0 = hm.minZ, sp = hm.spacing, bc = hm.profile !== 'v1';
  const reach = DROP_FROM + 0.01;
  type Seg = { ax: number; az: number; bx: number; bz: number; half: number; road: boolean };
  type PadP = { poly: P2[]; minX: number; minZ: number; maxX: number; maxZ: number };
  const B = 32;
  const segs = new Map<number, Seg[]>(), pads = new Map<number, PadP[]>();
  const key = (bx: number, bz: number) => (bz + 32768) * 65536 + bx + 32768;
  const put = <T>(m: Map<number, T[]>, a: number, b: number, c: number, d: number, v: T) => {
    for (let bz = Math.floor(b / B); bz <= Math.floor(d / B); bz++)
      for (let bx = Math.floor(a / B); bx <= Math.floor(c / B); bx++) {
        const k = key(bx, bz);
        const l = m.get(k);
        if (l) l.push(v);
        else m.set(k, [v]);
      }
  };
  const isPaved = (p: string | undefined) => (p ?? 'basalt') === 'basalt' || p === 'steps';
  // (The paved roads as planned, bent round buildings: Terrain.markRoads paints them there too.)
  const lines = [
    ...(feat.roads ?? []).filter((r) => !planRoads || !isPaved(r.paving)),
    ...(planRoads ?? []).filter((r) => r.style === 'paved' || r.style === 'stairs').map((r) => ({ points: r.points.map((q) => [q[0] / S, q[1] / S] as P2), width: r.carriage / S, paving: 'basalt' })),
  ];
  for (const r of lines) {
    const half = (r.width * S) / 2, road = isPaved(r.paving);
    for (let k = 0; k + 1 < r.points.length; k++) {
      const ax = r.points[k][0] * S, az = r.points[k][1] * S, bx = r.points[k + 1][0] * S, bz = r.points[k + 1][1] * S;
      const m = half + reach;
      put(segs, Math.min(ax, bx) - m, Math.min(az, bz) - m, Math.max(ax, bx) + m, Math.max(az, bz) + m, { ax, az, bx, bz, half, road });
    }
  }
  for (const p of feat.pads ?? []) {
    const poly = p.polygon.map((q) => [q[0] * S, q[1] * S] as P2);
    const b = polyBounds(poly as Pt[]);
    put(pads, b.minX - reach, b.minZ - reach, b.maxX + reach, b.maxZ + reach, { poly, ...b });
  }
  // Quay tops (terrainData: a pad from half − 0.5 to half + width out from the river's axis, s0..s1 along it).
  type QuayP = { river: TerrainRiver; line: ChainedLine; q: ResolvedQuay; minX: number; minZ: number; maxX: number; maxZ: number };
  const quays = new Map<number, QuayP[]>();
  for (const river of feat.rivers ?? []) {
    if (!(feat.quays ?? []).some((q) => q.river === river.id)) continue;
    const line = chain(river.centerline);
    for (const q of resolveQuays(feat.quays ?? [], river.id, line)) {
      const pad = Math.max(...river.width) / 2 + (q.quay.width ?? 12) + 4;
      const xs = [q.quay.from[0], q.quay.to[0]], zs = [q.quay.from[1], q.quay.to[1]];
      const b = { minX: (Math.min(...xs) - pad) * S, minZ: (Math.min(...zs) - pad) * S, maxX: (Math.max(...xs) + pad) * S, maxZ: (Math.max(...zs) + pad) * S };
      put(quays, b.minX, b.minZ, b.maxX, b.maxZ, { river, line, q, ...b });
    }
  }
  const ss = (d: number) => {
    const t = Math.min(1, Math.max(0, (d - DROP_FROM) / (DROP_TO - DROP_FROM)));
    return t * t * (3 - 2 * t);
  };
  const cache = new Map<number, number>();
  const at = (i: number, j: number): number => {
    const k = j * 1048576 + i;
    let v = cache.get(k);
    if (v !== undefined) return v;
    const x = x0 + i * sp, z = z0 + j * sp;
    let rd = Infinity, pd = Infinity;
    const bk = key(Math.floor(x / B), Math.floor(z / B));
    for (const s of segs.get(bk) ?? []) {
      const d = Math.sqrt(segDist2(x, z, s.ax, s.az, s.bx, s.bz)) - s.half;
      if (s.road) rd = Math.min(rd, d);
      else pd = Math.min(pd, d);
    }
    for (const p of pads.get(bk) ?? []) {
      if (x < p.minX - reach || x > p.maxX + reach || z < p.minZ - reach || z > p.maxZ + reach) continue;
      pd = Math.min(pd, signedDistance(x, z, p.poly));
    }
    for (const qp of quays.get(bk) ?? []) {
      if (x < qp.minX || x > qp.maxX || z < qp.minZ || z > qp.maxZ) continue;
      const f = footOn(qp.line, x / S, z / S);
      if (f.side !== qp.q.side) continue;
      const w0 = qp.river.width[f.i] ?? qp.river.width[qp.river.width.length - 1];
      const w1 = qp.river.width[f.i + 1] ?? w0;
      const half = (w0 + (w1 - w0) * f.t) / 2;
      pd = Math.min(pd, Math.max(half - 0.5 - f.d, f.d - (half + (qp.q.quay.width ?? 12)), qp.q.s0 - f.s, f.s - qp.q.s1) * S);
    }
    v = DRAWN_DROP * Math.max(ss(rd), ss(pd));
    cache.set(k, v);
    return v;
  };
  return (x: number, z: number) => {
    const fx = (x - x0) / sp, fz = (z - z0) / sp;
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    if (bc) return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
    return tz >= tx ? a + (d - c) * tx + (c - a) * tz : a + (b - a) * tx + (d - b) * tz;
  };
}

/** The lattice `heightAt` is linear on (a terrain v2 Heightmap), else null. */
function groundGrid(hm: HeightSource): { x0: number; z0: number; s: number } | null {
  return hm.profile === 'v2' && typeof hm.minX === 'number' && typeof hm.minZ === 'number' && typeof hm.spacing === 'number' ? { x0: hm.minX, z0: hm.minZ, s: hm.spacing } : null;
}

/** A minor street's grade over 4 m (rise / run) may not pass this (the grades audit: none over 58 %, at most 15 over 45 %). */
export const STREET_MAX_GRADE = 0.44;
/** Nor may it cross ground steeper than this (degrees): it ends at the cliff. */
export const STREET_MAX_GROUND_DEG = 35;
/** Pieces of a cut street shorter than this (m) are dropped. */
const STREET_MIN_PIECE = 6;
/** The steepest flight of steps in a street (a riser of 17 cm on a tread of 27), and the longest (m). */
const FLIGHT_MAX_GRADE = 0.64, FLIGHT_MAX_LENGTH = 32;
/** How much the ground may lean across one, and from where on it is built narrow (the steps stand clear of the higher side). */
const FLIGHT_MAX_CROSS = 0.36, FLIGHT_LEAN = 0.12;

/**
 * The heights (over `H`'s zero) a flight's nodes stand at: its ends on the street, those between on the higher of its two
 * sides, so that no bank lies over the steps. (roads.ts builds to these.)
 */
export function flightHeights(p: readonly Pt[], width: number, H: (x: number, z: number) => number): number[] {
  return p.map(([x, z], i) => {
    const y = H(x, z);
    if (i === 0 || i === p.length - 1) return y;
    const dx = p[i + 1][0] - p[i - 1][0], dz = p[i + 1][1] - p[i - 1][1], l = Math.hypot(dx, dz) || 1, ox = (-dz / l) * (width / 2), oz = (dx / l) * (width / 2);
    return Math.max(y, Math.min(y + 0.5, Math.max(H(x + ox, z + oz), H(x - ox, z - oz))));
  });
}

/**
 * Cuts every minor street where it would climb too steeply: wherever its grade over 4 m (sampled
 * every metre, as the grades audit does) passes STREET_MAX_GRADE or the ground under it is steeper
 * than STREET_MAX_GROUND_DEG, the street ends; what is left on either side stays a street (the
 * first piece keeps the street's id, the others are added at the end), pieces under
 * STREET_MIN_PIECE are dropped. Where steps can climb what was cut out it offers a flight (`flights`: a street of its own,
 * every segment of it steps), for planCity to lay if the ground is still open when the blocks are done. Mutates `streets`.
 */
export function trimSteepStreets(streets: PlanStreet[], H: (x: number, z: number) => number, maxGrade = STREET_MAX_GRADE, maxGroundDeg = STREET_MAX_GROUND_DEG): { cut: number; dropped: number; metres: number; ends: Pt[]; flights: PlanStreet[] } {
  const ends: Pt[] = [];
  const stairs: PlanStreet[] = [];
  const groundTan = Math.tan((maxGroundDeg * Math.PI) / 180);
  let cut = 0, dropped = 0, metres = 0;
  const n0 = streets.length;
  for (let si = 0; si < n0; si++) {
    const st = streets[si];
    const pts = st.points;
    // Samples every ≤ 1 m (arc length s).
    const xs: number[] = [], zs: number[] = [], ss: number[] = [];
    let acc = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      const m = Math.max(1, Math.ceil(L));
      for (let k = 0; k < m; k++) {
        xs.push(ax + ((bx - ax) * k) / m);
        zs.push(az + ((bz - az) * k) / m);
        ss.push(acc + (L * k) / m);
      }
      acc += L;
    }
    const last = pts[pts.length - 1];
    xs.push(last[0]);
    zs.push(last[1]);
    ss.push(acc);
    const n = xs.length;
    const y = xs.map((x, i) => H(x, zs[i]));
    // Stretches [s0, s1] to take out: every sample of a window that is too steep, and steep ground.
    const bad: [number, number][] = [];
    let a = 0, b = 0;
    for (let i = 0; i < n; i++) {
      while (a < i && ss[i] - ss[a] > 2) a++;
      while (b + 1 < n && ss[b + 1] - ss[i] <= 2) b++;
      const run = ss[b] - ss[a];
      const steep = run > 1e-6 && Math.abs(y[b] - y[a]) / run > maxGrade;
      const gx = (H(xs[i] + 1, zs[i]) - H(xs[i] - 1, zs[i])) / 2, gz = (H(xs[i], zs[i] + 1) - H(xs[i], zs[i] - 1)) / 2;
      const cliff = Math.hypot(gx, gz) > groundTan;
      if (steep || cliff) {
        const s0 = steep ? ss[a] : ss[Math.max(0, i - 1)], s1 = steep ? ss[b] : ss[Math.min(n - 1, i + 1)];
        if (bad.length && s0 <= bad[bad.length - 1][1] + 1e-6) bad[bad.length - 1][1] = Math.max(bad[bad.length - 1][1], s1);
        else bad.push([s0, s1]);
      }
    }
    if (!bad.length) continue;
    cut++;
    // What is left.
    const keep: [number, number][] = [];
    let from = 0;
    for (const [s0, s1] of bad) {
      if (s0 - from >= STREET_MIN_PIECE) keep.push([from, s0]);
      else metres += Math.max(0, s0 - from);
      metres += s1 - s0;
      from = s1;
    }
    if (acc - from >= STREET_MIN_PIECE) keep.push([from, acc]);
    else metres += Math.max(0, acc - from);
    const slice = (s0: number, s1: number): Pt[] => {
      const out: Pt[] = [];
      let acc2 = 0;
      const at = (s: number): Pt => {
        let t = 0;
        for (let i = 0; i + 1 < pts.length; i++) {
          const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
          if (t + L >= s || i === pts.length - 2) {
            const f = L > 0 ? Math.min(1, Math.max(0, (s - t) / L)) : 0;
            return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
          }
          t += L;
        }
        return [pts[0][0], pts[0][1]];
      };
      out.push(at(s0));
      for (let i = 0; i + 1 < pts.length; i++) {
        acc2 += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (acc2 > s0 + 1e-6 && acc2 < s1 - 1e-6) out.push([pts[i + 1][0], pts[i + 1][1]]);
      }
      out.push(at(s1));
      return out;
    };
    if (!keep.length) {
      // Nothing walkable left: the street keeps a zero-length stub so its index (the raster's owner ids) stays valid.
      dropped++;
      st.points = [pts[0], pts[0]];
      st.steps = [false];
      continue;
    }
    // A flight up what lies between: segments of about three metres on the ground, none steeper than FLIGHT_MAX_GRADE.
    const flight = (s0: number, s1: number): void => {
      if (s1 - s0 > FLIGHT_MAX_LENGTH || s1 - s0 < 1.5) return;
      const m = Math.max(1, Math.round((s1 - s0) / 3)), p = Array.from({ length: m + 1 }, (_, i) => { const q = slice(s0 + ((s1 - s0) * i) / m, acc); return q[0]; });
      let lean = 0;
      for (let i = 0; i < m; i++) {
        const [ax, az] = p[i], [bx, bz] = p[i + 1], L = Math.hypot(bx - ax, bz - az);
        if (L < 0.5 || Math.abs(H(bx, bz) - H(ax, az)) / L > FLIGHT_MAX_GRADE) return;
        const mx = (ax + bx) / 2, mz = (az + bz) / 2, nx = (-(bz - az) / L) * 1.5, nz = ((bx - ax) / L) * 1.5;
        lean = Math.max(lean, Math.abs(H(mx + nx, mz + nz) - H(mx - nx, mz - nz)) / 3);
        if (lean > FLIGHT_MAX_CROSS) return;
        // (the ground may not stand out of the middle of a flight, nor fall away under it)
        if (Math.abs(H(mx, mz) - (H(ax, az) + H(bx, bz)) / 2) > 0.45) return;
      }
      const width = lean > FLIGHT_LEAN ? 2.6 : Math.max(2.6, Math.min(st.kind === 'vicus' ? st.width - 1.7 : st.width, 4)), ys = flightHeights(p, width, H);
      if (ys.some((y, i) => i && Math.abs(y - ys[i - 1]) / Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) > FLIGHT_MAX_GRADE + 0.04)) return;
      // (roads.ts builds them 0.4 m narrower than the street)
      stairs.push({ ...st, width: width + 0.4, points: p, steps: p.slice(1).map(() => true) });
    };
    keep.forEach(([s0, s1], k) => {
      const p = slice(s0, s1);
      if (s0 > 1e-6) ends.push(p[0]);
      if (s1 < acc - 1e-6) ends.push(p[p.length - 1]);
      if (k === 0) flight(0, s0);
      flight(s1, keep[k + 1]?.[0] ?? acc);
      if (k === 0) {
        st.points = p;
        st.steps = p.slice(1).map(() => false);
      } else {
        const index = streets.length;
        streets.push({ ...st, id: `st${index}`, index, points: p, steps: p.slice(1).map(() => false) });
      }
    });
  }
  return { cut, dropped, metres, ends, flights: stairs };
}

// ---------------------------------------------------------------- small geometry

function now() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function rot(d: Pt, a: number): Pt {
  const c = Math.cos(a), s = Math.sin(a);
  return [d[0] * c - d[1] * s, d[0] * s + d[1] * c];
}

function unit(x: number, z: number): Pt {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}

export function polylineLen(p: readonly Pt[]): number {
  let L = 0;
  for (let k = 0; k + 1 < p.length; k++) L += Math.hypot(p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1]);
  return L;
}

function distSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
}

/** Douglas–Peucker on an open polyline. */
export function simplifyOpen(pts: readonly Pt[], tol: number): Pt[] {
  if (pts.length <= 2) return pts.slice() as Pt[];
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop()!;
    let best = -1, bi = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const d = distSeg(pts[i], pts[i0], pts[i1]);
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol && bi > 0) {
      keep[bi] = 1;
      stack.push([i0, bi], [bi, i1]);
    }
  }
  return pts.filter((_, i) => keep[i]) as Pt[];
}

/** Offset a polyline sideways by d along its left normal (−dz, dx). */
export function offsetLine(pts: readonly Pt[], d: number): Pt[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const [tx, tz] = unit(b[0] - a[0], b[1] - a[1]);
    return [p[0] - tz * d, p[1] + tx * d] as Pt;
  });
}

function footprintR(fp: (typeof Atlas.LANDMARKS)[number]['footprint'], center: readonly [number, number]): number {
  if (fp.kind === 'rect') return Math.hypot(fp.w, fp.d) / 2;
  if (fp.kind === 'ellipse') return Math.max(fp.rx, fp.rz);
  if (fp.kind === 'circle') return fp.r;
  let r = 0;
  for (const [x, z] of fp.points) r = Math.max(r, Math.hypot(x - center[0], z - center[1]));
  return r;
}

export type { P2 };
