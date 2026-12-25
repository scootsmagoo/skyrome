/**
 * mq-07-aurum "The Eastern Gold" (docs/STORY.md chapter 7). Main quest, Act II, from 13 May AD 113
 * at the player's own pace: the second group on Pudens's board, where the Parthian silver comes in,
 * and who in the couriers' camp is selling its secrets.
 *
 *   lead     find the man with Syrian rings at the Horrea Piperataria (Malchus)          → names
 *   names    prove Malchus (find out which sack, and put an arm in it, or his ledger from his
 *            strongbox), Asclepiodotus (a star table from Zenon or from his own table, read by
 *            Gemellus) and Mardonius (the Father of the Mithras cave, the letter in his locked box
 *            at the camp's barracks, or Fuscus' sixth lamp from under his bed); any order. In the
 *            meantime he comes to supper at the lamp shop (optional)                       → feast
 *   feast    the night feast in the cave of Mithras under the Subura: the rite nobody has told the
 *            player (content/caveRite.ts), then Mardonius: he talks, draws, fights and yields;
 *            take him to Pudens, leave him to the Father, or kill him                      → report
 *   report   report to Pudens at the Castra Peregrina (and Helpis has done extra)          → done
 *   done     the banner "The Eastern Gold"; end 'complete'
 *
 * Starts from Pudens ("The Eastern Gold", node gLead: stage `lead`). Each man proven sets
 * `board:<id>` and `board-how:<id>` (game/board/board.ts). The places are interior cells
 * (world/interiors/named: `piperataria-bay`, `domus-asclepiodoti`, `mithraeum-subura`,
 * `peregrina-barracks`); the quest's own interactions inside them (the sack, the nativity) and the
 * feast's people are put back on stage entry, on the 0.5 s poll and on 'save:loaded'.
 */
import * as THREE from 'three';
import type { Game } from '../../core/Game';
import { howFlag } from '../../game/board/board';
import { actorExists, hint, hourOf, say, spawnEnemyAt, stage, unstage } from '../../content/director';
import { AVITUS_KNIFE_PROFILE } from '../../content/profiles';
import { giveItem, hasItem } from '../../content/questkit';
import { LAMP_SHOP_TARGET, lampShop, nearLampShop, sceneOver, type ShopScene } from '../../content/lampShop';
import { CaveRite, RITE_PLACE, currentRite, ritePlace } from '../../content/caveRite';
import { Sequence, stageTicker } from '../../content/sequence';
import { saveBefore } from '../play';
import { defineQuest, type QuestContext, type QuestStageDef } from '../types';
import { holdCast } from '../../world/interiors/named/cast';

export const QUEST_ID = 'mq-07-aurum';

const MARDONIUS = 'npc-mardonius';
const MALCHUS = 'npc-malchus';
const CHALDAEAN = 'npc-asclepiodotus';
const KNIVES = ['sica-mardonii-1', 'sica-mardonii-2'];
const LEDGER = 'quest-rationes-malchi';
const TABLE = 'quest-tabula-siderum';
const NATIVITY = 'quest-genitura-caesaris';
const LETTER = 'quest-epistula-mardonii';
const SACK = 'mq07-sack';
const TABLE_MARK = 'mq07-nativity';
const LAMP = 'mq07-lamp-box';
const HELPIS = 'npc-helpis';
const FUSCUS = 'npc-marius-fuscus';
const HILARUS = 'Hilarus';

/** The cells (world/interiors/named) and their spots. */
const BAY = 'piperataria-bay';
const FLAT = 'domus-asclepiodoti';
const CAVE = 'mithraeum-subura';
const BARRACKS = 'peregrina-barracks';
const CAMP = 'castra-peregrina';

/** How each man was proven: the line under his face on the board. */
const HOW: Record<string, string> = {
  pepper: 'It’s pepper as far as the elbow. After that it’s silver.',
  ledger: 'His own ledger. It goes to Hermogenes, by weight.',
  cipher: 'The sun is in it twice. Gemellus read it standing up.',
  cave: 'Cassius Ursus says so, and he’s never told a lie.',
  letter: 'He wrote down the road, the day and the gate.',
  lamp: 'He had one of Fuscus’ lamps. He’d been on the stairs that night.',
};

const base = (id: string) => id.split('~')[0];
const daytime = (h: number) => h >= 6 && h < 19;
const feastHours = (h: number) => h >= 19 || h < 4;
const supperHours = (h: number) => h >= 17 && h < 23;

/** Run `fn` after `seconds` of game time, if the quest is still running. */
function later(q: QuestContext, seconds: number, fn: () => void) {
  new Sequence(q.game).at(seconds, () => q.running && fn()).start();
}

// Per game (not saved): the poll and the interactions.
const polls = new WeakMap<Game, () => void>();
const marks = new WeakMap<Game, Map<string, () => void>>();

// ------------------------------------------------------------------ places, staging, interactions

/** A spot inside a cell, in the world (builds the cell if needed); null until the cell exists. */
function spotOf(g: Game, cell: string, spot: string): { position: THREE.Vector3; heading: number } | null {
  try {
    return g.interiors?.spot(cell, spot) ?? null;
  } catch {
    return null;
  }
}

/** An "examine" interaction at a world point; kept until `unmark`. */
function markAt(g: Game, key: string, at: THREE.Vector3, label: string, verb: string) {
  let m = marks.get(g);
  if (!m) marks.set(g, (m = new Map()));
  if (m.has(key)) return;
  const inter = g.interactions as unknown as { add?(t: object): unknown } | undefined;
  if (!inter?.add) return;
  const pos = new THREE.Vector3(at.x, at.y + 0.8, at.z);
  const off = inter.add({
    id: `content:${key}`,
    reach: 2.6,
    position: () => pos,
    verb: () => verb,
    label: () => label,
    interact: (gg: Game) => gg.events.emit('content:interact', { id: key }),
  });
  if (typeof off === 'function') m.set(key, off as () => void);
}

function unmark(g: Game, key?: string) {
  const m = marks.get(g);
  if (!m) return;
  for (const [k, off] of [...m]) {
    if (key !== undefined && k !== key) continue;
    off();
    m.delete(k);
  }
}

/** The feast's three guests on their benches (the Father and the soldiers are the cave's own). */
function stageFeast(q: QuestContext): boolean {
  const g = q.game;
  if (q.flag('mq07-mardonius-fate')) return true;
  const seats: [string, string][] = [
    [MARDONIUS, 'feast-mardonius'],
    [MALCHUS, 'feast-malchus'],
    [CHALDAEAN, 'feast-chaldaean'],
  ];
  let ok = true;
  // The Chaldaean is at the feast tonight, not at his own table (named/cast.ts seats him there otherwise).
  holdCast(g, CHALDAEAN);
  for (const [id, spot] of seats) {
    const s = spotOf(g, CAVE, spot);
    if (!s) {
      ok = false;
      continue;
    }
    stage(g, id, s.position, s.heading, 'sit');
  }
  return ok;
}

/** Put this stage's interactions and people where they belong. False until the places exist. */
function applyStaging(q: QuestContext): boolean {
  const g = q.game;
  let ok = true;
  if (q.flag('mq07-pepper-cheap') && !q.flag('mq07-silver-found')) {
    const s = spotOf(g, BAY, 'sacks');
    const n = Number(q.vars.sackIn ?? 0);
    if (s) markAt(g, SACK, s.position, n ? 'The pepper' : 'The sack you weren’t to sit on', n ? 'Reach further in' : 'Cut open');
    else ok = false;
  }
  // The sixth lamp: Fuscus gave six for the stairs, and there were five in the morning.
  if (q.flag('mq05-night') === 'stairs' && !q.flag('mq07-lamp') && !q.flag('mq07-mardonius-fate') && g.interiors?.current() === BARRACKS) {
    const s = spotOf(g, BARRACKS, 'mardonius-box');
    if (s) markAt(g, LAMP, new THREE.Vector3(s.position.x + Math.sin(s.heading) * 0.5, s.position.y - 0.4, s.position.z + Math.cos(s.heading) * 0.5), 'A lamp, under Mardonius’ bed', 'Look at');
    else ok = false;
  }
  if (q.vars.alone && !hasItem(q, NATIVITY) && !q.flag('mq07-saw-nativity')) {
    const s = spotOf(g, FLAT, 'table');
    if (s) markAt(g, TABLE_MARK, s.position, 'The Chaldaean’s table', 'Look');
    else ok = false;
  }
  if (q.stage === 'feast' && feastHours(hourOf(g)) && g.interiors?.current() === CAVE && !currentRite(g)) {
    ok = stageFeast(q) && ok;
    placeAtBench(q);
    // (somebody who waited for the dark down here is at the supper too)
    if (!q.isObjectiveDone('feast')) {
      q.completeObjective('feast');
      feastArrive(q);
    }
  }
  return ok;
}

function stageNow(q: QuestContext) {
  if (q.vars.staged === `${q.stage}:${feastHours(hourOf(q.game))}`) return;
  if (applyStaging(q)) q.vars.staged = `${q.stage}:${feastHours(hourOf(q.game))}`;
}

function restage(q: QuestContext) {
  q.vars.staged = '';
  stageNow(q);
}

function ensurePoll(q: QuestContext) {
  const g = q.game;
  if (polls.has(g)) return;
  let acc = 0;
  polls.set(
    g,
    stageTicker(g).add({
      update(dt: number) {
        if (g.paused) return;
        acc += dt;
        if (acc < 0.5) return;
        acc -= 0.5;
        if (!q.running) return;
        stageNow(q);
        comeHome(q);
        if (q.stage === 'feast') mayDie(g);
        // (the last of the three may be proven down there, and his two on the stair are the next thing)
        const next = q.stage === 'feast' || (q.stage === 'names' && unmasked(q, 'mercator-piperis') && unmasked(q, 'asclepiodotus'));
        if (next && !q.flag('mq07-mardonius-fate') && feastHours(hourOf(g))) saveBefore(q, CAVE);
      },
    }),
  );
}

/** Mardonius cannot be killed before the feast (there would be nobody to face there); at the feast he can. */
function mayDie(g: Game) {
  const men = [g.actors?.get?.(MARDONIUS), g.combat?.get?.(MARDONIUS)] as ({ essential?: boolean } | undefined)[];
  for (const m of men) if (m?.essential) m.essential = false;
}

function stopPoll(g: Game) {
  polls.get(g)?.();
  polls.delete(g);
}

// ------------------------------------------------------------------ the three men

const unmasked = (q: QuestContext, id: string) => q.flag(`board:${id}`) === true;

/** A man proven: his face on the board, the line saying how, a word on screen. */
function unmask(q: QuestContext, id: 'mercator-piperis' | 'asclepiodotus' | 'mardonius', how: keyof typeof HOW, name: string, objectives: string[]) {
  for (const o of objectives) q.completeObjective(o);
  if (unmasked(q, id)) return;
  q.setFlag(`board:${id}`, true);
  q.setFlag(howFlag(id), HOW[how]);
  q.game.events.emit('ui:notify', { text: `Unmasked on the board: ${name}.`, kind: 'quest' });
  // Proven before Malchus was met (the ledger from his strongbox at night, say): on to `names`, which counts what is done.
  if (q.stage === 'lead') {
    q.setStage('names');
    return;
  }
  allThree(q);
}

/** All three proven: the feast. */
function allThree(q: QuestContext) {
  if (q.stage !== 'names') return;
  if (unmasked(q, 'mercator-piperis') && unmasked(q, 'asclepiodotus') && unmasked(q, 'mardonius')) q.setStage('feast');
}

/** Objectives that appear as the player learns things. */
function reveal(q: QuestContext) {
  if (q.stage !== 'names') return;
  if (q.flag('mq07-slip')) q.reveal('box');
  if (q.flag('mq07-lamp')) {
    q.completeObjective('box');
    q.reveal('lamp');
  }
  if (q.flag('mq06-copyist')) q.reveal('forty');
  if (q.flag('mq07-forty')) q.completeObjective('forty');
  if (q.flag('mq07-chaldaean-named')) q.reveal('chaldaean');
  if (hasItem(q, TABLE) || hasItem(q, NATIVITY)) q.reveal('cipher');
  if (q.flag('mq07-cave-known')) {
    q.completeObjective('lion');
    q.reveal('cave');
  }
}

// ------------------------------------------------------------------ the feast

/** An arm in the pepper. Each reach is a sneeze, and Hilarus outside says what one says. */
function reachIn(q: QuestContext) {
  const g = q.game;
  const n = Number(q.vars.sackIn ?? 0) + 1;
  q.vars.sackIn = n;
  unmark(g, SACK);
  if (n < 3) {
    say(g, '', n === 1 ? 'It’s pepper. It’s pepper as far as your wrist. You sneeze.' : 'It’s still pepper, up to the elbow. You sneeze again.', 3);
    later(q, 1.4, () => say(g, HILARUS, n === 1 ? 'Good health!' : 'And again!', 2));
    return restage(q);
  }
  q.setFlag('mq07-silver-found', true);
  say(g, '', 'Right at the bottom it is cold, and it’s all the same shape. They have a king on them, and he isn’t one of ours. You can’t stop sneezing.', 5.5);
  later(q, 3.4, () => say(g, HILARUS, 'Do you want to go outside?', 2.5));
  unmask(q, 'mercator-piperis', 'pepper', 'Malchus son of Iarhai', ['malchus']);
}

/** Into the cave at night: the knife-men on the stair if Mardonius was warned, the Father's word. */
function feastArrive(q: QuestContext) {
  const g = q.game;
  if (q.stage !== 'feast' || q.flag('mq07-mardonius-fate') || !feastHours(hourOf(g))) return;
  if (q.vars.riteDone) q.reveal('confront');
  if (q.flag('mq05-told-mardonius') === true && !q.vars.knivesSpawned && !q.flag('mq07-knives-dead')) {
    KNIVES.forEach((id, i) => {
      const s = spotOf(g, CAVE, `stair-${i + 1}`);
      if (!s) return;
      spawnEnemyAt(g, 'grassator', s.position, { id, name: 'Hired knife', profile: AVITUS_KNIFE_PROFILE, quest: QUEST_ID, tags: [QUEST_ID, 'mardonius-knife'], aggro: 25, opener: i ? 'delayed-power' : undefined });
    });
    q.vars.knivesSpawned = true;
    say(g, 'Cassius Ursus', 'There’s two on my stair with knives. They haven’t been asked either.', 5);
  } else invite(q);
  restage(q);
}

const knivesUp = (q: QuestContext) => q.vars.knivesSpawned === true && !q.flag('mq07-knives-dead');

/** The Father puts you on the end of the bench. */
function invite(q: QuestContext) {
  if (q.vars.riteDone || q.vars.feastSaid || knivesUp(q)) return;
  q.vars.feastSaid = true;
  q.reveal('rite');
  say(q.game, 'Cassius Ursus', 'You’re late. On the end there, by the new one. Do what the others do.', 5);
}

/** The place at the bench beside Modestus, until the supper is over. */
function placeAtBench(q: QuestContext) {
  if (q.vars.riteDone || knivesUp(q)) return;
  const place = ritePlace(q.game);
  if (place) markAt(q.game, RITE_PLACE, place.at, 'The end of the bench', 'Take your place');
}

function startRite(q: QuestContext) {
  const g = q.game;
  if (q.stage !== 'feast' || q.vars.riteDone || currentRite(g)) return;
  unmark(g, RITE_PLACE);
  q.reveal('rite');
  const place = ritePlace(g);
  if (place) (g.player as unknown as { teleport?(p: object, heading?: number): void } | undefined)?.teleport?.(place.at, Math.atan2(place.ahead.x, place.ahead.z));
  new CaveRite(
    q,
    () => {
      q.vars.riteDone = true;
      q.completeObjective('rite');
      const father = 'Cassius Ursus';
      if (q.flag('mq07-rite') === 'vouched') {
        // The man you have come for speaks up for you.
        later(q, 1.8, () => say(g, father, 'Who brought these two?', 2.6));
        later(q, 4.6, () => say(g, 'Mardonius', 'They’re with me, Father. It’s their first.', 3.2));
        later(q, 8, () => say(g, father, 'Then sit down, and eat.', 3));
      } else later(q, 0.6, () => say(g, father, q.flag('mq07-rite') === 'clean' ? 'That’s it. Sit down. …Which one of you sneezed?' : 'That’ll do. Sit down, and eat.', 3.5));
      later(q, q.flag('mq07-rite') === 'vouched' ? 8 : 2, () => q.reveal('confront'));
    },
    () => restage(q),
  );
}

// ------------------------------------------------------------------ the lamp shop

/** What is waiting indoors at the lamp shop, if anything. One thing at a time. */
function atTable(q: QuestContext): ShopScene | null {
  if (q.stage === 'names' && q.flag('mq07-lamp') && !q.flag('mq07-fuscus')) return { key: 'lamp', dialogueId: 'mq07-lamp', npc: FUSCUS, call: ['Marius Fuscus', 'You! What’s that you’ve got? Inside! Where I can see it!'] };
  if (q.stage === 'names' && !unmasked(q, 'mardonius') && !q.flag('mq07-supper') && supperHours(hourOf(q.game)))
    return { key: 'supper', dialogueId: 'mq07-supper', npc: MARDONIUS, guest: { npc: MARDONIUS, place: 'kiln', loop: 'sit', off: 'paenula' }, call: ['Marius Fuscus', 'You! In! It’s on the table! There’s company!'] };
  if (q.stage === 'report' && q.flag('mq07-supper') && !q.flag('mq07-fuscus') && !q.flag('mq07-told-house')) return { key: 'home', dialogueId: 'mq07-home', npc: HELPIS, call: ['Helpis', 'It’s on the table.'] };
  return null;
}

/** Polled: the shop's scenes, and when supper is for somebody who has come too early for it. */
function comeHome(q: QuestContext) {
  const g = q.game;
  const near = nearLampShop(g);
  if (near && q.stage === 'names' && !q.vars.earlyHint && !q.flag('mq07-supper') && !unmasked(q, 'mardonius') && !supperHours(hourOf(g))) {
    q.vars.earlyHint = true;
    hint(g, 'There’s supper when it gets dark. Press T to wait.');
  }
  lampShop(q, atTable(q));
}

/** Mardonius draws: he fights the player, and yields when beaten (the yield panel decides). */
function draw(q: QuestContext) {
  const combat = q.game.combat as unknown as { engage?(a: string, o: object): boolean } | undefined;
  combat?.engage?.(MARDONIUS, { yieldAt: 0.3, name: 'Mardonius', quest: QUEST_ID, tags: [QUEST_ID] });
}

/** The player has decided: the other two are seized by the soldiers; on to the report. */
function decided(q: QuestContext, fate: 'taken' | 'father' | 'killed') {
  const g = q.game;
  if (q.flag('mq07-mardonius-fate')) return;
  q.setFlag('mq07-mardonius-fate', fate);
  q.completeObjective('confront');
  const line = fate === 'taken' ? 'Take him up, then. Mind his head on the third step.' : fate === 'father' ? 'Leave him with us. …Go home. Finish your bread first.' : 'Cover him up. No, with mine.';
  say(g, 'Cassius Ursus', line, 5);
  later(q, 5.2, () => say(g, 'Cassius Ursus', 'And those two were never asked. Somebody walk them up to the Caelian. Hold the fat one’s sleeve, he’ll want to give you something.', 6));
  // He's gone from the camp gate for good (NpcManager.isGone): in Pudens's cells, gone with the Father, or dead.
  q.setFlag(`gone:${MARDONIUS}`, true);
  if (fate !== 'killed') unstage(g, MARDONIUS);
  unstage(g, MALCHUS);
  unstage(g, CHALDAEAN);
  holdCast(g, CHALDAEAN, false);
  // The Chaldaean and Malchus are in Pudens's cells now: gone from the flat and the warehouse.
  q.setFlag(`gone:${CHALDAEAN}`, true);
  q.setFlag(`gone:${MALCHUS}`, true);
  q.setFlag('mq07-malchus-taken', true);
  q.setStage('report');
}

// ------------------------------------------------------------------ the quest

const lead: QuestStageDef = {
  journal:
    'Gratus bought four pounds of pepper on the Sacred Way, and a week later somebody shot him. Pudens wants me to go and buy some. It’s a man with a great many rings. I’m not to say where I’m going.',
  objectives: [{ id: 'find', text: 'Find the man with the rings, at the pepper warehouse', target: { kind: 'npc', id: MALCHUS } }],
  onEnter: (q) => {
    ensurePoll(q);
    restage(q);
  },
};

const names: QuestStageDef = {
  journal:
    'His name’s Malchus. He sells pepper, and he’d like to be friends. There’s one sack I wasn’t to sit on. He pays five hundred to somebody he calls the Lion, and it goes down as presents.',
  objectives: [
    { id: 'malchus', text: 'Find out what’s in the sack you weren’t to sit on', short: 'See what’s in Malchus’s sack', target: { kind: 'npc', id: MALCHUS } },
    { id: 'chaldaean', text: 'See Malchus’s astrologer, on the Clivus Victoriae', hidden: true, target: { kind: 'location', id: 'asclepiodotus-door' } },
    { id: 'cipher', text: 'Show Gemellus the star table', hidden: true, target: { kind: 'npc', id: 'npc-gemellus' } },
    { id: 'lion', text: 'Find out who the Lion is', target: { kind: 'npc', id: 'npc-pudens' } },
    { id: 'cave', text: 'Ask Cassius Ursus, in the cave under the Subura', hidden: true, target: { kind: 'location', id: 'mithraeum-door' } },
    { id: 'box', text: 'Mardonius has had your bag out three times. See where he sleeps, in the couriers’ barracks', short: 'See where Mardonius sleeps', optional: true, hidden: true, target: { kind: 'location', id: 'peregrina-barracks-door' } },
    { id: 'lamp', text: 'Take the lamp home to Fuscus', optional: true, hidden: true, target: LAMP_SHOP_TARGET },
    { id: 'forty', text: 'Ask Gemellus about the forty', optional: true, hidden: true, target: { kind: 'npc', id: 'npc-gemellus' } },
    { id: 'supper', text: 'Be home for supper, at the lamp shop, when it gets dark', optional: true, target: LAMP_SHOP_TARGET },
  ],
  onEnter: (q) => {
    ensurePoll(q);
    q.completeObjective('find');
    // Proven before this stage (a save, or a quick player): count it now.
    if (unmasked(q, 'mercator-piperis')) q.completeObjective('malchus');
    if (unmasked(q, 'asclepiodotus')) {
      q.completeObjective('chaldaean');
      q.completeObjective('cipher');
    }
    if (unmasked(q, 'mardonius')) {
      q.completeObjective('lion');
      q.completeObjective('cave');
      q.completeObjective('supper');
    }
    reveal(q);
    restage(q);
    allThree(q);
  },
};

const feast: QuestStageDef = {
  journal:
    'It was Mardonius. He had the back corner of the bier, on the right, with the nail in it. He and the pepper man and the astrologer have supper together in a cave under the Subura, when it’s dark, with a lot of soldiers. I can go if I behave.',
  objectives: [
    { id: 'feast', text: 'Go down to the cave under the Subura when it’s dark', short: 'Go down to the cave when it’s dark', target: { kind: 'location', id: 'mithraeum-door' } },
    { id: 'rite', text: 'Take your place on the bench, and do what the others do', hidden: true, target: { kind: 'location', id: 'mithraeum-door' } },
    { id: 'confront', text: 'Speak to Mardonius', hidden: true, target: { kind: 'npc', id: MARDONIUS } },
  ],
  onEnter: (q) => {
    ensurePoll(q);
    restage(q);
    // Mardonius is at the cave from now on, not at the camp gate.
    if (!feastHours(hourOf(q.game))) hint(q.game, 'The supper is when it’s dark. Press T to wait.');
  },
};

const report: QuestStageDef = {
  journal:
    'He said it was only the time they wanted. Pudens told two people what road Festus was on, to see if there’d be anybody at the gate, and Mardonius was one of the two. I’d like to hear Pudens say it.',
  objectives: [
    { id: 'report', text: 'Go and see Pudens', target: { kind: 'npc', id: 'npc-pudens' } },
    { id: 'home', text: 'Helpis is expecting Mardonius to supper', optional: true, hidden: true, target: LAMP_SHOP_TARGET },
  ],
  onEnter: (q) => {
    ensurePoll(q);
    unmark(q.game);
    if (q.flag('mq07-supper') && !q.flag('mq07-fuscus')) q.reveal('home');
    if (!daytime(hourOf(q.game))) hint(q.game, 'Pudens sees people by day. Press T to wait until morning.');
  },
};

const done: QuestStageDef = {
  journal:
    'The silver came in under the pepper, and the orders came as stars, and the road went out with Mardonius. They still want to know which gate Caesar will take in October. Pudens would like them to ask somebody he knows. I don’t think he means Aebutius.',
  onEnter: (q) => {
    const g = q.game;
    unmark(g);
    unstage(g, MALCHUS);
    unstage(g, CHALDAEAN);
    stopPoll(g);
    const purse = ['pinarius-avitus', 'euhodus', 'hermogenes'].every((id) => q.flag(`board:${id}`) === true);
    g.events.emit('ui:banner', { kind: 'generic', label: 'Act II', title: 'The Eastern Gold', subtitle: purse ? 'That’s two of the four' : 'That’s one of the four. Ask Pudens for the next', duration: 7 });
  },
  end: 'complete',
};

export default defineQuest({
  id: QUEST_ID,
  title: 'The Eastern Gold',
  latin: 'Aurum Parthicum',
  category: 'main',
  giver: 'npc-pudens',
  summary: 'A pepper merchant, an astrologer, and somebody at the camp.',
  stages: {
    start: lead,
    lead,
    names,
    feast,
    report,
    done,
  },
  on: {
    'dialogue:node': (q, e) => {
      const { dialogueId: d, nodeId: n } = e;
      if (d === 'npc-malchus' && n === 'mMet' && q.stage === 'lead') q.setStage('names');
      if (d === 'npc-asclepiodotus' && n === 'cAlone') {
        q.vars.alone = true;
        restage(q);
      }
      if (q.stage === 'names' || q.stage === 'lead') {
        if (d === 'npc-gemellus' && n === 'gmRead') unmask(q, 'asclepiodotus', 'cipher', 'Asclepiodotus', ['chaldaean', 'cipher']);
        if (d === 'npc-cassius-ursus' && n === 'uTells') unmask(q, 'mardonius', 'cave', 'Mardonius', ['lion', 'cave', 'supper']);
      }
      if (d === 'mq07-eye' && n === 'eyMard') currentRite(q.game)?.show();
      if (d === 'mq07-eye' && (n === 'eyL' || n === 'eyR' || n === 'eyB')) currentRite(q.game)?.cover(n === 'eyL' ? 'left' : n === 'eyR' ? 'right' : 'both');
      if (d === 'mq07-supper' && n === 'suEnd') q.completeObjective('supper');
      if (d === 'mq07-lamp' && (n === 'slTold' || n === 'slSpared')) {
        q.completeObjective('lamp');
        unmask(q, 'mardonius', 'lamp', 'Mardonius', ['lion', 'cave', 'supper']);
      }
      if (d === 'mq07-home' && (n === 'hoTold' || n === 'hoLied')) q.completeObjective('home');
      if (d === 'npc-mardonius' && n === 'mdDraw' && q.stage === 'feast') draw(q);
      if (d === 'npc-pudens' && n === 'gDone' && q.stage === 'report') {
        q.completeObjective('report');
        q.setStage('done');
      }
      reveal(q);
    },
    'content:interact': (q, e) => {
      const g = q.game;
      if (e.id === SACK) reachIn(q);
      if (e.id === RITE_PLACE) startRite(q);
      if (e.id === LAMP) {
        unmark(g, LAMP);
        q.setFlag('mq07-lamp', true);
        say(g, '', 'It’s one of Fuscus’. He has stood it on a letter, and there is a ring of oil right through to the wood.', 6);
        reveal(q);
      }
      if (e.id === TABLE_MARK) {
        unmark(g, TABLE_MARK);
        q.setFlag('mq07-saw-nativity', true);
        say(g, '', 'It’s underneath the pig. It has Caesar’s name on it, and October is marked, and two words in Greek: “the departure”.', 6);
        if (!hasItem(q, NATIVITY)) giveItem(q, NATIVITY);
      }
    },
    'item:added': (q, e) => {
      if (e.itemId === LEDGER) unmask(q, 'mercator-piperis', 'ledger', 'Malchus son of Iarhai', ['malchus']);
      if (e.itemId === LETTER) unmask(q, 'mardonius', 'letter', 'Mardonius', ['lion', 'cave', 'supper', 'box']);
      reveal(q);
    },
    'interior:entered': (q, e) => {
      if (e.id === CAVE) {
        // (by day the cave is empty but for the Father: the feast is at night)
        if (q.stage === 'feast' && feastHours(hourOf(q.game))) {
          q.completeObjective('feast');
          feastArrive(q);
        }
      }
      restage(q);
    },
    'combat:yieldChoice': (q, e) => {
      if (base(e.actorId) !== MARDONIUS || q.stage !== 'feast') return;
      decided(q, e.choice === 'arrest' ? 'taken' : e.choice === 'kill' ? 'killed' : 'father');
    },
    'actor:killed': (q, e) => {
      const id = base(e.victimId);
      if (KNIVES.includes(id)) {
        q.vars.knivesKilled = Number(q.vars.knivesKilled ?? 0) + 1;
        if (Number(q.vars.knivesKilled) >= KNIVES.length) {
          q.setFlag('mq07-knives-dead', true);
          q.game.events.emit('ui:notify', { text: 'The two on the stair won’t be coming in.', kind: 'quest' });
          later(q, 1.5, () => {
            restage(q);
            invite(q);
          });
        }
      }
      if (id === MARDONIUS && q.stage === 'feast') decided(q, 'killed');
    },
    // Waited at home until it got dark: supper comes to you.
    'location:entered': (q, e) => {
      if (e.locationId === CAMP && q.stage === 'report' && !daytime(hourOf(q.game))) hint(q.game, 'Pudens sees people by day. Press T to wait until morning.');
      stageNow(q);
    },
    // Beaten and carried off to the Tiber Island: the knife-men don't wait for a second round (as after a load).
    'combat:rescued': (q) => {
      if (q.stage === 'feast' && q.vars.knivesSpawned && !q.flag('mq07-knives-dead')) q.setFlag('mq07-knives-dead', true);
      currentRite(q.game)?.dispose();
    },
    'interior:exited': (q, e) => {
      if (e.id !== CAVE || !currentRite(q.game)) return;
      currentRite(q.game)?.dispose();
      restage(q);
    },
    'dialogue:ended': (q, e) => {
      const key = q.vars.homeScene;
      if (!key || e.dialogueId !== `mq07-${key}`) return;
      sceneOver(q, true);
    },
    'save:loaded': (q) => {
      // Staging, the poll, the interactions and the knife-men are not saved: put back what this stage needs.
      const g = q.game;
      unmark(g);
      currentRite(g)?.dispose();
      q.vars.homeScene = q.vars.shopGuest = '';
      ensurePoll(q);
      if (q.stage === 'feast' && q.vars.knivesSpawned && !q.flag('mq07-knives-dead') && !KNIVES.some((id) => actorExists(g, id))) q.setFlag('mq07-knives-dead', true);
      reveal(q);
      restage(q);
    },
  },
  rewards: { denarii: 150, skillXp: ['rhetoric', 'locks-seals'] },
});
