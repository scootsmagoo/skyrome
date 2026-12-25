/**
 * Scripted playthroughs of the v0.1 quests (AC-15) against the real QuestSystem, DialogueSystem
 * and RPG services: the player talks (choosing dialogue lines by their text), walks (moving the
 * player into named places so the location system fires), fights (emitting 'actor:killed' /
 * 'actor:yielded' as the combat module would) and waits (advancing the clock). A fake combat
 * service records what the quests ask it to spawn.
 */
import { Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpawnOptions } from '../src/content/director';
import type { DialogueView } from '../src/dialogue/DialogueSystem';
import { arenaPurse } from '../src/rpg/arena';
import { LUSIO_CURE } from '../src/life/jobs/runtime';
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
  // Handler errors are logged, not thrown: a quest that threw is a failed test.
  const logged = errors.mock.calls.map((c: unknown[]) => String(c[0]));
  vi.restoreAllMocks();
  expect(logged.filter((m: string) => m.startsWith('[quests]') || m.startsWith('[dialogue]') || m.startsWith('[content]'))).toEqual([]);
});

interface WorldOptions {
  /** Actors already in the world (the NPC module spawned them). */
  actors?: string[];
  /** Give the world a combat module (default true). */
  combat?: boolean;
  /** Give combat an `engage` hook for actors already in the world. */
  engage?: boolean;
  /** Give the world an interaction system that records what content places. */
  interactions?: boolean;
  background?: string;
}

function world(o: WorldOptions = {}) {
  const fg = fakeGame();
  const game = fg.game as unknown as Record<string, unknown>;
  const spawned: { archetype: string; opts: SpawnOptions }[] = [];
  const engaged: string[] = [];
  const actors = new Set(o.actors ?? []);
  if (o.combat !== false) {
    game.combat = {
      spawnEnemy: (archetype: string, _pos: Vector3, opts: SpawnOptions) => {
        spawned.push({ archetype, opts });
        return { id: opts.id };
      },
      ...(o.engage ? { engage: (id: string) => void engaged.push(id) } : {}),
    };
  }
  const moved: { id: string; to: { x: number; z: number } }[] = [];
  game.actors = { get: (id: string) => (actors.has(id) ? { id, position: new Vector3(), teleport: (p: { x: number; z: number }) => moved.push({ id, to: p }) } : undefined) };
  const placed: { id: string; interact(g: unknown): void }[] = [];
  if (o.interactions) game.interactions = { add: (i: { id: string; interact(g: unknown): void }) => (placed.push(i), () => placed.splice(placed.indexOf(i), 1)) };
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: o.background ?? 'civis-suburanus' });
  return { ...fg, rpg, spawned, engaged, actors, placed, moved };
}
type World = ReturnType<typeof world>;

/** Walk the player into a named place and let the location system notice. */
function goTo(w: World, id: string) {
  const l = w.rpg.locations.get(id);
  if (!l) throw new Error(`no place ${id}`);
  (w.game.player!.position as Vector3).set(l.position.x, 0, l.position.z);
  w.step(20);
}

/** Talk to an NPC, picking choices whose text contains each string; continues through text-only nodes. Returns the last view (null when the talk ended). */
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

/** Pick a choice (by text) in the conversation already open. */
function pick(w: World, p: string): DialogueView | null {
  let v = w.rpg.dialogue.view;
  while (v && !v.choices.length && v.canContinue) v = w.rpg.dialogue.advance();
  if (!v) throw new Error(`no conversation open for "${p}"`);
  const i = v.choices.findIndex((c) => c.text.includes(p));
  if (i < 0) throw new Error(`${v.npcId}/${v.nodeId}: no choice "${p}" in ${JSON.stringify(v.choices.map((c) => c.text))}`);
  return w.rpg.dialogue.choose(i);
}

/** Finish the current conversation (continue through text, then close). */
function close(w: World) {
  let v = w.rpg.dialogue.view;
  while (v && !v.choices.length) v = w.rpg.dialogue.advance();
  w.rpg.dialogue.end();
}

const status = (w: World, id: string) => w.rpg.quests.status(id);
const lastJournal = (w: World, id: string) => w.rpg.quests.state(id)!.journal.at(-1)!.text;
const kill = (w: World, id: string, tags?: string[]) => w.events.emit('actor:killed', { victimId: id, killerId: 'player', tags });
const yieldTo = (w: World, id: string) => w.events.emit('actor:yielded', { actorId: id, byId: 'player' });
/** Advance the clock to the next time it is `hour` o'clock (fires 'time:hour' on the way). */
function waitUntil(w: World, hour: number) {
  const now = w.game.time.hour;
  w.game.time.advanceHours(((hour - now + 24) % 24) || 24);
}
const unknownItems = () => warn.mock.calls.map((c: unknown[]) => String(c[0])).filter((m: string) => m.includes('unknown item'));


const flag = (w: World, name: string) => w.rpg.dialogue.flags.get(name);
const setFlag = (w: World, name: string, v: number | string | boolean) => w.rpg.dialogue.flags.set(name, v);
const objective = (w: World, q: string, id: string) => w.rpg.quests.objectives(q).find((o) => o.id === id);

describe('mq-01-madida-capena: The Dripping Gate', () => {
  it('starts at a new game; the cart talk sets up the danger → gate → ambush → Festus’s last words', () => {
    const w = world({ actors: ['npc-festus', 'npc-dromo'], interactions: true });
    const deaths = record(w.events, ['actor:killed']);
    expect(status(w, 'mq-01-madida-capena')).toMatchObject({ running: true, stage: 'start' });
    expect(w.rpg.quests.tracked).toBe('mq-01-madida-capena');
    expect(w.rpg.inventory.count('quest-tabella-signata')).toBe(0); // not in the starting pack

    // On the cart: he looks back, he says nothing is wrong, and he asks for company.
    let v = talk(w, 'npc-festus');
    expect(v!.nodeId).toBe('n0');
    pick(w, 'First time.');
    pick(w, 'What do you keep looking at?');
    expect(flag(w, 'festus-followed')).toBe(true);
    pick(w, 'Who have you got at home?');
    expect(flag(w, 'festus-mentioned-twin')).toBe(true);
    expect(w.rpg.dialogue.view!.choices.map((c) => c.text)).not.toContain('Who have you got at home?'); // asked once
    pick(w, 'Are you going in?');
    const purse = w.rpg.inventory.denarii;
    v = pick(w, 'I’ll walk with you.');
    expect(v!.nodeId).toBe('cartEnd');
    expect(w.rpg.inventory.denarii).toBe(purse + 1); // he pays first
    expect(flag(w, 'festus-room')).toBe(true);
    close(w);
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('gate');
    expect(objective(w, 'mq-01-madida-capena', 'walk-gate')!.text).toContain('with Festus');

    // Under the arch the knife-men come: two tutorial thugs, and the hooded killer who runs.
    goTo(w, 'courier-ambush');
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('ambush');
    expect(w.spawned.map((s) => [s.archetype, s.opts.id, s.opts.hostile])).toEqual([
      ['grassator', 'mq01-hooded-man', false],
      ['grassator', 'mq01-grassator-a', true],
      ['grassator', 'mq01-grassator-b', true],
    ]);
    expect(w.spawned[0].opts.npc).toBe('npc-mus'); // the man the player meets again in the taberna
    expect(w.spawned[1].opts.profile).toMatchObject({ name: 'Man with a knife', health: 45 });
    expect(flag(w, 'mus-has-satchel')).toBe(true);

    yieldTo(w, 'mq01-grassator-a');
    kill(w, 'mq01-grassator-a'); // the same foe twice counts once
    expect(objective(w, 'mq-01-madida-capena', 'fight')!.count).toBe(1);
    kill(w, 'somebody-else');
    kill(w, 'mq01-grassator-b');
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('dying');

    // Dromo saw the hooded fighter, but has to be got to say so; Festus gives the tablet, names Gratus and Castor, and dies.
    v = talk(w, 'npc-dromo', 'Did you see who did it?');
    expect(flag(w, 'clue-hooded-fighter')).toBeUndefined();
    pick(w, 'I won’t say it came from you.');
    close(w);
    expect(flag(w, 'clue-hooded-fighter')).toBe(true);
    expect(objective(w, 'mq-01-madida-capena', 'ask-dromo')!.done).toBe(true);
    deaths.length = 0;
    v = talk(w, 'npc-festus');
    expect(v!.nodeId).toBe('d0');
    pick(w, 'It’s the aqueduct.');
    while (w.rpg.dialogue.view && !w.rpg.dialogue.view.choices.length) w.rpg.dialogue.advance();
    expect(w.rpg.dialogue.view!.text).toContain('strongrooms under the Temple of Castor');
    pick(w, 'Who were they?');
    pick(w, 'I’ll go and see her.');
    pick(w, 'Put his denarius in his mouth');
    expect(w.rpg.inventory.denarii).toBe(purse); // the denarius he paid, given back
    expect(flag(w, 'festus-coin')).toBe('denarius');
    close(w);
    expect(w.rpg.inventory.count('quest-tabella-signata')).toBe(1);
    expect(flag(w, 'clue-curved-blade')).toBe(true);
    expect(flag(w, 'promised-festus')).toBe(true);
    expect(flag(w, 'festus-dead')).toBe(true);
    expect(deaths.some((d) => (d.e as { victimId: string }).victimId === 'npc-festus')).toBe(true);
    expect(status(w, 'mq-01-madida-capena')).toMatchObject({ completed: true, stage: 'done' });
    expect(lastJournal(w, 'mq-01-madida-capena')).toContain('Gratus');

    // The next chapter takes over at once and is tracked; his body can be searched.
    expect(status(w, 'mq-02-tabella')).toMatchObject({ running: true, stage: 'start' });
    expect(w.rpg.quests.tracked).toBe('mq-02-tabella');
    const before = w.rpg.inventory.denarii;
    w.placed.find((p) => p.id === 'content:festus-body')!.interact(w.game);
    expect(w.rpg.inventory.count('quest-epistula-festi')).toBe(1);
    expect(w.rpg.inventory.count('pugio')).toBeGreaterThanOrEqual(1);
    expect(w.rpg.inventory.denarii).toBeCloseTo(before + 6.1875, 3);
    expect(objective(w, 'mq-02-tabella', 'search')!.done).toBe(true);
    expect(unknownItems()).toEqual([]);
  });

  it('the bags: he will not let you look, and owns up in the road; two denarii are haggled for and paid by his father', () => {
    const w = world({ actors: ['npc-festus', 'npc-marius-fuscus'], interactions: true });
    const purse = w.rpg.inventory.denarii;
    talk(w, 'npc-festus', 'First time.', 'Is that my bag you’ve got?', 'Mine’s got a sock in it.', 'Open the bag', 'Are you going in?', 'Two denarii.', 'All right.');
    close(w);
    expect(w.rpg.inventory.denarii).toBe(purse + 1);
    expect(flag(w, 'festus-owes')).toBe(true);
    goTo(w, 'courier-ambush');
    kill(w, 'mq01-grassator-a');
    kill(w, 'mq01-grassator-b');
    talk(w, 'npc-festus', 'Yes.', 'That was my bag he took.', 'I can’t promise', 'Close his eyes');
    close(w);
    expect(flag(w, 'festus-owned-up')).toBe(true);
    w.rpg.quests.setStage('mq-02-tabella', 'done');
    w.rpg.quests.setStage('mq-03-lemuria', 'rite');
    setFlag(w, 'mus-held-on', true);
    const before = w.rpg.inventory.denarii;
    talk(w, 'npc-marius-fuscus', 'Yes.', 'No. He hadn’t.', 'I didn’t look.', 'still owed me a denarius', 'For walking home', 'wouldn’t let go of my bag', 'No.');
    while (!w.rpg.dialogue.view!.choices.length) w.rpg.dialogue.advance();
    expect(w.rpg.inventory.denarii).toBe(before + 1);
    expect(w.rpg.dialogue.view!.choices.map((c) => c.text)).toEqual(['No.']); // each settled once
  });

  it('hiding under the cart in the fight: Dromo is there already, and it gets into his story', () => {
    const w = world({ actors: ['npc-festus', 'npc-dromo'] });
    goTo(w, 'courier-ambush');
    talk(w, 'npc-dromo', '(Get under the cart.)', '(Get under it anyway.)');
    close(w);
    expect(flag(w, 'under-the-cart')).toBe(true);
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('ambush'); // the two men are still out there
    kill(w, 'mq01-grassator-a');
    kill(w, 'mq01-grassator-b');
    talk(w, 'npc-festus', 'Yes.', 'I’ll find him.', 'I can’t promise', 'Close his eyes');
    close(w);
    waitUntil(w, 10);
    expect(talk(w, 'npc-dromo')!.text).toContain('this one was with me');
  });

  it('stays playable without combat or NPCs: the knife-men run, the tablet is taken from the belt', () => {
    const w = world({ combat: false });
    goTo(w, 'courier-ambush');
    expect(status(w, 'mq-01-madida-capena')!.completed).toBe(true);
    expect(w.rpg.inventory.count('quest-tabella-signata')).toBe(1);
    expect(status(w, 'mq-02-tabella')!.stage).toBe('start');
  });

  it('walking off to the gate counts as agreeing to go with Festus; running 40 m off ends the fight', () => {
    const w = world({ actors: ['npc-festus'] });
    goTo(w, 'courier-ambush');
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('ambush');
    kill(w, 'mq01-grassator-a');
    goTo(w, 'circus-maximus'); // far away: the other one gives up
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('dying');
  });

  it('a save made in the ambush brings back the knife-man not beaten yet', () => {
    const w = world({ actors: ['npc-festus'] });
    goTo(w, 'courier-ambush');
    kill(w, 'mq01-grassator-a');
    w.spawned.length = 0;
    w.events.emit('save:loaded', { slot: 'a', meta: {} as never });
    expect(w.spawned.map((s) => s.opts.id)).toEqual(['mq01-grassator-b']);
    kill(w, 'mq01-grassator-b');
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('dying');
  });

  it('never stops at the dying courier: walking on to the Forum without his last words still gives the tablet', () => {
    const w = world({ actors: ['npc-festus'] });
    const deaths = record(w.events, ['actor:killed']);
    goTo(w, 'courier-ambush');
    kill(w, 'mq01-grassator-a');
    kill(w, 'mq01-grassator-b');
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('dying');
    goTo(w, 'circus-maximus'); // still dying: the player may go back
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('dying');
    goTo(w, 'miliarium-aureum');
    expect(w.rpg.inventory.count('quest-tabella-signata')).toBe(1);
    expect(flag(w, 'festus-dead')).toBe(true);
    expect(deaths.some((d) => (d.e as { victimId: string }).victimId === 'npc-festus')).toBe(true);
    expect(status(w, 'mq-01-madida-capena')).toMatchObject({ completed: true });
    expect(status(w, 'mq-02-tabella')!.running).toBe(true);
  });

  it('spawns the knife-men where the world says they wait (the Capena builder’s spots, or the fallback)', () => {
    const w = world({ actors: ['npc-festus'] });
    const at: { id: string; x: number; z: number }[] = [];
    (w.game as unknown as { combat: { spawnEnemy: (a: string, p: { x: number; z: number }, o: SpawnOptions) => unknown } }).combat.spawnEnemy = (_a, p, o) => (at.push({ id: o.id, x: p.x, z: p.z }), { id: o.id });
    goTo(w, 'courier-ambush');
    for (const which of ['a', 'b']) {
      const spot = w.rpg.locations.get(`capena-grassator-${which}`)!;
      const s = at.find((x) => x.id === `mq01-grassator-${which}`)!;
      expect(Math.hypot(s.x - spot.position.x, s.z - spot.position.z), which).toBeLessThan(1.5);
    }
  });
});

describe('what happened in the road comes back at the house (mq-01 → mq-03)', () => {
  /** Festus dying in front of the player, then his last scene played with `...picks`. */
  function dying(...picks: string[]) {
    const w = world({ actors: ['npc-festus', 'npc-helpis', 'npc-marius-fuscus'], interactions: true });
    goTo(w, 'courier-ambush');
    kill(w, 'mq01-grassator-a');
    kill(w, 'mq01-grassator-b');
    if (picks.length) {
      talk(w, 'npc-festus', 'Yes.', 'I’ll find him.', ...picks);
      close(w);
    }
    return w;
  }
  const night = (w: World) => {
    w.rpg.quests.setStage('mq-02-tabella', 'done');
    w.rpg.quests.setStage('mq-03-lemuria', 'rite');
  };
  const texts = (w: World) => w.rpg.dialogue.view!.choices.map((c) => c.text);

  it('leaving him half-way through picks up where he was: he is not asked again whether it is raining', () => {
    const w = dying();
    talk(w, 'npc-festus', 'Yes.', 'I’ll find him.');
    w.rpg.dialogue.end();
    expect(talk(w, 'npc-festus')!.nodeId).toBe('d1b');
    pick(w, 'I’ll find him.');
    pick(w, 'I’ll go and see her.');
    while (w.rpg.dialogue.view!.nodeId !== 'gone') w.rpg.dialogue.advance();
    w.rpg.dialogue.end();
    expect(status(w, 'mq-01-madida-capena')!.stage).toBe('dying');
    expect(talk(w, 'npc-festus')!.nodeId).toBe('gone'); // dead men do not start again
    pick(w, 'Close his eyes');
    close(w);
    expect(status(w, 'mq-01-madida-capena')!.completed).toBe(true);
  });

  it('he speaks first after the fight, and the view turns to him; from out of earshot the marker leads back instead', () => {
    vi.useFakeTimers();
    try {
      for (const near of [true, false]) {
        const w = world({ actors: ['npc-festus'] });
        const p = w.game.player!;
        // As in NpcManager: the prompt of a scripted (posed) NPC is off unless the quest keeps it on.
        const festus = { dead: false, interactable: { enabled: () => false } };
        (w.game as unknown as { population: unknown }).population = { get: (id: string) => (id === 'npc-festus' ? festus : undefined), pose: () => true, kill: () => (festus.dead = true) };
        goTo(w, 'courier-ambush');
        // The fake world keeps Festus at the origin: stand 3 m east of him, or 40 m.
        (p.position as Vector3).set(near ? 3 : 40, 0, 0);
        p.yaw = -Math.PI / 2; // looking away, east
        kill(w, 'mq01-grassator-a');
        kill(w, 'mq01-grassator-b');
        vi.advanceTimersByTime(3000);
        expect(w.rpg.dialogue.active).toBe(near);
        if (near) expect(Math.sin(p.yaw)).toBeCloseTo(1, 5); // looking west, at him
        else expect(p.yaw).toBe(-Math.PI / 2);
        expect(festus.interactable.enabled()).toBe(true); // he can be spoken to by hand
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('an as in his mouth: his father pays it back; the purse taken from the body can be handed over', () => {
    const w = dying('I can’t promise you that.', 'Put an as in his mouth');
    expect(flag(w, 'promised-festus')).toBeUndefined();
    w.placed.find((p) => p.id === 'content:festus-body')!.interact(w.game);
    night(w);
    const before = w.rpg.inventory.denarii;
    talk(w, 'npc-marius-fuscus', 'Yes.');
    expect(texts(w)).toEqual(['I put one there. An as.']);
    pick(w, 'I put one there. An as.');
    while (!w.rpg.dialogue.view!.choices.length) w.rpg.dialogue.advance();
    expect(w.rpg.inventory.denarii).toBeCloseTo(before + 1 / 16, 6);
    pick(w, 'Give him the six denarii');
    close(w);
    expect(w.rpg.inventory.denarii).toBeCloseTo(before + 1 / 16 - 6, 6);
    expect(flag(w, 'festus-purse')).toBe('returned');
  });

  it('no coin: the player can say so or lie, and a lie is paid for', () => {
    const w = dying('Lie still.', 'Close his eyes');
    night(w);
    const before = w.rpg.inventory.denarii;
    talk(w, 'npc-marius-fuscus', 'Yes.');
    expect(texts(w)).toEqual(['No. He hadn’t.', 'I put one there. An as. (Lie)']);
    pick(w, '(Lie)');
    close(w);
    expect(flag(w, 'festus-coin-lie')).toBe(true);
    expect(w.rpg.inventory.denarii).toBeCloseTo(before + 1 / 16, 6);
  });

  it('by day his mother will not hear it: she says to come back, and remembers that night', () => {
    const w = dying('I’ll go and see her.', 'Close his eyes');
    expect(talk(w, 'npc-helpis')!.nodeId).toBe('early');
    pick(w, 'I’ve come about Festus.');
    close(w);
    expect(talk(w, 'npc-helpis')!.nodeId).toBe('early2');
    close(w);
    w.rpg.quests.setStage('mq-02-tabella', 'done');
    expect(talk(w, 'npc-helpis')!.nodeId).toBe('h0');
    expect(w.rpg.dialogue.view!.text).toContain('It’s you again');
  });

  it('the jar from his bag and Gratus’s money for the family can be handed over, once', () => {
    const w = dying('I’ll go and see her.', 'Close his eyes');
    w.rpg.inventory.addDenarii(100);
    w.rpg.quests.setStage('mq-02-tabella', 'done');
    const before = w.rpg.inventory.denarii;
    talk(w, 'npc-helpis', 'It’s about Festus.', 'It was Festus.', 'I didn’t ask', 'Yes.', 'There’s a letter', 'Read it to her', 'Give her the jar', 'Give her the 25 denarii');
    while (!w.rpg.dialogue.view!.choices.length) w.rpg.dialogue.advance();
    expect(texts(w)).toEqual(['I have to find Gemellus.']);
    expect(flag(w, 'jar-given')).toBe(true);
    expect(w.rpg.inventory.count('quest-lagoena-falerni')).toBe(0);
    expect(w.rpg.inventory.denarii).toBe(before - 25);
  });
});

describe('mq-01: the opening conversation', () => {
  it('opens Festus’s cart conversation by itself two seconds after a new game begins, but not on a quick start or a load', () => {
    vi.useFakeTimers();
    try {
      const w = world({ actors: ['npc-festus'] });
      w.events.emit('game:started', { kind: 'quick' });
      w.events.emit('game:started', { kind: 'load' });
      vi.advanceTimersByTime(3000);
      expect(w.rpg.dialogue.active).toBe(false);
      w.events.emit('game:started', { kind: 'new' });
      vi.advanceTimersByTime(1000);
      expect(w.rpg.dialogue.active).toBe(false);
      vi.advanceTimersByTime(2000);
      expect(w.rpg.dialogue.active).toBe(true);
      expect(w.rpg.dialogue.view).toMatchObject({ npcId: 'npc-festus', nodeId: 'n0' });
      w.rpg.dialogue.end();
      // Once the player has talked, a later new-game event (or a replay) does not talk again.
      talk(w, 'npc-festus', 'Let’s go.');
      close(w);
      w.events.emit('game:started', { kind: 'new' });
      vi.advanceTimersByTime(3000);
      expect(w.rpg.dialogue.active).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

/** A world where mq-01 is done (the no-combat path) and mq-02 has begun. */
function afterArrival(o: WorldOptions = {}) {
  const w = world(o);
  w.rpg.quests.setStage('mq-01-madida-capena', 'done');
  expect(status(w, 'mq-02-tabella')!.running).toBe(true);
  return w;
}

describe('mq-02-tabella: The Sealed Tablet', () => {
  it('the desk → Gratus → Glaucus and the elbow → the Mouse → your bag → dusk → the code', () => {
    const w = afterArrival({ combat: false, actors: ['npc-gratus', 'npc-chrysippus', 'npc-philetus', 'npc-glaucus', 'npc-mus'] });
    w.rpg.dialogue.rng = { next: () => 0.01 }; // every check passes
    w.rpg.inventory.add('quest-tabella-signata');
    w.rpg.inventory.addDenarii(100);
    // The bag on the player's shoulder is Festus': his letter and the jar are in it.
    expect(w.rpg.inventory.count('quest-epistula-festi')).toBe(1);
    expect(w.rpg.inventory.count('quest-lagoena-falerni')).toBe(1);
    expect(objective(w, 'mq-02-tabella', 'castor')!.target).toEqual({ kind: 'npc', id: 'npc-chrysippus' });

    // Philetus at the shut doors only points the way; Gratus, in plain sight, is not there.
    let v = talk(w, 'npc-philetus');
    expect(v!.nodeId).toBe('n0');
    pick(w, 'strongrooms');
    close(w);
    expect(talk(w, 'npc-gratus')!.text).toContain('I’m not here');
    close(w);

    v = talk(w, 'npc-chrysippus');
    expect(v!.nodeId).toBe('n0');
    pick(w, 'looking for Gratus');
    pick(w, 'I want a man.');
    pick(w, 'He’s standing behind you.');
    pick(w, 'Show him the seal');
    close(w);
    expect(status(w, 'mq-02-tabella')!.stage).toBe('gratus');

    v = talk(w, 'npc-gratus');
    expect(v!.nodeId).toBe('day0');
    pick(w, 'in my belt');
    pick(w, 'He’s dead.');
    pick(w, 'three of them, under the arch');
    pick(w, 'a bent knife');
    pick(w, 'They took my bag.');
    pick(w, 'A shopping list.');
    pick(w, 'Nails.');
    pick(w, 'Long ones.');
    pick(w, 'All right.');
    close(w);
    expect(w.rpg.inventory.count('quest-tabella-signata')).toBe(1); // he would not take it by day
    expect(status(w, 'mq-02-tabella')!.stage).toBe('ludus');
    expect(objective(w, 'mq-02-tabella', 'ask')!.target).toEqual({ kind: 'npc', id: 'npc-glaucus' });

    // Glaucus can be told outright: no bouts, no checks, and The Oath is not started by it.
    v = talk(w, 'npc-glaucus');
    expect(v!.nodeId).toBe('mq0');
    pick(w, 'A man was killed');
    pick(w, 'Low. Under the ribs');
    pick(w, 'It stuck out.');
    close(w);
    expect(flag(w, 'clue-mus')).toBe(true);
    expect(flag(w, 'mus-elbow')).toBe(true);
    expect(status(w, 'mq-02-tabella')!.stage).toBe('mus');
    expect(status(w, 'lud-01-sacramentum')?.running ?? false).toBe(false);

    // The Mouse hears about his elbow, and hands over his key; his strongbox holds the bag.
    talk(w, 'npc-mus', 'Glaucus asked after your elbow.', 'told you for eleven years', 'You sold my shopping list?', 'Why did you have to kill him?', 'It wasn’t his bag.');
    close(w);
    expect(flag(w, 'mus-fate')).toBe('fled');
    expect(flag(w, 'list-known')).toBe(true);
    expect(flag(w, 'mus-held-on')).toBe(true);
    expect(w.rpg.inventory.count('clavis-cellae-muris')).toBe(1);
    expect(status(w, 'mq-02-tabella')!.stage).toBe('satchel');
    w.rpg.inventory.add('quest-sacculum-festi');
    w.rpg.inventory.add('quest-drachma-parthica');
    expect(status(w, 'mq-02-tabella')!.stage).toBe('dusk');

    // Not before the lamps are lit.
    expect(talk(w, 'npc-gratus')!.nodeId).toBe('notYet');
    close(w);
    waitUntil(w, 19.5);
    const before = w.rpg.inventory.denarii;
    talk(w, 'npc-gratus', '(Give him the tablet.)');
    pick(w, 'I’ve got my bag back.');
    pick(w, 'wouldn’t let go of the bag');
    pick(w, 'It was my bag.');
    pick(w, 'It’s my bag.');
    pick(w, 'only a sock in it');
    pick(w, 'The list’s been sold.');
    pick(w, 'At the pig.');
    pick(w, 'I was meant to find out.');
    pick(w, 'What does the tablet say?');
    pick(w, 'I’ll go.');
    pick(w, 'All right.');
    close(w);
    expect(status(w, 'mq-02-tabella')).toMatchObject({ completed: true, stage: 'done' });
    expect(lastJournal(w, 'mq-02-tabella')).toContain('in a code');
    expect(w.rpg.inventory.count('quest-tabella-signata')).toBe(0);
    expect(w.rpg.inventory.count('quest-sacculum-festi')).toBe(0); // evidence
    expect(w.rpg.inventory.count('quest-chirographum-gratti')).toBe(1);
    expect(w.rpg.inventory.count('quest-tessera-peregrina')).toBe(1);
    expect(w.rpg.inventory.denarii).toBe(before + 50);
    expect(flag(w, 'gratus-has-drachm')).toBe(true);
    expect(flag(w, 'mq02-delivered')).toBe(true);
    expect(status(w, 'mq-03-lemuria')).toMatchObject({ running: true, stage: 'start' });
    expect(w.rpg.quests.tracked).toBe('mq-03-lemuria');
    expect(unknownItems()).toEqual([]);
  });

  it('the desk without the seal: a box of nothing for a denarius, a “bribe” taken as rent, a failed check; each gets you past', () => {
    const start = (roll: number) => {
      const w = afterArrival({ combat: false, actors: ['npc-chrysippus'] });
      w.rpg.dialogue.rng = { next: () => roll };
      w.rpg.inventory.addDenarii(100);
      talk(w, 'npc-chrysippus', 'looking for Gratus', 'I want a man.');
      return { w, before: w.rpg.inventory.denarii };
    };
    const a = start(0.01);
    expect(a.w.rpg.dialogue.view!.choices.map((c) => c.text).join()).not.toContain('I’ll have a box'); // nobody has said there are boxes
    pick(a.w, 'Who does get to talk to him?');
    pick(a.w, 'I’ll have a box');
    pick(a.w, 'Nothing.');
    pick(a.w, 'Large.');
    pick(a.w, 'It’s my own.');
    close(a.w);
    expect(a.w.rpg.inventory.denarii).toBe(a.before - 1);
    expect(flag(a.w, 'locker')).toBe('nothing');
    expect(status(a.w, 'mq-02-tabella')!.stage).toBe('gratus');
    talk(a.w, 'npc-chrysippus', 'I’d like my nothing back.', 'All of it.');
    expect(flag(a.w, 'locker')).toBe('withdrawn');
    close(a.w);

    const b = start(0.01);
    setFlag(b.w, 'festus-room', true);
    pick(b.w, '(Bribe)');
    pick(b.w, 'The cheese from the cart');
    pick(b.w, 'No.');
    close(b.w);
    expect(b.w.rpg.inventory.denarii).toBe(b.before - 6);
    expect(status(b.w, 'mq-02-tabella')!.stage).toBe('gratus');
    // Gratus sleeps in there.
    b.w.rpg.inventory.add('quest-tabella-signata');
    b.w.rpg.quests.setStage('mq-02-tabella', 'dusk');
    waitUntil(b.w, 19.5);
    talk(b.w, 'npc-gratus', '(Give him the tablet.)', 'Can you read it?', 'I’ll go.', 'All right.', 'It’s mine.');
    close(b.w);
    expect(status(b.w, 'mq-02-tabella')!.completed).toBe(true);

    const f = start(0.999);
    pick(f.w, 'He sent me here.');
    close(f.w);
    expect(status(f.w, 'mq-02-tabella')!.stage).toBe('gratus');
  });

  it('Glaucus has Pullus show the murder on you: a practice bout with a lent sword, given back; win or lose he asks if that was it', () => {
    for (const winner of ['player', 'foe'] as const) {
      const w = afterArrival({ actors: ['npc-glaucus'] });
      w.rpg.quests.setStage('mq-02-tabella', 'ludus');
      waitUntil(w, 9);
      w.spawned.length = 0;
      talk(w, 'npc-glaucus', 'A man was killed', 'Low.', 'I wasn’t looking', 'Wait for Pullus', '(Let him try.)');
      close(w);
      expect(w.spawned.map((s) => [s.opts.id, s.opts.practice])).toEqual([['npc-pullus', true]]);
      expect(w.rpg.inventory.count('rudis')).toBe(1);
      expect(talk(w, 'npc-glaucus')!.nodeId).toBe('mqOn');
      w.rpg.dialogue.end();
      w.events.emit('combat:bout', { phase: 'end', lusio: true, winner, favor: 50 });
      expect(w.rpg.inventory.count('rudis')).toBe(0);
      expect(flag(w, 'glaucus-demo')).toBe(winner === 'player' ? 'won' : 'lost');
      expect(talk(w, 'npc-glaucus')!.nodeId).toBe('mqAfter');
      pick(w, 'elbow stuck out');
      close(w);
      expect(status(w, 'mq-02-tabella')!.stage).toBe('mus');
    }
  });

  it('Pullus beaten gets up again by himself, and hearing the name from Glaucus or walking off ends the bout: no crowd for the rest of the story', () => {
    vi.useFakeTimers();
    try {
      for (const how of ['yields', 'named', 'walk'] as const) {
        const w = afterArrival({ actors: ['npc-glaucus'] });
        w.rpg.quests.setStage('mq-02-tabella', 'ludus');
        waitUntil(w, 9);
        const pullus = { id: 'npc-pullus', status: 'active' };
        const core = {
          bout: null as null | { over: boolean; foes: Set<string> },
          get: (id: string) => (id === pullus.id ? pullus : undefined),
          disengage: vi.fn(),
          decideYielded: vi.fn((c: typeof pullus) => {
            c.status = 'active';
            core.bout!.over = true;
            w.events.emit('combat:bout', { phase: 'end', lusio: true, winner: 'player', favor: 50 });
          }),
        };
        (w.game.combat as unknown as { core: unknown }).core = core;
        talk(w, 'npc-glaucus', 'A man was killed', 'Low.', 'I wasn’t looking', 'Wait for Pullus', '(Let him try.)');
        close(w);
        core.bout = { over: false, foes: new Set([pullus.id]) };
        if (how === 'yields') {
          pullus.status = 'yielded';
          yieldTo(w, pullus.id);
          expect(core.decideYielded).not.toHaveBeenCalled();
          vi.advanceTimersByTime(2000);
          expect(core.decideYielded).toHaveBeenCalledOnce();
          expect(flag(w, 'glaucus-demo')).toBe('won');
        } else if (how === 'named') setFlag(w, 'clue-mus', true);
        else w.events.emit('location:exited', { locationId: 'ludus-magnus' } as never);
        expect(core.bout === null || core.bout.over).toBe(true);
        expect(w.rpg.inventory.count('rudis')).toBe(0);
        expect(status(w, 'mq-02-tabella')!.stage).toBe(how === 'named' ? 'mus' : 'ludus');
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('walking off the sand, or loading a save made in the demonstration, gives the sword back and leaves Glaucus to be told', () => {
    for (const how of ['walk', 'load'] as const) {
      const w = afterArrival({ actors: ['npc-glaucus'] });
      w.rpg.quests.setStage('mq-02-tabella', 'ludus');
      waitUntil(w, 9);
      talk(w, 'npc-glaucus', 'A man was killed', 'Low.', 'I wasn’t looking', 'Wait for Pullus', '(Let him try.)');
      close(w);
      if (how === 'walk') w.events.emit('location:exited', { locationId: 'ludus-magnus' } as never);
      else w.events.emit('save:loaded', { slot: 'a', meta: {} as never });
      expect(w.rpg.inventory.count('rudis')).toBe(0);
      expect(flag(w, 'glaucus-demo')).toBeUndefined();
      expect(talk(w, 'npc-glaucus')!.nodeId).toBe('mq0');
    }
    // At noon Pullus is in the barracks: Glaucus only asks you to think.
    const w = afterArrival({ actors: ['npc-glaucus'] });
    w.rpg.quests.setStage('mq-02-tabella', 'ludus');
    waitUntil(w, 12.2);
    talk(w, 'npc-glaucus', 'A man was killed', 'Low.', 'I wasn’t looking');
    expect(w.rpg.dialogue.view!.choices.map((c) => c.text)).toEqual(['Out. His elbow stuck out.']);
  });

  it('standing in the burned shop until the argument is over lets you say whose list it is; talking or leaving stops it', () => {
    vi.useFakeTimers();
    try {
      const heard = (w: World) => {
        const said: string[] = [];
        w.events.on('ui:subtitle' as never, ((e: { text: string }) => said.push(e.text)) as never);
        return said;
      };
      const w = afterArrival({ combat: false, actors: ['npc-mus'] });
      w.rpg.quests.setStage('mq-02-tabella', 'mus');
      const said = heard(w);
      goTo(w, 'taberna-collapsa');
      vi.advanceTimersByTime(20_000);
      expect(flag(w, 'mus-overheard')).toBeUndefined();
      expect(said).toContain('Nails, forty, long ones.');
      vi.advanceTimersByTime(25_000);
      expect(flag(w, 'mus-overheard')).toBe(true);
      talk(w, 'npc-mus', 'You’ve got my bag.', 'You robbed the wrong bag.', 'Who did?', 'This one.', '(Take the key.)');
      close(w);
      expect(flag(w, 'mus-fate')).toBe('fled');
      expect(flag(w, 'list-known')).toBe(true);
      expect(w.rpg.inventory.count('clavis-cellae-muris')).toBe(1);

      const w2 = afterArrival({ combat: false, actors: ['npc-mus'] });
      w2.rpg.quests.setStage('mq-02-tabella', 'mus');
      const said2 = heard(w2);
      goTo(w2, 'taberna-collapsa');
      vi.advanceTimersByTime(6000);
      const n = said2.length;
      talk(w2, 'npc-mus', 'You’ve got my bag.');
      expect(w2.rpg.dialogue.view!.choices.map((c) => c.text)).not.toContain('It’s my shopping. You robbed the wrong bag.');
      vi.advanceTimersByTime(60_000);
      expect(said2.length).toBe(n);
      expect(flag(w2, 'mus-overheard')).toBeUndefined();
      // Come back and listen from the top.
      w2.rpg.dialogue.end();
      goTo(w2, 'miliarium-aureum');
      goTo(w2, 'taberna-collapsa');
      vi.advanceTimersByTime(45_000);
      expect(flag(w2, 'mus-overheard')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('buying your own bag: he goes up when you go down, and thirty gets you a cloak as well', () => {
    const w = afterArrival({ combat: false, actors: ['npc-mus'] });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    w.rpg.inventory.addDenarii(100);
    const before = w.rpg.inventory.denarii;
    talk(w, 'npc-mus', 'You’ve got my bag.', 'How much?', 'Five.', 'That’s more.', 'Give him twenty-five denarii', 'You sold my shopping list?', '(Take the key.)');
    close(w);
    expect(w.rpg.inventory.denarii).toBe(before - 25);
    expect(flag(w, 'mus-fate')).toBe('fled');

    const w2 = afterArrival({ combat: false, actors: ['npc-mus'] });
    w2.rpg.quests.setStage('mq-02-tabella', 'mus');
    w2.rpg.inventory.addDenarii(100);
    const cloaks = w2.rpg.inventory.count('cucullus');
    talk(w2, 'npc-mus', 'You’ve got my bag.', 'It’s got a sock in it.', 'Thirty.');
    while (!w2.rpg.dialogue.view!.choices.length) w2.rpg.dialogue.advance();
    expect(w2.rpg.inventory.count('cucullus')).toBe(cloaks + 1);
  });

  it('taking the bag out of the box with the lock picked, without a word to him, moves the story on', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    w.rpg.inventory.add('quest-sacculum-festi');
    expect(status(w, 'mq-02-tabella')!.stage).toBe('dusk');
    expect(flag(w, 'mus-fate')).toBe('fled');
    expect(w.engaged).toEqual([]);
  });

  it('Auctus can name the Mouse too, and the street gossip does', () => {
    const w = afterArrival({ combat: false, actors: ['npc-auctus'] });
    w.rpg.dialogue.rng = { next: () => 0.01 };
    w.rpg.quests.setStage('mq-02-tabella', 'ludus');
    talk(w, 'npc-auctus', 'Low, and up');
    close(w);
    expect(flag(w, 'clue-mus')).toBe(true);
    expect(status(w, 'mq-02-tabella')!.stage).toBe('mus');
  });

  it('Mus in the burned taberna: a fight with two knife-men; a yield is provisional, the player decides (spare) or he dies', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    talk(w, 'npc-mus', '(Draw your sword.)');
    expect(w.rpg.dialogue.view).toBeNull(); // attack() ended the talk
    expect(w.engaged).toEqual(['npc-mus']);
    expect(w.spawned.map((s) => s.opts.id)).toEqual(['mq02-knife-a', 'mq02-knife-b']);
    yieldTo(w, 'npc-mus');
    expect(flag(w, 'mus-fate')).toBeUndefined(); // provisional: the player has not chosen yet
    expect(status(w, 'mq-02-tabella')!.stage).toBe('mus');
    w.events.emit('combat:yieldChoice', { actorId: 'npc-mus', choice: 'spare' });
    expect(flag(w, 'mus-fate')).toBe('spared');
    expect(status(w, 'mq-02-tabella')!.stage).toBe('satchel');
    // Beaten, he gives up the key.
    talk(w, 'npc-mus');
    close(w);
    expect(w.rpg.inventory.count('clavis-cellae-muris')).toBe(1);

    const w2 = afterArrival({ actors: ['npc-mus'], engage: true });
    w2.rpg.quests.setStage('mq-02-tabella', 'mus');
    talk(w2, 'npc-mus', '(Draw your sword.)');
    kill(w2, 'npc-mus');
    expect(w2.rpg.dialogue.flags.get('mus-fate')).toBe('killed');
  });

  it('Mus: yield then kill is killed (the yield alone decides nothing)', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    talk(w, 'npc-mus', '(Draw your sword.)');
    yieldTo(w, 'npc-mus');
    expect(flag(w, 'mus-fate')).toBeUndefined();
    w.events.emit('combat:yieldChoice', { actorId: 'npc-mus', choice: 'kill' });
    expect(flag(w, 'mus-fate')).toBe('killed');
    expect(status(w, 'mq-02-tabella')!.stage).toBe('satchel');
  });

  it('Mus: yield then a kill blow (actor:killed) is killed', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    talk(w, 'npc-mus', '(Draw your sword.)');
    yieldTo(w, 'npc-mus');
    kill(w, 'npc-mus');
    expect(flag(w, 'mus-fate')).toBe('killed');
  });

  it('Mus: yield then spare, rob or arrest is spared; the key is his to give', () => {
    for (const choice of ['spare', 'rob', 'arrest'] as const) {
      const w = afterArrival({ actors: ['npc-mus'], engage: true });
      w.rpg.quests.setStage('mq-02-tabella', 'mus');
      talk(w, 'npc-mus', '(Draw your sword.)');
      yieldTo(w, 'npc-mus');
      w.events.emit('combat:yieldChoice', { actorId: 'npc-mus', choice });
      expect(flag(w, 'mus-fate')).toBe('spared');
      expect(w.rpg.inventory.count('clavis-cellae-muris')).toBe(1);
    }
  });

  it('Mus: yield then walk out of the taberna is spared', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    goTo(w, 'taberna-collapsa');
    talk(w, 'npc-mus', '(Draw your sword.)');
    yieldTo(w, 'npc-mus');
    expect(flag(w, 'mus-fate')).toBeUndefined();
    goTo(w, 'circus-maximus'); // leaves the taberna with him yielded and undecided
    expect(flag(w, 'mus-fate')).toBe('spared');
    expect(status(w, 'mq-02-tabella')!.stage).toBe('satchel');
  });

  it('Mus: yield then step out of his corner into the taberna is spared; staying inside the taberna is not', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    // The corner (mus-latebra) is a conditional place, not in the test world: its exit is emitted directly.
    goTo(w, 'taberna-collapsa');
    talk(w, 'npc-mus', '(Draw your sword.)');
    yieldTo(w, 'npc-mus');
    expect(flag(w, 'mus-fate')).toBeUndefined();
    w.events.emit('location:exited', { locationId: 'mus-latebra' }); // out of his corner, still in the taberna
    expect(flag(w, 'mus-fate')).toBe('spared');
  });

  it('Mus: an exit event from the taberna while the player is still inside it leaves him undecided', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    goTo(w, 'taberna-collapsa');
    talk(w, 'npc-mus', '(Draw your sword.)');
    yieldTo(w, 'npc-mus');
    w.events.emit('location:exited', { locationId: 'taberna-collapsa' }); // still inside: the handler checks the player's place
    expect(flag(w, 'mus-fate')).toBeUndefined();
    expect(status(w, 'mq-02-tabella')!.stage).toBe('mus');
  });

  it('Mus: a yielded Mus who gets up again (released by combat, no event) is not spared when the player walks out', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    goTo(w, 'taberna-collapsa');
    talk(w, 'npc-mus', '(Draw your sword.)');
    yieldTo(w, 'npc-mus');
    // The combat core's live status: CombatCore.releaseYielded sets it back to 'active' and emits nothing.
    let liveStatus = 'yielded';
    (w.game.combat as unknown as Record<string, unknown>).core = { get: (id: string) => (id === 'npc-mus' ? { id, status: liveStatus } : undefined) };
    liveStatus = 'active';
    goTo(w, 'circus-maximus');
    expect(flag(w, 'mus-fate')).toBeUndefined();
    expect(w.rpg.inventory.count('clavis-cellae-muris')).toBe(0);
  });

  it('Mus: yield, then staying inside the taberna leaves him undecided', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    goTo(w, 'taberna-collapsa');
    talk(w, 'npc-mus', '(Draw your sword.)');
    yieldTo(w, 'npc-mus');
    goTo(w, 'taberna-collapsa');
    expect(flag(w, 'mus-fate')).toBeUndefined();
    expect(status(w, 'mq-02-tabella')!.stage).toBe('mus');
  });

  it('Mus: a kill decided in the fight is not changed when the player walks out later', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    goTo(w, 'taberna-collapsa');
    talk(w, 'npc-mus', '(Draw your sword.)');
    yieldTo(w, 'npc-mus');
    w.events.emit('combat:yieldChoice', { actorId: 'npc-mus', choice: 'kill' });
    goTo(w, 'circus-maximus');
    expect(flag(w, 'mus-fate')).toBe('killed');
  });

  it('Mus: a sparing decided in the fight is not changed when the player walks out later', () => {
    const w = afterArrival({ actors: ['npc-mus'], engage: true });
    w.rpg.quests.setStage('mq-02-tabella', 'mus');
    goTo(w, 'taberna-collapsa');
    talk(w, 'npc-mus', '(Draw your sword.)');
    yieldTo(w, 'npc-mus');
    w.events.emit('combat:yieldChoice', { actorId: 'npc-mus', choice: 'spare' });
    goTo(w, 'circus-maximus');
    expect(flag(w, 'mus-fate')).toBe('spared');
    expect(w.rpg.inventory.count('clavis-cellae-muris')).toBe(1);
  });

  it('AC-18: Castor’s cella is shut on the Lemuria (the aedituus refuses) and open on a later day: an offering gives its blessing', () => {
    const w = world({ combat: false, actors: ['npc-philetus'] });
    w.rpg.hooks.templesClosed = () => true; // the calendar's rule on the Lemuria (the flow module wires it)
    w.rpg.inventory.add('libum', 2);
    let v = talk(w, 'npc-philetus');
    expect(v!.nodeId).toBe('shut');
    expect(v!.choices.some((c) => c.text.includes('offering'))).toBe(true);
    pick(w, 'Make an offering?');
    expect(w.rpg.dialogue.view!.text).toContain('come back tomorrow');
    w.rpg.dialogue.end();
    expect(w.rpg.devotion.prayAtTemple('temple-castor-pollux', { itemId: 'libum' })).toMatchObject({ ok: false, reason: 'closed' });
    w.game.time.advanceHours(24); // 14 May: the Lemuria is over
    w.rpg.hooks.templesClosed = () => false;
    const pietas = w.rpg.sheet.vitals.get('pietas').current;
    v = talk(w, 'npc-philetus');
    expect(v!.nodeId).toBe('open');
    pick(w, 'make an offering');
    pick(w, 'honey cake');
    close(w);
    expect(w.rpg.sheet.vitals.get('pietas').current).toBe(pietas + 10);
    expect(w.rpg.inventory.count('libum')).toBe(1);
    expect(w.rpg.sheet.hasCondition('benedictio-castores')).toBe(true);
  });
});

describe('people the main quest cannot do without', () => {
  it('cannot be killed: nobody else gives what they give', () => {
    const w = world();
    for (const id of ['npc-chrysippus', 'npc-horrearius', 'npc-mardonius']) expect(w.rpg.npcs.get(id)?.essential, id).toBe(true);
  });
});

describe('mq-03-lemuria: Beans for the Dead', () => {
  function lemuria(o: WorldOptions = {}) {
    const w = afterArrival({ combat: false, interactions: true, actors: ['npc-helpis', 'npc-marius-fuscus', 'npc-gemellus', 'npc-gratus'], ...o });
    w.rpg.quests.setStage('mq-02-tabella', 'done');
    expect(status(w, 'mq-03-lemuria')!.stage).toBe('start');
    return w;
  }

  it('a save made during the rite plays it again when loaded (its timers are not saved), once', () => {
    vi.useFakeTimers();
    try {
      const w = lemuria();
      waitUntil(w, 21);
      goTo(w, 'insula-mariorum');
      w.rpg.quests.setStage('mq-03-lemuria', 'rite');
      waitUntil(w, 23.5);
      vi.advanceTimersByTime(20_000);
      const saved = JSON.parse(JSON.stringify(w.rpg.quests.serialize()));
      // In the same page: the timers of the first performance are still running, and must not end the second.
      w.rpg.quests.restore(saved);
      w.events.emit('save:loaded', { slot: 'a', meta: {} as never });
      vi.advanceTimersByTime(25_000);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('rite');
      vi.advanceTimersByTime(20_000);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('clues');
      // In a fresh page: no timers at all.
      vi.clearAllTimers();
      w.rpg.quests.restore(JSON.parse(JSON.stringify(saved)));
      w.events.emit('save:loaded', { slot: 'a', meta: {} as never });
      vi.advanceTimersByTime(45_000);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('clues');
    } finally {
      vi.useRealTimers();
    }
  });

  it('the house → Helpis → the midnight rite → two clues → Gemellus’s key → warn Gratus → “Tomorrow, the Column.”', () => {
    vi.useFakeTimers();
    try {
      const w = lemuria();
      w.rpg.dialogue.rng = { next: () => 0.01 };
      setFlag(w, 'promised-festus', true);
      waitUntil(w, 21);
      goTo(w, 'insula-mariorum');
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('family');

      let v = talk(w, 'npc-helpis');
      expect(v!.nodeId).toBe('h0');
      pick(w, 'It’s about Festus.');
      pick(w, 'It was Festus. I was with him.');
      pick(w, 'I didn’t ask him.');
      pick(w, 'No. I stayed with him');
      expect(flag(w, 'helpis-told')).toBe('truth');
      pick(w, 'There’s a letter.');
      pick(w, 'Read it to her');
      expect(w.rpg.inventory.count('quest-epistula-festi')).toBe(0);
      expect(flag(w, 'letter-given')).toBe(true);
      pick(w, 'Give her the jar');
      pick(w, 'I have to find Gemellus.');
      pick(w, 'something that only Gemellus can read');
      pick(w, 'Where would he go?');
      pick(w, 'I’ll stay.');
      close(w);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('rite');

      // Midnight: the rite plays out over some forty seconds, then the clues.
      waitUntil(w, 23.5);
      vi.advanceTimersByTime(45_000);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('clues');
      expect(w.placed.filter((p) => p.id.startsWith('content:clue-')).length).toBe(3);
      w.placed.find((p) => p.id === 'content:clue-cloak')!.interact(w.game);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('clues');
      // Helpis tells where Gemellus works: that counts as the second clue.
      talk(w, 'npc-helpis', 'Where would he go?');
      close(w);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('gemellus');
      expect(w.placed.some((p) => p.id.startsWith('content:clue-'))).toBe(false);

      // Gemellus: the letter is proof enough; the key, and the decoded message.
      v = talk(w, 'npc-gemellus');
      expect(v!.nodeId).toBe('g0');
      pick(w, 'He thought you were Festus');
      pick(w, 'Four is still the number');
      expect(w.rpg.inventory.count('quest-clavis-cifrae')).toBe(1);
      pick(w, 'She can’t read');
      // He writes out a message he has not been shown: he had one too, and told nobody.
      pick(w, 'locked in a box');
      pick(w, 'I never showed it to you');
      pick(w, 'Who did you tell?');
      pick(w, 'Did you go?');
      expect(flag(w, 'gemellus-confessed')).toBe(true);
      pick(w, 'Who was he?');
      pick(w, '(Say nothing.)');
      pick(w, 'What are you hiding from?');
      pick(w, 'How could you tell?');
      pick(w, 'Who was the man?');
      expect(flag(w, 'gemellus-saw-forger')).toBe(true);
      pick(w, 'Did you copy it?');
      pick(w, 'made your bed up');
      pick(w, 'That you’re all right.');
      close(w);
      expect(flag(w, 'gemellus-revealed')).toBe(true);
      expect(flag(w, 'gemellus-home')).toBe(true);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('warn');
      expect(w.rpg.inventory.count('quest-nuntius-festi')).toBe(1);

      // Gratus: the high place is the Column.
      const before = w.rpg.inventory.denarii;
      v = talk(w, 'npc-gratus');
      expect(v!.nodeId).toBe('warn0');
      pick(w, 'Show him Festus’s message');
      pick(w, 'Which one?');
      pick(w, 'Where will Caesar be standing?');
      pick(w, 'How high');
      pick(w, 'How much have you got?');
      pick(w, 'All right.');
      expect(w.rpg.inventory.count('piper')).toBe(1);
      // His last sentence is his own: the next chapter, which puts him in Trajan's Forum, waits until he has said it.
      while (w.rpg.dialogue.view!.nodeId !== 'warnEnd') w.rpg.dialogue.advance();
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('warn');
      close(w);
      expect(status(w, 'mq-03-lemuria')).toMatchObject({ completed: true, stage: 'done' });
      expect(lastJournal(w, 'mq-03-lemuria')).toContain('Column');
      expect(w.rpg.inventory.denarii).toBe(before + 40);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the pot: three bangs bring him to the corner; it rests between them; the street answers', () => {
    vi.useFakeTimers();
    try {
      const w = lemuria();
      const said = record(w.events, ['ui:subtitle']);
      waitUntil(w, 21);
      goTo(w, 'insula-mariorum');
      w.rpg.quests.setStage('mq-03-lemuria', 'rite');
      waitUntil(w, 23.5);
      const pot = () => w.placed.find((p) => p.id === 'content:mq03-pot');
      vi.advanceTimersByTime(17_000);
      expect(pot()).toBeUndefined();
      vi.advanceTimersByTime(1_500);
      expect(pot()).toBeDefined();
      pot()!.interact(w.game);
      pot()!.interact(w.game); // too soon: the pot is still ringing
      expect(w.rpg.quests.state('mq-03-lemuria')!.vars.bangs).toBe(1);
      expect(flag(w, 'pot-banged')).toBe(true);
      vi.advanceTimersByTime(2_300);
      pot()!.interact(w.game);
      vi.advanceTimersByTime(2_300);
      pot()!.interact(w.game);
      // He is at the corner, and nobody is banging anything.
      expect(pot()).toBeUndefined();
      const texts = said.map((x) => (x.e as { text: string }).text);
      expect(texts).toContain('Not over here! I’ve only just got rid of mine!');
      expect(texts.at(-1)).toBe('Go on. Go on, get out!');
      vi.advanceTimersByTime(8_500);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('clues');
      // The timers of the slow version do nothing now.
      const n = said.length;
      vi.advanceTimersByTime(30_000);
      expect(said.length).toBe(n);
      expect(talk(w, 'npc-gemellus')!.text).toContain('the person with the pot');
      close(w);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the rite waits for midnight at the house; a threat gets the key too', () => {
    vi.useFakeTimers();
    try {
      const w = lemuria();
      w.rpg.dialogue.rng = { next: () => 0.01 };
      w.rpg.quests.setStage('mq-03-lemuria', 'rite');
      waitUntil(w, 23.5); // midnight, but the player is elsewhere
      vi.advanceTimersByTime(45_000);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('rite');
      goTo(w, 'insula-mariorum');
      vi.advanceTimersByTime(45_000);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('clues');
      for (const id of ['clue-beans', 'clue-ink']) w.placed.find((p) => p.id === `content:${id}`)!.interact(w.game);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('gemellus');
      talk(w, 'npc-gemellus', 'You look just like him', 'Give me the key');
      close(w);
      expect(w.rpg.inventory.count('quest-clavis-cifrae')).toBe(1);
      expect(status(w, 'mq-03-lemuria')!.stage).toBe('warn');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('lud-01-sacramentum: The Oath', () => {
  function ludusWorld(o: WorldOptions = {}) {
    const w = world({ actors: ['npc-pullus'], engage: true, ...o });
    w.rpg.quests.restore({}); // only the Ludus thread here
    return w;
  }

  it('signs on as a guest, draws the kit, beats Pullus and Auctus (after a loss), spares Nereus (after a refused missio) and is patched up', () => {
    const w = ludusWorld();
    const v = talk(w, 'npc-glaucus');
    expect(v!.nodeId).toBe('n0');
    expect(status(w, 'lud-01-sacramentum')?.running ?? false).toBe(false); // a greeting starts nothing
    pick(w, 'To fight on your sand.');
    expect(status(w, 'lud-01-sacramentum')!.running).toBe(true); // asking to fight does
    const cost = w.rpg.dialogue.view!;
    expect(cost.choices.map((c) => c.text)).toContain('Tell me exactly what the oath costs.'); // the crossroad shows its price
    pick(w, 'As a guest.');
    close(w);
    expect(status(w, 'lud-01-sacramentum')!.stage).toBe('kit');
    expect(flag(w, 'ludus-status')).toBe('guest');
    expect(w.rpg.standing.infamia).toBe(0);
    expect(w.rpg.factions.isMember('ludus-magnus')).toBe(false);

    expect(talk(w, 'npc-asiaticus')!.nodeId).toBe('needKit');
    close(w);
    talk(w, 'npc-successus', 'The scutum.');
    close(w);
    expect(w.rpg.inventory.count('rudis')).toBe(1);
    expect(w.rpg.inventory.count('scutum-ludi')).toBe(1);
    expect(status(w, 'lud-01-sacramentum')!.stage).toBe('bout1');

    // Bout 1: Pullus is already in the world, so combat turns him.
    const purse0 = w.rpg.inventory.denarii;
    talk(w, 'npc-asiaticus', 'Ready.');
    close(w);
    expect(w.engaged).toEqual(['npc-pullus']);
    expect(w.rpg.inventory.equipped('mainHand')).toBe('rudis');
    expect(w.rpg.inventory.equipped('offHand')).toBe('scutum-ludi');
    expect(talk(w, 'npc-asiaticus')!.nodeId).toBe('calls'); // a bout is on
    w.rpg.dialogue.end();
    yieldTo(w, 'npc-pullus');
    expect(status(w, 'lud-01-sacramentum')!.stage).toBe('bout2');
    expect(w.rpg.inventory.denarii).toBe(purse0 + 3); // the practice-bout fee

    // Bout 2: Auctus (a thraex in practice arms); the player is beaten once first.
    talk(w, 'npc-asiaticus', 'Ready.');
    close(w);
    expect(w.spawned.at(-1)).toMatchObject({ archetype: 'thraex', opts: { id: 'npc-auctus', practice: true, profile: { weapon: 'sica-lusoria' } } });
    w.rpg.quests.flags.set('ludus-send-to', 'pig');
    yieldTo(w, 'player');
    expect(flag(w, 'ludus-boy-sent')).toBe(true); // Celer's boy is off to say you are dead
    expect(status(w, 'lud-01-sacramentum')!.stage).toBe('bout2');
    expect(w.rpg.sheet.hasCondition('injured')).toBe(true); // a lusio injury lasts one game hour, not a day
    w.game.time.advanceHours(1.2);
    expect(w.rpg.sheet.hasCondition('injured')).toBe(false);
    talk(w, 'npc-asiaticus', 'Ready.');
    close(w);
    kill(w, 'npc-auctus'); // practice arms: a knockout
    expect(status(w, 'lud-01-sacramentum')!.stage).toBe('bout3');

    // After the bout Auctus names the Mouse.
    expect(talk(w, 'npc-auctus')!.nodeId).toBe('a0');
    w.rpg.dialogue.end();

    // Bout 3: Nereus the boss. The player yields: the crowd (favor 30) refuses → the doctor stops it; an hour's rest.
    talk(w, 'npc-asiaticus', 'Ready.');
    close(w);
    expect(w.spawned.at(-1)).toMatchObject({ archetype: 'retiarius', opts: { id: 'npc-nereus', boss: 'boss-nereus', practice: true, profile: { health: 260 } } });
    Object.assign(w.game, { rng: { fork: () => ({ next: () => 0.99 }) } });
    yieldTo(w, 'player');
    expect(flag(w, 'lud01-favor')).toBe(30);
    expect(status(w, 'lud-01-sacramentum')!.stage).toBe('bout3');
    expect(talk(w, 'npc-asiaticus')!.nodeId).toBe('rest');
    w.rpg.dialogue.end();
    w.game.time.advanceHours(1.2);
    talk(w, 'npc-asiaticus', 'Ready.');
    close(w);
    yieldTo(w, 'npc-nereus');
    expect(status(w, 'lud-01-sacramentum')!.stage).toBe('missio');

    // Nereus kneels, finger raised: spare him (Mitte!).
    const pietas = w.rpg.sheet.vitals.get('pietas').current;
    const before = w.rpg.inventory.denarii;
    expect(talk(w, 'npc-nereus')!.nodeId).toBe('m0');
    pick(w, 'Spare him');
    close(w);
    expect(w.rpg.sheet.vitals.get('pietas').current).toBe(pietas + 5);
    expect(flag(w, 'nereus-spared')).toBe(true);
    expect(status(w, 'lud-01-sacramentum')).toMatchObject({ completed: true, stage: 'done' });
    expect(w.rpg.inventory.denarii).toBe(before + Math.round(arenaPurse(30, 30)));
    expect(w.rpg.inventory.count('rudis')).toBe(0); // the armory has its wood back
    expect(w.rpg.factions.reputation('ludus-magnus')).toBeGreaterThanOrEqual(10);
    expect(w.rpg.sheet.skillXp('blades')).toBeGreaterThan(0);
    expect(lastJournal(w, 'lud-01-sacramentum')).toContain('Hermippus');

    // The physician patches the player up and sends them to rest until the lamps are lit.
    const notes = record(w.events, ['rpg:notify']);
    w.rpg.sheet.applyCondition('injured');
    const h = talk(w, 'npc-hermippus');
    expect(h!.nodeId).toBe('patch');
    close(w);
    expect(w.rpg.sheet.hasCondition('injured')).toBe(false);
    expect(notes.some((n) => String((n.e as { text: string }).text).includes('Press T'))).toBe(true);
    expect(unknownItems()).toEqual([]);
  });

  it('swearing the oath costs Infamia +20 and makes a tiro; a spared player is paid half and the quest ends', () => {
    const w = ludusWorld();
    w.rpg.quests.start('lud-01-sacramentum');
    talk(w, 'npc-glaucus', 'To fight on your sand.', 'I’ll swear the oath.', 'To be burned, bound');
    close(w);
    expect(flag(w, 'ludus-status')).toBe('auctoratus');
    expect(w.rpg.standing.infamia).toBeGreaterThanOrEqual(20);
    expect(w.rpg.factions.isMember('ludus-magnus')).toBe(true);
    expect(status(w, 'lud-01-sacramentum')!.stage).toBe('kit');

    // Straight to Nereus with the player's own shield, then a yield the crowd spares (favor ≥ 50 always).
    w.rpg.inventory.add('parma');
    w.rpg.inventory.equip('parma');
    talk(w, 'npc-successus', 'my own shield');
    close(w);
    expect(w.rpg.inventory.count('rudis')).toBe(1);
    expect(w.rpg.inventory.count('scutum-ludi')).toBe(0);
    w.rpg.quests.setStage('lud-01-sacramentum', 'bout3');
    setFlag(w, 'arena.favor', 80);
    talk(w, 'npc-asiaticus', 'Ready.');
    close(w);
    const before = w.rpg.inventory.denarii;
    const store = new Map<string, unknown>();
    (w.game as unknown as { life: unknown }).life = { store: { set: (k: string, v: unknown) => store.set(k, v) } };
    yieldTo(w, 'player');
    // The quest is over: the life module's clock heals the bout's injury in an hour, not the quest's.
    expect(store.get(LUSIO_CURE)).toBeCloseTo(w.game.time.totalHours + 1, 5);
    expect(status(w, 'lud-01-sacramentum')).toMatchObject({ completed: true, stage: 'done' });
    expect(w.rpg.inventory.denarii).toBe(before + Math.round(arenaPurse(30, 80) / 2));
    expect(lastJournal(w, 'lud-01-sacramentum')).toContain('Hermippus');
  });

  it('keeps the practice arms in the armory whenever the player leaves the Ludus and gives them back on re-entry', () => {
    const w = ludusWorld({ actors: [] });
    w.rpg.quests.start('lud-01-sacramentum');
    w.rpg.quests.setStage('lud-01-sacramentum', 'kit');
    goTo(w, 'ludus-magnus');
    talk(w, 'npc-successus', 'The parmula.');
    close(w);
    expect(w.rpg.inventory.count('parmula-ludi')).toBe(1);
    goTo(w, 'circus-maximus'); // leaves the Ludus
    expect(w.rpg.inventory.count('rudis')).toBe(0);
    expect(w.rpg.inventory.count('parmula-ludi')).toBe(0);
    goTo(w, 'ludus-magnus');
    expect(w.rpg.inventory.count('rudis')).toBe(1);
    expect(w.rpg.inventory.count('parmula-ludi')).toBe(1);
  });

  it('is only offered: walking in starts nothing, asking Glaucus to fight does; the arena’s own yield prompt can decide the missio', () => {
    const w = ludusWorld({ actors: [] });
    goTo(w, 'ludus-magnus');
    expect(status(w, 'lud-01-sacramentum')?.running ?? false).toBe(false);
    talk(w, 'npc-glaucus', 'To fight on your sand.');
    w.rpg.dialogue.end();
    expect(status(w, 'lud-01-sacramentum')!.running).toBe(true);
    w.rpg.quests.setStage('lud-01-sacramentum', 'missio');
    w.events.emit('content:missio', { spared: false });
    expect(status(w, 'lud-01-sacramentum')!.completed).toBe(true);
  });

  it('plays through without a combat module: the referee calls each bout on points', () => {
    const w = ludusWorld({ combat: false, actors: [] });
    talk(w, 'npc-glaucus', 'To fight on your sand.', 'As a guest.');
    close(w);
    talk(w, 'npc-successus', 'The scutum.');
    close(w);
    for (let i = 0; i < 3; i++) {
      talk(w, 'npc-asiaticus', 'Ready.');
      close(w);
    }
    expect(status(w, 'lud-01-sacramentum')!.stage).toBe('missio');
    talk(w, 'npc-nereus', 'Spare him');
    close(w);
    expect(status(w, 'lud-01-sacramentum')!.completed).toBe(true);
  });
});

describe('misc-meta-sudans-rixa: Brawl at the Fountain', () => {
  function rixaWorld(o: WorldOptions = {}) {
    const w = world(o);
    w.rpg.quests.restore({});
    w.rpg.quests.start('lud-01-sacramentum');
    w.rpg.quests.setStage('lud-01-sacramentum', 'done'); // the Ludus is behind us
    waitUntil(w, 17); // the way back from the Ludus, after the wait
    goTo(w, 'meta-sudans');
    return w;
  }

  it('takes a side; knock out or make yield the other side’s three brawlers (no deaths); the watch asks who started it', () => {
    const w = rixaWorld({ actors: ['npc-verecundus'] });
    expect(status(w, 'misc-meta-sudans-rixa')).toMatchObject({ running: true, stage: 'start' });
    talk(w, 'npc-bassulus', 'The big shield wins');
    close(w);
    expect(flag(w, 'rixa-side')).toBe('scutarii');
    expect(status(w, 'misc-meta-sudans-rixa')!.stage).toBe('rixa');
    const foes = w.spawned.filter((s) => !s.opts.tags?.includes('rixa-ally'));
    expect(foes.map((s) => [s.archetype, s.opts.id, s.opts.brawl])).toEqual([
      ['collegium-bruiser', 'npc-anicetus', true],
      ['ebrius-rixator', 'rixa-parm-a', true],
      ['ebrius-rixator', 'rixa-parm-b', true],
    ]);
    expect(w.spawned.filter((s) => s.opts.hostile === false)).toHaveLength(2); // two fans on the player's side

    yieldTo(w, 'rixa-parm-a');
    kill(w, 'rixa-parm-b'); // fists knock out
    kill(w, 'rixa-scut-a'); // an ally: no count
    expect(objective(w, 'misc-meta-sudans-rixa', 'ko')!.count).toBe(2);
    kill(w, 'npc-anicetus');
    expect(status(w, 'misc-meta-sudans-rixa')!.stage).toBe('after');

    // The optio: the player egged it on, so there is a fine unless it is talked down.
    talk(w, 'npc-verecundus', 'I did.');
    close(w);
    expect(w.rpg.crime.bounty()).toBe(10);
    expect(status(w, 'misc-meta-sudans-rixa')).toMatchObject({ completed: true, stage: 'done' });
    expect(flag(w, 'rixa-outcome')).toBe('won');
    expect(w.rpg.inventory.count('vinum-falernum')).toBe(1);
    expect(w.rpg.standing.fame('dist-vallis-colossei')).toBe(5);
  });

  it('the rival leader who already stands at the fountain is engaged where he is, never cloned under his own id', () => {
    const w = rixaWorld({ actors: ['npc-anicetus', 'npc-bassulus'], engage: true });
    talk(w, 'npc-bassulus', 'The big shield wins');
    close(w);
    expect(w.engaged).toEqual(['npc-anicetus']);
    const ids = w.spawned.map((s) => s.opts.id);
    expect(ids).not.toContain('npc-anicetus');
    expect(ids.filter((id) => id === 'npc-anicetus' || id === 'npc-bassulus')).toEqual([]);
    yieldTo(w, 'rixa-parm-a');
    kill(w, 'rixa-parm-b');
    kill(w, 'npc-anicetus'); // the engaged NPC, by his own id
    expect(status(w, 'misc-meta-sudans-rixa')!.stage).toBe('after');

    // A combat module that cannot turn an NPC: a stand-in with its own id, never a second npc-anicetus.
    const w2 = rixaWorld({ actors: ['npc-anicetus'] });
    talk(w2, 'npc-bassulus', 'The big shield wins');
    close(w2);
    expect(w2.spawned.map((s) => s.opts.id)).toContain('npc-anicetus~foe');
    expect(w2.spawned.map((s) => s.opts.id)).not.toContain('npc-anicetus');
    kill(w2, 'npc-anicetus~foe');
    kill(w2, 'rixa-parm-a');
    kill(w2, 'rixa-parm-b');
    expect(status(w2, 'misc-meta-sudans-rixa')!.stage).toBe('after');
  });

  it('gone off in the middle of it and come back: whoever is not down is at it again', () => {
    const w = rixaWorld();
    talk(w, 'npc-bassulus', 'The big shield wins');
    close(w);
    const first = w.spawned.length;
    expect(first).toBeGreaterThan(1);
    kill(w, 'rixa-parm-a');
    goTo(w, 'shrine-venus-cloacina');
    goTo(w, 'meta-sudans');
    const back = w.spawned.slice(first).map((s) => s.opts.id!.split('~')[0]);
    expect(back).toContain('rixa-parm-b');
    expect(back).not.toContain('rixa-parm-a');
    kill(w, 'rixa-parm-b');
    kill(w, 'npc-anicetus');
    expect(status(w, 'misc-meta-sudans-rixa')!.stage).toBe('after');
  });

  it('a Rhetoric check calms them (peacemaker), walking away does nothing, a failed check starts the brawl', () => {
    const w = rixaWorld();
    w.rpg.dialogue.rng = { next: () => 0.01 };
    talk(w, 'npc-anicetus', 'Who’s cooking tonight');
    close(w);
    expect(status(w, 'misc-meta-sudans-rixa')).toMatchObject({ completed: true, stage: 'done-peace' });
    expect(w.rpg.factions.reputation('plebs')).toBeGreaterThan(0);

    const w2 = rixaWorld();
    talk(w2, 'npc-bassulus', 'I’m not in this');
    close(w2);
    expect(status(w2, 'misc-meta-sudans-rixa')).toMatchObject({ completed: true, stage: 'done-walked' });

    const w3 = rixaWorld();
    w3.rpg.dialogue.rng = { next: () => 0.99 };
    talk(w3, 'npc-anicetus', 'Who’s cooking tonight');
    close(w3);
    expect(status(w3, 'misc-meta-sudans-rixa')!.stage).toBe('rixa');
    expect(flag(w3, 'rixa-side')).toBe('scutarii'); // the cup came from the thraex fan: the player is with the butcher
    expect(flag(w3, 'threw-first-punch')).toBe(false);
  });

  it('drawing steel makes it assault and fails the quest; yielding costs a tenth of the purse and ends the fight', () => {
    const w = rixaWorld();
    talk(w, 'npc-bassulus', 'The big shield wins');
    close(w);
    w.events.emit('crime:committed', { crime: 'vis', witnessed: true, bounty: 40 });
    expect(status(w, 'misc-meta-sudans-rixa')).toMatchObject({ failed: true, stage: 'fail' });

    const w2 = rixaWorld();
    talk(w2, 'npc-anicetus', 'The small one');
    close(w2);
    const before = w2.rpg.inventory.denarii;
    yieldTo(w2, 'player');
    expect(status(w2, 'misc-meta-sudans-rixa')!.stage).toBe('after');
    expect(w2.rpg.inventory.denarii).toBeCloseTo(before * 0.9, 1);
    goTo(w2, 'circus-maximus'); // slips away before the patrol arrives
    expect(status(w2, 'misc-meta-sudans-rixa')).toMatchObject({ completed: true, stage: 'done' });
    expect(flag(w2, 'rixa-outcome')).toBe('beaten');
    expect(w2.rpg.inventory.count('vinum-falernum')).toBe(0);
  });

  it('is armed only on the way back from the Ludus: before lud-01 or outside the evening the fountain is quiet', () => {
    const w = world();
    w.rpg.quests.restore({});
    waitUntil(w, 17);
    goTo(w, 'meta-sudans');
    expect(status(w, 'misc-meta-sudans-rixa')!.running).toBe(false);
  });
});

describe('misc-lemuria-fabae: Black Beans', () => {
  /** Florus' job accepted; the player waits out the midnight rite in his stairwell. */
  function accepted(o: WorldOptions = {}) {
    const w = world({ combat: false, actors: ['npc-florus', 'npc-thallusa'], ...o });
    w.rpg.quests.restore({});
    w.rpg.dialogue.rng = { next: () => 0.01 };
    const v = talk(w, 'npc-florus');
    expect(v!.nodeId).toBe('offer');
    pick(w, 'Maybe it isn’t him.');
    pick(w, 'All right. I’ll look for you.');
    close(w);
    expect(status(w, 'misc-lemuria-fabae')).toMatchObject({ running: true, stage: 'start' });
    return w;
  }

  /** Watch from the stair after the rite, see Thallusa, follow her to the lean-to by the compitum. */
  function followed(w: World) {
    goTo(w, 'insula-tuccii');
    waitUntil(w, 1);
    expect(status(w, 'misc-lemuria-fabae')!.stage).toBe('watch');
    expect(objective(w, 'misc-lemuria-fabae', 'see')!.done).toBe(true);
    goTo(w, 'compitum-velabri');
    waitUntil(w, 3);
    expect(status(w, 'misc-lemuria-fabae')!.stage).toBe('choice');
  }

  it('watch at midnight → follow Thallusa → she pleads → the persuasion ending feeds the family', () => {
    const w = accepted();
    followed(w);
    const before = w.rpg.inventory.denarii;
    const pietas = w.rpg.sheet.vitals.get('pietas').current;
    talk(w, 'npc-thallusa', 'Let me talk to him.');
    close(w);
    expect(flag(w, 'fabae')).toBe('persuade');
    // What to say is decided: the marker leaves her and points to him.
    expect(objective(w, 'misc-lemuria-fabae', 'decide')!.done).toBe(true);
    expect(objective(w, 'misc-lemuria-fabae', 'tell')).toMatchObject({ active: true, done: false, target: { id: 'npc-florus' } });
    talk(w, 'npc-florus', 'It isn’t your father who’s eating them');
    close(w);
    expect(status(w, 'misc-lemuria-fabae')).toMatchObject({ completed: true, stage: 'done' });
    expect(w.rpg.inventory.denarii).toBe(before + 15);
    expect(w.rpg.sheet.vitals.get('pietas').current).toBe(pietas + 10);
    expect(flag(w, 'florus-feeds-family')).toBe(true);
    expect(w.rpg.standing.fame('dist-velabrum-boarium')).toBe(5);
    expect(lastJournal(w, 'misc-lemuria-fabae')).toContain('one black bean on every step');
    expect(w.rpg.sheet.skillXp('stealth')).toBeGreaterThan(0);
  });

  it('the lie ends in nine more handfuls; the truth costs Fama with the Velabrum; a gift is kind', () => {
    const w = accepted();
    followed(w);
    talk(w, 'npc-thallusa', '(Give her 5 denarii.)');
    expect(w.rpg.dialogue.view!.nodeId).toBe('gift');
    pick(w, 'I’ll tell him it was his father.');
    close(w);
    const before = w.rpg.inventory.denarii;
    talk(w, 'npc-florus', 'It was your father. He was hungry.');
    close(w);
    expect(status(w, 'misc-lemuria-fabae')!.completed).toBe(true);
    expect(w.rpg.inventory.denarii).toBe(before + 5);

    const w2 = accepted();
    followed(w2);
    talk(w2, 'npc-thallusa', 'I’ll have to say.');
    close(w2);
    talk(w2, 'npc-florus', 'It was Thallusa.');
    close(w2);
    expect(status(w2, 'misc-lemuria-fabae')!.completed).toBe(true);
    expect(w2.rpg.standing.fame('dist-velabrum-boarium')).toBe(-5);
  });

  it('is open only to the one who agrees; a wait before midnight does not count', () => {
    const w = accepted();
    goTo(w, 'insula-tuccii');
    expect(objective(w, 'misc-lemuria-fabae', 'watch')!.done).toBe(false); // it is morning
    waitUntil(w, 23);
    expect(objective(w, 'misc-lemuria-fabae', 'watch')!.done).toBe(false);
  });
});

describe('misc-insula-nutans: The Leaning Insula', () => {
  function accepted(o: WorldOptions = {}) {
    const w = world({ combat: false, interactions: true, actors: ['npc-prima', 'npc-callistus', 'npc-dento', 'npc-sutor-nutans', 'npc-senes-nutans', 'npc-syri-nutans'], ...o });
    w.rpg.quests.restore({});
    w.rpg.dialogue.rng = { next: () => 0.01 };
    talk(w, 'npc-prima', 'What’s wrong with the wall?', 'Let me look.');
    close(w);
    expect(status(w, 'misc-insula-nutans')).toMatchObject({ running: true, stage: 'start' });
    return w;
  }
  const point = (w: World, id: string) => w.placed.find((p) => p.id === `content:${id}`)!;

  it('evidence (three of four signs) → Callistus → the aediles’ man → four households warned before dusk → the wall falls on an empty house', () => {
    const w = accepted();
    expect(w.placed.filter((p) => p.id.startsWith('content:nutans-')).map((p) => p.id).sort()).toEqual(['content:nutans-cenaculum', 'content:nutans-scalae', 'content:nutans-taberna', 'content:nutans-tectum']);
    point(w, 'nutans-taberna').interact(w.game);
    point(w, 'nutans-scalae').interact(w.game);
    expect(status(w, 'misc-insula-nutans')!.stage).toBe('start');
    point(w, 'nutans-tectum').interact(w.game);
    expect(status(w, 'misc-insula-nutans')!.stage).toBe('callistus');
    expect(w.placed.some((p) => p.id.startsWith('content:nutans-'))).toBe(false); // the signs are cleared

    talk(w, 'npc-callistus', 'I’m telling the aediles.', 'Keep it.');
    close(w);
    expect(status(w, 'misc-insula-nutans')!.stage).toBe('aedile');
    talk(w, 'npc-dento', 'It’s going to be in the street');
    close(w);
    expect(flag(w, 'dento-order')).toBe(true);
    expect(status(w, 'misc-insula-nutans')!.stage).toBe('evacuate');

    talk(w, 'npc-prima'); // Prima's own family
    close(w);
    talk(w, 'npc-sutor-nutans', 'It’s an order from the aediles');
    close(w);
    talk(w, 'npc-senes-nutans', 'It’s an order from the aediles');
    close(w);
    talk(w, 'npc-senes-nutans'); // already gone: not counted twice
    close(w);
    expect(objective(w, 'misc-insula-nutans', 'warn')!.count).toBe(3);
    talk(w, 'npc-syri-nutans', 'Show him the aediles’ order');
    close(w);
    expect(objective(w, 'misc-insula-nutans', 'warn')!.done).toBe(true);
    expect(status(w, 'misc-insula-nutans')!.stage).toBe('evacuate'); // the wall falls at dusk, not before

    const before = w.rpg.inventory.denarii;
    waitUntil(w, 19.5);
    expect(status(w, 'misc-insula-nutans')).toMatchObject({ completed: true, stage: 'done' });
    expect(flag(w, 'nutans-collapsed')).toBe(true);
    expect(flag(w, 'callistus-fled')).toBe(true);
    expect(w.rpg.inventory.denarii).toBe(before + 20);
    expect(w.rpg.standing.fame('dist-velabrum-boarium')).toBe(10);
    expect(talk(w, 'npc-prima')!.nodeId).toBe('thanks');
    close(w);
    expect(w.rpg.inventory.count('fascinum')).toBe(1);
  });

  it('a smith’s eye reads the wall (Fabrica 25 counts double), and Dento can be persuaded, lied to or paid', () => {
    const w = accepted();
    w.rpg.sheet.setSkill('fabrica', 30);
    point(w, 'nutans-taberna').interact(w.game);
    expect(flag(w, 'nutans-fabrica')).toBe(true);
    expect(objective(w, 'misc-insula-nutans', 'evidence')!.count).toBe(2);
    point(w, 'nutans-cenaculum').interact(w.game);
    expect(status(w, 'misc-insula-nutans')!.stage).toBe('callistus');
    w.rpg.quests.setStage('misc-insula-nutans', 'aedile');
    const v = talk(w, 'npc-dento');
    // With the Fabrica finding the report needs no check at all.
    expect(v!.choices.some((c) => c.text.includes('no brick in that wall'))).toBe(true);
    pick(w, 'no brick in that wall');
    close(w);
    expect(status(w, 'misc-insula-nutans')!.stage).toBe('evacuate');

    const w2 = accepted();
    w2.rpg.quests.setStage('misc-insula-nutans', 'aedile');
    w2.rpg.inventory.addDenarii(20);
    const before = w2.rpg.inventory.denarii;
    talk(w2, 'npc-dento', 'Have your lunch on me');
    close(w2);
    expect(status(w2, 'misc-insula-nutans')!.stage).toBe('evacuate');
    expect(w2.rpg.inventory.denarii).toBeLessThan(before);
  });

  it('taking Callistus’ ten denarii fails the quest; being too slow lets the wall fall with people in it', () => {
    const w = accepted();
    w.rpg.quests.setStage('misc-insula-nutans', 'callistus');
    const before = w.rpg.inventory.denarii;
    talk(w, 'npc-callistus', 'I’m telling the aediles.', 'Take the money.');
    close(w);
    expect(status(w, 'misc-insula-nutans')).toMatchObject({ failed: true, stage: 'bribed' });
    expect(w.rpg.inventory.denarii).toBe(before + 10);
    expect(flag(w, 'nutans-bribed')).toBe(true);
    expect(flag(w, 'nutans-collapse-pending')).toBe(true);
    expect(w.rpg.standing.fame('dist-velabrum-boarium')).toBe(-15);

    const w2 = accepted();
    w2.rpg.quests.setStage('misc-insula-nutans', 'evacuate');
    waitUntil(w2, 19.5);
    expect(status(w2, 'misc-insula-nutans')).toMatchObject({ failed: true, stage: 'collapsed' });
  });
});

describe('misc-venus-cloacina: What Venus Hides', () => {
  it('watch the shrine at night → the Cloaca’s landing → three lookouts → the Rex → the cache → Ianuarius', () => {
    const w = world({ actors: [] });
    w.rpg.quests.restore({});
    talk(w, 'npc-ianuarius', 'What’s happened to it?', 'I’ll watch it tonight.');
    close(w);
    expect(status(w, 'misc-venus-cloacina')).toMatchObject({ running: true, stage: 'start' });
    expect(w.rpg.inventory.count('clavis-cloacae')).toBe(1);
    expect(w.rpg.inventory.count('fax')).toBe(2);

    goTo(w, 'shrine-venus-cloacina');
    expect(status(w, 'misc-venus-cloacina')!.stage).toBe('start'); // it is morning
    waitUntil(w, 22);
    expect(status(w, 'misc-venus-cloacina')!.stage).toBe('descend');
    goTo(w, 'cloaca-maxima-outlet');
    expect(status(w, 'misc-venus-cloacina')!.stage).toBe('rex');
    expect(w.spawned.map((s) => [s.archetype, s.opts.id])).toEqual([
      ['cloacarius', 'cloaca-gang-a'],
      ['cloacarius', 'cloaca-gang-b'],
      ['cloacarius', 'cloaca-gang-c'],
    ]);
    kill(w, 'cloaca-gang-a');
    yieldTo(w, 'cloaca-gang-b');
    expect(w.spawned).toHaveLength(3);
    kill(w, 'cloaca-gang-c');
    expect(w.spawned.at(-1)).toMatchObject({ archetype: 'cloacarius', opts: { id: 'npc-rex-cloacae', boss: 'boss-rex-cloacae', profile: { health: 350 } } });
    kill(w, 'npc-rex-cloacae');
    expect(flag(w, 'rex-cloacae-fate')).toBe('killed');
    expect(status(w, 'misc-venus-cloacina')!.stage).toBe('cache');

    w.events.emit('content:opened', { id: 'ctn-cista-regis', kind: 'cista-regis-cloacae' });
    expect(objective(w, 'misc-venus-cloacina', 'loot')!.done).toBe(true);
    const before = w.rpg.inventory.denarii;
    talk(w, 'npc-ianuarius');
    close(w);
    expect(status(w, 'misc-venus-cloacina')).toMatchObject({ completed: true, stage: 'done' });
    expect(w.rpg.inventory.denarii).toBe(before + 30);
    expect(w.rpg.standing.fame('dist-forum-romanum')).toBe(10);
  });

  it('ran for it and came back: whoever is not down waits on the quay again, once', () => {
    const w = world({ actors: [] });
    w.rpg.quests.restore({});
    w.rpg.quests.start('misc-venus-cloacina');
    w.rpg.quests.setStage('misc-venus-cloacina', 'rex');
    expect(w.spawned).toHaveLength(3);
    kill(w, 'cloaca-gang-a');
    w.actors.add('cloaca-gang-b').add('cloaca-gang-c');
    goTo(w, 'cloaca-maxima-outlet');
    expect(w.spawned).toHaveLength(3); // still standing there
    goTo(w, 'shrine-venus-cloacina');
    w.actors.clear();
    goTo(w, 'cloaca-maxima-outlet');
    expect(w.spawned.slice(3).map((s) => s.opts.id?.split('~')[0])).toEqual(['cloaca-gang-b', 'cloaca-gang-c']);
    kill(w, w.spawned[3].opts.id!);
    kill(w, w.spawned[4].opts.id!);
    expect(w.spawned.at(-1)!.opts.id).toBe('npc-rex-cloacae');
    goTo(w, 'shrine-venus-cloacina');
    goTo(w, 'cloaca-maxima-outlet');
    expect(w.spawned.filter((s) => s.opts.id === 'npc-rex-cloacae')).toHaveLength(2);
    kill(w, 'npc-rex-cloacae');
    expect(status(w, 'misc-venus-cloacina')!.stage).toBe('cache');
  });

  it('the Rex can be talked down (Persuade 55) and the quest stays playable without combat', () => {
    const w = world({ combat: false, actors: [] });
    w.rpg.quests.restore({});
    w.rpg.dialogue.rng = { next: () => 0.01 };
    w.rpg.quests.start('misc-venus-cloacina');
    w.rpg.quests.setStage('misc-venus-cloacina', 'rex');
    expect(status(w, 'misc-venus-cloacina')!.stage).toBe('cache'); // no combat: the lookouts bolt, the Rex surrenders
    expect(flag(w, 'rex-cloacae-fate')).toBe('spared');

    const w2 = world({ actors: [] });
    w2.rpg.quests.restore({});
    w2.rpg.dialogue.rng = { next: () => 0.01 };
    w2.rpg.quests.start('misc-venus-cloacina');
    w2.rpg.quests.setStage('misc-venus-cloacina', 'rex');
    talk(w2, 'npc-rex-cloacae', 'They’re going to flush it');
    close(w2);
    expect(flag(w2, 'rex-cloacae-fate')).toBe('parleyed');
    expect(status(w2, 'misc-venus-cloacina')!.stage).toBe('cache');
  });
});
