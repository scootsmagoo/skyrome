/**
 * Chapter 2, the burned shop as a place to be clever in (src/content/burned-shop.ts): listening from behind him,
 * the beam and the key, the fourth man. (The talk, the fight and the box are in content-quests.test.ts.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { thingPlaced } from '../src/quests/play';
import { BURNED_SHOP, shopPoint, SHOP_SEAT } from '../src/world/city/data';
import { fakeGame } from './rpg-fakes';
import { street } from './street-fakes';

const Q = 'mq-02-tabella';
const MUS = 'npc-mus';
const KEY = 'clavis-cellae-muris';

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  const logged = errors.mock.calls.map((c: unknown[]) => String(c[0]));
  vi.useRealTimers();
  vi.restoreAllMocks();
  expect(logged.filter((m: string) => /^\[(quests|dialogue|content)\]/.test(m))).toEqual([]);
});

/** The Mouse at the origin, looking south (+z), at the ninth hour. */
function world([mx, mz]: readonly [number, number] = [0, 0]) {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  rpg.quests.restore({});
  const s = street(fg);
  const things = new Map<string, { interact(g: unknown): void; enabled?: () => boolean }>();
  (s.game as { interactions?: unknown }).interactions = { items: new Set(), add: (i: { id: string }) => (things.set(i.id, i as never), () => void things.delete(i.id)) };
  s.make(MUS, mx, mz);
  s.player.position.set(mx, 0, mz - 60);
  s.game.time.advanceHours((15 - s.game.time.hour + 24) % 24);
  rpg.quests.start(Q);
  rpg.quests.setStage(Q, 'mus');
  const run = (sec: number, each?: () => void | boolean) =>
    s.run(sec, () => {
      vi.advanceTimersByTime(50);
      return each?.();
    });
  const st = () => rpg.quests.state(Q)!;
  const flag = (n: string) => rpg.quests.flags.get(n);
  const pick = (t: string) => {
    let v = rpg.dialogue.view;
    while (v && !v.choices.length && v.canContinue) v = rpg.dialogue.advance();
    const i = v?.choices.findIndex((c) => c.text.includes(t)) ?? -1;
    if (i < 0) throw new Error(`no "${t}" in ${JSON.stringify(v?.choices.map((c) => c.text))}`);
    rpg.dialogue.choose(i);
  };
  const close = () => {
    let v = rpg.dialogue.view;
    while (v && !v.choices.length && v.canContinue) v = rpg.dialogue.advance();
    if (rpg.dialogue.active) rpg.dialogue.end();
  };
  return { ...fg, ...s, rpg, run, st, flag, pick, close, things };
}

describe('The Sealed Tablet: the burned shop', () => {
  it('behind him, out of sight: the whole argument about the shopping', () => {
    const w = world();
    w.player.position.set(0, 0, -8);
    w.player.sneaking = true;
    w.run(45);
    expect(w.rpg.dialogue.active).toBe(false);
    expect(w.said).toContain('What about the husband’s foot?');
    expect(w.flag('mus-overheard')).toBe(true);
  });

  it('half of it is not enough; it starts again', () => {
    const w = world();
    w.player.position.set(0, 0, -8);
    w.player.sneaking = true;
    w.run(15);
    w.player.position.set(0, 0, -30);
    w.run(40);
    expect(w.flag('mus-overheard')).toBeUndefined();
    w.player.position.set(0, 0, -8);
    w.run(45);
    expect(w.flag('mus-overheard')).toBe(true);
  });

  it('seen, the player is the fourth man, is put on the box, and helps themselves', () => {
    const w = world();
    w.player.position.set(0, 0, 5);
    w.run(30, () => !w.rpg.dialogue.active);
    expect(w.rpg.dialogue.view?.text).toContain('Have you come back?');
    w.pick('Yes.');
    w.pick('sends her love');
    w.close();
    expect(w.rpg.inventory.count(KEY)).toBe(1);
    expect(w.flag('mus-fourth')).toBe(true);
    expect(w.flag('mus-fate')).toBe('fled');
    expect(w.st().stage).toBe('satchel');
    w.run(4);
    expect(w.bodies.get(MUS)!.position.length()).toBeGreaterThan(4);
    w.rpg.inventory.add('quest-sacculum-festi', 1, { source: 'quest' });
    w.run(4);
    expect(w.said).toContain('…Oh, no. It’s only you.');
    expect(w.st().stage).toBe('dusk');
  });

  it('“No. I want my bag.” is the old conversation', () => {
    const w = world();
    w.player.position.set(0, 0, 5);
    w.run(30, () => !w.rpg.dialogue.active);
    w.pick('I want my bag');
    w.close();
    // (the first conversation's end opens the second)
    expect(w.flag('mus-fourth')).toBeUndefined();
    expect(w.rpg.dialogue.view?.text ?? '').toContain('nine of us');
  });

  it('the beam falls, he goes to look, and his key is on the stool', () => {
    const w = world();
    w.player.position.set(0, 0, -25);
    w.run(1);
    expect(thingPlaced('mus-beam')).toBe(true);
    w.things.get('thing:mus-beam')!.interact(w.game);
    expect(w.said.at(-1)).toContain('Go and look!');
    w.run(2);
    expect(w.things.get('thing:mus-key')!.enabled!()).toBe(false); // he is still sitting there
    w.run(7);
    expect(w.said).toContain('You go. I’ve only got the one sock on.');
    expect(w.bodies.get(MUS)!.position.length()).toBeGreaterThan(4);
    expect(w.things.get('thing:mus-key')!.enabled!()).toBe(true);
    w.things.get('thing:mus-key')!.interact(w.game);
    expect(w.rpg.inventory.count(KEY)).toBe(1);
    w.run(25);
    // Back on his stool, none the wiser.
    expect(w.bodies.get(MUS)!.position.length()).toBeLessThan(1.7);
    expect(w.st().stage).toBe('mus');
    w.rpg.inventory.add('quest-sacculum-festi', 1, { source: 'quest' });
    expect(w.flag('mus-fate')).toBe('fled');
    expect(w.st().stage).toBe('dusk');
    w.run(1);
    // What is left of the shop does not vanish in front of the player.
    expect(thingPlaced('mus-beam')).toBe(true);
    w.player.position.set(0, 0, -120);
    w.run(1);
    expect(thingPlaced('mus-beam')).toBe(false);
  });

  it('on his way he has eyes for the beam: there is time to walk round him', () => {
    const w = world();
    w.player.position.set(0, 0, -25);
    w.run(1);
    w.things.get('thing:mus-beam')!.interact(w.game);
    w.player.position.set(5, 0, -7);
    w.run(7.5);
    expect(w.rpg.dialogue.active).toBe(false);
    expect(w.things.get('thing:mus-key')!.enabled!()).toBe(true);
  });

  it('caught with his key in hand is not the fourth man', () => {
    const w = world();
    w.player.position.set(0, 0, -25);
    w.run(1);
    w.things.get('thing:mus-beam')!.interact(w.game);
    w.run(9);
    w.things.get('thing:mus-key')!.interact(w.game);
    w.player.position.set(0, 0, 4);
    w.run(40, () => !w.rpg.dialogue.active);
    expect(w.rpg.dialogue.view?.dialogueId).toBe('npc-mus');
  });

  it('in the shop itself: he sits with his back to the back wall, and goes out into the yard to the beam', () => {
    const { d, u, v } = BURNED_SHOP;
    /** (along the street, in from it) */
    const at = (p: { x: number; z: number }) => {
      const [x, z] = shopPoint(0, 0);
      return [(p.x - x) * u[0] + (p.z - z) * u[1], (p.x - x) * v[0] + (p.z - z) * v[1]];
    };
    const w = world(shopPoint(0.8, 5));
    const [px, pz] = shopPoint(0, d + 1);
    w.player.position.set(px, 0, pz);
    w.player.sneaking = true;
    w.run(1);
    const mus = () => w.bodies.get(MUS)!;
    expect(at(mus().position)[1]).toBeCloseTo(SHOP_SEAT[1], 3);
    expect([Math.sin(mus().heading), Math.cos(mus().heading)].map((c, i) => c * -v[i]).reduce((a, b) => a + b)).toBeCloseTo(1, 3); // to the street
    expect(mus().brain.loop).toBe('sit');
    w.run(45);
    expect(w.flag('mus-overheard')).toBe(true); // heard from behind the wall
    const beam = at((w.things.get('thing:mus-beam') as unknown as { position(): { x: number; z: number } }).position());
    expect(beam[1]).toBeGreaterThan(d + 0.3); // outside
    w.things.get('thing:mus-beam')!.interact(w.game);
    w.run(11);
    expect(at(mus().position)[1]).toBeGreaterThan(d + 0.5);
    expect(w.things.get('thing:mus-key')!.enabled!()).toBe(true);
    w.run(25);
    expect(at(mus().position)[1]).toBeCloseTo(SHOP_SEAT[1], 1);
    expect(mus().brain.loop).toBe('sit');
  });
});
