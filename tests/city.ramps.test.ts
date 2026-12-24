/** Nobody walls up a bridge: the wall that closes the bank's block lets the ramp through (src/world/city/ramps.ts). */
import { describe, expect, it } from 'vitest';
import type { FrontWall } from '../src/arch/fabric/ring';
import * as atlas from '../src/data/atlas';
import { bridgeLayoutFor } from '../src/world/bridges';
import { layoutBlock } from '../src/world/city/massing';
import { rampInside, RAMPS, RUN, throughWalls } from '../src/world/city/ramps';
import { buildStreetGraph } from '../src/world/city/network';
import { streetWork } from '../src/world/city/roads';
import { gameFixture } from './city.fixture';

const wall = (a: [number, number], b: [number, number]): FrontWall => ({ a, b, gate: true, seed: 1, run: 1 });

describe('a wall across a bridge ramp', () => {
  // The Fabrician Bridge, 8 m down its ramp on the Campus side, where the wall stood.
  const r = RAMPS.find((q) => Math.hypot(q.x + 291.6, q.z - 84.6) < 0.1)!;
  const at = (u: number, v: number): [number, number] => [r.x + r.ux * u - r.uz * v, r.z + r.uz * u + r.ux * v];

  it('is cut where the ramp goes through, and stands on both sides of it', () => {
    const cut = throughWalls([wall(at(-8, -10), at(-6, 9))]);
    expect(cut).toHaveLength(2);
    const v = (p: readonly number[]) => (p[1] - r.z) * r.ux - (p[0] - r.x) * r.uz;
    expect(v(cut[0].a)).toBeCloseTo(-10, 5);
    expect(v(cut[0].b)).toBeCloseTo(-r.half, 5);
    expect(v(cut[1].a)).toBeCloseTo(r.half, 5);
    expect(v(cut[1].b)).toBeCloseTo(9, 5);
  });

  it('is not built round the garden a bridge comes down in, and the ramps are as long as the bridges make them', () => {
    const { hm, plan } = gameFixture();
    const gardens = plan.blocks.filter((b) => b.kind === 'garden' && b.walled && rampInside(b.outline));
    expect(gardens.length).toBeGreaterThan(0);
    for (const b of gardens) expect(layoutBlock(b, (x, z) => hm.heightAt(x, z)).walls).toEqual([]);
    atlas.BRIDGES.forEach((br, i) => {
      const { layout } = bridgeLayoutFor(br as never, hm, atlas.RIVERS[0] as never);
      const l = RAMPS[i].to - RUN[br.id][1];
      expect(Math.abs(-layout.start - RUN[br.id][0]), br.id).toBeLessThan(1.5);
      expect(Math.abs(layout.end - l - RUN[br.id][1]), br.id).toBeLessThan(1.5);
    });
  });

  it('joins the streets at its foot: a way that ends on the ramp is over the street, not on it', () => {
    const { hm, plan } = gameFixture();
    const H = (x: number, z: number) => hm.heightAt(x, z);
    const bridges = new Map(atlas.BRIDGES.map((br) => [br.id, { layout: bridgeLayoutFor(br as never, hm, atlas.RIVERS[0] as never).layout }]));
    const box = { minX: -440, maxX: -140, minZ: -66, maxZ: 234 };
    const inBox = (x: number, z: number) => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ;
    const graph = buildStreetGraph(plan, streetWork(plan, H, box, 128), { bridges } as never, inBox);
    const foot = at(-13.5, 0);
    const n = graph.nodes.find((q) => Math.hypot(q.x - foot[0], q.z - foot[1]) < 1.2);
    expect(n).toBeDefined();
    expect(graph.nodes.filter((q) => Math.hypot(q.x - r.x, q.z - r.z) < 1.5 && q.kind === 'road').length).toBeLessThan(2);
  });

  it('is left alone beside the ramp and beyond its foot', () => {
    const beside = wall(at(-10, 4), at(20, 4)), beyond = wall(at(-16, -9), at(-16, 9));
    expect(throughWalls([beside, beyond])).toEqual([beside, beyond]);
  });
});
