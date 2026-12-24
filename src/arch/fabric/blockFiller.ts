/**
 * CityBlockFiller: fills a city block (polygon in game coordinates) with lots facing the streets
 * around it, wall to wall (ring.ts) — insulae, domus, small shop rows, the odd horrea — and closes
 * the court behind them with walls and gates (enclosure.ts). Works on sloping terrain (each lot gets its own floor
 * level at the highest sidewalk point of its frontage, with plinths/stepped foundations below).
 *
 *   const r = new CityBlockFiller().fill(poly, { density: 0.8, wealth: 0.3, seed: 7, heightAt });
 *   placeAndRegister(game, 'block7', r.builder.build('block7'), r.builder.colliders, { x: 0, y: 0, z: 0 });
 *
 * The polygon is the block's property line (the outer edge of the sidewalks), unless
 * `streetWidth` is given, in which case it is treated as the street centrelines and inset.
 * Deterministic per seed. `planLots` is the pure (geometry-free) part.
 */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import { MeshBuilder } from '../../gfx/MeshBuilder';
import type { MaterialId } from '../../gfx/materialIds';
import { placeProp } from '../props/props';
import { Draw } from './draw';
import { domus } from './domus';
import { horrea } from './horrea';
import { insula, MAX_BUILDING_HEIGHT } from './insula';
import { distToSegment, ensurePositive, insetPolygon, nearPolygon, signedArea, pointInPolygon, polygonBounds, type OBB } from './polygon';
import { bendBuilding, bendOf, bendPoint, pointInLot, type Quad } from './quad';
import { compoundWall } from './enclosure';
import { planRing, type FrontWall, type Ring } from './ring';
import { insulaTop } from './tops';
import { buildPlaza } from './streets';
import type { ShopKind } from './shops';
import type { BuildingOutput, Detail, HeightFn, Polygon, Spot, Vec2 } from './types';

export type LotKind = 'insula' | 'domus' | 'horrea' | 'shops';

export interface FillOptions {
  heightAt: HeightFn;
  /** 0 = sparse (gaps, gardens, low buildings) … 1 = packed (continuous tall frontage). */
  density?: number;
  /** 0 = poor (tall insulae, workshops) … 1 = rich (domus, porticoes, fine shops). */
  wealth?: number;
  seed?: number;
  /** Areas to keep clear (e.g. a landmark footprint or a square). */
  avoid?: Polygon[];
  /** If > 0 the polygon is street centrelines; it is inset by half this width. */
  streetWidth?: number;
  /** Raised sidewalk height in front of each edge (number or per-edge array). Default 0.3. */
  sidewalkHeight?: number | number[];
  /** Which polygon edges are street frontages (default: all edges ≥ 3 m). */
  frontEdges?: number[];
  /** Frontages on open ground rather than a street: the houses along the streets come first. */
  openEdges?: number[];
  maxStoreys?: number;
  allowHorrea?: boolean;
  /** Ground surface for yards (null = none). */
  yard?: MaterialId | null;
  /** Prefix for lot and spot ids (e.g. 'subura3:'), so ids stay unique across blocks. */
  id?: string;
  /** Merge into this builder instead of a new one. */
  builder?: MeshBuilder;
  /**
   * Level of detail (see `Detail`). Every level has identical massing (same seed → same lots and
   * buildings). 'mid' drops interiors, props and colliders; 'low' is the far stand-in (flat walls,
   * plain roofs). `CityLOD` switches between the three.
   */
  detail?: Detail;
  /** Street props / awnings on shops (default true). */
  streetDressing?: boolean;
}

export interface LotPlan {
  id: string;
  kind: LotKind;
  /** The straight box its building is generated in: the front on the street, the mean depth. */
  obb: OBB;
  /** The footprint, when it is not the box (quad.ts: the building is bent into it). */
  quad?: Quad;
  /** Polygon edge this lot fronts. */
  edge: number;
  /** Heading of the inward (depth) axis; `rotationY` for the building (front faces the street). */
  rotationY: number;
  width: number;
  depth: number;
  seed: number;
  /** Sides that touch a neighbour (party walls). */
  party: { left: boolean; right: boolean; back: boolean };
  /** Outline edge a free side faces (a corner on a side street), or −1. */
  street: { left: number; right: number; back: number };
  /** The house at a street corner. */
  corner?: boolean;
}

export interface Lot extends LotPlan {
  /** Floor level (game y) of the building. */
  floorY: number;
  /** World position of the footprint centre at floor level. */
  center: THREE.Vector3;
  /** Eaves height above the floor. */
  height: number;
}

export interface FillResult {
  builder: MeshBuilder;
  spots: Spot[];
  lots: Lot[];
}

/** The usable block outline (positive orientation). */
export function blockOutline(polygon: Polygon, streetWidth = 0): Polygon {
  return streetWidth > 0 ? insetPolygon(polygon, streetWidth / 2) : ensurePositive(polygon);
}

/** Edge index of the caller's polygon → edge index in `blockOutline` (which may be reversed). */
function edgeMapper(polygon: Polygon): (i: number) => number {
  const n = polygon.length;
  return signedArea(polygon) < 0 ? (i) => (((n - 2 - i) % n) + n) % n : (i) => i;
}

/** Pure layout (no geometry): the ring of houses along the streets and the walls that close it (ring.ts). */
export function planBlockRing(polygon: Polygon, opts: Omit<FillOptions, 'heightAt'> = {}): Ring {
  const poly = blockOutline(polygon, opts.streetWidth ?? 0);
  const mapEdge = edgeMapper(polygon);
  const n = poly.length;
  const lens = poly.map((a, i) => Math.hypot(poly[(i + 1) % n][0] - a[0], poly[(i + 1) % n][1] - a[1]));
  const front = lens.map((l) => !opts.frontEdges && l >= 3);
  for (const e of opts.frontEdges ?? []) front[mapEdge(e)] = true;
  const rank = lens.map(() => 0), onOpen = lens.map(() => false);
  for (const e of opts.openEdges ?? []) onOpen[mapEdge(e)] = true;
  if (Array.isArray(opts.sidewalkHeight)) opts.sidewalkHeight.forEach((h, i) => (rank[mapEdge(i)] = h * 10));
  return planRing(poly, { density: opts.density ?? 0.7, wealth: opts.wealth ?? 0.4, seed: opts.seed ?? 1, front, open: onOpen, rank, allowHorrea: opts.allowHorrea, avoid: opts.avoid, id: opts.id });
}

/** The lots of `planBlockRing`. */
export function planLots(polygon: Polygon, opts: Omit<FillOptions, 'heightAt'> = {}): LotPlan[] {
  return planBlockRing(polygon, opts).lots;
}

export class CityBlockFiller {
  fill(polygon: Polygon, opts: FillOptions): FillResult {
    return fillBlock(polygon, opts);
  }
}

/** How a lot's building stands on the ground and the street (the kit's own, or the city's datum). */
export interface LotGround {
  heightAt: HeightFn;
  /** A floor stands this far above the pavement. */
  lift: number;
  /** Height over the ground of the pavement in front of an outline edge: as the floors take it, and as it is walked on. */
  floorSidewalk(edge: number): number;
  sidewalk(edge: number): number;
}

export interface LotStyle {
  wealth: number;
  density: number;
  maxStoreys: number;
  dress: boolean;
  detail: Detail;
  /** Roof terraces and timber top storeys (tops.ts). */
  tops?: boolean;
  /** Shops of a given kind (world x, z of the middle of the front). */
  shopAt?: (x: number, z: number) => ShopKind | undefined;
}

export interface BuiltLot {
  out: BuildingOutput;
  floorY: number;
  /** From the building's frame to the world. */
  matrix: THREE.Matrix4;
}

/** Share of the shops that stand open: with fronts from wall to wall there are half as many shops again as when a third of every street was yard. */
const OPEN_SHOPS = 0.42;

/** The floor of a lot: the highest pavement along its front. */
export function lotFloor(p: LotPlan, g: LotGround): number {
  const { c, u, v, hu, hv } = p.obb;
  const sw = g.floorSidewalk(p.edge);
  let y = -Infinity;
  for (let i = 0; i <= 4; i++) {
    const lx = -hu + (2 * hu * i) / 4, lz = -hv - 0.4;
    y = Math.max(y, g.heightAt(c[0] + u[0] * lx + v[0] * lz, c[1] + u[1] * lx + v[1] * lz) + sw + g.lift);
  }
  return y;
}

/** Generate a lot's building, bent into its footprint (quad.ts), in its own frame. */
export function buildLot(p: LotPlan, g: LotGround, st: LotStyle): BuiltLot {
  const { obb } = p;
  const bend = bendOf(p);
  const H = g.heightAt;
  const toWorld = (lx: number, lz: number): Vec2 => {
    const [x, z] = bend ? bendPoint(bend, lx, lz) : [lx, lz];
    return [obb.c[0] + obb.u[0] * x + obb.v[0] * z, obb.c[1] + obb.u[1] * x + obb.v[1] * z];
  };
  const floorY = lotFloor(p, g);
  // The floor datum (a house on a lane keeps its step up from it), and the street's own surface in front,
  // where the props in the street stand.
  const front = (lx: number, lz: number, sw: (e: number) => number) => {
    const [x, z] = toWorld(lx, lz);
    const raise = lz < -obb.hv + 0.01 ? sw(p.edge) : lx < -obb.hu + 0.01 && p.street.left >= 0 ? sw(p.street.left) : lx > obb.hu - 0.01 && p.street.right >= 0 ? sw(p.street.right) : 0;
    return H(x, z) + g.lift + raise - floorY;
  };
  const groundAt = (lx: number, lz: number) => front(lx, lz, g.floorSidewalk);
  const streetAt = (lx: number, lz: number) => front(lx, lz, g.sidewalk);
  // The bare ground (no sidewalk): the foundations and the dado's foot follow it, since the sidewalk
  // stops at the lot's width and the corner is open to the terrain.
  const terrainAt = (lx: number, lz: number) => { const [x, z] = toWorld(lx, lz); return H(x, z) + g.lift - floorY; };
  const matrix = new THREE.Matrix4().makeTranslation(obb.c[0], floorY, obb.c[1]).multiply(new THREE.Matrix4().makeRotationY(p.rotationY));
  const sides = { left: !p.party.left, right: !p.party.right, back: !p.party.back };
  const sideShops = { left: p.street.left >= 0, right: p.street.right >= 0, back: p.street.back >= 0 };
  const court = { left: p.street.left < 0, right: p.street.right < 0, back: p.street.back < 0 };
  const lrng = new Rng(p.seed);
  const { wealth, density, dress, detail } = st;
  const shopAt = st.shopAt && ((lx: number, lz: number) => st.shopAt!(...toWorld(lx, lz)));
  const common = { width: p.width, depth: p.depth, seed: p.seed, groundAt, streetAt, terrainAt, sides, court, openShopChance: OPEN_SHOPS, shopAt, streetDressing: dress, detail };
  let out: BuildingOutput;
  if (p.kind === 'insula') {
    const storeys = Math.min(st.maxStoreys, Math.round(2.6 + density * 2.2 + (1 - wealth) * 1.2 + lrng.range(-0.6, 0.8)));
    const lw = Math.min(1, Math.max(0, wealth + lrng.range(-0.15, 0.15)));
    const courtyard = p.width >= 18 && p.depth >= 17 && lrng.chance(0.55);
    out = insula({
      ...common, wealth: lw, top: st.tops ? insulaTop(p.seed, lw, courtyard) : undefined, storeys: Math.max(3, storeys), courtyard, sideShops,
      portico: wealth > 0.3 && p.depth > 13 && !p.quad && lrng.chance(0.25), maxHeight: MAX_BUILDING_HEIGHT,
    });
  } else if (p.kind === 'shops') {
    out = insula({ ...common, wealth, storeys: 2, sideShops, balcony: lrng.chance(0.4) ? 'full' : 'none', roof: 'gable' });
  } else if (p.kind === 'domus') {
    out = domus({ ...common, wealth: Math.max(0.5, wealth) });
  } else {
    out = horrea({ width: p.width, depth: p.depth, seed: p.seed, groundAt, terrainAt, detail });
  }
  if (bend) bendBuilding(out, bend);
  return { out, floorY, matrix };
}

/** Plan the ring and build every building, wall and yard into one MeshBuilder (world coordinates). */
export function fillBlock(polygon: Polygon, opts: FillOptions): FillResult {
  const poly = blockOutline(polygon, opts.streetWidth ?? 0);
  const ring = planBlockRing(polygon, opts);
  const b = opts.builder ?? new MeshBuilder();
  const rng = new Rng((opts.seed ?? 1) ^ 0x5bd1e995);
  const wealth = opts.wealth ?? 0.4, density = opts.density ?? 0.7;
  const H = opts.heightAt;
  // Per-edge sidewalk heights are given for the caller's edge order; re-index for the outline.
  const mapEdge = edgeMapper(polygon);
  const swByEdge = new Map<number, number>();
  if (Array.isArray(opts.sidewalkHeight)) opts.sidewalkHeight.forEach((h, i) => swByEdge.set(mapEdge(i), h));
  const sidewalk = (e: number) => (Array.isArray(opts.sidewalkHeight) ? swByEdge.get(e) ?? 0.3 : opts.sidewalkHeight ?? 0.3);
  const spots: Spot[] = [];
  const lots: Lot[] = [];
  const detail = opts.detail ?? 'full';
  const low = detail === 'low', full = detail === 'full';
  const colliders0 = b.colliders.length;

  // Yard surface under everything (buildings stand on top of it), leaving the avoid areas bare.
  const avoid = opts.avoid ?? [];
  if (opts.yard !== null) buildPlaza(b, poly, H, { material: opts.yard ?? 'dirt', lift: 0.03, cell: low ? 6 : 3, skirt: 0.2, collide: false, exclude: avoid });

  const ground: LotGround = { heightAt: H, lift: 0.06, floorSidewalk: sidewalk, sidewalk };
  const style: LotStyle = { wealth, density, maxStoreys: opts.maxStoreys ?? 6, dress: opts.streetDressing ?? true, detail };
  for (const p of ring.lots) {
    const { out, floorY, matrix } = buildLot(p, ground, style);
    b.append(out.builder, matrix);
    for (const s of out.spots) spots.push({ ...s, id: `${p.id}:${s.id}`, position: s.position.clone().applyMatrix4(matrix), facing: s.facing + p.rotationY });
    lots.push({ ...p, floorY, center: new THREE.Vector3(p.obb.c[0], floorY, p.obb.c[1]), height: out.height });
  }
  for (const w of ring.walls) compoundWall(new Draw(b), w, H, wealth, !low);
  if (!full) b.colliders.splice(colliders0);
  else yardDressing(b, poly, ring.lots, ring.walls, avoid, H, rng, spots, opts.id ?? '');
  return { builder: b, spots, lots };
}

/** Wells, stacked amphorae, carts and trees in the court (never inside `avoid`, nor in the way of a gate). */
export function yardDressing(b: MeshBuilder, poly: Polygon, lots: readonly LotPlan[], walls: readonly FrontWall[], avoid: Polygon[], H: HeightFn, rng: Rng, spots: Spot[], prefix: string) {
  const { minX, minZ, maxX, maxZ } = polygonBounds(poly);
  const gates = walls.filter((w) => w.gate).map((w) => [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2] as Vec2);
  const free = (x: number, z: number, r: number) =>
    pointInPolygon([x, z], poly) &&
    !lots.some((p) => pointInLot([x, z], p, r)) &&
    !walls.some((w) => distToSegment([x, z], w.a, w.b) < r + 0.3) &&
    !gates.some((q) => Math.hypot(q[0] - x, q[1] - z) < r + 3) &&
    [[r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dz]) => pointInPolygon([x + dx, z + dz], poly)) &&
    !avoid.some((av) => nearPolygon([x, z], av, r));
  const d = new Draw(b);
  let n = 0;
  const area = (maxX - minX) * (maxZ - minZ);
  const tries = Math.min(400, Math.floor(area / 15));
  const kinds = ['puteal', 'amphora_stack', 'cart', 'crate', 'tree', 'tree', 'dolium', 'handcart', 'trough'] as const;
  for (let i = 0; i < tries && n < area / 120; i++) {
    const x = rng.range(minX, maxX), z = rng.range(minZ, maxZ);
    const k = rng.pick(kinds);
    const r = k === 'cart' ? 3 : k === 'tree' ? 2.5 : 1.4;
    if (!free(x, z, r)) continue;
    const y = H(x, z) + 0.03;
    if (k === 'tree') spots.push({ id: `${prefix}yard:tree${n}`, kind: 'tree', position: new THREE.Vector3(x, y, z), facing: 0, tag: rng.pick(['fig', 'olive', 'laurel', 'pine', 'cypress']) });
    else {
      // (a prop that would straddle a step in the yard is left out)
      if (!placeProp(d, k, x, y, z, rng.range(0, Math.PI * 2), { rng, ground: H, maxStep: 0.15 })) continue;
      // (people come to the well only where the court stands open to the street)
      if (k === 'puteal' && walls.some((w) => w.open)) spots.push({ id: `${prefix}yard:well${n}`, kind: 'well', position: new THREE.Vector3(x + 0.9, y, z), facing: -Math.PI / 2 });
    }
    n++;
  }
}
