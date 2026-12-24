/** The things the quests put into the world (src/quests/play/props.ts): one draw each, and something to see. */
import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import * as P from '../src/quests/play/props';

const all: Record<string, () => THREE.Mesh> = {
  pegs: () => P.makePegs(true),
  sack: P.makeSack,
  pig: P.makePig,
  yard: () => P.makeLeadYard('pipes'),
  beans: () => P.makeBeans(9, 0.3),
  leanTo: P.makeLeanTo,
  pot: () => P.makePot(0.27, true),
  'pot for banging': () => P.makePot(0.13, false),
  'burnt beam': () => P.makeBurntBeam(false),
  beam: () => P.makeBeam(4),
  door: P.makeDoor,
  shoes: () => P.makeShoes(6),
  dough: P.makeDough,
  rubble: P.makeRubble,
  ladle: P.makeLadle,
  throne: P.makeThrone,
};

describe('quest props', () => {
  it.each(Object.keys(all))('%s: has a body, its colours and normals', (k) => {
    const g = all[k]().geometry;
    const n = g.getAttribute('position')?.count ?? 0;
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(6000);
    expect(g.getAttribute('color').count).toBe(n);
    expect(g.getAttribute('normal').count).toBe(n);
    g.computeBoundingSphere();
    expect(g.boundingSphere!.radius).toBeGreaterThan(0.02);
  });
});
