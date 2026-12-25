/** The shops the story names are where the data says, in the city as the game plans it: open, of the right trade, with a seat inside. */
import { describe, expect, it } from 'vitest';
import type { Spot } from '../src/arch/fabric/types';
import { NAMED_SHOPS } from '../src/world/city/data';
import { fillUnits } from '../src/world/city/fill';
import { layoutBlock } from '../src/world/city/massing';
import { CONTENT_LOCATIONS } from '../src/content/places';
import { syncMusHideout } from '../src/content/install';
import * as atlas from '../src/data/atlas';
import { pavementBefore, shopStands } from '../src/content/tryphon';
import { wholeCity } from '../src/world/city/index';
import { scaleBounds } from '../src/world/city/plan';
import { signedDistPoly } from '../src/world/city/raster';
import { landmarkPads } from '../src/world/rome/buildRome';
import { buildHeightmap } from '../src/world/terrain/heightmap';
import { gameFixture } from './city.fixture';

describe('named shops', () => {
  const { hm, plan } = gameFixture();
  const H = (x: number, z: number) => hm.heightAt(x, z);
  for (const s of NAMED_SHOPS)
    it(`${s.id}: a ${s.kind}'s, open, with the keeper's seat in it and its place before the door`, () => {
      const spots: Spot[] = [];
      for (const b of plan.blocks) {
        if (b.kind !== 'built' || !b.outline.some(([x, z]) => Math.hypot(x - s.x, z - s.z) < 60)) continue;
        for (const u of fillUnits(b, layoutBlock(b, H), 'full', H)) spots.push(...u.spots.filter((p) => p.tag === s.kind));
      }
      const seat = spots.find((p) => p.kind === 'workshop')!;
      expect(seat).toBeTruthy();
      expect([seat.position.x, seat.position.y, seat.position.z, Math.atan2(Math.sin(seat.facing), Math.cos(seat.facing))].map((v) => Math.round(v * 100) / 100)).toEqual([s.sit.x, s.sit.y, s.sit.z, s.sit.heading]);
      const door = spots.find((p) => p.kind === 'shopDoor')!;
      const loc = CONTENT_LOCATIONS.find((l) => l.id === s.id)!;
      expect(Math.hypot(door.position.x - loc.position.x, door.position.z - loc.position.z)).toBeLessThan(1);
    }, 60_000);
});

describe('Tryphon’s shop on this device', () => {
  it('stands in the whole city; on a phone, whose smaller plan deals the houses out differently, nobody is seated where it does not', () => {
    const { hm, plan } = gameFixture();
    expect(shopStands(plan, (x, z) => hm.heightAt(x, z))).toBe(true);
    const c = atlas.CORE_BOUNDS;
    const pads = landmarkPads({ minX: c.minX - 150, maxX: c.maxX + 150, minZ: c.minZ - 150, maxZ: c.maxZ + 150 });
    const low = buildHeightmap({ ...atlas, bounds: atlas.CITY_BOUNDS } as never, { spacing: 2, pads });
    const phone = wholeCity(atlas, low, { bounds: scaleBounds(c, 450) }).plan;
    const s = NAMED_SHOPS[0];
    const H = (x: number, z: number) => low.heightAt(x, z);
    const seats = phone.blocks
      .filter((b) => b.kind === 'built' && b.outline.some(([x, z]) => Math.hypot(x - s.x, z - s.z) < 60))
      .flatMap((b) => [...fillUnits(b, layoutBlock(b, H), 'full', H)].flatMap((u) => u.spots))
      .filter((p) => p.kind === 'workshop' && p.tag === s.kind && Math.hypot(p.position.x - s.sit.x, p.position.z - s.sit.z) < 0.6);
    expect(shopStands(phone, H)).toBe(seats.length > 0);
    // He is out on the pavement then, by the place, not on a wall or behind it.
    const p = pavementBefore(phone);
    expect(Math.hypot(p.x - s.x, p.z - s.z)).toBeLessThan(5);
    expect(phone.blocks.filter((b) => (b.kind === 'built' || b.walled) && signedDistPoly(p.x, p.z, b.outline) < 0.6).map((b) => b.id)).toEqual([]);
  }, 60_000);
});

describe('Gemellus on his stool', () => {
  it('sits there while he hides, through the talk that ends it, and until Gratus has been told', () => {
    let stage = 'gemellus';
    const placed: string[] = [];
    const game = {
      locations: { get: () => null, add() {}, remove() {} },
      quests: { flags: new Map(), status: (id: string) => (id === 'mq-03-lemuria' ? { running: stage !== 'done', stage } : null) },
      population: { stage: (id: string, _x: number, _z: number, _h: number, loop: string) => !!placed.push(`${id} ${loop}`), unstage: (id: string) => placed.push(`${id} up`) },
      dialogue: { view: null as { npcId: string } | null },
    };
    const now = (s: string) => ((stage = s), syncMusHideout(game as never), placed.at(-1));
    expect(now('gemellus')).toBe('npc-gemellus sit');
    expect(now('warn')).toBe('npc-gemellus sit');
    game.dialogue.view = { npcId: 'npc-gemellus' };
    expect(now('done')).toBe('npc-gemellus sit');
    game.dialogue.view = null;
    expect(now('done')).toBe('npc-gemellus up');
  });
});
