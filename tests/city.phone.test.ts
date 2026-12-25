/**
 * The city as a phone plans it: only within 450 m of the core (gfx/mobileLite `area`), so that open ground runs to the plan's
 * very edge, as it never does in the whole city the other tests build. The commons' search never ended there and took all memory.
 */
import { expect, it } from 'vitest';
import * as atlas from '../src/data/atlas';
import { buildHeightmap } from '../src/world/terrain/heightmap';
import { landmarkPads } from '../src/world/rome/buildRome';
import { planCommons } from '../src/world/city/commons';
import { wholeCity } from '../src/world/city/index';
import { scaleBounds } from '../src/world/city/plan';

it('plans a phone\'s city to the end, with its open ground', () => {
  const b = atlas.CORE_BOUNDS, pads = landmarkPads({ minX: b.minX - 150, minZ: b.minZ - 150, maxX: b.maxX + 150, maxZ: b.maxZ + 150 });
  const hm = buildHeightmap({ ...atlas, bounds: atlas.CITY_BOUNDS } as never, { spacing: 2, pads });
  const { plan } = wholeCity(atlas, hm, { bounds: scaleBounds(b, 450), detourRoads: true });
  expect(plan.blocks.length).toBeGreaterThan(100);
  const c = planCommons(plan);
  expect(c.plots.length).toBeGreaterThan(5);
  expect([...c.worn.values()].every(Number.isFinite)).toBe(true);
  for (const p of c.plots) expect(Number.isFinite(p.x + p.z + p.rot)).toBe(true);
}, 60000);
