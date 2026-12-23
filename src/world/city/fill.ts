/**
 * The city's block filler, one piece at a time: the same buildings as the kit's `fillBlock`
 * (src/arch/fabric/blockFiller.ts; same lots, seeds and generators) but produced as a sequence of
 * small units — the yard, each lot, the yard dressing, each back insula, the compound walls, the
 * torches — each in its own MeshBuilder. The streamer adds one unit to the batches per step, so a
 * block never costs one 20–60 ms frame: no unit takes more than a few milliseconds.
 *
 * It works from the block's layout (massing.ts `layoutBlock`), whose lot list may differ from the
 * kit's own plan on the golden path (frontage.ts infill), so the far massing, the detail levels and
 * the torches always agree.
 *
 * Kept in step with `fillBlock` by hand: if the kit's filler changes, port the change here.
 */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import { MeshBuilder } from '../../gfx/MeshBuilder';
import type { MaterialId } from '../../gfx/materialIds';
import { groundIn, placeProp } from '../../arch/props/props';
import { blockOutline, type LotPlan } from '../../arch/fabric/blockFiller';
import { Draw } from '../../arch/fabric/draw';
import { domus } from '../../arch/fabric/domus';
import { runMin } from '../../arch/fabric/foundation';
import { lacus } from '../../arch/fabric/fountain';
import { registerSpray } from './spray';
import { horrea } from '../../arch/fabric/horrea';
import { insula, MAX_BUILDING_HEIGHT } from '../../arch/fabric/insula';
import { weatherWall } from '../../arch/fabric/stains';
import { insulaTop } from '../../arch/fabric/tops';
import { nearPolygon, obbCorners, pointInOBB, pointInPolygon, polygonBounds } from '../../arch/fabric/polygon';
import { compitalShrine } from '../../arch/fabric/shrines';
import { buildPlaza } from '../../arch/fabric/streets';
import type { BuildingOutput, Detail, DoorSlot, HeightFn, Polygon, Spot, SpotKind } from '../../arch/fabric/types';
import type { FrontWall } from './frontage';
import type { BlockLayout } from './massing';
import { FLOOR_LIFT, floorSidewalk } from './datum';
import type { PlanBlock } from './plan';
import { drawTorches } from './life';

/** One piece of a block level. `torches`: its flames use the torch material (life.ts). */
export interface FillUnit {
  builder: MeshBuilder;
  spots: Spot[];
  torches?: boolean;
  /** Doorways for the door system, in the world (full detail only). */
  doors?: DoorSlot[];
  /** The building's seed for its own shade of wall and roof (massing.ts `coat`). */
  coat?: number;
}

/** A building's door slots in the world, their ids prefixed with the lot's. */
function placeDoors(out: BuildingOutput, m: THREE.Matrix4, prefix: string): DoorSlot[] {
  return (out.doors ?? []).map((d) => ({ ...d, id: `${prefix}:${d.id}`, matrix: m.clone().multiply(d.matrix) }));
}

/**
 * The units of one detail level of a block, in build order. 'mid' and 'low' carry no colliders;
 * 'low' has no yard dressing, compound-wall gates or torches.
 */
export function* fillUnits(blk: PlanBlock, layout: BlockLayout, detail: Detail, H: HeightFn): Generator<FillUnit, void, void> {
  const opts = layout.opts;
  const polygon = blk.outline as Polygon;
  const poly = blockOutline(polygon, 0);
  const plans = layout.lots;
  const rng = new Rng((opts.seed ?? 1) ^ 0x5bd1e995);
  const wealth = opts.wealth ?? 0.4, density = opts.density ?? 0.7;
  const low = detail === 'low', full = detail === 'full';
  const dress = opts.streetDressing ?? true;
  const sw = opts.sidewalkHeight;
  const sidewalkOf = (e: number) => (Array.isArray(sw) ? sw[e] ?? 0.3 : sw ?? 0.3);
  const avoid = opts.avoid ?? [];
  const unit = (b: MeshBuilder, spots: Spot[] = []): FillUnit => {
    if (!full) b.colliders.length = 0;
    return { builder: b, spots };
  };

  // Yard surface under everything (buildings stand on top of it), leaving the avoid areas bare.
  // A yard of beaten earth is the ground itself (roads.ts townGround paints it).
  if (opts.yard && opts.yard !== 'dirt') {
    const b = new MeshBuilder();
    buildPlaza(b, poly, H, { material: opts.yard, lift: 0.03, cell: low ? 6 : 3, skirt: 0.2, collide: false, exclude: avoid });
    yield unit(b);
  }

  for (const p of plans) {
    if (p.kind === 'alley') continue;
    const b = new MeshBuilder();
    const spots: Spot[] = [];
    const { obb } = p;
    const toWorld = (lx: number, lz: number): [number, number] => [obb.c[0] + obb.u[0] * lx + obb.v[0] * lz, obb.c[1] + obb.u[1] * lx + obb.v[1] * lz];
    const s = sidewalkOf(p.edge);
    let floorY = -Infinity;
    for (let i = 0; i <= 4; i++) {
      const [x, z] = toWorld(-obb.hu + (2 * obb.hu * i) / 4, -obb.hv - 0.4);
      floorY = Math.max(floorY, H(x, z) + floorSidewalk(s) + FLOOR_LIFT);
    }
    // The floor datum (a house on a lane keeps its step up from it: datum.ts floorSidewalk), and the
    // street's own surface in front, where the props in the street stand.
    const front = (lx: number, lz: number, sw: (e: number) => number) => {
      const [x, z] = toWorld(lx, lz);
      const raise = lz < -obb.hv + 0.01 ? sw(p.edge) : lx < -obb.hu + 0.01 && p.street.left >= 0 ? sw(p.street.left) : lx > obb.hu - 0.01 && p.street.right >= 0 ? sw(p.street.right) : 0;
      return H(x, z) + FLOOR_LIFT + raise - floorY;
    };
    const groundAt = (lx: number, lz: number) => front(lx, lz, (e) => floorSidewalk(sidewalkOf(e)));
    const streetAt = (lx: number, lz: number) => front(lx, lz, sidewalkOf);
    // The bare ground (no sidewalk): the foundations and the dado's foot follow it, since the sidewalk
    // stops at the lot's width and the corner is open to the terrain.
    const terrainAt = (lx: number, lz: number) => { const [x, z] = toWorld(lx, lz); return H(x, z) + FLOOR_LIFT - floorY; };
    const m = new THREE.Matrix4().makeTranslation(obb.c[0], floorY, obb.c[1]).multiply(new THREE.Matrix4().makeRotationY(p.rotationY));
    const sides = { left: !p.party.left, right: !p.party.right, back: !p.party.back };
    const sideShops = { left: p.street.left >= 0, right: p.street.right >= 0 };
    const lrng = new Rng(p.seed);
    let out: BuildingOutput | null = null;
    if (p.kind === 'insula') {
      const maxS = opts.maxStoreys ?? 6;
      const storeys = Math.min(maxS, Math.round(2.6 + density * 2.2 + (1 - wealth) * 1.2 + lrng.range(-0.6, 0.8)));
      const lw = Math.min(1, Math.max(0, wealth + lrng.range(-0.15, 0.15)));
      const courtyard = p.width >= 18 && p.depth >= 17 && lrng.chance(0.55);
      out = insula({
        width: p.width, depth: p.depth, seed: p.seed, wealth: lw, top: insulaTop(p.seed, lw, courtyard),
        storeys: Math.max(3, storeys), courtyard,
        portico: wealth > 0.3 && p.depth > 13 && lrng.chance(0.25), groundAt, streetAt, terrainAt, sides, sideShops, streetDressing: dress, maxHeight: MAX_BUILDING_HEIGHT, detail,
      });
    } else if (p.kind === 'shops') {
      out = insula({ width: p.width, depth: p.depth, seed: p.seed, wealth, storeys: 2, groundAt, streetAt, terrainAt, sides, sideShops, balcony: lrng.chance(0.4) ? 'full' : 'none', roof: 'gable', streetDressing: dress, detail });
    } else if (p.kind === 'domus') {
      out = domus({ width: p.width, depth: p.depth, seed: p.seed, wealth: Math.max(0.5, wealth), groundAt, streetAt, terrainAt, sides, streetDressing: dress, detail });
    } else if (p.kind === 'horrea') {
      out = horrea({ width: p.width, depth: p.depth, seed: p.seed, groundAt, terrainAt, detail });
    } else if (p.kind === 'piazza') {
      piazza(b, p, H, lrng, spots, floorSidewalk(s), !full);
    }
    if (out) {
      b.append(out.builder, m);
      for (const sp of out.spots) spots.push({ ...sp, id: `${p.id}:${sp.id}`, position: sp.position.clone().applyMatrix4(m), facing: sp.facing + p.rotationY });
    }
    yield { ...unit(b, spots), doors: full && out ? placeDoors(out, m, p.id) : undefined, coat: p.seed };
  }

  if (full) {
    const b = new MeshBuilder();
    const spots: Spot[] = [];
    yardDressing(b, poly, plans, avoid, H, rng, spots, opts.id ?? '');
    yield unit(b, spots);
  }

  // The back insulae of the block's interior (one unit each).
  for (const bl of layout.back) {
    const b = new MeshBuilder();
    const { c, u, v } = bl.obb;
    const groundAt = (lx: number, lz: number) => H(c[0] + u[0] * lx + v[0] * lz, c[1] + u[1] * lx + v[1] * lz) - bl.floorY;
    const ins = insula({
      width: bl.width, depth: bl.depth, seed: bl.seed, storeys: bl.storeys, wealth: blk.wealth, top: insulaTop(bl.seed, blk.wealth, false), groundAt,
      sides: { left: true, right: true, back: true }, streetDressing: false, detail, maxHeight: MAX_BUILDING_HEIGHT,
    });
    const bm = new THREE.Matrix4().makeTranslation(c[0], bl.floorY, c[1]).multiply(new THREE.Matrix4().makeRotationY(bl.rotationY));
    b.append(ins.builder, bm);
    yield { ...unit(b), doors: full ? placeDoors(ins, bm, `${blk.id}:back${bl.seed}`) : undefined, coat: bl.seed };
  }

  if (layout.walls.length) {
    const b = new MeshBuilder();
    for (const w of layout.walls) compoundWall(new Draw(b), w, H, blk.wealth, !low);
    yield { ...unit(b), coat: blk.seed };
  }

  if (!low && layout.torches.length) {
    const b = new MeshBuilder();
    drawTorches(b, layout.torches);
    yield { builder: b, spots: [], torches: true };
  }
}

/**
 * A compound wall on the property line (2.6 m, plastered or brick, tile coping), stepped down a
 * slope in ≤ 3 m panels, with a timber gate in the middle of the longer stretches.
 */
export function compoundWall(d: Draw, w: FrontWall, H: HeightFn, wealth: number, gate: boolean) {
  const rng = new Rng(w.seed);
  const mat: MaterialId = rng.chance(0.45 - 0.2 * wealth) ? 'brick' : rng.pick(['plaster_cream', 'plaster_ochre', 'plaster_white'] as const);
  const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.5) return;
  const rot = Math.atan2(dx, dz) - Math.PI / 2; // local +x along the wall
  const th = 0.45, hgt = 2.6;
  const gw = w.gate && gate ? 2.4 : 0;
  const g0 = (len - gw) / 2, g1 = g0 + gw;
  const pieces: [number, number][] = gw ? [[0, g0], [g1, len]] : [[0, len]];
  const at = (s: number): [number, number] => [w.a[0] + (dx * s) / len, w.a[1] + (dz * s) / len];
  for (const [s0, s1] of pieces) {
    // Panels of 3 m, or 2 m where the ground falls more than 0.3 per metre, each standing on the
    // lowest ground under both its faces (sampled every metre) so none hangs over a dip.
    const steep = runMin(H, ...at(s0), ...at(s1), th / 2 + 0.35);
    const panel = (steep.max - steep.min) / Math.max(1, s1 - s0) > 0.3 ? 2 : 3;
    const n = Math.max(1, Math.ceil((s1 - s0) / panel));
    for (let k = 0; k < n; k++) {
      const a0 = s0 + ((s1 - s0) * k) / n, a1 = s0 + ((s1 - s0) * (k + 1)) / n;
      if (a1 - a0 < 0.05) continue;
      const [x0, z0] = at(a0), [x1, z1] = at(a1);
      const g = runMin(H, x0, z0, x1, z1, th / 2 + 0.35);
      const lo = g.min - 0.45, hi = g.max;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, L = a1 - a0;
      const top = hi + hgt;
      const f = d.at(mx, 0, mz, rot);
      f.box(mat, 0, (lo + top) / 2, 0, L + 0.02, top - lo, th);
      coping(f, L + 0.06, top, th / 2 + 0.1);
      f.solid(-L / 2, lo, -th / 2, L / 2, top, th / 2);
      if (gate) for (const face of [0, 1]) weatherWall(f.at(0, hi, face ? th / 2 : -th / 2, face * Math.PI), {
        x0: -L / 2, x1: L / 2, top: hgt, openings: [], sills: [], courses: [hgt], ground: H, plaster: mat !== 'brick', seed: w.seed + k * 7 + face, wealth: wealth * 0.5,
      });
    }
  }
  if (gw) {
    const [gx, gz] = at(len / 2);
    const y = H(gx, gz);
    const f = d.at(gx, y, gz, rot);
    // Posts, lintel with a little tiled hood, and the two leaves of the gate (closed).
    for (const sx of [-1, 1]) f.box('travertine', sx * (gw / 2 + 0.12), 1.4, 0, 0.3, 2.8, th + 0.1);
    f.box('travertine', 0, 2.88, 0, gw + 0.6, 0.24, th + 0.1);
    f.box('roof_tile', 0, 3.08, 0, gw + 0.9, 0.16, th + 0.5);
    f.box('wood_dark', -gw / 4, 1.2, 0, gw / 2 - 0.04, 2.4, 0.09);
    f.box('wood_dark', gw / 4, 1.2, 0, gw / 2 - 0.04, 2.4, 0.09);
    f.box('iron', 0, 1.15, -0.06, 0.08, 0.08, 0.04);
    f.solid(-gw / 2, 0, -0.08, gw / 2, 2.4, 0.08);
  }
}

/** The tiled coping of a wall: two short slopes and their eaves (UVs as roof.ts: tiles run down them). */
function coping(f: Draw, len: number, y: number, half: number) {
  const rise = 0.13, lip = 0.05, h = len / 2;
  const pos: number[] = [], uv: number[] = [];
  const quad = (p: number[][], v: number[]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[k]);
      uv.push((p[k][0] + h) / 2, v[k] / 2);
    }
  };
  for (const s of [-1, 1]) {
    const a = -s * h, b = s * h; // counter-clockwise from outside on both sides
    quad([[b, y + lip, s * half], [a, y + lip, s * half], [a, y + lip + rise, 0], [b, y + lip + rise, 0]].reverse(), [0.05, 0.05, 0.45, 0.45]);
    quad([[b, y, s * half], [a, y, s * half], [a, y + lip, s * half], [b, y + lip, s * half]].reverse(), [0.05, 0.05, 0, 0]);
    f.poly('roof_tile', s > 0 ? [{ x: h, y, z: half }, { x: h, y, z: -half }, { x: h, y: y + lip, z: -half }, { x: h, y: y + lip + rise, z: 0 }, { x: h, y: y + lip, z: half }] : [{ x: -h, y, z: -half }, { x: -h, y, z: half }, { x: -h, y: y + lip, z: half }, { x: -h, y: y + lip + rise, z: 0 }, { x: -h, y: y + lip, z: -half }]);
  }
  f.poly('wood_dark', [{ x: -h, y, z: -half }, { x: h, y, z: -half }, { x: h, y, z: half }, { x: -h, y, z: half }]);
  f.tris('roof_tile', pos, { uvs: uv });
}

/** Small square in a gap of the frontage (the kit's `piazza`, kept identical). */
function piazza(b: MeshBuilder, p: LotPlan, H: HeightFn, rng: Rng, spots: Spot[], sw: number, noProps = false) {
  const corners = obbCorners(p.obb);
  buildPlaza(b, corners, (x, z) => H(x, z) + sw * 0.5, { material: rng.chance(0.5) ? 'paving_travertine' : 'cobbles', lift: 0.05, bevelCollide: true });
  const c = p.obb.c;
  const y = H(c[0], c[1]) + sw * 0.5 + 0.05;
  const d = new Draw(b, new THREE.Matrix4().makeTranslation(c[0], y, c[1]).multiply(new THREE.Matrix4().makeRotationY(p.rotationY)));
  const add = (kind: SpotKind, lx: number, lz: number, facing: number, tag?: string) =>
    spots.push({ id: `${p.id}:${kind}${spots.length}`, kind, position: d.point(lx, 0, lz), facing: facing + p.rotationY, tag });
  const gnd = groundIn(d, (x, z) => H(x, z) + sw * 0.5 + 0.05);
  // A fixture is a level, rigid thing standing on a draped plaza: it stands on the ground under its
  // base a third of the way up its fall (the high side sinks in a little, the low side floats a
  // little: the crawl's floating altars), and a square draped over a steep bank (more than 0.8 m of
  // fall across the fixture's own footprint) gets none (a shrine hung over a cliff).
  const fixture = (zc: number, half: number): number | null => {
    let lo = Infinity, hi = -Infinity;
    for (const [sx, sz] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const g = gnd(sx * half, zc + sz * half);
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
    return hi - lo > 0.6 ? null : lo - 0.02;
  };
  const fz = p.obb.hv * 0.25, sz = p.obb.hv * 0.4;
  const fountain = rng.chance(0.55);
  const yFix = fountain ? fixture(fz, 1.4) : fixture(sz, 1.4);
  if (yFix !== null && fountain) {
    // The jet lands 0.7 m in front of the spout pillar, at the water line (lacus frame is turned by π).
    const jet = d.point(0, 0.74 + yFix, fz - 0.7);
    registerSpray(p.id, jet.x, jet.y, jet.z);
    for (const s of lacus(d.at(0, yFix, fz, Math.PI), rng)) add('fountain', -s.x, fz - s.z, s.facing + Math.PI);
  } else if (yFix !== null) {
    compitalShrine(d.at(0, yFix, sz, Math.PI), rng);
    add('shrine', 0, sz - 1.8, 0, 'compitum');
  }
  for (const s of [-1, 1]) {
    if (!rng.chance(0.7) || noProps) continue;
    const lx = s * (p.obb.hu - 1.2);
    if (Math.abs(gnd(lx + 1.2, 0) - gnd(lx - 1.2, 0)) > 0.3 || Math.abs(gnd(lx, 1.2) - gnd(lx, -1.2)) > 0.3) continue; // not into a bank
    placeProp(d, 'bench_masonry', lx, gnd(lx, 0), 0, s * Math.PI / 2, { variant: 0, ground: gnd, maxStep: 0.2 });
    add('bench', lx - s * 0.5, 0, -s * Math.PI / 2);
  }
  for (const s of [-1, 1]) if (rng.chance(0.6)) add('tree', s * (p.obb.hu - 1.5), p.obb.hv - 1.5, 0, rng.pick(['pine', 'plane', 'cypress']));
  add('stall', 0, -p.obb.hv + 2.0, Math.PI, 'market');
}

/** Wells, stacked amphorae, carts and trees in the leftover yard space (the kit's `yardDressing`). */
function yardDressing(b: MeshBuilder, poly: Polygon, plans: LotPlan[], avoid: Polygon[], H: HeightFn, rng: Rng, spots: Spot[], prefix: string) {
  const { minX, minZ, maxX, maxZ } = polygonBounds(poly);
  const solid = plans.filter((p) => p.kind !== 'alley');
  const free = (x: number, z: number, r: number) =>
    pointInPolygon([x, z], poly) &&
    !solid.some((p) => pointInOBB([x, z], p.obb, r)) &&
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
      if (k === 'puteal') spots.push({ id: `${prefix}yard:well${n}`, kind: 'well', position: new THREE.Vector3(x + 0.9, y, z), facing: -Math.PI / 2 });
    }
    n++;
  }
}
