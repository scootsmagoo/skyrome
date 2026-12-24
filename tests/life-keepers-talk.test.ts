/**
 * What the keepers say (src/life/data/keepers/*.ts): the small things that run from one of them to
 * another, and the rules of the writing that a machine can check. The keepers in quests-f.ts and
 * quests-g.ts belong to the side quests and are left out of the rules.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../src/core/Game';
import { installLife } from '../src/life/install';
import type { KeeperDef, LifeData } from '../src/life/types';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { fakeGame } from './rpg-fakes';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const files = import.meta.glob<{ default: LifeData }>('../src/life/data/keepers/*.ts', { eager: true });
const MINE: KeeperDef[] = Object.entries(files)
  .filter(([f]) => !/(quests-[fg]|_shops)\.ts$/.test(f))
  .flatMap(([, m]) => m.default.keepers ?? []);

async function world() {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  rpg.quests.restore({});
  const game = fg.game as Game;
  game.time.advanceHours((10 - game.time.hour + 24) % 24);
  await installLife(game);
  const d = rpg.dialogue;
  const open = (npc: string) => {
    let v = d.start(npc);
    while (v && !v.choices.length && v.canContinue) v = d.advance();
    return v;
  };
  const offered = (npc: string) => {
    const out = open(npc)?.choices.map((c) => c.text) ?? [];
    d.end();
    return out;
  };
  const ask = (npc: string, piece: string) => {
    const v = open(npc);
    const i = v?.choices.findIndex((c) => c.text.includes(piece)) ?? -1;
    if (i < 0) throw new Error(`${npc}: no "${piece}" in ${JSON.stringify(v?.choices.map((c) => c.text))}`);
    const said = d.choose(i)?.text ?? '';
    d.end();
    return said;
  };
  return { rpg, offered, ask, flag: (n: string) => rpg.quests.flags.get(n) };
}

describe('what runs from one keeper to another', () => {
  it('the ring in the beans', async () => {
    const w = await world();
    expect(w.offered('keeper-circus-sortilega').join()).not.toContain('ring in the beans');
    w.ask('keeper-circus-popina', 'in the pot');
    expect(w.offered('keeper-circus-popina').join()).not.toContain('fortune-teller’s ring');
    expect(w.ask('keeper-circus-sortilega', 'ring in the beans')).toContain('green eye');
    expect(w.ask('keeper-circus-popina', 'fortune-teller’s ring')).toContain('liked the beans');
    expect(w.flag('bean-ring')).toBe('told');
    expect(w.offered('keeper-circus-sortilega').join()).not.toContain('ring in the beans');
  });

  it('the jar too few and the jar too many', async () => {
    const w = await world();
    expect(w.offered('keeper-portus-tabularius').join()).not.toContain('Daphnus');
    w.ask('keeper-portus-horrearius', 'Whose is it?');
    expect(w.offered('keeper-portus-horrearius').join()).not.toContain('Thallus knows');
    expect(w.ask('keeper-portus-tabularius', 'Daphnus')).toContain('Four times!');
    expect(w.ask('keeper-portus-horrearius', 'Thallus knows')).toContain('I’m cold');
  });

  it('Licinia’s bees go home', async () => {
    const w = await world();
    expect(w.offered('keeper-boarium-melaria').join()).not.toContain('bees she says');
    w.ask('npc-licinia', 'flapping');
    w.ask('keeper-boarium-melaria', 'bees she says');
    expect(w.ask('npc-licinia', 'whose bees')).toContain('I’ve sold that wreath!');
    expect(w.flag('licinia-bees')).toBe('done');
    expect(w.offered('npc-licinia').join()).not.toContain('whose bees');
  });
});

describe('the rules of the writing', () => {
  it('no keeper says Salve or Vale, acts in brackets, or talks for longer than a phone can show', async () => {
    const w = await world();
    expect(MINE.length).toBeGreaterThan(25);
    for (const k of MINE) {
      const ctx = w.rpg.dialogue.context(k.id);
      const say = (t: unknown) => (typeof t === 'function' ? String(t(ctx)) : String(t));
      const t = k.talk;
      const again = typeof t.again === 'function' ? [t.again] : (t.again ?? []);
      const lines = [t.greet, ...again, ...(t.topics ?? []).flatMap((x) => [x.ask, x.say]), ...(k.barks ?? [])].flat().map(say);
      for (const l of lines) {
        expect(l, k.id).not.toMatch(/\b(Salve|Vale|Ave|Mehercle|domine|Quirites)\b/);
        expect(l, k.id).not.toMatch(/^\(/);
        expect(l.length, `${k.id}: ${l}`).toBeLessThanOrEqual(260);
      }
    }
  });

  it('nobody offers more than nine things at once', async () => {
    const w = await world();
    for (const k of MINE) expect(w.offered(k.id).length, `${k.id}: ${w.offered(k.id).join(' | ')}`).toBeLessThanOrEqual(9);
  });
});
