/**
 * Nothing the world stands in the street is buried in a house. What every landmark builds (its
 * colliders and its spots) is held against the lots of every built block, over the whole city. The Subura's
 * crossroads shrine, basin and notice board stood inside an insula until the plan kept their ground
 * clear (plan.ts, data.ts `MARKER_GROUND`).
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LANDMARKS } from '../src/data/atlas';
import { Rng } from '../src/core/Rng';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { bearingToRotationY } from '../src/core/math';
import { toGame, WORLD_SCALE } from '../src/world/coords';
import { pointInLot, type Footprint } from '../src/arch/fabric/quad';
import { DISTRICT_LANDMARKS, MARKER_GROUND } from '../src/world/city/data';
import { layoutBlock } from '../src/world/city/massing';
import { lifeWork } from '../src/world/city/life';
import { cellAdder, streetWork } from '../src/world/city/roads';
import { builderFor } from '../src/world/landmarks/registry';
import type { LandmarkData } from '../src/world/landmarks/types';
import { gameFixture } from './city.fixture';

const { hm, plan } = gameFixture();
const H = (x: number, z: number) => hm.heightAt(x, z);
const lots = plan.blocks.filter((b) => b.kind === 'built').map((b) => {
  const l = layoutBlock(b, H);
  return { b, obbs: [...l.lots, ...l.back] as Footprint[] };
});
const houseAt = (x: number, z: number) => lots.find(({ b, obbs }) => Math.hypot(x - b.centroid[0], z - b.centroid[1]) < b.radius + 1 && obbs.some((o) => pointInLot([x, z], o, -0.3)))?.b.id;

/** A game that answers anything a builder asks of it while it builds. */
const GAME: any = new Proxy(function () {}, { get: (_t, k) => (k === 'heightmap' ? hm : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : GAME), apply: () => GAME, set: () => true });

/** What stands above the ground of each landmark (colliders and spots) inside a house of the city's. */
function buried(lm: LandmarkData): string[] {
  const [gx, gz] = toGame(lm.center[0], lm.center[1]);
  const baseY = H(gx, gz), rotY = bearingToRotationY(lm.rotation), cos = Math.cos(rotY), sin = Math.sin(rotY);
  const groundAt = (x: number, z: number) => H(gx + x * cos + z * sin, gz - x * sin + z * cos) - baseY;
  const builder = () => Object.assign(new MeshBuilder(), { ground: groundAt });
  const r = builderFor(lm)!.build({ game: GAME, lm, S: WORLD_SCALE, rng: new Rng(`landmark:${lm.id}`), detail: 'low', builder, groundAt });
  const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(gx, baseY, gz);
  const out: string[] = [];
  for (const c of r.colliders) {
    if (c.kind === 'trimesh') continue;
    const p = c.center.clone().applyMatrix4(m), house = houseAt(p.x, p.z);
    if (house && p.y + (c.kind === 'box' ? c.half.y : c.halfHeight) - H(p.x, p.z) > 0.5) out.push(`${p.x.toFixed(1)},${p.z.toFixed(1)} in ${house}`);
  }
  for (const s of r.spots ?? []) {
    const p = s.position.clone().applyMatrix4(m), house = houseAt(p.x, p.z);
    if (house) out.push(`${s.id} in ${house}`);
  }
  return out;
}

describe('landmarks and houses', () => {
  const all = (LANDMARKS as unknown as LandmarkData[]).filter((lm) => builderFor(lm));

  it('keeps the district anchors (the Subura shrine and its notice board) out of the houses', () => {
    for (const id of DISTRICT_LANDMARKS) {
      expect(MARKER_GROUND[id], id).toBeDefined();
      expect(buried(all.find((lm) => lm.id === id)!), id).toEqual([]);
    }
  });

  // (21 landmarks stood in houses with their outworks. After a change to a builder: `node scripts/audit/outworks.mjs`.)
  it('buries nothing of any other landmark', () => {
    const found = Object.fromEntries(all.map((lm) => [lm.id, buried(lm)]).filter(([, b]) => b.length));
    expect(found).toEqual({});
  });

  it("keeps the city's own street furniture out of the houses", () => {
    const inDetail = (x: number, z: number) => plan.inDetail(x, z);
    const work = streetWork(plan, H, plan.detailRects, 128);
    const life = lifeWork(plan, H, inDetail, cellAdder(work.cells, 128, inDetail));
    const spots = [...work.spots, ...life.spots];
    expect(spots.length).toBeGreaterThan(100);
    expect(spots.filter((q) => houseAt(q.position.x, q.position.z)).map((q) => q.id)).toEqual([]);
  });
});
