/**
 * What a fight asks for (scripts/fight-sim.ts: scripted players on the real input layer, rules and brains).
 * One finger on the attack key gets by an ordinary mugger, hurt; not a trained man. On Tiro nobody learns anything.
 */
import { describe, expect, it } from 'vitest';
import { simulate, type BotKind } from '../scripts/fight-sim.ts';
import type { Difficulty } from '../src/rpg/data/tuning';

const N = 60;
const many = (lineup: string, bot: BotKind, difficulty: Difficulty = 'normalis') => {
  const rs = Array.from({ length: N }, (_, i) => simulate({ lineup, bot, difficulty, seed: i + 1 }));
  const avg = (f: (r: (typeof rs)[number]) => number) => rs.reduce((n, r) => n + f(r), 0) / N;
  return { won: avg((r) => +r.won), hp: avg((r) => r.hp), secs: avg((r) => r.seconds), blocked: avg((r) => r.foeBlocks) };
};

describe('a single foe on Normalis', () => {
  for (const kit of ['grassator', 'grassator-club'])
    it(`${kit}: mashing wins, and costs about half your health`, () => {
      const m = many(kit, 'masher');
      const g = many(kit, 'good');
      expect(m.won).toBeGreaterThan(0.85);
      expect(m.hp).toBeGreaterThan(0.35);
      expect(m.hp).toBeLessThan(0.7);
      expect(g.won).toBeGreaterThan(0.97);
      expect(g.hp - m.hp).toBeGreaterThan(0.2);
    });

  for (const foe of ['collegium-bruiser', 'miles-urbanus', 'thraex'])
    it(`${foe}: mashing loses about one in three or more, playing hardly ever`, () => {
      expect(many(foe, 'masher').won).toBeLessThan(0.75);
      expect(many(foe, 'good').won).toBeGreaterThan(0.9);
    });
});

describe('four muggers on Normalis', () => {
  it('playing wins nearly always, mashing now and then', () => {
    expect(many('four-muggers', 'good').won).toBeGreaterThan(0.9);
    const m = many('four-muggers', 'masher').won;
    expect(m).toBeGreaterThan(0.1);
    expect(m).toBeLessThan(0.4);
  });
});

describe('Tiro', () => {
  for (const foe of ['opening', 'mugging', 'grassator', 'collegium-bruiser', 'miles-urbanus', 'thraex'])
    it(`${foe}: anybody wins, however they play`, () => {
      expect(many(foe, 'masher', 'tiro')).toMatchObject({ won: 1 });
      const p = many(foe, 'passive', 'tiro');
      expect(p.won).toBe(1);
      expect(p.hp).toBeGreaterThan(0.5);
    });
});

describe('they learn', () => {
  const story = (lineup: string, difficulty: Difficulty, bot: BotKind = 'masher') => {
    const lines: string[] = [];
    for (let seed = 1; seed <= 12; seed++) simulate({ lineup, difficulty, bot, seed, trace: (l) => lines.push(l) });
    return lines;
  };

  it('the same cut again is caught, and a shove and a blow come after it', () => {
    const l = story('grassator-club', 'normalis');
    const shove = l.findIndex((x) => /foe-0 starts bash steady/.test(x));
    expect(shove).toBeGreaterThan(0);
    // The cut before it sprang back off his guard.
    expect(l.slice(0, shove).reverse().find((x) => /combat:hit player/.test(x))).toMatch(/blocked/);
    const after = l.slice(shove);
    const landed = after.findIndex((x) => /foe-0 > player bash .* stagger/.test(x));
    expect(landed).toBeGreaterThan(0);
    expect(after.slice(landed).find((x) => /foe-0 starts/.test(x))).toMatch(/power steady/);
  });

  it('not on Tiro', () => {
    for (const k of ['grassator', 'grassator-club', 'miles-urbanus', 'thraex']) expect(story(k, 'tiro').some((x) => /steady lands/.test(x) && /bash|light/.test(x))).toBe(false);
  });
});
