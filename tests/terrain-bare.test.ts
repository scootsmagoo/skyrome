import { expect, it } from 'vitest';
import { Rng } from '../src/core/Rng';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import * as atlas from '../src/data/atlas';
import { builderFor } from '../src/world/landmarks/registry';
import { isBare, keepBare } from '../src/world/terrain/bare';

it('keeps grass off the ground a path is trodden into, across the cells of its index', () => {
  expect(isBare(7.9, 0.1)).toBe(false);
  keepBare(7.5, -0.2, 1.2);
  expect(isBare(8.5, 0.3)).toBe(true);
  expect(isBare(6.6, -0.7)).toBe(true);
  expect(isBare(9, 0.3)).toBe(false);
});

it('is told of every grove path by its builder, along the whole of it', () => {
  let paths = 0;
  for (const lm of atlas.LANDMARKS) {
    const b = builderFor(lm as never);
    if (!b || !/grove|lucus|spring/i.test(`${lm.name} ${lm.latin ?? ''}`)) continue;
    const bare: [number, number, number][] = [], mbs: MeshBuilder[] = [];
    b.build({
      game: {} as never, lm: lm as never, S: 0.6, rng: new Rng(`landmark:${lm.id}`), detail: 'high', groundAt: () => 0,
      builder: () => { const m = new MeshBuilder(); mbs.push(m); return m; },
      bare: (x, z, r) => void bare.push([x, z, r]),
    });
    if (!bare.length) continue;
    paths++;
    for (const [x, z, r] of bare) {
      expect(r).toBeGreaterThan(1.1); // (the path is 2.2 m wide)
      expect(bare.some(([a, b2]) => (a !== x || b2 !== z) && Math.hypot(a - x, b2 - z) < 1)).toBe(true);
    }
  }
  expect(paths).toBeGreaterThan(0);
});
