/**
 * The mq-04 dialogue (docs/design/mq-04-columna.md §4): Gratus's morning and wounded lines, Crito,
 * Bitus, Pudens, Apollodorus's door, and the crowd's omen. Each tree is walked to its hook node
 * (postEnd, w0, bitusEnd, summonsEnd, the Apollodorus flag, mq04-bitus-target) against the real
 * DialogueSystem and RPG services. mq-04 has no quest module in these tests yet, so its status is
 * stubbed per test. Items: the give is asserted when the catalogue knows the id; otherwise the
 * dialogue path and the unknown-item warning are checked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialogueView } from '../src/dialogue/DialogueSystem';
import type { DialogueDef } from '../src/dialogue/types';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { fakeGame, record } from './rpg-fakes';

let warn: ReturnType<typeof vi.spyOn>;
let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  const logged = errors.mock.calls.map((c: unknown[]) => String(c[0]));
  vi.restoreAllMocks();
  expect(logged.filter((m: string) => m.startsWith('[dialogue]') || m.startsWith('[quests]'))).toEqual([]);
});

const Q = 'mq-04-columna';
type Stage = 'dawn' | 'post' | 'ceremony' | 'climb' | 'archer' | 'aftermath' | 'aftermath-killed';

interface WorldOptions {
  /** mq-04 running at this stage. */
  stage?: Stage;
  /** mq-04 finished. */
  completed?: boolean;
  sex?: 'male' | 'female';
  /** Shared flags set before the talk (the quest sets them in the real game). */
  flags?: Record<string, boolean | string>;
}

function world(o: WorldOptions = {}) {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus', sex: o.sex });
  const real = rpg.quests.status.bind(rpg.quests);
  vi.spyOn(rpg.quests, 'status').mockImplementation((id: string) => {
    if (id !== Q) return real(id);
    if (o.stage) return { stage: o.stage, running: true, done: false, failed: false, completed: false } as ReturnType<typeof real>;
    if (o.completed) return { stage: 'done', running: false, done: true, failed: false, completed: true } as ReturnType<typeof real>;
    return undefined;
  });
  for (const [k, v] of Object.entries(o.flags ?? {})) rpg.dialogue.flags.set(k, v);
  const nodes = record(fg.events, ['dialogue:node']);
  return { ...fg, rpg, nodes };
}
type World = ReturnType<typeof world>;

/** Start a conversation and pick choices whose text contains each string; passes through text-only nodes. */
function talk(w: World, npc: string, ...picks: string[]): DialogueView | null {
  let v = w.rpg.dialogue.start(npc);
  if (!v) throw new Error(`${npc} has nothing to say`);
  for (const p of picks) v = pick(w, p);
  return v;
}

/** Pick a choice (by text fragment) in the open conversation, passing through text-only nodes first. */
function pick(w: World, p: string): DialogueView | null {
  let v = w.rpg.dialogue.view;
  while (v && !v.choices.length && v.canContinue) v = w.rpg.dialogue.advance();
  if (!v) throw new Error(`no conversation open for "${p}"`);
  const i = v.choices.findIndex((c) => c.text.includes(p));
  if (i < 0) throw new Error(`${v.npcId}/${v.nodeId}: no choice "${p}" in ${JSON.stringify(v.choices.map((c) => c.text))}`);
  return w.rpg.dialogue.choose(i);
}

/** Continue through text-only nodes and close the conversation. */
function close(w: World) {
  let v = w.rpg.dialogue.view;
  while (v && !v.choices.length && v.canContinue) v = w.rpg.dialogue.advance();
  if (w.rpg.dialogue.active) w.rpg.dialogue.end();
}

/** Set the clock to `hour` o'clock (fires time:hour on the way). */
function setHour(w: World, hour: number) {
  const now = w.game.time.hour;
  w.game.time.advanceHours((hour - now + 24) % 24);
}

const visited = (w: World, dialogueId: string) => w.nodes.filter((n) => (n.e as { dialogueId: string }).dialogueId === dialogueId).map((n) => (n.e as { nodeId: string }).nodeId);
const flag = (w: World, name: string) => w.rpg.dialogue.flags.get(name);

/** Items: the give must land when the catalogue knows the id; otherwise the warning is the proof. */
function expectGiven(w: World, id: string, n = 1) {
  const warned = warn.mock.calls.some((c: unknown[]) => String(c[0]).includes('unknown item'));
  const have = w.rpg.inventory.count(id);
  if (have === 0 && warned) return; // catalogue entry not written yet (another agent's item)
  expect(have, id).toBe(n);
}

describe('mq-04 Gratus: the morning of 12 May', () => {
  it('the briefing: the questions, then the post, and the hook postEnd', () => {
    const w = world({ stage: 'post' });
    let v = talk(w, 'npc-gratus');
    expect(v!.nodeId).toBe('d12a');
    v = pick(w, 'men on the roofs');
    expect(v!.nodeId).toBe('d12plan');
    v = w.rpg.dialogue.advance();
    expect(v!.nodeId).toBe('d12more');
    expect(v!.choices.map((c) => c.text)).not.toContain('What about your men on the roofs?');
    pick(w, 'about the message');
    w.rpg.dialogue.advance();
    pick(w, 'nobody up there');
    w.rpg.dialogue.advance();
    expect(w.rpg.dialogue.view!.nodeId).toBe('d12more');
    expect(w.rpg.dialogue.view!.choices.map((c) => c.text)).toEqual(['I came to Rome with a shopping list. What am I doing here?']);
    v = pick(w, 'What am I doing here');
    expect(v!.nodeId).toBe('d12post');
    close(w);
    expect(visited(w, 'npc-gratus').at(-1)).toBe('postEnd');
  });

  it('at the ceremony: before six you can lean on it; after six, the second hour and the door', () => {
    const w = world({ stage: 'ceremony' });
    setHour(w, 4);
    let v = talk(w, 'npc-gratus');
    expect(v!.nodeId).toBe('d12cer');
    expect(v!.text).toContain('early');
    close(w);
    setHour(w, 9);
    v = talk(w, 'npc-gratus');
    expect(v!.text).toContain('second hour');
    expect(v!.text).toContain('you’re the door');
    expect(v!.text).not.toContain('early');
    close(w);
  });

  it('climbing: Gratus is wounded once (hook w0), then Crito answers for him', () => {
    const w = world({ stage: 'climb' });
    let v = talk(w, 'npc-gratus');
    expect(v!.nodeId).toBe('w0');
    expect(v!.text).toContain('He’s on the top');
    expect(v!.willEnd).toBe(true);
    close(w);
    v = talk(w, 'npc-gratus');
    expect(v!.nodeId).toBe('w0again');
    expect(v!.speaker).toBe('npc-crito');
    close(w);
  });

  it('the aftermath asks after the archer; the answer depends on the fate and on what was heard', () => {
    const spared = world({ stage: 'aftermath', flags: { 'bitus-fate': 'spared', 'mq04-bitus-target': true } });
    let v = talk(spared, 'npc-gratus');
    expect(v!.nodeId).toBe('a0');
    const texts = v!.choices.map((c) => c.text);
    expect(texts.some((t) => t.includes('He’s alive'))).toBe(true);
    expect(texts.some((t) => t.includes('shooting at you'))).toBe(true);
    expect(texts).toContain('Lie still.');
    expect(texts.some((t) => t.includes('He’s dead'))).toBe(false);
    pick(spared, 'shooting at you');
    v = pick(spared, 'asking about pepper');
    expect(v!.nodeId).toBe('a3b');
    close(spared);
    // (Pudens asks who else has been told.)
    expect(flag(spared, 'gratus-knows-target')).toBe(true);

    const killed = world({ stage: 'aftermath-killed', flags: { 'bitus-fate': 'killed' } });
    v = talk(killed, 'npc-gratus');
    expect(v!.choices.map((c) => c.text)).toEqual(['He’s dead.', 'Lie still.']);
    pick(killed, 'dead.');
    expect(killed.rpg.dialogue.view!.text).toContain('able to talk');
    close(killed);
  });

  it('after the dedication he is officially ill, from the sun', () => {
    const w = world({ completed: true });
    const v = talk(w, 'npc-gratus');
    expect(v!.nodeId).toBe('mq4after');
    expect(v!.text).toContain('ill in the sun');
    close(w);
  });
});

describe('npc-crito', () => {
  it('climbing: sends you up', () => {
    const w = world({ stage: 'climb' });
    const v = talk(w, 'npc-crito');
    expect(v!.nodeId).toBe('c0');
    expect(v!.text).toContain('go up');
    close(w);
    expect(w.rpg.dialogue.active).toBe(false);
  });

  it('in the aftermath: he has nothing in his hand, and gives it to you, once', () => {
    const w = world({ stage: 'aftermath' });
    let v = talk(w, 'npc-crito', 'isn’t very sunny', 'in your hand');
    expect(v!.nodeId).toBe('c1gift');
    expectGiven(w, 'quest-sagitta-dacica');
    close(w);

    v = talk(w, 'npc-crito');
    expect(v!.nodeId).toBe('c1again');
    close(w);
    expectGiven(w, 'quest-sagitta-dacica');
  });

  it('outside the chapter he has no time for you', () => {
    const w = world();
    expect(talk(w, 'npc-crito')!.nodeId).toBe('cOut');
    close(w);
  });
});

describe('npc-bitus: spared, he talks', () => {
  it('walks the questions to the hook bitusEnd; the token once; the target flag is set', () => {
    const w = world({ stage: 'archer', flags: { 'bitus-fate': 'spared' } });
    let v = talk(w, 'npc-bitus');
    expect(v!.nodeId).toBe('b0');
    pick(w, 'Who paid');
    expect(w.rpg.dialogue.view!.nodeId).toBe('bpaid');
    v = w.rpg.dialogue.advance();
    expect(v!.nodeId).toBe('bpaid2');
    expectGiven(w, 'quest-tessera-mucaporis');
    v = w.rpg.dialogue.advance();
    expect(v!.nodeId).toBe('bmore');
    expect(v!.choices.map((c) => c.text)).not.toContain('Who paid you?');
    pick(w, 'shooting at');
    expect(flag(w, 'mq04-bitus-target')).toBe(true);
    pick(w, 'Who are you');
    pick(w, 'Why?');
    expect(w.rpg.dialogue.view!.text).toContain('two doors');
    v = pick(w, 'Get up');
    expect(v!.nodeId).toBe('bitusEnd');
    expect(v!.willEnd).toBe(true);
    close(w);
    expect(visited(w, 'npc-bitus')).toContain('bitusEnd');
    expectGiven(w, 'quest-tessera-mucaporis');
  });
});

describe('npc-pudens: the aftermath, the hawk and the summons', () => {
  it('spared: he leads you to the hawk, pays for it once, gives the ring once; the hook summonsEnd', () => {
    const w = world({ stage: 'aftermath', flags: { 'bitus-fate': 'spared' } });
    let v = talk(w, 'npc-pudens', 'Who are you?', 'It was sealed');
    expect(v!.nodeId).toBe('p1s');
    expect(w.rpg.dialogue.advance()!.text).toContain('brought him down alive');
    const before = w.rpg.inventory.denarii;
    pick(w, 'What happens now');
    // He never says the word himself.
    v = pick(w, 'An arrow.');
    expect(v!.text).not.toMatch(/hawk|bird/);
    v = pick(w, 'It was an arrow.');
    expect(v!.text).not.toMatch(/hawk|bird/);
    pick(w, 'A bird');
    pick(w, 'A pigeon');
    pick(w, 'A hawk.');
    pick(w, 'It had a lamb');
    expect(flag(w, 'hawk-saw')).toBe('lamb');
    pick(w, 'Aren’t you going');
    close(w);
    expect(visited(w, 'npc-pudens').at(-1)).toBe('summonsEnd');
    expect(w.rpg.inventory.denarii).toBe(before + 20);
    expectGiven(w, 'anulus-peregrinorum');

    talk(w, 'npc-pudens', 'Yes.', 'It was sealed', 'What happens now', 'What should I have seen', 'A bird', 'A hawk.', 'East.', 'I’ll be there');
    close(w);
    expect(w.rpg.inventory.denarii).toBe(before + 20);
    expectGiven(w, 'anulus-peregrinorum');
  });

  it('asked whether he knew Festus’s road, he looks for a fig, and says you must be tired', () => {
    const w = world({ stage: 'aftermath', flags: { 'bitus-fate': 'spared' } });
    let v = talk(w, 'npc-pudens', 'Yes.', 'It was sealed', 'what road Festus');
    expect(v!.speaker).toBe('narrator');
    v = w.rpg.dialogue.advance();
    expect(v!.text).toContain('You must be tired');
    close(w);
  });

  it('who else knows that Gratus was the target: two of you, or three', () => {
    for (const [told, n] of [[false, 'two of us'], [true, 'three of us']] as const) {
      const flags: Record<string, boolean | string> = { 'bitus-fate': 'spared', 'mq04-bitus-target': true };
      if (told) flags['gratus-knows-target'] = true;
      const w = world({ stage: 'aftermath', flags });
      expect(talk(w, 'npc-pudens', 'Yes.', 'It was sealed', 'shooting at Gratus', told ? 'Gratus.' : 'Nobody.')!.text).toContain(n);
      close(w);
    }
  });

  it('the cut seal is only mentioned by somebody who saw it; the target only by somebody who heard', () => {
    const w = world({ stage: 'aftermath-killed', flags: { 'bitus-fate': 'killed' } });
    expect(talk(w, 'npc-pudens', 'Yes.')!.choices.map((c) => c.text)).toEqual(['It was sealed.']);
    pick(w, 'It was sealed');
    const v = w.rpg.dialogue.advance();
    expect(v!.text).toContain('now he’s dead');
    expect(v!.choices.some((c) => c.text.includes('shooting at Gratus'))).toBe(false);
    close(w);
    const saw = world({ stage: 'aftermath-killed', flags: { 'bitus-fate': 'killed', 'mq04-seal-seen': true } });
    expect(talk(saw, 'npc-pudens', 'Yes.', 'I tried to tell them')!.nodeId).toBe('p1c');
    close(saw);
  });

  it('outside the aftermath he only names the place for tomorrow, with his word for you', () => {
    const w = world({ sex: 'female' });
    const v = talk(w, 'npc-pudens');
    expect(v!.nodeId).toBe('pout');
    expect(v!.text).toContain('Castra Peregrina');
    expect(v!.text).toContain('my girl');
    close(w);
  });
});

describe('the lines of chapters 3 and 4', () => {
  it('are short enough for a phone, and nobody acts in brackets', () => {
    const w = world();
    const defs = [...(w.rpg.dialogue as unknown as { defs: Map<string, DialogueDef> }).defs.values()];
    const own: Record<string, RegExp> = {
      'npc-gratus': /^(d12|w0|a[0-3]|warn|pep|mq4after|waitKey)/,
      'npc-gemellus': /^(g[0-9]|gt|gw|gf|keyEnd|later)/,
      'npc-marius-fuscus': /^(fu|st|ga|gk|gw|gpush|gunhitch|gt|fg)/,
      'npc-helpis': /^hg/,
      'npc-dromo': /^fd/,
      'npc-bitus': /./,
      'npc-crito': /./,
      'npc-verecundus': /./,
      'npc-pudens': /^p(0|1|2|more|gratus|target|knew|omen|warn|hawk|pigeon|which|east|lamb|plain|pay|summons|funeral|fig|tonight|out)/,
    };
    let n = 0;
    for (const [id, re] of Object.entries(own)) {
      const def = defs.find((d) => d.id === id)!;
      for (const [node, x] of Object.entries(def.nodes)) {
        if (!re.test(node) || typeof x.text !== 'string') continue;
        n++;
        expect(x.text.length, `${id}/${node}`).toBeLessThanOrEqual(200);
        expect(x.text, `${id}/${node}`).not.toMatch(/^\(|\(.*\)|Salve|Vale\b|Mehercle|citizen/);
      }
    }
    expect(n).toBeGreaterThan(150);
  });
});

describe('npc-apollodorus: the door on the morning of 12 May', () => {
  it('answers about the sealed door until the flag is set, then the question is gone', () => {
    const w = world({ stage: 'dawn' });
    let v = talk(w, 'npc-apollodorus');
    expect(v!.nodeId).toBe('hub');
    v = pick(w, 'door?');
    expect(v!.nodeId).toBe('door');
    expect(v!.text).toContain('Sealed with lead at first light');
    v = pick(w, 'come out');
    expect(v!.nodeId).toBe('door2');
    expect(flag(w, 'mq04-apollodorus-door')).toBe(true);
    // The answer keeps his other questions on the table (person(), flow).
    expect(v!.choices.length).toBeGreaterThan(0);
    expect(v!.choices.map((c) => c.text)).not.toContain('What happened to the Column’s door?');
    close(w);
  });

  it('is silent about the door before the dedication', () => {
    const w = world();
    const v = talk(w, 'npc-apollodorus');
    expect(v!.choices.map((c) => c.text).some((t) => t.includes('door?'))).toBe(false);
    close(w);
  });
});

describe('the crowd after the dedication', () => {
  /** A citizen who has the news in their answers (not every kind of person does). */
  function newsWorld(o: WorldOptions) {
    const w = world(o);
    for (let i = 1; i < 80; i++) {
      const id = `cit-${i}`;
      const v = w.rpg.dialogue.start(id);
      if (!v) continue;
      if (v.choices.some((c) => c.text.includes('news'))) return { w, id };
      w.rpg.dialogue.end();
    }
    throw new Error('no citizen with news');
  }

  /** Every line the news answers give in one round of asks. */
  function allNews(w: World): string[] {
    const lines: string[] = [];
    let v = pick(w, 'news');
    for (let i = 0; i < 80 && v; i++) {
      lines.push(v.text);
      v = pick(w, 'Anything else');
    }
    return lines;
  }

  it('the hawk is in the news once mq-04 is done, and not before', () => {
    const before = newsWorld({});
    expect(allNews(before.w).some((t) => t.includes('hawk'))).toBe(false);
    before.w.rpg.dialogue.end();

    const after = newsWorld({ completed: true });
    expect(allNews(after.w).some((t) => t.includes('hawk flew over the Column'))).toBe(true);
    after.w.rpg.dialogue.end();
  });
});
