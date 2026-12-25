import { describe, expect, it } from 'vitest';
import type { Appearance } from '../src/actors/appearance';
import { faceKey } from '../src/actors/avatar/real/head/identity';
import { loadNpcContent } from '../src/npc/registry';

/** One man under two ids, and the twins. */
const ONE_FACE = [['npc-bitus', 'npc-bitus-vinctus'], ['npc-festus', 'npc-gemellus']];
/** What a new game's player looks like (game/character.ts 'm-urbanus' in his own cloak). */
const CLOAK = '#6b5236';

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const apart = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

describe('named people', () => {
  const people = loadNpcContent().filter((d) => d.appearance?.garments) as { id: string; appearance: Appearance }[];

  it('each have a face of their own', () => {
    const faces = new Map<string, string[]>();
    for (const p of people) {
      const k = faceKey(p.appearance);
      faces.set(k, [...(faces.get(k) ?? []), p.id]);
    }
    const twice = [...faces.values()].filter((ids) => ids.length > 1).map((ids) => ids.sort());
    expect(twice.filter((ids) => !ONE_FACE.some((o) => o.join() === ids.join()))).toEqual([]);
  });

  it('who stand beside the player in the story do not wear the player’s cloak', () => {
    for (const id of ['npc-festus', 'npc-gemellus', 'npc-mus', 'npc-mardonius', 'npc-primigenius']) {
      const g = people.find((p) => p.id === id)!.appearance.garments!.find((x) => x.kind === 'paenula');
      expect(g, id).toBeDefined();
      expect(apart(g!.color!, CLOAK), id).toBeGreaterThan(24);
    }
  });
});
