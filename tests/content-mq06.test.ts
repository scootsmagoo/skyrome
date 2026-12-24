/**
 * The mq-06 quest, "The Purse" (docs/STORY.md chapter 6), against the real QuestSystem, DialogueSystem
 * and RPG services. Stubbed: the population (stage/unstage record calls), the combat service (spawns
 * recorded), the interactions (the sacks and the chest are recorded and fired by hand), and the
 * calendar. The warehouse's places are the content fallbacks (content/places.ts). The clock moves with
 * setHour(); the dice with roll() (0 always passes a Rhetoric check, 0.999 always fails).
 */
import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpawnOptions } from '../src/content/director';
import type { DialogueView } from '../src/dialogue/DialogueSystem';
import { boardView } from '../src/game/board/board';
import { installRpg } from '../src/rpg/install';
import { FALLEN, PILE, PUT_DOWN, SACK_ITEM, currentPorterDay } from '../src/content/porterDay';
import { MemoryStorage } from '../src/save/storage';
import { fakeGame } from './rpg-fakes';

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  // Handler errors are logged, not thrown: a quest that threw is a failed test.
  const logged = errors.mock.calls.map((c: unknown[]) => String(c[0]));
  vi.useRealTimers();
  vi.restoreAllMocks();
  expect(logged.filter((m: string) => m.startsWith('[quests]') || m.startsWith('[dialogue]') || m.startsWith('[content]'))).toEqual([]);
});

const Q = 'mq-06-sacculus';
const DRACHM = 'quest-drachma-parthica';
const ARROW = 'quest-sagitta-dacica';
const LEDGER = 'quest-rationes-euhodi';
const TABLETS = 'quest-tabulae-lyci';
const PAPERS = 'quest-chartae-aviti';
const KNIVES = ['sica-aviti-1', 'sica-aviti-2'];

function world() {
  const fg = fakeGame();
  const game = fg.game as unknown as Record<string, unknown>;
  const spawned: { archetype: string; opts: SpawnOptions }[] = [];
  game.combat = {
    spawnEnemy: (archetype: string, _pos: Vector3, o: SpawnOptions) => {
      spawned.push({ archetype, opts: o });
      return { id: o.id };
    },
    get: () => undefined,
  };
  // Who exists in the world: the spawned knife-men until `gone()` is called.
  const alive = new Set<string>();
  game.actors = { get: (id: string) => (alive.has(id) ? { id, position: new Vector3(), teleport: () => {} } : undefined) };
  const placed: { id: string; interact(g: unknown): void }[] = [];
  game.interactions = {
    add: (i: { id: string; interact(g: unknown): void }) => {
      placed.push(i);
      return () => {
        const at = placed.indexOf(i);
        if (at >= 0) placed.splice(at, 1);
      };
    },
  };
  const staged: { id: string; x: number; z: number; loop: string | null }[] = [];
  const unstaged: string[] = [];
  game.population = {
    stage: (id: string, x: number, z: number, _heading: number, loop: string | null) => {
      staged.push({ id, x, z, loop });
      return true;
    },
    unstage: (id: string) => {
      unstaged.push(id);
    },
  };
  game.calendar = { stepToAnchor: () => true, date: () => ({ year: 113, month: 4, day: 20 }) };
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  const subtitles: { speaker: string; text: string }[] = [];
  fg.events.on('ui:subtitle', (e) => subtitles.push({ speaker: e.speaker ?? '', text: e.text }));
  const notices: string[] = [];
  fg.events.on('ui:notify', (e) => notices.push(e.text));
  return {
    ...fg,
    rpg,
    spawned,
    placed,
    staged,
    unstaged,
    subtitles,
    notices,
    alive,
    /** Whether the quest's examine spot `key` is on offer. */
    has: (key: string) => placed.some((i) => i.id === `content:${key}`),
    /** Use the spot. */
    use: (key: string) => placed.find((i) => i.id === `content:${key}`)!.interact(fg.game),
  };
}
type World = ReturnType<typeof world>;

/** Set the clock to `hour` o'clock forward (fires 'time:hour' on the way). */
function setHour(w: World, hour: number) {
  const d = (hour - w.game.time.hour + 24) % 24;
  if (d > 0) w.game.time.advanceHours(d);
}

/** The next Rhetoric rolls pass (true) or fail (false). */
function roll(w: World, pass: boolean) {
  w.rpg.dialogue.rng = { next: () => (pass ? 0 : 0.999) };
}

function talk(w: World, npc: string, ...picks: string[]): DialogueView | null {
  let v = w.rpg.dialogue.start(npc);
  if (!v) throw new Error(`${npc} has nothing to say`);
  for (const p of picks) {
    while (v && !v.choices.length && v.canContinue) v = w.rpg.dialogue.advance();
    if (!v) throw new Error(`${npc}: conversation ended before "${p}"`);
    const i = v.choices.findIndex((c) => c.text.includes(p));
    if (i < 0) throw new Error(`${npc}/${v.nodeId}: no choice "${p}" in ${JSON.stringify(v.choices.map((c) => c.text))}`);
    v = w.rpg.dialogue.choose(i);
  }
  return v;
}

/** Continue the open conversation: past plain text, then the choice containing `pick`. */
function talk_on(w: World, pick: string): DialogueView | null {
  let v = w.rpg.dialogue.view;
  while (v && !v.choices.length && v.canContinue) v = w.rpg.dialogue.advance();
  const i = v?.choices.findIndex((c) => c.text.includes(pick)) ?? -1;
  if (!v || i < 0) throw new Error(`no choice "${pick}" in ${JSON.stringify(v?.choices.map((c) => c.text))}`);
  return w.rpg.dialogue.choose(i);
}

/** Finish the current conversation (continue through text, then close). */
function close(w: World) {
  let v = w.rpg.dialogue.view;
  while (v && !v.choices.length && v.canContinue) v = w.rpg.dialogue.advance();
  if (w.rpg.dialogue.active) w.rpg.dialogue.end();
}

/** Talk, pick, and close the conversation. */
function say(w: World, npc: string, ...picks: string[]) {
  talk(w, npc, ...picks);
  close(w);
}

/** The first line a conversation opens on. */
function opening(w: World, npc: string): string {
  const v = w.rpg.dialogue.start(npc);
  const t = v?.text ?? '';
  close(w);
  return t;
}

/** What every talk with Avitus begins with. */
const FACE = ['I’ve come from Pudens', 'two hundred knives'];

const status = (w: World) => w.rpg.quests.status(Q);
const stageOf = (w: World) => status(w)?.stage;
const objective = (w: World, id: string) => w.rpg.quests.objectives(Q).find((o) => o.id === id);
const give = (w: World, id: string) => w.rpg.inventory.add(id, 1, { source: 'loot' });
const flag = (w: World, name: string) => w.rpg.quests.flags.get(name);
const has = (w: World, id: string) => w.rpg.inventory.count(id) > 0;
const board = (w: World) => boardView({ hasItem: (id) => has(w, id), flag: (n) => w.rpg.quests.flags.get(n) })!;
const purse = (w: World) => board(w).cells.find((c) => c.id === 'purse')!;
const member = (w: World, id: string) => purse(w).members.find((m) => m.id === id)!;

/** Act II has begun: mq-05 done (the board open), the player with Chapter 4's keepsakes and 400 denarii. */
function actTwo(opts: { drachm?: boolean; hour?: number } = {}) {
  const w = world();
  setHour(w, opts.hour ?? 10);
  give(w, ARROW);
  if (opts.drachm !== false) give(w, DRACHM);
  w.rpg.inventory.addDenarii(400);
  w.rpg.quests.setStage('mq-04-columna', 'done');
  w.rpg.quests.flags.set('mq05-sicarius-dead', true);
  give(w, 'quest-tabula-sicarii');
  w.rpg.quests.setStage('mq-05-tabula', 'board');
  w.rpg.quests.setStage('mq-05-tabula', 'done');
  expect(w.rpg.quests.status('mq-05-tabula')).toMatchObject({ running: false, completed: true });
  expect(status(w)?.running).toBeFalsy();
  return w;
}

/** The Purse started through Pudens (stage `lead`). */
function leadWorld(opts: { drachm?: boolean; hour?: number } = {}) {
  const w = actTwo(opts);
  say(w, 'npc-pudens', 'The money.', 'What do I say');
  expect(stageOf(w)).toBe('lead');
  return w;
}

/** The Purse started through Primigenius (stage `names`). */
function namesWorld(opts: { drachm?: boolean; hour?: number } = {}) {
  const w = actTwo(opts);
  say(w, 'npc-horrearius', 'I’m not a porter', 'Who has the bays', 'I’ll come back');
  expect(stageOf(w)).toBe('names');
  return w;
}

// The three ways of proving a man (each leaves the quest in `names` until all three are done).
function euhodusByArrow(w: World) {
  roll(w, true);
  say(w, 'npc-euhodus', 'Show him the Dacian arrow', 'In a centurion', 'Who did you sell it to?');
}
function hermogenesByDrachm(w: World) {
  say(w, 'npc-hermogenes', 'What would you give me', 'What others?', 'No.');
}
/** The bays through the porter, at night, for a bribe; then the sacks are cut open. */
function baysByPorter(w: World) {
  setHour(w, 23);
  say(w, 'npc-ianitor-horreorum', 'This is for looking up');
  expect(w.has('mq06-sacks')).toBe(true);
  w.use('mq06-sacks');
}

/** All three proven: Avitus waits in his counting-room. */
function avitusWorld() {
  const w = namesWorld();
  euhodusByArrow(w);
  hermogenesByDrachm(w);
  baysByPorter(w);
  expect(stageOf(w)).toBe('avitus');
  return w;
}

/** The knife-men called and put down. */
function knivesDownWorld() {
  const w = avitusWorld();
  roll(w, true);
  say(w, 'npc-avitus', ...FACE, 'No.');
  for (const id of KNIVES) {
    w.alive.add(id);
    w.events.emit('actor:killed', { victimId: id, killerId: 'player' });
  }
  return w;
}

describe('mq-06-sacculus: The Purse', () => {
  describe('starting', () => {
    it('Pudens offers the four groups once mq-05 is done; the Purse starts the quest at `lead`, and the drachm is kept', () => {
      const w = actTwo();
      const v = w.rpg.dialogue.start('npc-pudens')!;
      expect(v.nodeId).toBe('sHub');
      expect(v.choices.map((c) => c.text)).toEqual(expect.arrayContaining(['The money. Who’s paying for it.', 'The pepper. Where it comes from.', 'The Dacians.', 'The one you’ve had dinner with.', 'Not today.']));
      close(w);
      expect(status(w)?.running).toBeFalsy();
      // sLead, then sDrachm: the player still has the coin.
      const v2 = talk(w, 'npc-pudens', 'The money.')!;
      expect(v2.nodeId).toBe('sLead');
      expect(v2.text).toContain('Agrippa’s warehouse');
      expect(status(w)).toMatchObject({ running: true, stage: 'lead' });
      talk_on(w, 'What am I looking for');
      const v3 = w.rpg.dialogue.advance()!;
      expect(v3.nodeId).toBe('sDrachm');
      expect(v3.text).toContain('You’ve still got that Parthian coin');
      close(w);
      expect(w.rpg.inventory.count(DRACHM)).toBe(1);
      expect(objective(w, 'name')).toMatchObject({ done: false });
    });

    it('gives the drachm back when Gratus kept it, and finishes the optional objective', () => {
      const w = actTwo({ drachm: false });
      expect(has(w, DRACHM)).toBe(false);
      talk(w, 'npc-pudens', 'The money.', 'What do I say');
      expect(objective(w, 'drachm')).toMatchObject({ optional: true, done: false });
      const v = w.rpg.dialogue.advance()!;
      expect(v.text).toContain('in with your sock');
      close(w);
      expect(has(w, DRACHM)).toBe(true);
      expect(objective(w, 'drachm')!.done).toBe(true);
      // Not handed out twice.
      expect(w.rpg.inventory.count(DRACHM)).toBe(1);
      expect(w.rpg.dialogue.start('npc-pudens')!.nodeId).toBe('sBusy');
      close(w);
      expect(w.rpg.inventory.count(DRACHM)).toBe(1);
    });

    it('the two groups not built yet get a deferral and return to the hub (the Eastern Gold is Chapter 7: content-mq07)', () => {
      const w = actTwo();
      let v = talk(w, 'npc-pudens')!;
      v = w.rpg.dialogue.choose(v.choices.findIndex((c) => c.text.includes('The Dacians')))!;
      expect(v.nodeId).toBe('sFalx');
      v = w.rpg.dialogue.advance()!;
      expect(v.nodeId).toBe('sHub');
      v = w.rpg.dialogue.choose(v.choices.findIndex((c) => c.text.includes('had dinner with')))!;
      expect(v.text).toContain('Kalends');
      close(w);
      expect(status(w)?.running).toBeFalsy();
    });

    it('starting at the keeper first: hNames starts the quest at `names`, and Pudens then gives the drachm back', () => {
      const w = actTwo({ drachm: false });
      expect(opening(w, 'npc-horrearius')).toContain('You’re late');
      talk(w, 'npc-horrearius', 'I’m not a porter', 'Who has the bays');
      expect(w.rpg.dialogue.view!.nodeId).toBe('hName');
      expect(status(w)?.running).toBeFalsy();
      while (w.rpg.dialogue.view!.nodeId !== 'hNames_2') w.rpg.dialogue.advance();
      close(w);
      expect(stageOf(w)).toBe('names');
      expect(objective(w, 'name')!.done).toBe(true);
      expect(objective(w, 'drachm')).toMatchObject({ optional: true, done: false });
      expect(opening(w, 'npc-horrearius')).not.toContain('You’re late');
      // Pudens: sDrachmBack.
      const v = w.rpg.dialogue.start('npc-pudens')!;
      expect(v.nodeId).toBe('sDrachmBack');
      close(w);
      expect(has(w, DRACHM)).toBe(true);
      expect(objective(w, 'drachm')!.done).toBe(true);
      expect(w.rpg.dialogue.start('npc-pudens')!.nodeId).toBe('sBusy');
      close(w);
    });
  });

  describe('Euhodus', () => {
    it('the arrow and a Rhetoric pass: he gives up the buyer, and the board says how', () => {
      const w = leadWorld();
      roll(w, true);
      const v = talk(w, 'npc-euhodus', 'Show him the Dacian arrow')!;
      expect(v.nodeId).toBe('eArrow');
      talk_on(w, 'In a centurion');
      talk_on(w, 'Who did you sell it to?');
      expect(w.rpg.dialogue.view!.nodeId).toBe('eConfess');
      close(w);
      expect(flag(w, 'board:euhodus')).toBe(true);
      expect(flag(w, 'board-how:euhodus')).toContain('sell me the same');
      expect(objective(w, 'euhodus')!.done).toBe(true); // (counted ahead of the stage that lists it)
      expect(w.notices).toContain('Unmasked on the board: Tiberius Claudius Euhodus.');
      expect(member(w, 'euhodus')).toMatchObject({ unmasked: true, how: expect.stringContaining('Pinarius') });
      // Proven in `lead`: the stage counts him when the keeper sends the player on.
      expect(stageOf(w)).toBe('lead');
      say(w, 'npc-horrearius', 'I’m not a porter', 'Who has the bays', 'I’ll come back');
      expect(stageOf(w)).toBe('names');
      expect(objective(w, 'euhodus')!.done).toBe(true);
      // The arrow offer is gone once he is unmasked.
      expect(w.rpg.dialogue.start('npc-euhodus')!.choices.map((c) => c.text)).not.toContain('(Show him the Dacian arrow.)');
      close(w);
    });

    it('a failed check falls back (he denies it, the offer is not repeated); his shop boy then takes a bribe for the ledger page', () => {
      const w = namesWorld();
      roll(w, false);
      talk(w, 'npc-euhodus', 'Show him the Dacian arrow', 'In a centurion', 'Who did you sell it to?');
      expect(w.rpg.dialogue.view!.nodeId).toBe('eDeny');
      close(w);
      expect(flag(w, 'board:euhodus')).toBeFalsy();
      expect(objective(w, 'euhodus')!.done).toBe(false);
      expect(w.rpg.dialogue.start('npc-euhodus')!.choices.map((c) => c.text)).not.toContain('(Show him the Dacian arrow.)');
      close(w);
      // Felix: the bribe.
      const before = w.rpg.inventory.denarii;
      say(w, 'npc-puer-euhodi', 'Is Pinarius in his order-book', 'Would this help?');
      expect(w.rpg.inventory.denarii).toBeLessThan(before);
      expect(has(w, LEDGER)).toBe(true);
      expect(flag(w, 'board:euhodus')).toBe(true);
      expect(flag(w, 'board-how:euhodus')).toContain('order-book');
      expect(objective(w, 'euhodus')!.done).toBe(true);
      expect(board(w).cells.find((c) => c.id === 'purse')!.clues.map((c) => c.id)).toContain('rationes-euhodi');
      expect(opening(w, 'npc-puer-euhodi')).toContain('Mind the end of that');
    });

    it('Felix also gives the page for a Rhetoric pass, and a failed pass gives nothing', () => {
      const w = namesWorld({ drachm: false });
      roll(w, false);
      say(w, 'npc-puer-euhodi', 'Is Pinarius in his order-book', 'Tell him that it was me');
      expect(has(w, LEDGER)).toBe(false);
      expect(flag(w, 'board:euhodus')).toBeFalsy();
      expect(opening(w, 'npc-puer-euhodi')).toContain('hitting something');
      // The failure locks that approach for a day; the bribe is still open.
      w.game.time.advanceHours(30);
      roll(w, true);
      say(w, 'npc-puer-euhodi', 'Is Pinarius in his order-book', 'Tell him that it was me');
      expect(has(w, LEDGER)).toBe(true);
      expect(flag(w, 'board-how:euhodus')).toContain('order-book');
    });
  });

  describe('Hermogenes', () => {
    it('the drachm: his ready price unmasks him', () => {
      const w = namesWorld();
      const v = talk(w, 'npc-hermogenes', 'What would you give me')!;
      expect(v.nodeId).toBe('hgDrachm');
      talk_on(w, 'What others?');
      close(w);
      expect(flag(w, 'board:hermogenes')).toBe(true);
      expect(flag(w, 'board-how:hermogenes')).toContain('Parthian coin');
      expect(objective(w, 'hermogenes')!.done).toBe(true);
      expect(member(w, 'hermogenes')).toMatchObject({ unmasked: true, how: expect.stringContaining('Parthian') });
      // He hands the coin back: the player still has it.
      expect(has(w, DRACHM)).toBe(true);
      expect(w.rpg.dialogue.start('npc-hermogenes')!.choices.map((c) => c.text)).not.toContain('What would you give me for this? (The Parthian drachm.)');
      close(w);
    });

    it('without the drachm, Lycus the clerk: a bribe gives his tablets', () => {
      const w = namesWorld({ drachm: false });
      expect(w.rpg.dialogue.start('npc-hermogenes')!.choices.map((c) => c.text)).not.toContain('What would you give me for this? (The Parthian drachm.)');
      close(w);
      const before = w.rpg.inventory.denarii;
      say(w, 'npc-lycus', 'What does Pinarius change', 'You could drop a tablet');
      expect(w.rpg.inventory.denarii).toBeLessThan(before);
      expect(has(w, TABLETS)).toBe(true);
      expect(flag(w, 'board:hermogenes')).toBe(true);
      expect(flag(w, 'board-how:hermogenes')).toContain('clerk');
      expect(objective(w, 'hermogenes')!.done).toBe(true);
      expect(opening(w, 'npc-lycus')).toContain('Four hundred and six');
    });

    it('Lycus on a Rhetoric pass gives the tablets too; on a fail he sends the player away', () => {
      const w = namesWorld();
      roll(w, false);
      say(w, 'npc-lycus', 'What does Pinarius change', 'who does the column say');
      expect(has(w, TABLETS)).toBe(false);
      expect(flag(w, 'board:hermogenes')).toBeFalsy();
      w.game.time.advanceHours(30);
      roll(w, true);
      say(w, 'npc-lycus', 'What does Pinarius change', 'who does the column say');
      expect(has(w, TABLETS)).toBe(true);
      expect(flag(w, 'board-how:hermogenes')).toContain('clerk');
    });
  });

  describe('the bays', () => {
    it('the keeper opens a bay only by day and only once one man is proven', () => {
      const w = namesWorld();
      const at = () => {
        const n = w.rpg.dialogue.start('npc-horrearius')!.nodeId;
        close(w);
        return n;
      };
      // Nobody proven: he only wants his sacks carried.
      expect(at()).toBe('hAgain');
      hermogenesByDrachm(w);
      // Proof in hand, but at night he is not the one to ask.
      setHour(w, 21);
      expect(at()).toBe('hIdle');
      setHour(w, 10);
      expect(at()).toBe('hProof');
      expect(w.has('mq06-sacks')).toBe(false);
      say(w, 'npc-horrearius', 'Nothing.');
      expect(w.has('mq06-sacks')).toBe(false);
      say(w, 'npc-horrearius', 'Show him what you have');
      expect(flag(w, 'mq06-bay-open')).toBe(true);
      expect(w.has('mq06-sacks')).toBe(true);
      expect(flag(w, 'mq06-knives-found')).toBeFalsy();
      // Opened: he does not offer it again.
      expect(at()).toBe('hIdle');
    });

    it('the night porter takes a bribe only at night', () => {
      const w = namesWorld();
      setHour(w, 10);
      expect(opening(w, 'npc-ianitor-horreorum')).toContain('till dark');
      setHour(w, 23);
      const v = w.rpg.dialogue.start('npc-ianitor-horreorum')!;
      expect(v.nodeId).toBe('n0');
      close(w);
      const before = w.rpg.inventory.denarii;
      say(w, 'npc-ianitor-horreorum', 'This is for looking up');
      expect(w.rpg.inventory.denarii).toBeLessThan(before);
      expect(flag(w, 'mq06-bay-open')).toBe(true);
      expect(w.rpg.dialogue.start('npc-ianitor-horreorum')!.nodeId).toBe('nIdle');
      close(w);
    });

    it('cutting the sacks open proves Avitus: any order, bays first through the porter, then the other two', () => {
      const w = namesWorld();
      baysByPorter(w);
      expect(flag(w, 'mq06-knives-found')).toBe(true);
      expect(flag(w, 'board:pinarius-avitus')).toBe(true);
      expect(flag(w, 'board-how:pinarius-avitus')).toContain('wheat');
      expect(objective(w, 'bays')!.done).toBe(true);
      expect(w.has('mq06-sacks')).toBe(false);
      expect(board(w).cells.find((c) => c.id === 'purse')!.clues.map((c) => c.id)).toContain('knives-in-wheat');
      expect(w.subtitles.some((s) => s.text.includes('knives, tied in tens'))).toBe(true);
      expect(stageOf(w)).toBe('names');
      setHour(w, 10);
      say(w, 'npc-puer-euhodi', 'Is Pinarius in his order-book', 'Would this help?');
      expect(stageOf(w)).toBe('names');
      say(w, 'npc-lycus', 'What does Pinarius change', 'You could drop a tablet');
      expect(stageOf(w)).toBe('avitus');
      expect(purse(w).members.every((m) => m.unmasked && m.how)).toBe(true);
      expect(purse(w).broken).toBe(true);
    });

    it('the sacks work in the keeper’s order too, and the spot is not offered before a bay is open', () => {
      const w = namesWorld();
      expect(w.has('mq06-sacks')).toBe(false);
      euhodusByArrow(w);
      say(w, 'npc-horrearius', 'Show him what you have');
      w.use('mq06-sacks');
      expect(flag(w, 'board:pinarius-avitus')).toBe(true);
      hermogenesByDrachm(w);
      expect(stageOf(w)).toBe('avitus');
    });
  });

  describe('Avitus', () => {
    it('all three proven: stage `avitus`, Avitus staged in his counting-room, and the warning said', () => {
      const w = avitusWorld();
      expect(w.staged.filter((s) => s.id === 'npc-avitus')).toHaveLength(1);
      expect(objective(w, 'face')).toMatchObject({ done: false });
      expect(w.subtitles.filter((s) => s.speaker === 'Night porter' && s.text.includes('two with him'))).toHaveLength(1);
      expect(w.subtitles.some((s) => s.text.includes('a man from the Caelian'))).toBe(false);
    });

    it('the keeper does the warning when he opened the bay, and the Mardonius line follows when the leak flag is set', () => {
      const w = namesWorld();
      w.rpg.quests.flags.set('mq05-told-mardonius', true);
      euhodusByArrow(w);
      setHour(w, 10);
      say(w, 'npc-horrearius', 'Show him what you have');
      w.use('mq06-sacks');
      hermogenesByDrachm(w);
      expect(stageOf(w)).toBe('avitus');
      expect(w.subtitles.filter((s) => s.speaker === 'Primigenius' && s.text.includes('two with him'))).toHaveLength(1);
      expect(w.subtitles.some((s) => s.text.includes('a man from the Caelian'))).toBe(false);
      w.step(440, 1 / 60);
      expect(w.subtitles.filter((s) => s.speaker === 'Primigenius' && s.text.includes('a man from the Caelian'))).toHaveLength(1);
    });

    it('take the money: he counts out 296 of the 300, he runs, no knives, on to the report', () => {
      const w = avitusWorld();
      const before = w.rpg.inventory.denarii;
      talk(w, 'npc-avitus');
      expect(w.rpg.dialogue.view!.nodeId).toBe('a0');
      for (const p of [...FACE, 'Three hundred.']) talk_on(w, p);
      close(w);
      expect(w.rpg.inventory.denarii - before).toBe(296);
      expect(flag(w, 'mq06-took')).toBe(true);
      expect(flag(w, 'mq06-avitus-fate')).toBe('ran');
      expect(objective(w, 'face')!.done).toBe(true);
      expect(w.spawned).toHaveLength(0);
      expect(w.unstaged).toContain('npc-avitus');
      expect(stageOf(w)).toBe('report');
      expect(opening(w, 'npc-avitus')).toContain('left a lamp burning');
      expect(board(w).cells.find((c) => c.id === 'purse')!.clues.find((c) => c.id === 'avitus-fate')!.text).toContain('down the river');
      expect(w.has('mq06-chest')).toBe(true);
    });

    it('refuse: two knife-men are spawned; with both down Avitus asks what now', () => {
      const w = avitusWorld();
      roll(w, true);
      say(w, 'npc-avitus', ...FACE, 'No.');
      expect(w.spawned.map((s) => s.opts.id)).toEqual(KNIVES);
      expect(w.spawned.every((s) => s.archetype === 'grassator' && s.opts.quest === Q)).toBe(true);
      // One begins, the other lets him.
      expect(w.spawned.map((s) => s.opts.opener)).toEqual([undefined, 'delayed-power']);
      expect(stageOf(w)).toBe('avitus');
      // While they fight, he waits; and he is not asked twice for the fight.
      expect(opening(w, 'npc-avitus')).toContain('I’ve paid');
      w.events.emit('actor:killed', { victimId: KNIVES[0], killerId: 'player' });
      expect(flag(w, 'mq06-knives-dead')).toBeFalsy();
      expect(opening(w, 'npc-avitus')).toContain('I’ve paid');
      w.events.emit('actor:killed', { victimId: KNIVES[1], killerId: 'player' });
      expect(flag(w, 'mq06-knives-dead')).toBe(true);
      const v = w.rpg.dialogue.start('npc-avitus')!;
      expect(v.nodeId).toBe('aDecide');
      expect(v.choices).toHaveLength(3);
      close(w);
      expect(w.spawned).toHaveLength(2);
    });

    it('“You’re coming to see Pudens” is the same fight; the knives are not spawned twice', () => {
      const w = avitusWorld();
      say(w, 'npc-avitus', ...FACE, 'You’re coming to see Pudens');
      expect(w.spawned).toHaveLength(2);
      say(w, 'npc-avitus');
      expect(w.spawned).toHaveLength(2);
    });

    it('after the fight: arrest him', () => {
      const w = knivesDownWorld();
      say(w, 'npc-avitus', 'You’re under arrest', 'Treason.', 'It’s treason', 'Treason, and you’ll walk');
      expect(flag(w, 'mq06-avitus-fate')).toBe('arrested');
      expect(stageOf(w)).toBe('report');
      expect(w.unstaged).toContain('npc-avitus');
      expect(board(w).cells.find((c) => c.id === 'purse')!.clues.find((c) => c.id === 'avitus-fate')!.text).toContain('what they charge');
    });

    it('after the fight: let him run', () => {
      const w = knivesDownWorld();
      say(w, 'npc-avitus', 'Get out of Rome');
      expect(flag(w, 'mq06-avitus-fate')).toBe('ran');
      expect(stageOf(w)).toBe('report');
      expect(board(w).cells.find((c) => c.id === 'purse')!.clues.find((c) => c.id === 'avitus-fate')!.text).toContain('down the river');
    });

    it('after the fight: kill him', () => {
      const w = knivesDownWorld();
      const attacks: unknown[] = [];
      w.events.on('dialogue:attack', (e) => attacks.push(e));
      say(w, 'npc-avitus', 'Kill him');
      expect(attacks).toEqual([{ npcId: 'npc-avitus' }]);
      expect(stageOf(w)).toBe('avitus');
      w.events.emit('actor:killed', { victimId: 'npc-avitus', killerId: 'player' });
      expect(flag(w, 'mq06-avitus-fate')).toBe('killed');
      expect(stageOf(w)).toBe('report');
      expect(w.unstaged).not.toContain('npc-avitus');
      expect(board(w).cells.find((c) => c.id === 'purse')!.clues.find((c) => c.id === 'avitus-fate')!.text).toContain('Dead');
    });

    it('killing him in the middle of the fight, or at once, also ends it (no second decision)', () => {
      const w = avitusWorld();
      w.events.emit('actor:killed', { victimId: 'npc-avitus', killerId: 'player' });
      expect(flag(w, 'mq06-avitus-fate')).toBe('killed');
      expect(stageOf(w)).toBe('report');
      w.events.emit('actor:killed', { victimId: 'npc-avitus', killerId: 'player' });
      expect(flag(w, 'mq06-avitus-fate')).toBe('killed');
    });
  });

  describe('his papers, the report, the end', () => {
    /** Pudens's report, line by line (each node's text), to the end of the talk. */
    function report(w: World, picks: string[] = []): string[] {
      const lines: string[] = [];
      let v = w.rpg.dialogue.start('npc-pudens');
      while (v) {
        lines.push(`${v.nodeId}: ${v.text}`);
        // At a choice: the first of `picks` that is on offer, else the first one that can be taken.
        const i = v.choices.findIndex((c) => picks.some((p) => c.text.includes(p)));
        v = v.choices.length ? w.rpg.dialogue.choose(i >= 0 ? i : v.choices.findIndex((c) => c.enabled !== false)) : w.rpg.dialogue.advance();
      }
      return lines;
    }
    /** At the report with Avitus having run (the money taken). */
    function reportWorld() {
      const w = avitusWorld();
      say(w, 'npc-avitus', ...FACE, 'Three hundred.');
      expect(stageOf(w)).toBe('report');
      return w;
    }

    it('with the Eastern Gold broken first, the hub, the report and the banner count two groups', () => {
      const w = reportWorld();
      for (const id of ['mercator-piperis', 'asclepiodotus', 'mardonius']) w.rpg.quests.flags.set(`board:${id}`, true);
      const banners: { subtitle?: string }[] = [];
      w.events.on('ui:banner', (e) => banners.push(e));
      expect(report(w).find((l) => l.startsWith('sOver'))).toContain('That makes two');
      expect(banners.map((b) => b.subtitle)).toEqual(['That’s two of the four']);
      let v = w.rpg.dialogue.start('npc-pudens')!;
      expect(v.text).toContain('That’s two of them');
      // The money is dealt with: he no longer says to start there.
      v = w.rpg.dialogue.choose(v.choices.findIndex((c) => c.text.includes('The Dacians')))!;
      expect(v.nodeId).toBe('sFalx');
      close(w);
    });

    it('the chest gives his papers once, ticks the optional objective, and the Toga clue appears', () => {
      const w = reportWorld();
      expect(w.has('mq06-chest')).toBe(true);
      expect(objective(w, 'report')).toMatchObject({ done: false });
      expect(objective(w, 'papers')).toMatchObject({ optional: true, done: false });
      expect(board(w).cells.find((c) => c.id === 'toga')!.clues.map((c) => c.id)).not.toContain('scribe');
      w.use('mq06-chest');
      expect(w.rpg.inventory.count(PAPERS)).toBe(1);
      expect(objective(w, 'papers')!.done).toBe(true);
      expect(w.has('mq06-chest')).toBe(false);
      expect(board(w).cells.find((c) => c.id === 'toga')!.clues.map((c) => c.id)).toContain('scribe');
    });

    it('Pudens’s sR3 differs with and without the papers', () => {
      const without = reportWorld();
      const a = report(without).find((l) => l.startsWith('sR3'))!;
      expect(a).toContain('you didn’t look in his chest');
      const withPapers = reportWorld();
      withPapers.use('mq06-chest');
      const told = report(withPapers);
      expect(told.find((l) => l.startsWith('sR3'))).toContain('hold that end');
      expect(told.find((l) => l.startsWith('sR4'))).toContain('Chrysogonus');
    });

    it('the report completes the quest: rewards, the banner, the board with three “how” lines', () => {
      const w = reportWorld();
      const banners: unknown[] = [];
      w.events.on('ui:banner', (e) => banners.push(e));
      const den = w.rpg.inventory.denarii;
      const merc = w.rpg.sheet.baseSkillLevel('mercatura');
      const rhet = w.rpg.sheet.baseSkillLevel('rhetoric');
      const lines = report(w);
      expect(lines.map((l) => l.split(':')[0])).toEqual(['sR0', 'sR1', 'sR2', 'sRtook', 'sR3', 'sBill', 'sOver', 'sDone']);
      expect(lines.find((l) => l.startsWith('sR2'))).toContain('on the river');
      expect(status(w)).toMatchObject({ running: false, completed: true, stage: 'done' });
      expect(objective(w, 'report')?.done ?? true).toBe(true);
      expect(w.rpg.inventory.denarii - den).toBe(150);
      expect(w.rpg.sheet.baseSkillLevel('mercatura')).toBeGreaterThan(merc);
      expect(w.rpg.sheet.baseSkillLevel('rhetoric')).toBeGreaterThan(rhet);
      expect(banners).toEqual([expect.objectContaining({ label: 'Act II', title: 'The Purse' })]);
      expect(w.has('mq06-sacks')).toBe(false);
      expect(w.has('mq06-chest')).toBe(false);
      expect(w.unstaged).toContain('npc-avitus');
      const p = purse(w);
      expect(p.broken).toBe(true);
      expect(p.members.map((m) => m.how)).toEqual([expect.any(String), expect.any(String), expect.any(String)]);
      expect(p.members.every((m) => m.unmasked && m.how)).toBe(true);
      expect(board(w).broken).toBe(1);
      // Pudens afterwards: the hub without the Purse.
      const v = w.rpg.dialogue.start('npc-pudens')!;
      expect(v.nodeId).toBe('sAfter');
      expect(v.choices.map((c) => c.text)).not.toContain('The money. Who’s paying for it.');
      close(w);
    });

    it('the arrested and the killed Avitus change Pudens’s sR2; killed leaves the chest to search', () => {
      const w = knivesDownWorld();
      say(w, 'npc-avitus', 'You’re under arrest', 'Treason.', 'It’s treason', 'Treason, and you’ll walk');
      expect(report(w).find((l) => l.startsWith('sR2'))).toContain('across the yard');
      const k = knivesDownWorld();
      say(k, 'npc-avitus', 'Kill him');
      k.events.emit('actor:killed', { victimId: 'npc-avitus', killerId: 'player' });
      expect(k.has('mq06-chest')).toBe(true);
      expect(report(k).find((l) => l.startsWith('sR2'))).toContain('Avitus is dead');
      expect(status(k)!.completed).toBe(true);
    });

    it('a night report: the hint says to wait until morning', () => {
      const w = avitusWorld();
      const hints: string[] = [];
      w.events.on('rpg:notify', (e) => hints.push(e.text));
      say(w, 'npc-avitus', ...FACE, 'Three hundred.');
      expect(hints.some((h) => h.includes('Press T'))).toBe(true);
    });
  });

  describe('a morning as a porter', () => {
    const day = (w: World) => currentPorterDay(w.game as never)!;
    /** Pick up, walk `metres`, put down (the first one twice: it is in the wrong place). */
    const carry = (w: World, metres: number, crouched: boolean) => {
      const d = day(w);
      d.use(PILE);
      const p = w.game.player as unknown as { position: Vector3; sneaking?: boolean };
      p.sneaking = crouched;
      for (let m = 0; m < metres; m++) {
        p.position.x += 1;
        w.step(8, 1 / 60);
      }
    };
    const porterWorld = () => {
      const w = actTwo();
      say(w, 'npc-horrearius', 'What other one?', 'Lift what?', 'Where do you want them');
      expect(flag(w, 'mq06-porter')).toBe('hired');
      expect(stageOf(w)).toBe('names');
      return w;
    };
    /** What the HUD says: the first open objective that is not optional. */
    const next = (w: World) => w.rpg.quests.objectives(Q).find((o) => o.active && !o.done && !o.optional)?.id;
    const all = (w: World) => {
      for (let i = 0; i < 5; i++) {
        carry(w, 9, true);
        day(w).use(PUT_DOWN);
        if (i === 0) day(w).use(PUT_DOWN);
      }
    };

    it('while he carries, the list says which end of the walk is next, and nothing else', () => {
      const w = porterWorld();
      expect(next(w)).toBe('load');
      carry(w, 9, true);
      expect(next(w)).toBe('sacks');
      day(w).use(PUT_DOWN);
      expect(next(w)).toBe('sacks');
      day(w).use(PUT_DOWN);
      expect(next(w)).toBe('load');
      expect(objective(w, 'sacks')).toBeUndefined();
      carry(w, 9, true);
      expect(objective(w, 'sacks')!.count).toBe(1);
      for (let i = 1; i < 5; i++) {
        if (i > 1) carry(w, 9, true);
        day(w).use(PUT_DOWN);
      }
      expect(objective(w, 'sacks')!.done).toBe(true);
      expect(['load', 'sacks']).not.toContain(next(w));
    });

    it('the first sack is always put down in the wrong place, and has to be moved', () => {
      const w = porterWorld();
      carry(w, 9, false);
      expect(has(w, SACK_ITEM)).toBe(true);
      day(w).use(PUT_DOWN);
      expect(day(w).delivered).toBe(0);
      expect(has(w, SACK_ITEM)).toBe(true);
      expect(w.subtitles.at(-1)!.text).toContain('Not there!');
      day(w).use(PUT_DOWN);
      expect(day(w).delivered).toBe(1);
      expect(has(w, SACK_ITEM)).toBe(false);
    });

    it('a heavy one slides off somebody walking upright and rings; bent under it, it stays on; three drops and Avitus has heard', () => {
      const w = porterWorld();
      carry(w, 2, false);
      day(w).use(PUT_DOWN);
      day(w).use(PUT_DOWN);
      for (let i = 0; i < 3; i++) {
        carry(w, 9, false);
        expect(has(w, SACK_ITEM), `drop ${i}`).toBe(false);
        expect(!!flag(w, 'mq06-heard')).toBe(i === 2);
        day(w).use(FALLEN);
        w.rpg.inventory.remove(SACK_ITEM, 1);
      }
      carry(w, 12, true);
      expect(has(w, SACK_ITEM)).toBe(true);
      day(w).use(PUT_DOWN);
      expect(day(w).delivered).toBe(2);
      // The first heavy one is in: the bay is open, and it can be cut.
      expect(flag(w, 'mq06-bay-open')).toBe(true);
      expect(w.has('mq06-sacks')).toBe(true);
    });

    it('five in: he pays ten as, nine if a sack is cut, eight if you say it was like that', () => {
      const paid = (cut: string | null) => {
        const w = porterWorld();
        all(w);
        expect(day(w).delivered).toBe(5);
        if (cut) w.use('mq06-sacks');
        const before = w.rpg.inventory.denarii;
        w.step(420, 1 / 60);
        expect(w.rpg.dialogue.view!.nodeId).toBe(cut ? 'w0' : 'w0whole');
        if (cut) for (const c of cut.split('|')) talk_on(w, c);
        talk_on(w, 'No.');
        talk_on(w, 'No. Thank you.');
        close(w);
        expect(flag(w, 'mq06-porter')).toBe('paid');
        return Math.round((w.rpg.inventory.denarii - before) * 16);
      };
      expect(paid(null)).toBe(10);
      expect(paid('It was a rat|It was a big rat')).toBe(9);
      expect(paid('It was like that')).toBe(8);
    });

    it('Avitus takes the porter for a porter, and does his sums out loud; not if he heard them dropped', () => {
      const w = avitusWorld();
      w.rpg.quests.flags.set('mq06-porter', 'paid');
      const v = talk(w, 'npc-avitus', 'Go and stand by the wall')!;
      expect(v.text).toContain('forty to the copyist');
      expect(flag(w, 'mq06-overheard')).toBe(true);
      close(w);
      const h = avitusWorld();
      h.rpg.quests.flags.set('mq06-porter', 'paid');
      h.rpg.quests.flags.set('mq06-heard', true);
      expect(opening(h, 'npc-avitus')).toContain('dropped my wheat');
    });

    it('a save in the middle goes on: the sacks that are in stay in', () => {
      const w = porterWorld();
      carry(w, 4, false);
      day(w).use(PUT_DOWN);
      day(w).use(PUT_DOWN);
      w.events.emit('save:loaded', { slot: 'test', meta: {} as never });
      expect(day(w).delivered).toBe(1);
    });
  });

  describe('what people remember', () => {
    const until = (w: World, npc: string, dialogueId: string, ...picks: string[]) => {
      w.rpg.dialogue.start(npc, { dialogueId });
      for (const p of picks) talk_on(w, p);
      close(w);
    };

    it('the count at the lamp shop: a customer, a lamp, or a third head; each way it says where the forty came from', () => {
      const ways: [string[], string][] = [[['I’ve come about a lamp', 'I’m only looking'], 'customer'], [['Stand quite still'], 'lamp'], [['I live here'], 'counted']];
      for (const [picks, how] of ways) {
        const w = namesWorld();
        until(w, 'npc-callistus', 'mq06-heads', ...picks);
        expect(flag(w, 'mq06-heads')).toBe(how);
        expect(flag(w, 'mq06-rent')).toBe(true);
        expect(objective(w, 'heads')?.done ?? true).toBe(true);
      }
    });

    it('he bargains the charge down to false measure, and Pudens is told that it is a fine', () => {
      const w = knivesDownWorld();
      say(w, 'npc-avitus', 'You’re under arrest', 'Treason.', 'It isn’t a market', 'False measure.');
      expect(flag(w, 'mq06-charge')).toBe('measure');
      expect(flag(w, 'mq06-avitus-fate')).toBe('arrested');
      talk(w, 'npc-pudens', '(Tell him.)', 'It’s what he agreed to');
      expect(w.rpg.dialogue.view!.nodeId).toBe('sRmeasure');
      w.rpg.dialogue.end();
    });

    it('the last line of the accounts: left or torn off, then given to Pudens or kept from him', () => {
      for (const [act, ask, end] of [['Leave the page', 'Gemellus. Festus', 'given'], ['Leave the page', 'I don’t know', 'kept'], ['Tear off', 'It was like that', 'kept']]) {
        const w = reportWorld2();
        w.use('mq06-chest');
        expect(w.rpg.dialogue.view!.nodeId).toBe('p0');
        talk_on(w, 'Read it again');
        talk_on(w, act);
        close(w);
        expect(flag(w, 'mq06-copyist')).toBe(act === 'Tear off' ? 'torn' : 'whole');
        talk(w, 'npc-pudens', '(Tell him.)', 'He got past me', 'Hold that end', '(Go on.)', ask);
        expect(flag(w, 'mq06-copyist')).toBe(end);
        w.rpg.dialogue.end();
      }
    });

    it('two men in the Silver Pig: the bill comes with the report, to be paid or not', () => {
      const w = reportWorld2();
      w.rpg.quests.flags.set('pudens-list', 'pig');
      const den = w.rpg.inventory.denarii;
      talk(w, 'npc-pudens', '(Tell him.)', 'He got past me', '(Say nothing.)', '(Read it.)', 'I’ll pay it');
      expect(den - w.rpg.inventory.denarii).toBe(3);
      expect(flag(w, 'mq06-bill')).toBe('paid');
      close(w);
      expect(status(w)).toMatchObject({ completed: true });
    });

    it('the man with the fish, and the fishmongers let go', () => {
      const w = namesWorld();
      w.rpg.quests.flags.set('list-known', true);
      w.rpg.quests.flags.set('pudens-list', 'mine');
      say(w, 'npc-hermogenes', 'That’s a fish', 'Do you know a Rufa');
      expect(flag(w, 'mq06-ring')).toBe(true);
      const v = talk(w, 'npc-pudens', 'It’s the banker who has the fish')!;
      expect(v.nodeId).toBe('sFish');
      close(w);
      expect(flag(w, 'mq06-fish')).toBe(true);
      expect(w.rpg.dialogue.start('npc-pudens')!.choices.map((c) => c.text).join()).not.toContain('has the fish');
      close(w);
    });

    it('Hermogenes would take the eleven, and Avitus pays it at once', () => {
      const w = namesWorld();
      say(w, 'npc-hermogenes', 'What would you give me', 'What others?', 'I’m going to see him');
      euhodusByArrow(w);
      baysByPorter(w);
      expect(stageOf(w)).toBe('avitus');
      const den = w.rpg.inventory.denarii;
      say(w, 'npc-avitus', ...FACE, 'four thousand and eleven', 'he’d take the eleven', 'Three hundred.');
      expect(w.rpg.inventory.denarii - den).toBe(307);
      setHour(w, 10);
      say(w, 'npc-hermogenes', 'Avitus sent you eleven', 'Give him the eleven');
      expect(w.rpg.inventory.denarii - den).toBe(296);
    });

    it('Euhodus sells anybody the same again, with no roll at all, and the page after it', () => {
      const w = namesWorld();
      roll(w, false);
      say(w, 'npc-euhodus', 'Show him the Dacian arrow', 'I’ll take three hundred', 'I want the same', 'You want me to buy the proof', 'Ten.');
      expect(flag(w, 'board:euhodus')).toBe(true);
      expect(w.rpg.inventory.count(LEDGER)).toBe(1);
    });

    it('Felix is blamed for the page until somebody owns up and pays for it', () => {
      const w = namesWorld();
      say(w, 'npc-puer-euhodi', 'Is Pinarius in his order-book', 'Would this help?');
      expect(flag(w, 'mq06-felix')).toBe('took');
      hermogenesByDrachm(w);
      baysByPorter(w);
      expect(stageOf(w)).toBe('avitus');
      setHour(w, 10);
      expect(opening(w, 'npc-puer-euhodi')).toContain('He counted.');
      say(w, 'npc-euhodus', 'It was me that took your page', 'Pay him twelve');
      expect(flag(w, 'mq06-felix')).toBe('cleared');
      expect(opening(w, 'npc-puer-euhodi')).toContain('string');
    });

    it('the hawk is the one you told Pudens about, and it has had a child', () => {
      for (const [saw, says] of [['plain', 'It’s that hawk. It’s had a child'], ['east', 'it’s come back'], ['lamb', 'finished with lambs']]) {
        const w = namesWorld();
        w.rpg.quests.flags.set('hawk-saw', saw);
        setHour(w, 23);
        expect(talk(w, 'npc-ianitor-horreorum', 'What’s out there')!.text).toContain(says);
        close(w);
      }
    });

    it('the bag has gone up two shelves, and the proof that it is yours is in it', () => {
      const w = actTwo();
      w.rpg.quests.flags.set('bag-is-evidence', true);
      say(w, 'npc-custos-peregrinus', 'Has my bag been moved', 'Then can I have it', 'That’s in the bag', 'Who can get it out');
      expect(flag(w, 'mq06-bag')).toBe(true);
      expect(w.rpg.dialogue.start('npc-custos-peregrinus')!.choices.map((c) => c.text)).toEqual(['Right.']);
      close(w);
    });
  });

  describe('saves', () => {
    it('loading in `avitus` with the knife-men spawned but gone: the fight counts as over, Avitus is asked, no soft-lock', () => {
      const w = avitusWorld();
      roll(w, true);
      say(w, 'npc-avitus', ...FACE, 'No.');
      expect(w.spawned).toHaveLength(2);
      expect(flag(w, 'mq06-knives-dead')).toBeFalsy();
      // The saved game: the actors are not in the world after loading.
      const saved = w.rpg.quests.serialize();
      w.rpg.quests.restore(JSON.parse(JSON.stringify(saved)));
      w.events.emit('save:loaded', { slot: 'test', meta: {} as never });
      expect(flag(w, 'mq06-knives-dead')).toBe(true);
      expect(stageOf(w)).toBe('avitus');
      expect(w.rpg.dialogue.start('npc-avitus')!.nodeId).toBe('aDecide');
      w.rpg.dialogue.choose(1);
      close(w);
      expect(stageOf(w)).toBe('report');
    });

    it('beaten by the knife-men and carried off (the rescue): they are gone, Avitus is asked, no soft-lock', () => {
      const w = avitusWorld();
      roll(w, true);
      say(w, 'npc-avitus', ...FACE, 'No.');
      w.events.emit('combat:rescued', { fee: 0, place: null });
      expect(flag(w, 'mq06-knives-dead')).toBe(true);
      expect(w.rpg.dialogue.start('npc-avitus')!.nodeId).toBe('aDecide');
    });

    it('loading with the knife-men still in the world keeps the fight on', () => {
      const w = avitusWorld();
      roll(w, true);
      say(w, 'npc-avitus', ...FACE, 'No.');
      for (const id of KNIVES) w.alive.add(id);
      w.events.emit('save:loaded', { slot: 'test', meta: {} as never });
      expect(flag(w, 'mq06-knives-dead')).toBeFalsy();
    });

    it('loading puts back what the stage needs: Avitus staged, the sacks, the chest', () => {
      const w = avitusWorld();
      w.staged.length = 0;
      w.events.emit('save:loaded', { slot: 'test', meta: {} as never });
      expect(w.staged.filter((s) => s.id === 'npc-avitus')).toHaveLength(1);
      expect(w.has('mq06-chest')).toBe(false);
      // Fresh start of the process: the interactions are gone, and the poll/load restores them.
      const r = reportWorld2();
      expect(r.has('mq06-chest')).toBe(true);
      r.placed.length = 0;
      r.events.emit('save:loaded', { slot: 'test', meta: {} as never });
      expect(r.has('mq06-chest')).toBe(true);
    });

    it('a save in `names` with a bay open and the sacks uncut offers the sacks again', () => {
      const w = namesWorld();
      baysByPorterOnly(w);
      w.placed.length = 0;
      w.events.emit('save:loaded', { slot: 'test', meta: {} as never });
      expect(w.has('mq06-sacks')).toBe(true);
    });
  });
});

function reportWorld2() {
  const w = avitusWorld();
  say(w, 'npc-avitus', ...FACE, 'Three hundred.');
  return w;
}
function baysByPorterOnly(w: World) {
  setHour(w, 23);
  say(w, 'npc-ianitor-horreorum', 'This is for looking up');
}

// ------------------------------------------------------------------ with your hands: the other porter, the order-book

/** People with a body, who walk straight at their goal; the clock runs, the player is wherever `each` puts them. */
function bodies(w: World) {
  const g = w.game as unknown as Record<string, unknown>;
  const all = new Map<string, ReturnType<typeof person>>();
  function person(id: string, x: number, z: number) {
    const n = {
      id, name: id, dead: false, ambient: false, scripted: false, talking: false, isFighting: () => false,
      position: new Vector3(x, 0, z), heading: 0,
      mover: { active: false, speed: 0, goal: new Vector3(), arrive: 1 },
      brain: { arrived: false, scriptStand(_l: string | null, face: number | null) { n.mover.active = false; if (face !== null) n.heading = face; } },
    };
    all.set(id, n);
    return n;
  }
  const player = w.game.player as unknown as { position: Vector3; velocity: Vector3; id: string };
  player.velocity = new Vector3();
  player.id = 'player';
  Object.assign(g.population as object, {
    get: (id: string) => all.get(id),
    near: () => [],
    stage: (id: string, x: number, z: number) => (person(id, x, z), true),
    direct: (n: ReturnType<typeof person>, x: number, z: number, speed: number, arrive = 1) => {
      Object.assign(n.mover, { active: true, speed, arrive });
      n.mover.goal.set(x, 0, z);
      n.brain.arrived = false;
      return true;
    },
    undirect: () => {},
    despawn: (n: { id: string }) => void all.delete(n.id),
  });
  const walls = { blocked: false };
  Object.assign(g, { physics: { raycast: () => (walls.blocked ? {} : null), groundHeight: () => 0 } });
  const run = (s: number, each?: () => void) => {
    for (let t = 0; t < s; t += 0.1) {
      each?.();
      for (const n of all.values()) {
        const m = n.mover;
        if (!m.active) continue;
        const dx = m.goal.x - n.position.x;
        const dz = m.goal.z - n.position.z;
        const d = Math.hypot(dx, dz);
        if (d <= m.arrive) (m.active = false), (n.brain.arrived = true);
        else {
          n.heading = Math.atan2(dx, dz);
          n.position.x += (dx / d) * Math.min(d, m.speed * 0.1);
          n.position.z += (dz / d) * Math.min(d, m.speed * 0.1);
        }
      }
      w.step(1, 0.1);
    }
  };
  return { all, player, walls, run, person };
}

describe('a save at Avitus’s door', () => {
  it('is asked for once, when the player comes there', () => {
    const w = namesWorld();
    euhodusByArrow(w);
    hermogenesByDrachm(w);
    baysByPorter(w);
    const b = bodies(w);
    const asked: string[] = [];
    w.events.on('save:request', (e) => asked.push(e.reason));
    const door = w.game.locations.get('agrippiana-office')!.position;
    b.player.position.set(door.x + 60, 0, door.z);
    b.run(1);
    expect(asked).toEqual([]);
    b.player.position.set(door.x + 10, 0, door.z);
    b.run(1);
    b.player.position.set(door.x + 60, 0, door.z);
    b.run(1);
    b.player.position.set(door.x + 10, 0, door.z);
    b.run(1);
    expect(asked).toEqual(['fight']);
  });
});

describe('the other porter', () => {
  const leg = (w: World) => Number(w.rpg.quests.state(Q)!.vars.otherLeg);
  const VITALIS = 'npc-baiulus-alter';
  const SILVER = 'quest-saccus-argenti';
  const at = (w: World, id: string) => w.game.locations.get(id)!.position;
  /** The five sacks are in and paid, and the player is at the gate: he comes out. */
  function out() {
    const w = namesWorld();
    const b = bodies(w);
    w.rpg.quests.flags.set('mq06-porter', 'paid');
    b.player.position.copy(at(w, 'agrippiana-gate') as Vector3);
    b.walls.blocked = true; // (nobody sees anybody, unless a test says so)
    b.run(1);
    return { w, b, he: () => b.all.get(VITALIS) };
  }
  /** Fifteen metres behind him. */
  const after = (b: ReturnType<typeof bodies>, d = 15) => () => {
    const n = b.all.get(VITALIS);
    if (!n) return;
    const at = { x: n.position.x - Math.sin(n.heading) * d, z: n.position.z - Math.cos(n.heading) * d };
    if (!n.mover.active) return void b.player.velocity.set(0, 0, 0);
    b.player.position.set(at.x, 0, at.z);
    b.player.velocity.set(Math.sin(n.heading) * 1.7, 0, Math.cos(n.heading) * 1.7);
  };

  it('comes out when the sacks are in, and not before', () => {
    const w = namesWorld();
    const b = bodies(w);
    b.player.position.copy(at(w, 'agrippiana-gate') as Vector3);
    b.run(2);
    expect(b.all.has(VITALIS)).toBe(false);
    w.rpg.quests.flags.set('mq06-porter', 'paid');
    b.run(1);
    expect(b.all.has(VITALIS)).toBe(true);
    expect(objective(w, 'other')).toMatchObject({ done: false });
    expect(w.subtitles.some((s) => s.speaker === 'Primigenius' && s.text.includes('the other one'))).toBe(true);
  });

  it('followed unseen, he sits down three times and leads to Hermogenes', () => {
    const { w, b } = out();
    b.run(600, after(b));
    expect(w.subtitles.filter((s) => s.speaker === 'The other porter').map((s) => s.text.split('.')[0])).toEqual(expect.arrayContaining(['That’s one', 'Two', 'Three']));
    expect(flag(w, 'mq06-other')).toBe('followed');
    expect(flag(w, 'board:hermogenes')).toBe(true);
    expect(flag(w, 'board-how:hermogenes')).toContain('walked behind his silver');
    expect(objective(w, 'hermogenes')!.done).toBe(true);
    expect(objective(w, 'other')!.done).toBe(true);
    // Primigenius would like to know, once.
    say(w, 'npc-horrearius', 'He thinks that you like it', 'He’s very well');
    expect(w.rpg.dialogue.start('npc-horrearius')!.nodeId).not.toBe('hOther1');
    close(w);
  });

  it('seen, he takes the player for the other one; the sack is theirs, and goes on the banker’s table', () => {
    const { w, b } = out();
    b.walls.blocked = false;
    b.run(20, after(b, 2));
    expect(w.rpg.dialogue.view!.nodeId).toBe('o0');
    talk_on(w, 'I’m the other one.');
    close(w);
    expect(has(w, SILVER)).toBe(true);
    expect(objective(w, 'other')).toBeUndefined();
    expect(objective(w, 'scale')).toMatchObject({ done: false });
    expect(w.placed.some((p) => p.id === 'thing:mq06-scales')).toBe(true);
    b.player.position.copy(at(w, 'tabernae-aemiliae') as Vector3);
    w.placed.find((p) => p.id === 'thing:mq06-scales')!.interact(w.game);
    b.run(20);
    expect(has(w, SILVER)).toBe(false);
    expect(flag(w, 'mq06-other')).toBe('carried');
    expect(flag(w, 'board-how:hermogenes')).toContain('carried his silver');
  });

  it('with the banker or his clerk before the table, the sack goes down through them', () => {
    for (const who of ['npc-lycus', 'npc-hermogenes']) {
      const { w, b } = out();
      b.walls.blocked = false;
      b.run(20, after(b, 2));
      talk_on(w, 'I’m the other one.');
      close(w);
      b.player.position.copy(at(w, 'tabernae-aemiliae') as Vector3);
      w.rpg.dialogue.start(who);
      talk_on(w, '(Put the sack on the scale.)');
      close(w);
      b.run(20);
      expect(has(w, SILVER)).toBe(false);
      expect(flag(w, 'mq06-other')).toBe('carried');
      w.rpg.dialogue.start(who);
      expect(w.rpg.dialogue.view!.choices.some((c) => c.text.includes('sack'))).toBe(false);
      close(w);
    }
  });

  it('seen and sent on, he can be walked behind in the open', () => {
    const { w, b } = out();
    b.walls.blocked = false;
    b.run(20, after(b, 2));
    talk_on(w, 'Don’t let me stop you.');
    close(w);
    b.run(600, after(b, 3));
    expect(flag(w, 'mq06-other')).toBe('followed');
  });

  it('lost, he is by again an hour later', () => {
    const { w, b, he } = out();
    const told: string[] = [];
    w.events.on('rpg:notify', (e) => told.push(e.text));
    b.player.position.set(-900, 0, -900);
    b.run(30);
    expect(he()).toBeUndefined();
    expect(told.some((n) => n.includes('in an hour'))).toBe(true);
    expect(objective(w, 'other')).toBeUndefined();
    b.player.position.copy(at(w, 'agrippiana-gate') as Vector3);
    b.run(3);
    expect(he()).toBeUndefined();
    w.game.time.advanceHours(1.1);
    b.run(3);
    expect(he()).toBeDefined();
  });

  it('Hermogenes found out another way: nobody needs the sack any more', () => {
    const { w, b, he } = out();
    b.walls.blocked = false;
    b.run(20, after(b, 2));
    talk_on(w, 'I’m the other one.');
    close(w);
    talk(w, 'npc-hermogenes', 'What would you give me', 'What others?');
    close(w);
    b.run(2);
    expect(has(w, SILVER)).toBe(false);
    expect(he()).toBeUndefined();
    expect(w.placed.some((p) => p.id === 'thing:mq06-scales')).toBe(false);
  });

  it('a save on the way: he goes on from the step he had got to', () => {
    const { w, b, he } = out();
    b.run(90, after(b));
    const before = leg(w);
    expect(before).toBeGreaterThan(0);
    b.all.clear();
    w.events.emit('save:loaded', { slot: 'test' } as never);
    b.run(1);
    expect(he()).toBeDefined();
    expect(leg(w)).toBe(before);
    b.run(600, after(b));
    expect(flag(w, 'mq06-other')).toBe('followed');
  });
});

describe('Euhodus’s order-book, on its stool', () => {
  function shop() {
    const w = namesWorld({ drachm: false });
    const b = bodies(w);
    b.person('npc-euhodus', 0, 0); // facing +z
    b.player.position.set(1, 0, -3);
    b.walls.blocked = true;
    b.run(1);
    return { w, b, tear: () => w.placed.find((p) => p.id === 'thing:mq06-book')!.interact(w.game) };
  }

  it('out of his sight the page costs nothing, and proves him', () => {
    const { w, b, tear } = shop();
    const before = w.rpg.inventory.denarii;
    tear();
    expect(has(w, LEDGER)).toBe(true);
    expect(w.rpg.inventory.denarii).toBe(before);
    expect(flag(w, 'board-how:euhodus')).toContain('order-book');
    b.run(1);
    expect(w.placed.some((p) => p.id === 'thing:mq06-book')).toBe(false);
  });

  it('under his eyes he sells it, and is delighted', () => {
    const { w, b, tear } = shop();
    b.walls.blocked = false;
    b.run(4, () => b.player.position.set(0, 0, 2));
    tear();
    expect(w.rpg.dialogue.view!.nodeId).toBe('c0');
    const before = w.rpg.inventory.denarii;
    talk_on(w, 'the horse');
    talk_on(w, 'Ten.');
    close(w);
    expect(w.rpg.inventory.denarii).toBe(before - 10);
    expect(flag(w, 'board:euhodus')).toBe(true);
  });
});

it('Chreste says what became of the two men in the Silver Pig, once, whoever paid', () => {
  for (const [paid, line] of [['paid', 'They’re still in'], ['refused', 'So I showed it to the two of them']]) {
    const w = actTwo();
    expect(w.rpg.dialogue.start('npc-chreste')!.choices.map((c) => c.text).join()).not.toContain('two men who asked');
    close(w);
    w.rpg.quests.flags.set('mq06-bill', paid);
    expect(talk(w, 'npc-chreste', 'two men who asked about the pig')!.text).toContain(line);
    close(w);
    expect(w.rpg.dialogue.start('npc-chreste')!.choices.map((c) => c.text).join()).not.toContain('two men who asked');
    close(w);
  }
});
