/**
 * The people of the shops and the street (src/dialogue/content/{street,vendors,romans,citizens,ludus}.ts):
 * the kit's "flow" (answers keep the questions on the table), the small things that run from one of
 * them to another, and the rules of the writing that a machine can check.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { person } from '../src/content/people';
import { ringCall } from '../src/content/ringname';
import { ZENON_AURUM } from '../src/dialogue/content/aurum';
import citizens from '../src/dialogue/content/citizens';
import ludus from '../src/dialogue/content/ludus';
import romans from '../src/dialogue/content/romans';
import { EUHODUS_SACCULUS, HERMOGENES_SACCULUS } from '../src/dialogue/content/sacculus';
import street from '../src/dialogue/content/street';
import vendors from '../src/dialogue/content/vendors';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { fakeGame } from './rpg-fakes';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

/** Nodes the main quest lends to three of them (chapters 6 and 7): another file's words. */
const LENT = new Set([EUHODUS_SACCULUS, HERMOGENES_SACCULUS, ZENON_AURUM].flatMap((x) => Object.keys(x.nodes)));
const MINE = [...street, ...vendors, ...romans, ...citizens, ...ludus];

function world() {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  rpg.quests.restore({});
  rpg.inventory.addDenarii(20);
  const d = rpg.dialogue;
  /** Talk to somebody, pick these (by a piece of the text), read beats without choices, hang up. Returns every line heard. */
  const talk = (npc: string, ...picks: string[]) => {
    const heard: string[] = [];
    let v = d.start(npc);
    const read = () => {
      while (v) {
        heard.push(v.text);
        if (v.choices.length || !v.canContinue) break;
        v = d.advance();
      }
    };
    read();
    for (const p of picks) {
      const i = v?.choices.findIndex((c) => c.text.includes(p)) ?? -1;
      if (i < 0) throw new Error(`${npc}: no "${p}" in ${JSON.stringify(v?.choices.map((c) => c.text))}`);
      v = d.choose(i);
      read();
    }
    const offered = v?.choices.map((c) => c.text) ?? [];
    d.end();
    return { heard, last: heard[heard.length - 1], offered };
  };
  const flag = (n: string) => rpg.quests.flags.get(n);
  return { ...fg, rpg, talk, flag };
}

describe('person() in flow', () => {
  const def = person({
    id: 'npc-dama',
    flow: true,
    greet: 'First.',
    again: ['Later.'],
    topics: [{ ask: 'Once?', say: 'Yes, once.', once: true }, { ask: 'Always?', say: 'Always.' }],
    trade: { ask: 'Goods.', service: 'barter' },
    haggleSay: { pass: 'P', fail: 'F', done: 'D' },
    choices: [{ text: 'Extra?', goto: 'extra', once: true }],
    nodes: { extra: { text: 'Extra.', next: 'hub' } },
    bye: 'Goodbye.',
  });

  it('puts the shop first, and an answer brings the questions with it instead of the greeting', () => {
    const w = world();
    w.rpg.dialogue.register(def);
    let v = w.rpg.dialogue.start('npc-dama')!;
    expect(v.text).toBe('First.');
    expect(v.choices[0].text).toBe('Goods.');
    v = w.rpg.dialogue.choose(1)!;
    expect(v.text).toBe('Yes, once.');
    expect(v.choices.map((c) => c.text)).toContain('Always?');
    // Asked once is asked: here, on every other answer, and on the next visit.
    expect(v.choices.map((c) => c.text)).not.toContain('Once?');
    v = w.rpg.dialogue.choose(v.choices.findIndex((c) => c.text === 'Extra?'))!;
    expect(v.text).toBe('Extra.');
    expect(v.choices.map((c) => c.text)).toEqual(['Goods.', 'Always?', 'Let’s talk about the price. (Haggle)', 'Goodbye.']);
    w.rpg.dialogue.end();
    v = w.rpg.dialogue.start('npc-dama')!;
    expect(v.text).toBe('Later.');
    expect(v.choices.map((c) => c.text)).not.toContain('Once?');
  });

  it('haggles in the vendor’s own words', () => {
    const w = world();
    w.rpg.dialogue.register(def);
    expect(['P', 'F', 'D']).toContain(w.talk('npc-dama', 'Haggle').last);
  });
});

describe('what runs from one shop to another', () => {
  it('the cow: Sabinus tells you, and only then can the augur, the dealer and the poet hear of it', () => {
    const w = world();
    expect(w.talk('npc-postumius').offered.join()).not.toContain('cow');
    w.talk('npc-sabinus', 'nine jars', 'get a cow up');
    expect(w.flag('cow-known')).toBe(true);
    expect(w.talk('npc-lurco').offered.join()).toContain('Sextus');
    expect(w.talk('npc-iuvenalis', 'cow').last).toContain('I’m on the fifth');
    const p = w.talk('npc-postumius', 'cow', 'sixth', 'moo');
    expect(p.last).toContain('Write down “moo”');
    expect(w.flag('cow-told')).toBe(true);
    expect(w.talk('npc-sabinus').heard[0]).toContain('old man up there');
  });

  it('the shoe: two asses to Niger, and Latinus has his husband back and pays you half', () => {
    const w = world();
    expect(w.talk('npc-latinus').offered).not.toContain('Is this it?');
    const before = w.rpg.inventory.denarii;
    w.talk('npc-niger', 'shoe?', 'buy the shoe');
    expect(w.rpg.inventory.denarii).toBeCloseTo(before - 2 / 16, 5);
    w.talk('npc-latinus', 'Is this it?', 'It isn’t mine');
    expect(w.flag('latinus-shoe')).toBe('returned');
    expect(w.rpg.inventory.denarii).toBeCloseTo(before + 2 / 16, 5);
    expect(w.talk('npc-niger').offered.join()).not.toContain('shoe');
  });

  it('the goat and the book, by way of the schoolmaster’s father', () => {
    const w = world();
    w.talk('npc-chaerea', 'after the beach', 'after dinner');
    w.talk('npc-chaerea', 'goat’s not well');
    w.talk('npc-dorcas', 'vinegar', 'The schoolmaster');
    expect(w.flag('goat-vinegar')).toBe('given');
    expect(w.talk('npc-chaerea').offered.join()).toContain('milk');
  });

  it('the school fees: tell her and he is paid, or take the walnut and he isn’t', () => {
    for (const [pick, state] of [['since January', 'told'], ['walnut', 'kept']]) {
      const w = world();
      w.talk('npc-chaerea', 'after the beach', 'after dinner', 'another copy');
      w.talk('npc-aufidia', 'at school', 'schoolmaster’s money', pick);
      expect(w.flag('aufidia-fees')).toBe(state);
      expect(w.talk('npc-chaerea').heard[0].includes('I have been paid')).toBe(state === 'told');
    }
  });

  it('nine swords or eight', () => {
    const w = world();
    expect(w.talk('npc-successus').offered.join()).not.toContain('nine');
    w.talk('npc-euhodus', 'gladiator school');
    expect(w.talk('npc-euhodus').offered).not.toContain('Did nine swords get there?');
    w.talk('npc-successus', 'nine swords');
    w.talk('npc-euhodus', 'Did nine swords');
    expect(w.talk('npc-successus', 'sold one').last).toContain('eight the whole time');
    expect(w.flag('nine-swords')).toBe('told');
  });

  it('the thumb, the fig leaves, the senator’s toga, the ear', () => {
    const w = world();
    w.rpg.quests.flags.set('cake-thumb', 'castor');
    expect(w.talk('npc-fortunata', 'Castor’s thumb').last).toContain('small hands');
    w.talk('npc-caunea', 'He is, yes', 'What would you take');
    w.talk('npc-niger', 'an as for every leaf');
    expect(w.talk('npc-caunea', 'have a sausage').last).toContain('In a leaf?');
    w.talk('npc-cerinthus', 'big hook', 'nothing on it');
    w.talk('npc-talarius', 'sitting on', 'then what', 'give it back');
    expect(w.talk('npc-patron-vettius', 'your own toga', 'You said “no”').last).toBe('Did I? Good. I generally do.');
    w.talk('npc-pusio', 'That’s the knee');
    w.talk('npc-hilario', 'I saw him do it', 'He waved');
    expect(w.talk('npc-pusio').heard[0]).toContain('denarius');
  });

  it('Pullus’s mother sees an oven', () => {
    const w = world();
    w.talk('npc-pullus', 'your mother', 'borrow his');
    w.talk('npc-philadelphus', 'gladiator’s mother');
    expect(w.talk('npc-pullus').heard[0]).toContain('She came!');
    expect(w.talk('npc-pullus').heard[0]).not.toContain('She came!');
  });

  it('the Mouse’s cloak goes back to the man it was taken off, and leaves your bag', () => {
    const w = world();
    expect(w.talk('npc-hermippus').offered.join()).not.toContain('cloak');
    w.rpg.quests.flags.set('mus-cloak', true);
    w.rpg.inventory.add('cucullus');
    expect(w.talk('npc-hermippus', 'this cloak', 'hang on').offered.join()).toContain('cloak');
    const back = w.talk('npc-hermippus', 'this cloak', 'Give it back');
    expect(back.heard).toContain('He says it’s been worn.');
    expect(w.rpg.inventory.count('cucullus')).toBe(0);
  });

  it('Asiaticus shouts what he is told', () => {
    expect(ringCall(1, 'Pullus', undefined)).toBe('Pullus, against the guest! Begin!');
    expect(ringCall(3, 'Nereus', 'nobody')).toContain('Nobody has ever beaten Nereus');
    expect(ringCall(1, 'Pullus', 'terror')).toContain('from Bovillae');
  });
});

describe('the rules of the writing', () => {
  /** Every line and choice as it is in a fresh game (functions are rendered). */
  function lines(): { at: string; text: string; speaker?: string }[] {
    const w = world();
    const out: { at: string; text: string; speaker?: string }[] = [];
    for (const d of MINE) {
      const c = w.rpg.dialogue.context(d.npcs.find((n) => n !== '*') ?? 'crowd-1');
      const txt = (t: unknown) => (typeof t === 'function' ? String(t(c)) : String(t));
      for (const [id, n] of Object.entries(d.nodes)) {
        if (LENT.has(id)) continue;
        out.push({ at: `${d.id}/${id}`, text: txt(n.text), speaker: n.speaker });
        for (const ch of n.choices ?? []) out.push({ at: `${d.id}/${id} >`, text: txt(ch.text), speaker: 'choice' });
      }
    }
    return out;
  }

  it('nobody says Salve or Vale, acts in brackets, or talks for longer than a phone can show', () => {
    for (const l of lines()) {
      expect(l.text, l.at).not.toMatch(/\b(Salve|Vale|Ave|Mehercle|domine|Quirites)\b/);
      // The topics of the crowd (content/folk) and the journal's own words are other people's.
      if (l.at.startsWith('citizens/') || l.at.includes('/news') || l.at.includes('life:')) continue;
      if (l.speaker !== 'choice') expect(l.text, l.at).not.toMatch(/^\(/);
      expect(l.text.length, `${l.at}: ${l.text}`).toBeLessThanOrEqual(260);
    }
  });

  it('nobody offers more than nine things at once (the number keys, and a phone)', () => {
    const w = world();
    for (const npc of new Set(MINE.flatMap((d) => d.npcs).filter((n) => n !== '*'))) {
      const v = w.rpg.dialogue.start(npc);
      expect(v?.choices.length ?? 0, `${npc}: ${v?.choices.map((c) => c.text).join(' | ')}`).toBeLessThanOrEqual(9);
      w.rpg.dialogue.end();
    }
  });
});
