/** The shops the story names are where the data says, in the city as the game plans it: open, of the right trade, with a seat inside. */
import { describe, expect, it } from 'vitest';
import type { Spot } from '../src/arch/fabric/types';
import { NAMED_SHOPS } from '../src/world/city/data';
import { fillUnits } from '../src/world/city/fill';
import { layoutBlock } from '../src/world/city/massing';
import { CONTENT_LOCATIONS } from '../src/content/places';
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
