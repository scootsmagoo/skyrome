/**
 * Far stand-ins for city blocks: one cheap box with a hip or gable tile roof per lot of the block's
 * lot plan (the same `planLots` the CityBlockFiller uses, so the massing matches the detailed
 * buildings), plus the block's yard surface, as flat-coloured triangles (≈ 16 per building).
 * Heights and wall finishes replay the filler's and the insula generator's seeded choices, so the
 * swap to the detailed block barely shows. Also: where yard trees go (outside every lot).
 */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import { lotFloor, planBlockRing, type FillOptions, type LotPlan } from '../../arch/fabric/blockFiller';
import { MAX_BUILDING_HEIGHT } from '../../arch/fabric/insula';
import { insulaTop } from '../../arch/fabric/tops';
import { distToSegment, obbCorners, polygonContainsOBB, type OBB } from '../../arch/fabric/polygon';
import { bendOf, bendPoint, lotPoly, pointInLot, type Footprint, type Quad } from '../../arch/fabric/quad';
import { gardenWalls, type FrontWall } from '../../arch/fabric/ring';
import type { Polygon } from '../../arch/fabric/types';
import { MATERIAL_BASE, type MaterialId } from '../../gfx/materialIds';
import { FLOOR_LIFT, floorSidewalk, SIDEWALK } from './datum';
import type { PlanBlock } from './plan';
import { rampInside, throughWalls } from './ramps';
import { pointInPoly, polyBounds, type Pt } from './raster';
import { blockTorches, type Torch } from './life';

export type HeightFn = (x: number, z: number) => number;

/** Fill options shared by the far massing and the detailed block (same seed → same lots). */
export function blockFillOptions(blk: PlanBlock, heightAt: HeightFn, trees: Pt[] = []): FillOptions {
  const avoid: Polygon[] = blk.holes.map((h) => h.map((p) => [p[0], p[1]] as [number, number]));
  // Tree pits: the yard surface and yard props keep clear of the planted trees.
  for (const [x, z] of trees) avoid.push([[x - 0.9, z - 0.9], [x + 0.9, z - 0.9], [x + 0.9, z + 0.9], [x - 0.9, z + 0.9]]);
  return {
    heightAt,
    density: blk.density,
    wealth: blk.wealth,
    seed: blk.seed,
    id: `${blk.id}:`,
    sidewalkHeight: blk.sidewalk,
    frontEdges: blk.frontEdges,
    openEdges: blk.openEdges,
    maxStoreys: blk.maxStoreys,
    allowHorrea: blk.allowHorrea,
    yard: blk.yard,
    avoid,
  };
}

export interface LotMass {
  obb: OBB;
  /** The footprint, when it is not the box (arch/fabric/quad.ts). */
  quad?: Quad;
  /** Walls with the window pattern: front, right, back, left. */
  windows: [boolean, boolean, boolean, boolean];
  /** Walls nobody can see: against a neighbour at least as high. */
  hidden?: [boolean, boolean, boolean, boolean];
  floorY: number;
  base: number;
  eave: number;
  /** 'flat': a roof terrace behind a parapet (arch/fabric/tops.ts); 'wall': a free wall, two faces and a coping. */
  roof: 'hip' | 'gable' | 'flat' | 'wall';
  wall: MaterialId;
  /** The building's seed for `coat`. */
  seed: number;
}

/** Materials that take a building's own `coat`. */
export const COATED: ReadonlySet<string> = new Set<MaterialId>(['brick', 'plaster_white', 'plaster_cream', 'plaster_ochre', 'plaster_red', 'plaster_dark', 'roof_tile']);

/**
 * How one building's walls or roof differ from its neighbours' in the same material: older or newer
 * paint, bricks and tiles of another kiln. A colour that multiplies the material's, the same near
 * (batches.ts `tint`) and in the far massing.
 */
export function coat(seed: number, material: string): THREE.Color {
  const h = (k: number) => {
    let x = Math.imul((seed ^ Math.imul(k, 0x9e3779b1)) >>> 0, 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  };
  const roof = material === 'roof_tile', brick = material === 'brick';
  const lum = roof ? 0.8 + 0.38 * h(3) : brick ? 0.8 + 0.36 * h(1) : 0.84 + 0.24 * h(1);
  const warm = (h(roof ? 4 : 2) - 0.5) * (roof ? 0.2 : brick ? 0.18 : 0.12);
  return new THREE.Color(lum * (1 + warm * 0.5), lum, lum * (1 - warm));
}

const storeyH = (k: number) => 3.05 - 0.08 * Math.max(0, k - 2);

/**
 * The terrain along the four edges of a footprint, sampled every `step` m on the edge and
 * `out` m outside it (the structures audit walks the edges every 0.5 m): lowest and highest.
 */
export function edgeGround(f: OBB | Footprint, H: HeightFn, step = 0.5, out = 0.35): { min: number; max: number } {
  const q = 'obb' in f ? lotPoly(f) : obbCorners(f);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    const ux = dx / L, uz = dz / L;
    for (const g of [0, out]) {
      const n = Math.max(1, Math.ceil((L + 2 * g) / step));
      for (let k = 0; k <= n; k++) {
        const s = -g + ((L + 2 * g) * k) / n;
        const h = H(a[0] + ux * s + uz * g, a[1] + uz * s - ux * g);
        if (h < min) min = h;
        if (h > max) max = h;
      }
    }
  }
  return { min, max };
}

/**
 * Base of a far box over the ground along its edges: 0.4 m under the lowest sample, plus 0.32 m for
 * the terrain drawn from afar (CDLOD level 2 sinks an 8 m grid 0.32 m) and the local relief, which
 * bounds how far the coarse grid can fall below the true ground on a slope. Underground is unseen.
 */
export function massBase(g: { min: number; max: number }): number {
  return g.min - (0.4 + 0.32 + (g.max - g.min));
}

/** Replays the filler's / generators' seeded choices for a lot's height and wall finish. */
export function lotMass(p: LotPlan, blk: PlanBlock, H: HeightFn): LotMass {
  const floorY = lotFloor(p, { heightAt: H, lift: FLOOR_LIFT, sidewalk: () => 0, floorSidewalk: (e) => floorSidewalk(blk.sidewalk[e] ?? SIDEWALK.street) });
  const base = Math.min(floorY, massBase(edgeGround(p, H)));
  const lrng = new Rng(p.seed);
  if (p.kind === 'insula' || p.kind === 'shops') {
    let storeys = 2, wealth = blk.wealth, flat = false;
    if (p.kind === 'insula') {
      const maxS = blk.maxStoreys;
      storeys = Math.max(3, Math.min(maxS, Math.round(2.6 + blk.density * 2.2 + (1 - blk.wealth) * 1.2 + lrng.range(-0.6, 0.8))));
      wealth = Math.min(1, Math.max(0, blk.wealth + lrng.range(-0.15, 0.15)));
      // (the same draws as fill.ts makes for the detailed insula, so the far box has its roof)
      const courtyard = p.width >= 18 && p.depth >= 17 && lrng.chance(0.55);
      flat = insulaTop(p.seed, wealth, courtyard) === 'terrace';
    }
    const rng = new Rng(p.seed);
    const G = rng.range(4.1, 4.5);
    const floorAt = (k: number) => { let y = G; for (let j = 1; j < k; j++) y += storeyH(j); return y; };
    let n = Math.max(2, Math.min(6, storeys));
    while (n > 2 && floorAt(n) + 0.3 > MAX_BUILDING_HEIGHT) n--;
    const brick = rng.chance(0.6 - 0.25 * wealth);
    const wall: MaterialId = brick ? 'brick' : rng.weighted<MaterialId>([['plaster_cream', 3], ['plaster_ochre', 2], ['plaster_white', 1.5 + wealth], ['plaster_red', 0.4]]);
    return { obb: p.obb, quad: p.quad, windows: [true, !p.party.right, !p.party.back, !p.party.left], floorY, base, eave: floorY + floorAt(n), roof: p.kind === 'shops' ? 'gable' : flat ? 'flat' : 'hip', wall, seed: p.seed };
  }
  if (p.kind === 'domus') {
    const r = new Rng(p.seed ^ 0x9e37);
    return { obb: p.obb, quad: p.quad, windows: [false, false, false, false], floorY, base, eave: floorY + (r.chance(0.5) ? 7.2 : 4.7), roof: 'hip', wall: r.chance(0.7) ? 'plaster_white' : 'plaster_cream', seed: p.seed };
  }
  return { obb: p.obb, quad: p.quad, windows: [false, false, false, false], floorY, base, eave: floorY + 8.8, roof: 'hip', wall: 'brick', seed: p.seed };
}

/** Yard trees: points inside the block, clear of every lot (and of each other). */
export function yardTrees(blk: PlanBlock, lots: readonly Footprint[], walls: readonly FrontWall[], rng: Rng, max: number): Pt[] {
  const out: Pt[] = [];
  const bb = polyBounds(blk.outline);
  const shapes = lots.map((l) => ({ obb: l.obb, quad: lotPoly(l) as Quad }));
  const inside = (x: number, z: number, r: number) =>
    pointInPoly(x, z, blk.outline) && [[r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dz]) => pointInPoly(x + dx, z + dz, blk.outline)) && !blk.holes.some((h) => pointInPoly(x, z, h));
  for (let i = 0; i < 60 && out.length < max; i++) {
    const x = rng.range(bb.minX, bb.maxX), z = rng.range(bb.minZ, bb.maxZ);
    if (!inside(x, z, 3)) continue;
    if (shapes.some((p) => pointInLot([x, z], p, 3.2))) continue;
    if (walls.some((w) => distToSegment([x, z], w.a, w.b) < (w.gate ? 4 : 1.6))) continue;
    if (out.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 6)) continue;
    out.push([x, z]);
  }
  return out;
}

/** A building in the block's interior (behind the street frontage), reached through the yards. */
export interface BackLot {
  id: string;
  obb: OBB;
  /** rotation.y of the building (its front, local −z, faces the block's main street edge). */
  rotationY: number;
  width: number;
  depth: number;
  floorY: number;
  storeys: number;
  seed: number;
  mass: LotMass;
}

/** Open ground between the houses round a court and the building in it (m). */
const LIGHT_WELL = 2.6;

/**
 * Fill the yard space the filler leaves behind the frontage lots with back insulae (Rome's blocks
 * were built up almost solid): oriented rectangles square to the block's main front, a light well's
 * width clear of every house and wall round the court and of each other.
 */
export function backLots(blk: PlanBlock, lots: LotPlan[], walls: readonly FrontWall[], H: HeightFn): BackLot[] {
  const out: BackLot[] = [];
  // Rome's blocks were built up almost solid: the denser the quarter, the more back buildings.
  const max = Math.floor(blk.area / (blk.density > 0.8 ? 190 : 300));
  if (max < 1 || blk.density < 0.45) return out;
  // Square to the longest front.
  let best = 0, bl = 0;
  for (let k = 0; k < blk.outline.length; k++) {
    const a = blk.outline[k], b = blk.outline[(k + 1) % blk.outline.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > bl && (!blk.frontEdges.length || blk.frontEdges.includes(k))) { bl = l; best = k; }
  }
  const a = blk.outline[best], b = blk.outline[(best + 1) % blk.outline.length];
  const u: Pt = [(b[0] - a[0]) / bl, (b[1] - a[1]) / bl], v: Pt = [-u[1], u[0]];
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of blk.outline) {
    const pu = p[0] * u[0] + p[1] * u[1], pv = p[0] * v[0] + p[1] * v[1];
    u0 = Math.min(u0, pu); u1 = Math.max(u1, pu); v0 = Math.min(v0, pv); v1 = Math.max(v1, pv);
  }
  // Occupancy grid in the (u, v) frame: free = inside the outline, ≥ 2.5 m from every lot, not in a hole.
  const cs = 1.5;
  const gu = Math.max(1, Math.ceil((u1 - u0) / cs)), gv = Math.max(1, Math.ceil((v1 - v0) / cs));
  const free = new Uint8Array(gu * gv);
  const W = (pu: number, pv: number): Pt => [u[0] * pu + v[0] * pv, u[1] * pu + v[1] * pv];
  // Inside: scanline fill of the outline (in the u, v frame), eroded by one cell so rectangles stay
  // clear of the property line; then cut out the lots (+2.5 m) and the holes.
  const uvOf = (p: readonly number[]): Pt => [(p[0] * u[0] + p[1] * u[1] - u0) / cs, (p[0] * v[0] + p[1] * v[1] - v0) / cs];
  const ring = blk.outline.map(uvOf);
  const xs: number[] = [];
  for (let j = 0; j < gv; j++) {
    const y = j + 0.5;
    xs.length = 0;
    for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) {
      const ax = ring[m][0], ay = ring[m][1], bx = ring[k][0], by = ring[k][1];
      if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let i = Math.max(0, Math.ceil(xs[k] - 0.5)); i <= Math.min(gu - 1, Math.floor(xs[k + 1] - 0.5)); i++) free[j * gu + i] = 1;
    }
  }
  const eroded = new Uint8Array(free);
  for (let j = 0; j < gv; j++) for (let i = 0; i < gu; i++) {
    const k = j * gu + i;
    if (!free[k]) continue;
    if (i === 0 || j === 0 || i === gu - 1 || j === gv - 1 || !free[k - 1] || !free[k + 1] || !free[k - gu] || !free[k + gu]) eroded[k] = 0;
  }
  free.set(eroded);
  const cut = (o: Footprint, pad: number) => {
    const quad = lotPoly(o) as Quad, f = { obb: o.obb, quad }, q = quad.map(uvOf);
    const k = pad / cs + 1;
    const i0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[0])) - k)), i1 = Math.min(gu - 1, Math.ceil(Math.max(...q.map((p) => p[0])) + k));
    const j0 = Math.max(0, Math.floor(Math.min(...q.map((p) => p[1])) - k)), j1 = Math.min(gv - 1, Math.ceil(Math.max(...q.map((p) => p[1])) + k));
    const at: Pt = [0, 0]; // (one point for all: there are millions of them)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (!free[j * gu + i]) continue;
      const pu = u0 + (i + 0.5) * cs, pv = v0 + (j + 0.5) * cs;
      at[0] = u[0] * pu + v[0] * pv;
      at[1] = u[1] * pu + v[1] * pv;
      if (pointInLot(at, f, pad)) free[j * gu + i] = 0;
    }
  };
  for (const l of lots) cut(l, LIGHT_WELL);
  for (const w of walls) {
    const [ax, az] = w.a, [bx, bz] = w.b, L = Math.hypot(bx - ax, bz - az) || 1, nx = (-(bz - az) / L) * 0.2, nz = ((bx - ax) / L) * 0.2;
    cut({ obb: null as never, quad: [[ax - nx, az - nz], [bx - nx, bz - nz], [bx + nx, bz + nz], [ax + nx, az + nz]] }, w.gate ? 4.5 : 1.8);
  }
  for (const h of blk.holes) {
    const bb = polyBounds(h);
    const pad = 1;
    for (let j = 0; j < gv; j++) for (let i = 0; i < gu; i++) {
      if (!free[j * gu + i]) continue;
      const [x, z] = W(u0 + (i + 0.5) * cs, v0 + (j + 0.5) * cs);
      if (x < bb.minX - pad || x > bb.maxX + pad || z < bb.minZ - pad || z > bb.maxZ + pad) continue;
      if (pointInPoly(x, z, h)) free[j * gu + i] = 0;
    }
  }
  // Summed-area table of occupied cells.
  const sat = new Int32Array((gu + 1) * (gv + 1));
  const rebuild = () => {
    for (let j = 0; j < gv; j++) for (let i = 0; i < gu; i++) {
      sat[(j + 1) * (gu + 1) + i + 1] = (free[j * gu + i] ? 0 : 1) + sat[j * (gu + 1) + i + 1] + sat[(j + 1) * (gu + 1) + i] - sat[j * (gu + 1) + i];
    }
  };
  rebuild();
  const occupied = (i0: number, j0: number, ni: number, nj: number) =>
    sat[(j0 + nj) * (gu + 1) + i0 + ni] - sat[j0 * (gu + 1) + i0 + ni] - sat[(j0 + nj) * (gu + 1) + i0] + sat[j0 * (gu + 1) + i0];
  const rng = new Rng(blk.seed ^ 0xbac4);
  const sizes: [number, number][] = [[18, 15], [15, 13], [13, 11], [11, 10], [9.5, 8.5], [8, 7], [7, 6.5]];
  for (const [w, d] of sizes) {
    const ni = Math.ceil(w / cs), nj = Math.ceil(d / cs);
    for (let j0 = 0; j0 + nj <= gv && out.length < max; j0++) {
      for (let i0 = 0; i0 + ni <= gu && out.length < max; i0++) {
        if (occupied(i0, j0, ni, nj)) continue;
        const cu = u0 + (i0 + ni / 2) * cs, cv = v0 + (j0 + nj / 2) * cs;
        const c = W(cu, cv);
        const o: OBB = { c, u, v, hu: w / 2, hv: d / 2 };
        // The eroded raster can still let a corner poke out of a concave outline: check exactly.
        if (!polygonContainsOBB(blk.outline as Polygon, o, 0.05)) continue;
        const seed = (blk.seed ^ Math.imul(out.length + 1, 0x9e3779b1)) >>> 0;
        // Floor at the highest ground along the outline (the walls run down to a foundation under
        // the lowest, insula.ts); the far box's base under that (massBase).
        const eg = edgeGround(o, H);
        const floorY = eg.max + 0.08, base = massBase(eg);
        const storeys = Math.max(3, Math.min(blk.maxStoreys, Math.round(2.4 + blk.density * 2 + rng.range(-0.5, 0.7))));
        const r2 = new Rng(seed);
        const G = r2.range(4.1, 4.5);
        let n = storeys;
        const floorAt = (k: number) => { let y = G; for (let jj = 1; jj < k; jj++) y += storeyH(jj); return y; };
        while (n > 2 && floorAt(n) + 0.3 > MAX_BUILDING_HEIGHT) n--;
        const brick = r2.chance(0.6 - 0.25 * blk.wealth);
        const wall: MaterialId = brick ? 'brick' : r2.weighted<MaterialId>([['plaster_cream', 3], ['plaster_ochre', 2], ['plaster_white', 1.5 + blk.wealth], ['plaster_red', 0.4]]);
        out.push({
          id: `${blk.id}:back${out.length}`, obb: o, rotationY: Math.atan2(v[0], v[1]), width: w, depth: d, floorY, storeys: n, seed,
          mass: { obb: o, windows: [true, true, true, true], floorY, base, eave: floorY + floorAt(n), roof: insulaTop(seed, blk.wealth, false) === 'terrace' ? 'flat' : 'hip', wall, seed },
        });
        // Keep ~1.5 m (1 cell) of light and passage around it.
        for (let j = Math.max(0, j0 - 1); j < Math.min(gv, j0 + nj + 1); j++) for (let i = Math.max(0, i0 - 1); i < Math.min(gu, i0 + ni + 1); i++) free[j * gu + i] = 0;
        rebuild();
      }
    }
  }
  return out;
}

export interface BlockLayout {
  opts: FillOptions;
  /** The houses round the block, wall to wall (arch/fabric/ring.ts). */
  lots: LotPlan[];
  /** The walls and gates that close what the houses leave open of the outline. */
  walls: FrontWall[];
  back: BackLot[];
  masses: LotMass[];
  trees: Pt[];
  /** Wall torches on the shop fronts (life.ts). */
  torches: Torch[];
}

/** Lot plan, back buildings, massing and yard trees of a built block. */
export function layoutBlock(blk: PlanBlock, H: HeightFn): BlockLayout {
  if (blk.kind === 'garden') return gardenLayout(blk, H);
  const { lots, walls: ring } = planBlockRing(blk.outline as Polygon, blockFillOptions(blk, H));
  const walls = throughWalls(ring);
  const masses: LotMass[] = lots.map((p) => lotMass(p, blk, H));
  hideParty(lots, masses);
  const back = backLots(blk, lots, walls, H);
  for (const bl of back) masses.push(bl.mass);
  const rng = new Rng(blk.seed ^ 0x7ee5);
  const trees = yardTrees(blk, [...lots, ...back], walls, rng, Math.min(5, Math.floor(blk.area / 900)));
  // The filler keeps its yard surface and yard props off the back buildings and the tree pits.
  const opts = blockFillOptions(blk, H, trees);
  for (const bl of back) opts.avoid!.push(obbCorners({ ...bl.obb, hu: bl.obb.hu + 0.3, hv: bl.obb.hv + 0.3 }) as Polygon);
  for (const w of walls) masses.push(wallMass(w, H, blk.seed));
  return { opts, lots, walls, back, masses, trees, torches: blockTorches(blk, lots, H) };
}

/** A garden: the terrain's own grass and trees (placeTrees) behind a wall; nothing at all where it is open hillside. */
function gardenLayout(blk: PlanBlock, H: HeightFn): BlockLayout {
  const opts = { ...blockFillOptions(blk, H), yard: null };
  const front = blk.outline.map((_, i) => blk.frontEdges.includes(i));
  const walls = blk.walled && !rampInside(blk.outline) ? throughWalls(gardenWalls(blk.outline as Polygon, { density: 0, wealth: blk.wealth, seed: blk.seed, front, avoid: opts.avoid })) : [];
  return { opts, lots: [], walls, back: [], masses: walls.map((w) => wallMass(w, H, blk.seed)), trees: [], torches: [] };
}

/** Marks the side walls that stand against a neighbour of the same height or higher, along their whole length. */
function hideParty(lots: readonly LotPlan[], masses: LotMass[]) {
  const shapes = lots.map((l) => ({ obb: l.obb, quad: lotPoly(l) as Quad })); // (corners worked out once, not per point)
  lots.forEach((p, i) => {
    if (!p.party.left && !p.party.right) return;
    const q = lotPoly(p), m = masses[i];
    m.hidden = [false, false, false, false];
    for (const k of [1, 3]) {
      if (k === 1 ? !p.party.right : !p.party.left) continue;
      const a = q[k], b = q[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ox = ((b[1] - a[1]) / L) * 0.3, oz = (-(b[0] - a[0]) / L) * 0.3;
const behind = shapes.filter((o, j) => j !== i && masses[j].eave >= m.eave - 0.1 && Math.hypot(o.obb.c[0] - p.obb.c[0], o.obb.c[1] - p.obb.c[1]) < p.obb.hu + p.obb.hv + o.obb.hu + o.obb.hv + 1);
      const covered = (s: number) => {
        const t = s / L, x = a[0] + (b[0] - a[0]) * t + ox, z = a[1] + (b[1] - a[1]) * t + oz;
        return behind.some((o) => pointInLot([x, z], o));
      };
      const n = Math.max(2, Math.ceil(L / 0.2));
      m.hidden[k] = behind.length > 0 && Array.from({ length: n + 1 }, (_, h) => 0.15 + ((L - 0.3) * h) / n).every(covered);
    }
  });
}

/** Far stand-in of a compound wall (a 2.6 m slab with a low ridge for the coping). */
function wallMass(w: FrontWall, H: HeightFn, seed: number): LotMass {
  const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
  const L = Math.hypot(dx, dz) || 1;
  const u: Pt = [dx / L, dz / L], v: Pt = [-u[1], u[0]];
  const c: Pt = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
  const obb: OBB = { c, u, v, hu: L / 2, hv: 0.22 };
  const eg = edgeGround(obb, H);
  return { obb, windows: [false, false, false, false], floorY: eg.max, base: massBase(eg), eave: eg.max + 2.5, roof: 'wall', wall: 'plaster_cream', seed };
}

// ---------------------------------------------------------------- geometry

/** Linear-space RGB bytes of a material's palette colour, with a little seeded variation. */
function colorOf(id: MaterialId, vary: number, out: number[], tint?: THREE.Color) {
  const c = new THREE.Color(MATERIAL_BASE[id].color); // hex is sRGB → stored linear
  if (tint) c.multiply(tint);
  out[0] = Math.max(0, Math.min(255, Math.round(c.r * 255 * vary)));
  out[1] = Math.max(0, Math.min(255, Math.round(c.g * 255 * vary)));
  out[2] = Math.max(0, Math.min(255, Math.round(c.b * 255 * vary)));
}

/** Growable flat-coloured triangle soup (position + RGBA8 colour, non-indexed). */
export class FlatSoup {
  pos: number[] = [];
  col: number[] = [];
  /** Facade coordinates per vertex: (metres along the wall, metres above the floor); y < 0 = plain. */
  fac: number[] = [];
  private c = [0, 0, 0];

  color(id: MaterialId, vary = 1, tint?: THREE.Color) {
    colorOf(id, vary, this.c, tint);
    return this;
  }

  tri(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, f?: number[]) {
    // Upward/outward winding is the caller's job (counter-clockwise seen from the outside).
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    for (let k = 0; k < 3; k++) this.col.push(this.c[0], this.c[1], this.c[2], 255);
    if (f) this.fac.push(...f);
    else this.fac.push(0, -1, 0, -1, 0, -1);
  }

  quad(a: number[], b: number[], c: number[], d: number[], f?: [number[], number[], number[], number[]]) {
    this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], f ? [...f[0], ...f[1], ...f[2]] : undefined);
    this.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], f ? [...f[0], ...f[2], ...f[3]] : undefined);
  }

  get empty() {
    return this.pos.length === 0;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('facade', new THREE.Float32BufferAttribute(this.fac, 2));
    return g;
  }
}

/** Box walls + roof for one lot. */
export function massLot(s: FlatSoup, m: LotMass, rng: Rng) {
  const { obb } = m;
  const bend = bendOf(m);
  const P = (x: number, z: number, y: number) => {
    const [lx, lz] = bend ? bendPoint(bend, x, z) : [x, z];
    return [obb.c[0] + obb.u[0] * lx + obb.v[0] * lz, y, obb.c[1] + obb.u[1] * lx + obb.v[1] * lz];
  };
  const a = obb.hu, b = obb.hv;
  const corners = [P(-a, -b, 0), P(a, -b, 0), P(a, b, 0), P(-a, b, 0)];
  rng.range(0, 1); // (kept, so that the yards' and ribbons' colours stay as they were)
  const wall = coat(m.seed, m.wall);
  s.color(m.wall, 1, wall);
  const lens = [2 * a, 2 * b, 2 * a, 2 * b];
  if (m.roof === 'wall') {
    for (const k of [0, 2]) {
      const p = corners[k], q = corners[(k + 1) % 4];
      s.quad([p[0], m.base, p[2]], [p[0], m.eave, p[2]], [q[0], m.eave, q[2]], [q[0], m.base, q[2]]);
    }
    s.color('roof_tile', 1, coat(m.seed, 'roof_tile'));
    s.quad(P(-a, -b, m.eave), P(-a, b, m.eave), P(a, b, m.eave), P(a, -b, m.eave));
    return;
  }
  for (let k = 0; k < 4; k++) {
    if (m.hidden?.[k]) continue;
    const p = corners[k], q = corners[(k + 1) % 4];
    // Outward faces (front, right, back, left): the normal points away from the centre. Windowed
    // walls carry facade coordinates for the window pattern of the far material.
    const yb = m.base - m.floorY, ye = m.eave - m.floorY;
    const f: [number[], number[], number[], number[]] | undefined = m.windows[k] ? [[0, yb], [0, ye], [lens[k], ye], [lens[k], yb]] : undefined;
    s.quad([p[0], m.base, p[2]], [p[0], m.eave, p[2]], [q[0], m.eave, q[2]], [q[0], m.base, q[2]], f);
  }
  if (m.roof === 'flat') {
    // Roof terrace: the parapet carries the walls on 1.05 m, a tiled deck behind it.
    const top = m.eave + 1.05;
    s.color(m.wall, 0.97, wall);
    for (let k = 0; k < 4; k++) {
      const p = corners[k], q = corners[(k + 1) % 4];
      s.quad([p[0], m.eave, p[2]], [p[0], top, p[2]], [q[0], top, q[2]], [q[0], m.eave, q[2]]);
    }
    s.color('terracotta', rng.range(0.85, 1.05));
    const T0 = P(-a, -b, top - 0.6), T1 = P(a, -b, top - 0.6), T2 = P(a, b, top - 0.6), T3 = P(-a, b, top - 0.6);
    s.quad(T0, T3, T2, T1);
    return;
  }
  // Roof (22° hip or gable over the longer axis, 0.35 m eaves).
  const o = 0.35;
  const ra = a + o, rb = b + o;
  const e = m.eave - 0.05;
  rng.range(0, 1);
  s.color('roof_tile', 1, coat(m.seed, 'roof_tile'));
  const t = Math.tan((22 * Math.PI) / 180);
  const along = ra >= rb; // ridge along u
  const half = along ? rb : ra; // half span across the ridge
  const rise = half * t;
  const r = e + rise;
  if (along) {
    const rl = m.roof === 'gable' ? ra : ra - rb;
    const A = P(-ra, -rb, e), B = P(ra, -rb, e), C = P(ra, rb, e), D = P(-ra, rb, e);
    const R0 = P(-rl, 0, r), R1 = P(rl, 0, r);
    s.quad(A, R0, R1, B);
    s.quad(C, R1, R0, D);
    if (m.roof === 'hip') {
      s.tri(B[0], B[1], B[2], R1[0], R1[1], R1[2], C[0], C[1], C[2]);
      s.tri(D[0], D[1], D[2], R0[0], R0[1], R0[2], A[0], A[1], A[2]);
    } else {
      s.color(m.wall, 0.95, wall);
      s.tri(B[0], B[1] - 0.02, B[2], R1[0], R1[1], R1[2], C[0], C[1] - 0.02, C[2]);
      s.tri(D[0], D[1] - 0.02, D[2], R0[0], R0[1], R0[2], A[0], A[1] - 0.02, A[2]);
    }
  } else {
    const rl = m.roof === 'gable' ? rb : rb - ra;
    const A = P(-ra, -rb, e), B = P(ra, -rb, e), C = P(ra, rb, e), D = P(-ra, rb, e);
    const R0 = P(0, -rl, r), R1 = P(0, rl, r);
    s.quad(B, R0, R1, C);
    s.quad(D, R1, R0, A);
    if (m.roof === 'hip') {
      s.tri(A[0], A[1], A[2], R0[0], R0[1], R0[2], B[0], B[1], B[2]);
      s.tri(C[0], C[1], C[2], R1[0], R1[1], R1[2], D[0], D[1], D[2]);
    } else {
      s.color(m.wall, 0.95, wall);
      s.tri(A[0], A[1] - 0.02, A[2], R0[0], R0[1], R0[2], B[0], B[1] - 0.02, B[2]);
      s.tri(C[0], C[1] - 0.02, C[2], R1[0], R1[1], R1[2], D[0], D[1] - 0.02, D[2]);
    }
  }
}

/** A polygon draped over the terrain on a coarse grid (yards, gardens, far street ribbons). */
export function drapePolygon(s: FlatSoup, poly: readonly Pt[], H: HeightFn, lift: number, cell = 10) {
  const bb = polyBounds(poly);
  for (let x = bb.minX; x < bb.maxX - 1e-6; x += cell) {
    for (let z = bb.minZ; z < bb.maxZ - 1e-6; z += cell) {
      const x1 = Math.min(bb.maxX, x + cell), z1 = Math.min(bb.maxZ, z + cell);
      const corners: Pt[] = [[x, z], [x1, z], [x1, z1], [x, z1]];
      const piece = corners.every((c) => pointInPoly(c[0], c[1], poly as Pt[])) ? corners : clipToCell(poly, x, z, x1, z1);
      if (piece.length < 3) continue;
      const tris = THREE.ShapeUtils.triangulateShape(piece.map((p) => new THREE.Vector2(p[0], p[1])), []);
      for (const tr of tris) {
        const [p, q, r] = [piece[tr[0]], piece[tr[1]], piece[tr[2]]];
        const cr = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        const [A, B, C] = cr > 0 ? [p, r, q] : [p, q, r];
        s.tri(A[0], H(A[0], A[1]) + lift, A[1], B[0], H(B[0], B[1]) + lift, B[1], C[0], H(C[0], C[1]) + lift, C[1]);
      }
    }
  }
}

/** A flat ribbon along a polyline (far streets). */
export function ribbon(s: FlatSoup, pts: readonly Pt[], width: number, H: HeightFn, lift: number) {
  const hw = width / 2;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.01) continue;
    const n = Math.max(1, Math.ceil(L / 8));
    const nx = -(bz - az) / L * hw, nz = (bx - ax) / L * hw;
    for (let j = 0; j < n; j++) {
      const t0 = j / n, t1 = (j + 1) / n;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const p = [x0 - nx, H(x0 - nx, z0 - nz) + lift, z0 - nz], q = [x0 + nx, H(x0 + nx, z0 + nz) + lift, z0 + nz];
      const r = [x1 + nx, H(x1 + nx, z1 + nz) + lift, z1 + nz], u = [x1 - nx, H(x1 - nx, z1 - nz) + lift, z1 - nz];
      // Up-facing winding: right edge → left edge → ahead.
      s.quad(p, q, r, u);
    }
  }
}

function clipToCell(subject: readonly Pt[], x0: number, z0: number, x1: number, z1: number): Pt[] {
  let out = subject.slice() as Pt[];
  const edges: [(p: Pt) => boolean, (a: Pt, b: Pt) => Pt][] = [
    [(p) => p[0] >= x0, (a, c) => [x0, a[1] + ((c[1] - a[1]) * (x0 - a[0])) / (c[0] - a[0])]],
    [(p) => p[0] <= x1, (a, c) => [x1, a[1] + ((c[1] - a[1]) * (x1 - a[0])) / (c[0] - a[0])]],
    [(p) => p[1] >= z0, (a, c) => [a[0] + ((c[0] - a[0]) * (z0 - a[1])) / (c[1] - a[1]), z0]],
    [(p) => p[1] <= z1, (a, c) => [a[0] + ((c[0] - a[0]) * (z1 - a[1])) / (c[1] - a[1]), z1]],
  ];
  for (const [inside, cut] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i], prev = input[(i + input.length - 1) % input.length];
      const ci = inside(cur), pi = inside(prev);
      if (ci) {
        if (!pi) out.push(cut(prev, cur));
        out.push(cur);
      } else if (pi) out.push(cut(prev, cur));
    }
    if (!out.length) break;
  }
  return out;
}

/** Far stand-in of a whole block: yard surface + every building's box and roof. */
export function blockFarGeometry(blk: PlanBlock, layout: BlockLayout | null, H: HeightFn): THREE.BufferGeometry {
  const s = new FlatSoup();
  const rng = new Rng(blk.seed ^ 0xfa12);
  // Gardens are the terrain's own grass, and earth and cobbled yards the trodden earth it paints under
  // the town (roads.ts townGround); a gravel yard is paler.
  if (blk.kind === 'built' && blk.yard === 'gravel') {
    s.color(blk.yard, 0.95);
    drapePolygon(s, blk.outline, H, 0.25, 12);
  }
  if (layout) for (const m of layout.masses) massLot(s, m, rng);
  return s.geometry();
}
