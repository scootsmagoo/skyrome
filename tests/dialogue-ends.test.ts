/**
 * Every conversation of the end of Chapter 3 and of Chapter 4 comes to an end by the golden path
 * bot's rule (take what you have not taken yet, leave last), and no line in it is out of reach.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Rng } from '../src/core/Rng';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { fakeGame, record } from './rpg-fakes';

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  const logged = errors.mock.calls.map((c: unknown[]) => String(c[0]));
  vi.restoreAllMocks();
  expect(logged.filter((m: string) => m.startsWith('[dialogue]') || m.startsWith('[quests]'))).toEqual([]);
});

type Flags = Record<string, string | boolean>;
interface Scene {
  quest: string;
  stage: string;
  npc: string;
  vars?: Record<string, string | boolean>;
  flags?: Flags;
  items?: string[];
}

function open(s: Scene) {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  const status = rpg.quests.status.bind(rpg.quests);
  const state = rpg.quests.state.bind(rpg.quests);
  vi.spyOn(rpg.quests, 'status').mockImplementation((id: string) =>
    id === s.quest ? ({ stage: s.stage, running: true, done: false, failed: false, completed: false } as ReturnType<typeof status>) : status(id));
  vi.spyOn(rpg.quests, 'state').mockImplementation((id: string) =>
    id === s.quest ? ({ status: 'active', stage: s.stage, objectives: {}, vars: s.vars ?? {}, journal: [] } as unknown as ReturnType<typeof state>) : state(id));
  for (const [k, v] of Object.entries(s.flags ?? {})) rpg.dialogue.flags.set(k, v);
  for (const i of s.items ?? []) rpg.inventory.add(i);
  const nodes = record(fg.events, ['dialogue:node']);
  return { rpg, nodes };
}

/** One conversation. `seed` 0 = the bot's rule; others pick at random. Returns the nodes gone through. */
function play(w: ReturnType<typeof open>, npc: string, seed: number): string[] {
  const d = w.rpg.dialogue;
  d.rng = new Rng(`ends-${seed}`); // (a checked choice both passes and fails)
  const from = w.nodes.length;
  const taken = new Map<string, number>();
  let r = seed * 7919 + 13;
  let v = d.start(npc);
  expect(v, npc).toBeTruthy();
  for (let i = 0; v; i++) {
    if (i > 80) throw new Error(`${npc}: still talking after 80 turns, at ${v.nodeId}`);
    if (!v.choices.length) v = d.advance();
    else {
      const free = v.choices.map((c, j) => ({ c, j, n: taken.get(`${v!.nodeId}#${c.text}`) ?? 0 })).filter((o) => o.c.enabled);
      expect(free.length, `${npc}/${v.nodeId} has a choice`).toBeGreaterThan(0);
      r = (r * 48271) % 2147483647;
      const o = seed ? free[r % free.length] : free.sort((a, b) => a.n - b.n || a.j - b.j)[0];
      taken.set(`${v.nodeId}#${o.c.text}`, o.n + 1);
      v = d.choose(o.j);
    }
  }
  return w.nodes.slice(from).map((n) => (n.e as { nodeId: string }).nodeId);
}

const Q3 = 'mq-03-lemuria';
const Q4 = 'mq-04-columna';
const KEY = 'quest-clavis-cifrae';
const grave = { part: 'grave' };
const arch = { part: 'arch' };
const SCENES: Scene[] = [
  { quest: Q3, stage: 'gemellus', npc: 'npc-gemellus' },
  { quest: Q3, stage: 'gemellus', npc: 'npc-gemellus', flags: { 'pot-banged': true, 'letter-given': true }, vars: { 'clue-beans': true } },
  { quest: Q3, stage: 'warn', npc: 'npc-gemellus', items: [KEY] },
  { quest: Q3, stage: 'warn', npc: 'npc-gratus', items: [KEY, 'quest-nuntius-festi'] },
  ...['post', 'ceremony', 'climb', 'aftermath', 'aftermath-killed'].map((stage) => ({ quest: Q4, stage, npc: 'npc-gratus', flags: { 'bitus-fate': stage === 'aftermath-killed' ? 'killed' : 'spared', 'mq04-bitus-target': true } })),
  { quest: Q4, stage: 'aftermath', npc: 'npc-bitus', flags: { 'bitus-fate': 'spared' } },
  ...([{ 'bitus-fate': 'killed' }, { 'bitus-fate': 'spared', 'mq04-bitus-target': true, 'mq04-seal-seen': true }, { 'bitus-fate': 'spared', 'mq04-bitus-target': true, 'gratus-knows-target': true }] as Flags[]).map((flags) => ({ quest: Q4, stage: 'aftermath', npc: 'npc-pudens', flags })),
  { quest: Q4, stage: 'climb', npc: 'npc-crito' },
  { quest: Q4, stage: 'aftermath', npc: 'npc-crito' },
  ...['npc-marius-fuscus', 'npc-helpis', 'npc-pudens'].map((npc) => ({ quest: Q4, stage: 'funeral', npc })),
  ...['npc-marius-fuscus', 'npc-helpis'].map((npc) => ({ quest: Q4, stage: 'funeral', npc, vars: { part: 'wait' } })),
  ...([{ 'festus-room': true }, { 'gemellus-home': true }] as Flags[]).flatMap((flags) => ['npc-marius-fuscus', 'npc-helpis', 'npc-dromo'].map((npc) => ({ quest: Q4, stage: 'funeral', npc, vars: arch, flags }))),
  ...([{ 'festus-room': true, 'hawk-saw': 'east' }, { 'gemellus-home': true, 'hawk-saw': 'lamb' }, {}] as Flags[]).flatMap((flags) => ['npc-marius-fuscus', 'npc-helpis', 'npc-dromo'].map((npc) => ({ quest: Q4, stage: 'funeral', npc, vars: grave, flags }))),
  { quest: Q4, stage: 'funeral', npc: 'npc-gemellus', vars: grave, flags: { 'gemellus-home': true }, items: [KEY] },
];

describe('the talk of the end of Chapter 3 and of Chapter 4', () => {
  it('ends, whatever is picked, the first time and the second', () => {
    for (const s of SCENES)
      for (let seed = 0; seed < 12; seed++) {
        const w = open(s);
        play(w, s.npc, seed);
        play(w, s.npc, seed);
      }
  });

  it('every line of the funeral and of the two confessions can be reached', () => {
    const reached = new Map<string, Set<string>>();
    for (const s of SCENES)
      for (let seed = 0; seed < 40; seed++) {
        const w = open(s);
        const set = reached.get(s.npc) ?? reached.set(s.npc, new Set()).get(s.npc)!;
        for (const n of [...play(w, s.npc, seed), ...play(w, s.npc, seed)]) set.add(n);
      }
    const { rpg } = open(SCENES[0]);
    const missing = (npc: string, own: (id: string) => boolean) => {
      const def = rpg.dialogue.candidates(npc)[0];
      return Object.keys(def.nodes).filter((id) => own(id) && !reached.get(npc)?.has(id));
    };
    expect(missing('npc-marius-fuscus', (id) => /^(fu|st|ga|gt|gp|gu|gw|gk|fg)/.test(id))).toEqual([]);
    expect(missing('npc-helpis', (id) => id.startsWith('hg'))).toEqual([]);
    expect(missing('npc-dromo', (id) => id.startsWith('fd'))).toEqual([]);
    expect(missing('npc-gemellus', (id) => /^(g\d|gt|gw|gf|key)/.test(id))).toEqual([]);
    expect(missing('npc-gratus', (id) => /^(d12|w0|a\d|warn\d|warnEnd|pep)/.test(id))).toEqual([]);
    expect(missing('npc-pudens', (id) => /^(p0|p1|p2|pmore|pgratus|ptarget|pknew|pomen|pwarn|phawk|ppigeon|pwhich|peast|plamb|pplain|ppay|psummons|pfuneral|pfig|summonsEnd|ptonight)/.test(id))).toEqual([]);
    expect(missing('npc-crito', (id) => id !== 'cOut')).toEqual([]);
    expect(missing('npc-bitus', () => true)).toEqual([]);
  });
});
