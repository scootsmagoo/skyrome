import { describe, expect, it } from 'vitest';
import { TREE_SPECIES, makeTree } from './species';
import { WIND, windProfile } from './wind';

describe('windProfile', () => {
  it('lets only leafy parts flutter: bark and far stand-ins only bend', () => {
    for (const sp of TREE_SPECIES) {
      const m = makeTree(sp, 0);
      for (const part of [...m.near, ...m.far]) {
        const p = windProfile(part);
        expect(p.sway).toBe(WIND[part.wind].sway);
        if (part.baked || part.material === 'bark') expect(p.flutter, `${sp} ${part.material}`).toBe(0);
        else expect(p.flutter, `${sp} ${part.material}`).toBeGreaterThan(0);
      }
    }
  });

  it('swings the sprays on their stems near by, not on the far stand-ins', () => {
    const m = makeTree('plane', 0);
    expect(windProfile(m.near.find((p) => p.cards)!).card).toBe(true);
    expect(windProfile(m.far[0]).card).toBeUndefined();
    expect(windProfile(m.near.find((p) => p.material === 'bark')!).card).toBeUndefined();
  });
});
