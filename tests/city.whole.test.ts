/** The whole city is the real one: every block and street the player can walk to is built in full (src/world/city/index.ts). */
import { describe, expect, it } from 'vitest';
import * as atlas from '../src/data/atlas';
import { coversGround, ownsTrees, wholeCity } from '../src/world/city/index';
import { scaleBounds } from '../src/world/city/plan';
import { K } from '../src/world/city/raster';
import { PavingIndex, RANK, cellKey, streetWork } from '../src/world/city/roads';
import { gameFixture } from './city.fixture';

describe('the whole city', () => {
  const { hm } = gameFixture();
  const { plan, area, inHome } = wholeCity(atlas, hm);
  const H = (x: number, z: number) => hm.heightAt(x, z);

  it('details every built block, not only those round the core', () => {
    const built = plan.blocks.filter((b) => b.kind === 'built');
    expect(built.length).toBeGreaterThan(1000);
    expect(built.filter((b) => !b.detailed)).toHaveLength(0);
    expect(built.filter((b) => !inHome(b.centroid[0], b.centroid[1])).length).toBeGreaterThan(300);
  });

  it('lays every paved street: the cell under its middle has work', () => {
    const work = streetWork(plan, H, area, 128);
    // (An alley is trodden earth, the terrain's own.)
    const bare = plan.streets.filter((s) => {
      if (s.kind === 'alley') return false;
      const p = s.points[Math.floor(s.points.length / 2)];
      return !work.cells.get(cellKey(p[0], p[1], 128))?.items.length;
    });
    expect(bare.map((s) => s.points[0])).toEqual([]);
  });

  it('dresses streets, roads, squares and blocks itself everywhere, and leaves the open country to the terrain', () => {
    const g = plan.grid;
    const seen = { street: 0, road: 0, piazza: 0, block: 0, open: 0 };
    const b = scaleBounds(atlas.CITY_BOUNDS);
    for (let x = b.minX + 5; x < b.maxX; x += 11)
      for (let z = b.minZ + 5; z < b.maxZ; z += 11) {
        const i = g.index(x, z);
        if (i < 0 || inHome(x, z)) continue;
        const c = g.cls[i];
        const covers = coversGround(plan, inHome, x, z);
        if (c === K.STREET) (seen.street++, expect(covers).toBe(true));
        else if (c === K.ROAD) (seen.road++, expect(covers).toBe(true));
        else if (c === K.PIAZZA) (seen.piazza++, expect(covers).toBe(true));
        else if (c === K.FREE && g.owner[i] >= 2_000_000) (seen.block++, expect(covers).toBe(true));
        else if (c === K.OUTSIDE) (seen.open++, expect(covers).toBe(false), expect(ownsTrees(plan, inHome, x, z)).toBe(false));
      }
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(5);
  });
});

describe('PavingIndex.pack', () => {
  /** 900 surfaces (more than are kept unpacked at once): bands, and streets as convex pieces with a core. */
  const fill = () => {
    let r = 7;
    const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const pave = new PavingIndex();
    for (let k = 0; k < 900; k++) {
      const x = rnd() * 400, z = rnd() * 400, l = 5 + rnd() * 30, w = 1 + rnd() * 3;
      if (k % 3 === 0) pave.add(RANK.vicus, [[x, z], [x + l, z + rnd() * 9]], w);
      else pave.addPieces(RANK.lane, [[[x, z], [x + l, z], [x + l, z + w], [x, z + w]], [[x + l, z], [x + l + w, z + w / 2], [x + l, z + w]]], [[[x + 1, z], [x + l - 1, z], [x + l - 1, z + w], [x + 1, z + w]]]);
    }
    return pave;
  };

  it('gives the same footprints and answers packed as unpacked', () => {
    const a = fill(), b = fill();
    b.pack();
    for (let x = 0; x < 400; x += 23)
      for (let z = 0; z < 400; z += 23) {
        expect(b.over(x, z, 0)).toBe(a.over(x, z, 0));
        for (const cores of [false, true]) expect(b.convs(x, z, x + 12, z + 12, RANK.lane * 1e6 + 5e5, -1, cores)).toEqual(a.convs(x, z, x + 12, z + 12, RANK.lane * 1e6 + 5e5, -1, cores));
      }
  });

  it('refuses a late change instead of losing it', () => {
    const p = fill();
    p.pack();
    expect(() => p.extend(1, [[[0, 0], [1, 0], [1, 1]]])).toThrow(/after pack/);
  });
});
