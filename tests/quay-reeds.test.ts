import { afterAll, describe, expect, it } from 'vitest';
import * as atlas from '../src/data/atlas';
import { WORLD_SCALE as S } from '../src/world/coords';
import { bridgeLayoutFor } from '../src/world/bridges';
import { landmarkPads } from '../src/world/rome/buildRome';
import { buildHeightmap } from '../src/world/terrain/heightmap';
import { setTerrainProfile } from '../src/world/terrain/profile';
import { quayTest } from '../src/world/terrain/riverbanks';

describe('the river’s edge', () => {
  afterAll(() => setTerrainProfile('v2'));
  setTerrainProfile('v2');
  const hm = buildHeightmap({ ...atlas, bounds: { minX: -720, maxX: -260, minZ: 80, maxZ: 620 } } as never, { spacing: 2, pads: landmarkPads(atlas.CITY_BOUNDS) });

  it('has no reeds along the stone quays (they came up through the paving by the harbour office), and has them past the last one', () => {
    const f = hm.features!;
    const on = quayTest(f.rivers as never, f.quays!);
    const portus = atlas.LANDMARK_BY_ID['portus-tiberinus'].center;
    expect(on(portus[0], portus[1])).toBe(true);
    expect(on(-252.2 / S, 130.6 / S)).toBe(true);
    // The Pons Mulvius, in the fields north of the city.
    const m = atlas.BRIDGES.find((b) => b.id === 'pons-mulvius')!;
    expect(on(m.a[0], m.a[1])).toBe(false);
  });

  it('meets the bridges’ ramps with a step no higher than a paving stone', () => {
    for (const id of ['pons-fabricius', 'pons-cestius', 'pons-aemilius']) {
      const { layout, ground } = bridgeLayoutFor(atlas.BRIDGES.find((b) => b.id === id) as never, hm, atlas.RIVERS[0] as never);
      const { deck, start, end } = layout;
      expect(deck[0][1] - ground(start), `${id} a`).toBeLessThan(0.12);
      expect(deck[deck.length - 1][1] - ground(end), `${id} b`).toBeLessThan(0.12);
    }
  });
});
