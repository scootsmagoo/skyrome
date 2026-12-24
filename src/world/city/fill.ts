/**
 * The city's block filler, one piece at a time: the same buildings as the kit's `fillBlock`
 * (src/arch/fabric/blockFiller.ts; same lots, seeds and generators) but produced as a sequence of
 * small units — the yard, each lot, the yard dressing, each back insula, the court walls, the
 * torches — each in its own MeshBuilder. The streamer adds one unit to the batches per step, so a
 * block never costs one 20–60 ms frame: no unit takes more than a few milliseconds.
 *
 * It works from the block's layout (massing.ts `layoutBlock`), so the far massing, the detail levels
 * and the torches always agree; a lot's building comes from the kit's own `buildLot`.
 */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import { MeshBuilder } from '../../gfx/MeshBuilder';
import { blockOutline, buildLot, yardDressing, type LotGround, type LotStyle } from '../../arch/fabric/blockFiller';
import { Draw } from '../../arch/fabric/draw';
import { compoundWall } from '../../arch/fabric/enclosure';
import { insula, MAX_BUILDING_HEIGHT } from '../../arch/fabric/insula';
import { insulaTop } from '../../arch/fabric/tops';
import { buildPlaza } from '../../arch/fabric/streets';
import type { BuildingOutput, Detail, DoorSlot, HeightFn, Polygon, Spot } from '../../arch/fabric/types';
import type { BlockLayout } from './massing';
import { namedShop } from './data';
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
  const rng = new Rng((opts.seed ?? 1) ^ 0x5bd1e995);
  const wealth = opts.wealth ?? 0.4, density = opts.density ?? 0.7;
  const low = detail === 'low', full = detail === 'full';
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

  const ground: LotGround = { heightAt: H, lift: FLOOR_LIFT, floorSidewalk: (e) => floorSidewalk(sidewalkOf(e)), sidewalk: sidewalkOf };
  const style: LotStyle = { wealth, density, maxStoreys: opts.maxStoreys ?? 6, dress: opts.streetDressing ?? true, detail, tops: true, shopAt: namedShop };
  for (const p of layout.lots) {
    const { out, matrix } = buildLot(p, ground, style);
    const b = new MeshBuilder();
    b.append(out.builder, matrix, true);
    const spots: Spot[] = out.spots.map((sp) => ({ ...sp, id: `${p.id}:${sp.id}`, position: sp.position.clone().applyMatrix4(matrix), facing: sp.facing + p.rotationY }));
    yield { ...unit(b, spots), doors: full ? placeDoors(out, matrix, p.id) : undefined, coat: p.seed };
  }

  if (full && blk.kind === 'built') {
    const b = new MeshBuilder();
    const spots: Spot[] = [];
    yardDressing(b, poly, layout.lots, layout.walls, avoid, H, rng, spots, opts.id ?? '');
    yield unit(b, spots);
  }

  // The back insulae of the block's interior (one unit each).
  for (const bl of layout.back) {
    const b = new MeshBuilder();
    const { c, u, v } = bl.obb;
    const groundAt = (lx: number, lz: number) => H(c[0] + u[0] * lx + v[0] * lz, c[1] + u[1] * lx + v[1] * lz) - bl.floorY;
    const ins = insula({
      width: bl.width, depth: bl.depth, seed: bl.seed, storeys: bl.storeys, wealth: blk.wealth, top: insulaTop(bl.seed, blk.wealth, false), groundAt,
      sides: { left: true, right: true, back: true }, court: { left: true, right: true, back: true }, streetDressing: false, detail, maxHeight: MAX_BUILDING_HEIGHT,
    });
    const bm = new THREE.Matrix4().makeTranslation(c[0], bl.floorY, c[1]).multiply(new THREE.Matrix4().makeRotationY(bl.rotationY));
    b.append(ins.builder, bm, true);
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
