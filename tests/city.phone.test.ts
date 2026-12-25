/**
 * The city as a phone plans it: only within 450 m of the core (gfx/mobileLite `area`), so that open ground runs to the plan's
 * very edge, as it never does in the whole city the other tests build. The commons' search never ended there and took all memory.
 */
import { expect, it } from 'vitest';
import * as atlas from '../src/data/atlas';
import { buildHeightmap } from '../src/world/terrain/heightmap';
import { landmarkPads, storyPlaces } from '../src/world/rome/buildRome';
import { planCommons, planOpenGround } from '../src/world/city/commons';
import { houseFronts, planPieces } from '../src/world/city/forecourtPieces';
import { layoutBlock } from '../src/world/city/massing';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { streetWork } from '../src/world/city/roads';
import { wholeCity } from '../src/world/city/index';
import { scaleBounds } from '../src/world/city/plan';

it('plans a phone\'s city to the end, with its open ground', () => {
  const b = atlas.CORE_BOUNDS, pads = landmarkPads({ minX: b.minX - 150, minZ: b.minZ - 150, maxX: b.maxX + 150, maxZ: b.maxZ + 150 });
  const hm = buildHeightmap({ ...atlas, bounds: atlas.CITY_BOUNDS } as never, { spacing: 2, pads });
  const { plan } = wholeCity(atlas, hm, { bounds: scaleBounds(b, 450), detourRoads: true });
  expect(plan.blocks.length).toBeGreaterThan(100);
  const H = (x: number, z: number) => hm.heightAt(x, z), places = storyPlaces();
  const c = planOpenGround(plan, places);
  expect(c.grounds.length).toBeGreaterThan(20);
  const lots = plan.blocks.filter((q) => q.kind === 'built' || q.walled).flatMap((q) => layoutBlock(q, H).lots);
  const { pieces, plots } = planPieces(plan, { clear: places, busy: [], fronts: houseFronts(lots) });
  expect(pieces.length).toBeGreaterThan(200);
  for (const p of [...pieces, ...plots]) expect(Number.isFinite(p.x + p.z + p.rot)).toBe(true);
  // Every street cell is laid, those at the plan's edge too, and every point of it is one.
  const work = streetWork(plan, H, [{ minX: -1e4, minZ: -1e4, maxX: 1e4, maxZ: 1e4 }], 128);
  for (const w of work.cells.values()) {
    const m = new MeshBuilder();
    for (const it of w.items) it(m);
    m.build('cell').traverse((o) => {
      const p = (o as { geometry?: { getAttribute(n: string): { array: ArrayLike<number> } } }).geometry?.getAttribute('position');
      if (p) for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) throw new Error(`no number in cell ${w.key}`);
    });
  }
  expect([...c.worn.values()].every(Number.isFinite)).toBe(true);
  for (const p of c.plots) expect(Number.isFinite(p.x + p.z + p.rot)).toBe(true);
  // The passes that only look for yards nobody fills find what the whole plan finds.
  const full = planCommons(plan, storyPlaces()), quick = planCommons(plan, storyPlaces(), { thinOnly: true });
  expect(full.thin.size).toBeGreaterThan(0);
  expect([...quick.thin].sort()).toEqual([...full.thin].sort());
  expect(quick.worn.size).toBe(0);
}, 60000);
