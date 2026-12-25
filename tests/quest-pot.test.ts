/**
 * misc-urna-aenea "The Bronze Pot", the play: the pot out in the doorway and her back turned, the dyers' boy on
 * the road, a handle each, the hat, the chain. (The talk alone is in life-quests-f.test.ts.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installLife } from '../src/life/install';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { thingPlaced } from '../src/quests/play';
import { fakeGame } from './rpg-fakes';
import { street } from './street-fakes';

const Q = 'misc-urna-aenea';
const PRIMUS = 'keeper-tuscus-aerarius';
const CRISPINA = 'keeper-subura-receptatrix';
const BOY = 'npc-crocus';

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  const logged = errors.mock.calls.map((c: unknown[]) => String(c[0]));
  vi.restoreAllMocks();
  expect(logged.filter((m: string) => /^\[(quests|dialogue|content)\]/.test(m))).toEqual([]);
});

/** Crispina at one end of a flat road, Primus 300 m to the south. */
async function world(stage: string, hour = 15) {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  rpg.quests.restore({});
  // Their talk is wanted, not their shops.
  const life = await installLife(fg.game);
  (life as unknown as { update(): void }).update = () => {};
  const s = street(fg);
  const things = new Map<string, { interact(g: unknown): void; enabled?: () => boolean; verb(): string }>();
  (s.game as { interactions?: unknown }).interactions = { items: new Set(), add: (i: { id: string }) => (things.set(i.id, i as never), () => void things.delete(i.id)) };
  const pose = vi.fn((n: { heading: number }, _l: string, h: number) => ((n.heading = h), true));
  (s.game.population as unknown as { pose: unknown }).pose = pose;
  s.make(CRISPINA, 0, 0);
  s.make(PRIMUS, 0, 300);
  s.player.position.set(0, 0, 4);
  s.game.time.advanceHours((hour - s.game.time.hour + 24) % 24);
  rpg.quests.start(Q);
  rpg.quests.setStage(Q, stage);
  const st = () => rpg.quests.state(Q)!;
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
    rpg.dialogue.end();
  };
  /** Down the road to Primus at `v` m/s, for `sec` seconds. */
  const walk = (v: number, sec: number, each?: () => void | boolean) =>
    s.run(sec, () => {
      s.player.position.z = Math.min(298, s.player.position.z + v * 0.05);
      s.player.velocity.set(0, 0, s.player.position.z < 298 ? v : 0);
      return each?.();
    });
  const boy = () => s.bodies.get(BOY);
  /** With the pot in hand, as far as the boy on the road. */
  const carrying = () => {
    rpg.inventory.add('olla-aenea', 1, { source: 'quest' });
    s.player.position.set(0, 0, 50);
  };
  return { ...fg, ...s, rpg, st, pick, close, walk, things, boy, carrying };
}

describe('The Bronze Pot: in her doorway', () => {
  it('she shows it, and it can be taken while she sees to somebody indoors', async () => {
    const w = await world('fence');
    w.rpg.dialogue.start(CRISPINA);
    w.pick('boy sold you a pot');
    w.pick('Show me');
    w.pick('Leave it');
    w.run(1);
    expect(thingPlaced('urna-out')).toBe(true);
    // Under her eyes: she says whose it is, and it stays.
    w.things.get('thing:urna-out')!.interact(w.game);
    expect(w.rpg.dialogue.view?.text).toContain('my cousin’s');
    w.pick('Which cousin');
    w.close();
    expect(w.rpg.inventory.count('olla-aenea')).toBe(0);
    w.run(8);
    w.things.get('thing:urna-out')!.interact(w.game);
    expect(w.rpg.dialogue.active).toBe(false);
    expect(w.rpg.inventory.count('olla-aenea')).toBe(1);
    expect(w.st().stage).toBe('return');
    expect(w.rpg.quests.flags.get('urna-road')).toBe('taken');
    expect(thingPlaced('urna-out')).toBe(false);
    w.run(8);
    expect(w.said).toContain('Which cousin?');
  });
});

describe('The Bronze Pot: across Rome with it', () => {
  it('the dyers’ boy sees it, comes after the player, and takes the other handle', async () => {
    const w = await world('return');
    w.carrying();
    w.walk(2, 40, () => !w.rpg.dialogue.active);
    expect(w.st().vars.boy).toBe('after');
    expect(w.rpg.dialogue.view?.npcId).toBe(BOY);
    w.pick('taking it back');
    w.pick('other handle');
    w.close();
    expect(w.st().vars.boy).toBe('with');
    w.walk(4, 30);
    expect(w.boy()!.position.distanceTo(w.player.position)).toBeLessThan(6);
    // Nobody asked him to keep quiet.
    w.player.position.set(0, 0, 298);
    w.run(2);
    w.rpg.dialogue.start(PRIMUS);
    w.pick('Put the pot down');
    w.pick('I never found out');
    expect(w.rpg.dialogue.view?.text).toContain('It was Felix!');
    w.close();
    expect(w.st().stage).toBe('done-named');
    expect(thingPlaced('urna-chained')).toBe(true);
  });

  it('asked to keep quiet, he does', async () => {
    const w = await world('return');
    w.carrying();
    w.walk(2, 40, () => !w.rpg.dialogue.active);
    w.pick('What pot');
    w.pick('other handle');
    w.close();
    w.run(1);
    w.rpg.dialogue.start(BOY);
    w.pick('about Felix');
    w.pick('by yourself');
    w.close();
    w.rpg.dialogue.start(PRIMUS);
    w.pick('Put the pot down');
    w.pick('I never found out');
    w.close();
    expect(w.st().stage).toBe('done-cover');
  });

  it('on the player’s head it is a hat, for a while', async () => {
    const w = await world('return');
    w.carrying();
    w.player.velocity.set(0, 0, 0);
    w.run(1.5);
    const head = w.things.get('urna-head')!;
    expect((head as { common?: boolean }).common).toBe(true); // it must not cover "Talk Primus"; seen in the game
    expect(head.enabled!()).toBe(true);
    head.interact(w.game);
    expect(w.st().vars.head).toBe(true);
    w.walk(1.5, 40, () => !w.rpg.dialogue.active);
    expect(w.rpg.dialogue.view?.text).toContain('funny hat');
    w.pick('from the East');
    w.close();
    expect(w.st().vars.boy).toBe('fooled');
    w.run(20);
    expect(w.said).toContain('That hat’s got handles!');
    expect(w.st().vars.boy).toBe('after');
  });

  it('missed on one street, he comes up the next, and gives it up the third time', async () => {
    const w = await world('return');
    w.carrying();
    w.player.velocity.set(0, 0, 0);
    w.run(1.5);
    w.things.get('urna-head')!.interact(w.game);
    for (const n of [1, 2, undefined]) {
      w.run(1);
      expect(w.boy()).toBeDefined();
      w.player.position.x += 100; // round another way
      w.run(0.5);
      expect(w.st().vars.boy).toBe(n ? undefined : 'gone');
      if (n) expect(w.st().vars.missed).toBe(n);
    }
  });

  it('a player who runs loses him; at night he isn’t there', async () => {
    const w = await world('return');
    w.carrying();
    w.walk(7, 12, () => w.st().vars.boy !== 'after');
    expect(w.st().vars.boy).toBe('after');
    w.player.position.z = 250;
    w.walk(7, 8);
    expect(w.st().vars.boy).toBe('gone');
    const n = await world('return', 22);
    n.carrying();
    n.walk(3, 40);
    expect(n.boy()).toBeUndefined();
    expect(n.st().vars.boy).toBeUndefined();
  });

  it('a load on the road puts the pot back in hand and the boy back beside it', async () => {
    const w = await world('return');
    w.carrying();
    w.walk(2, 40, () => !w.rpg.dialogue.active);
    w.pick('taking it back');
    w.pick('other handle');
    w.close();
    const saved = JSON.parse(JSON.stringify(w.rpg.quests.serialize()));
    w.rpg.quests.restore(saved);
    w.bodies.delete(BOY);
    w.game.events.emit('save:loaded', { slot: 'a', meta: {} as never });
    w.run(2);
    expect(w.st().vars.boy).toBe('with');
    expect(w.boy()).toBeTruthy();
    expect(w.things.has('urna-head')).toBe(true);
  });
});
