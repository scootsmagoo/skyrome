/**
 * mq-05-tabula "The Board" (docs/STORY.md chapter 5). Main quest, 12 to 13 May AD 113: a night on the
 * lamp shop's stairs with a man coming up them; then Pudens hires the player at the Castra Peregrina on
 * the Caelian, and shows them the board. End of Act I.
 *
 *   summons   a bed at the lamp shop till first light (→ night), or go to the
 *             Castra Peregrina                                            → followed (near the camp)
 *   night     set the stairs, put out the light, wait: the man from Brundisium,
 *             then the man in the dark cloak (content/stairNight.ts)      → search (he dies)
 *             Walked out on, or beaten: back to summons, and he waits on the Caelian instead.
 *   followed  the water-carrier's warning; the man in the dark cloak attacks → search (he dies)
 *   search    search his body: the couriers' own tablet                     → gate
 *   gate      show the guard Gratus's token (Mardonius walks you in)        → pudens
 *   pudens    speak to Pudens; accept his offer (acceptEnd). Optional: Gratus in the infirmary,
 *             Bitus in the cell (if he was spared)                         → board
 *   board     look at the board on Pudens's table (the journal's Board page) → done
 *   done      the banner "End of Act I"; end 'complete'
 *
 * Starts when mq-04 completes (12 May). Pudens said "tomorrow": the camp sees visitors from first
 * light on 13 May until dark (`camp open`, kept in the flag mq05-camp-open for the gate and Pudens).
 * The calendar steps onto 13 May at the first midnight (or at once when mq-04 ended after midnight).
 *
 * The ambush happens on any approach: within 45 m of the Arch of Dolabella or 70 m of the camp's
 * centre (its walls stand 36–45 m out), whichever comes first. Staging (Pudens in his office, Gratus
 * in the infirmary, a spared Bitus in the cell, Mardonius by the gate) is applied on each stage
 * entry, on 'location:entered', on the 0.5 s poll until the camp's spots exist, and on 'save:loaded'.
 */
import * as THREE from 'three';
import type { IdleLoop } from '../../actors/Actor';
import type { Game } from '../../core/Game';
import { BOARD_FLAG } from '../../game/board/board';
import { actorExists, hint, hourOf, say, spawnEnemyAt, stage, streetPoint, unstage } from '../../content/director';
import { currentNight, HOUSEHOLD, goUp, LIGHT, STAIR_CELL, StairNight, stairFoot, trapId } from '../../content/stairNight';
import { SICARIUS_PROFILE } from '../../content/profiles';
import { giveItem } from '../../content/questkit';
import { Sequence, stageTicker } from '../../content/sequence';
import { sleep } from '../../rpg/rest';
import { CAMP_OPEN_FLAG, LIST_FLAG, NIGHT_FLAG, WATER_CARRIER_WARNING } from '../../dialogue/content/tabula';
import { defineQuest, type QuestContext, type QuestStageDef } from '../types';

export const QUEST_ID = 'mq-05-tabula';

const SICARIUS = 'npc-sicarius-caelius';
const TABLET = 'quest-tabula-sicarii';
const BOARD_EXAMINE = 'mq05-board';
const PUDENS_SUMUP = 'Three of the four would do. The other one will know we’re coming by then.';
const STAIRS = 'mq05-stairs';
const BED = 'mq05-bed';
const CAPITO = 'npc-capito';

/** The camp's places (content/places.ts; the builder's spots replace the fallbacks). */
const GATE = 'peregrina-gate-front';
const PRINCIPIA_GATE = 'peregrina-principia-gate';
const OFFICE = 'peregrina-commander';
const INFIRMARY = 'peregrina-valetudinarium';
const CELL = 'peregrina-carcer';
const ARCH = 'arch-dolabella';
const CAMP = 'castra-peregrina';
/** How near the ambush comes: the arch, or the camp's centre. */
const NEAR_ARCH = 45;
const NEAR_CAMP = 70;

const firstLight = (h: number) => h >= 5.5 && h < 19.5;
const base = (id: string) => id.split('~')[0];
const BEFORE_GATE = new Set(['summons', 'night', 'followed', 'search', 'gate']);

// Per game (not saved): the poll and the interactions (the board, the stairs, the bed).
const polls = new WeakMap<Game, () => void>();
const marks = new WeakMap<Game, Map<string, () => void>>();

// ------------------------------------------------------------------ places and staging

function where(g: Game, id: string): THREE.Vector3 | null {
  const p = g.locations?.get(id)?.position;
  return p ? new THREE.Vector3(p.x, p.y ?? 0, p.z) : null;
}

/** Heading from a point toward a place (a person in a room faces out into the court). */
function facing(g: Game, from: THREE.Vector3, toward: string): number {
  const t = where(g, toward);
  return t ? Math.atan2(t.x - from.x, t.z - from.z) : 0;
}

/** Stage a named NPC at a camp spot, facing the principia's gate. */
function stageAtSpot(g: Game, npc: string, spot: string, loop: IdleLoop | null): boolean {
  const p = where(g, spot);
  return !!p && stage(g, npc, p, facing(g, p, PRINCIPIA_GATE), loop);
}

/** Mardonius waits beside the guard, 1.6 m to the side of the gate. */
function stageMardonius(g: Game): boolean {
  const gate = where(g, GATE);
  const inner = where(g, PRINCIPIA_GATE);
  if (!gate || !inner) return false;
  const d = new THREE.Vector3(inner.x - gate.x, 0, inner.z - gate.z).normalize();
  const p = { x: gate.x - d.z * 1.6, y: gate.y, z: gate.z + d.x * 1.6 };
  return stage(g, 'npc-mardonius', p, Math.atan2(-d.x, -d.z), 'lean');
}

/** Stage this quest's people for the current stage. False until the camp's spots exist. */
function applyStaging(q: QuestContext): boolean {
  const g = q.game;
  if (!where(g, OFFICE)) return false;
  if (q.stage === 'done') return true;
  stageAtSpot(g, 'npc-pudens', OFFICE, 'stand');
  stageAtSpot(g, 'npc-gratus', INFIRMARY, 'stand');
  if (q.flag('bitus-fate') === 'spared') stageAtSpot(g, 'npc-bitus-vinctus', CELL, 'sitGround');
  if (BEFORE_GATE.has(q.stage) && !q.vars.walkedIn) stageMardonius(g);
  // Capito has the lamp shop's stairs for as long as this lasts.
  const foot = stairFoot(g);
  if (foot) stage(g, CAPITO, { x: foot.x + 0.9, y: foot.y, z: foot.z + 0.5 }, Math.PI, 'sitGround');
  return true;
}

function stageNow(q: QuestContext) {
  if (q.vars.staged === q.stage) return;
  if (applyStaging(q)) q.vars.staged = q.stage;
}

// ------------------------------------------------------------------ the day

function stepCalendar(q: QuestContext) {
  if (q.vars.calDone) return;
  q.vars.calDone = true;
  (q.game as unknown as { calendar?: { stepToAnchor?(): boolean } }).calendar?.stepToAnchor?.();
}

/** The calendar already shows 13 May or later (a save from before this chapter existed, or a step taken). */
function pastTheColumn(g: Game): boolean {
  const d = (g as unknown as { calendar?: { date?(): { month: number; day: number } } }).calendar?.date?.();
  return !!d && (d.month > 4 || (d.month === 4 && d.day >= 13));
}

/** The camp sees visitors from first light on 13 May until dark: mirrored into a flag for the dialogue. */
function campOpen(q: QuestContext): boolean {
  return (!!q.vars.calDone || pastTheColumn(q.game)) && firstLight(hourOf(q.game));
}

function syncOpen(q: QuestContext) {
  const open = campOpen(q);
  if (q.flag(CAMP_OPEN_FLAG) !== open) q.setFlag(CAMP_OPEN_FLAG, open);
  if (q.stage === 'summons' && (open || q.vars.nightOver)) q.reveal('camp');
  if (q.stage === 'gate' && open) {
    q.reveal('gate');
    q.completeObjective('rest');
  }
}

/** At the gate while the camp is shut: say when to come (once per visit). */
function hintShut(q: QuestContext) {
  const why = q.vars.calDone ? 'dark' : 'tomorrow';
  if (campOpen(q) || q.vars.hintedShut === why) return;
  q.vars.hintedShut = why;
  hint(q.game, q.vars.calDone ? 'Pudens sees people from first light. Press T to wait.' : 'Pudens said tomorrow, at first light. There’s a bed at the lamp shop.');
}

// ------------------------------------------------------------------ interactions

/** A prompt at a world point (worked out when asked), kept until `unmark`; using it emits 'content:interact'. */
function mark(g: Game, id: string, at: () => { x: number; y: number; z: number } | null, up: number, verb: string, label: string, reach = 2.6) {
  let m = marks.get(g);
  if (!m) marks.set(g, (m = new Map()));
  const inter = g.interactions as unknown as { add?(t: object): unknown } | undefined;
  if (m.has(id) || !inter?.add) return;
  const pos = new THREE.Vector3();
  const off = inter.add({
    id: `content:${id}`,
    reach,
    position: () => {
      const p = at();
      return p ? pos.set(p.x, p.y + up, p.z) : pos.set(0, -1e4, 0);
    },
    verb: () => verb,
    label: () => label,
    interact: (gg: Game) => gg.events.emit('content:interact', { id }),
  });
  if (typeof off === 'function') m.set(id, off as () => void);
}

function unmark(g: Game, id: string) {
  marks.get(g)?.get(id)?.();
  marks.get(g)?.delete(id);
}

// ------------------------------------------------------------------ the night on the stairs

/** The door of the stairs, and the bed when it is over. */
function placeStairs(q: QuestContext) {
  const g = q.game;
  const foot = stairFoot(g);
  if (foot && (q.stage === 'summons' || q.stage === 'night' || q.stage === 'search' || q.stage === 'gate')) mark(g, STAIRS, () => foot, 1.1, 'Go up', 'The stairs over the lamp shop');
  else unmark(g, STAIRS);
  if (q.stage === 'gate') mark(g, BED, () => g.interiors?.toWorld?.(STAIR_CELL, { x: 5, y: 3.3, z: 9.8 }) ?? null, 0.6, 'Lie down', q.flag('mq05-lodger') === 'bed' ? 'The floor by the bed' : 'Festus’s bed');
  else unmark(g, BED);
}

/** The stairs in the street: Capito first, then up. */
function useStairs(q: QuestContext) {
  const g = q.game;
  if (q.stage === 'summons' && !q.vars.nightOver) {
    // Nobody to answer (no such person about): straight up.
    if (!g.dialogue?.start(CAPITO, { dialogueId: 'mq05-capito' })) startNight(q);
    return;
  }
  goUp(g);
}

function startNight(q: QuestContext) {
  if (q.stage !== 'summons') return;
  q.setStage('night');
  goUp(q.game);
}

/** The player walked out in the dark, or was carried off: the man goes away, and tries again on the Caelian. */
function nightLost(q: QuestContext, line: boolean) {
  const g = q.game;
  currentNight(g)?.dispose();
  const c = g.combat as unknown as { get?(id: string): unknown; despawn?(c: unknown): void } | undefined;
  const foe = c?.get?.(SICARIUS);
  if (foe) c?.despawn?.(foe);
  q.vars.nightOver = true;
  q.vars.nightPhase = 'over';
  q.vars.sicariusSpawned = false;
  if (line) say(g, 'Capito', 'He’s been up and he’s gone again. He wanted his as back.', 5);
  q.setStage('summons');
}

/** Afterwards the household comes up to see. */
function household(q: QuestContext) {
  const g = q.game;
  if (q.vars.householdUp || g.interiors?.current?.() !== STAIR_CELL) return;
  if (g.dialogue?.active || g.paused) return later(q, 1.5, () => household(q));
  q.vars.householdUp = true;
  currentNight(g)?.gather();
  g.dialogue?.start('npc-helpis', { dialogueId: 'mq05-after' });
}

/** Helpis and Fuscus go back to their shop when the player has left the stairs. */
function householdDown(g: Game) {
  for (const { id } of Object.values(HOUSEHOLD)) {
    const n = g.population?.get?.(id);
    if (!n || g.interiors?.cellAt?.(n.position) !== STAIR_CELL) continue;
    unstage(g, id);
    g.population?.despawn?.(n);
  }
}

/** To first light. */
function lieDown(q: QuestContext) {
  const g = q.game;
  // Nobody sleeps before the house has been up to see.
  if (q.flag('mq05-night') === 'stairs' && !q.vars.householdUp && g.interiors?.current?.() === STAIR_CELL) return household(q);
  const sheet = g.player?.sheet;
  const hours = (5.6 - hourOf(g) + 24) % 24;
  if (!sheet || hours > 14) return;
  const fade = (g.getSystem?.('ui') as unknown as { fade?(): Promise<void> } | undefined)?.fade?.() ?? Promise.resolve();
  void fade.then(() => {
    const r = sleep({ sheet: sheet as never, standing: g.standing as never, time: g.time, events: g.events }, hours, 'own');
    if (r.ok) hint(g, q.flag('mq05-lodger') === 'bed' ? 'It’s getting light. He hasn’t moved.' : 'It’s getting light. It’s a short bed.');
  });
}

// ------------------------------------------------------------------ the follower

function playerAt(g: Game): THREE.Vector3 | null {
  const p = g.player?.position;
  return p ? new THREE.Vector3(p.x, p.y, p.z) : null;
}

/** Near enough to the camp for the man in the dark cloak to make his move. */
function nearCamp(g: Game): boolean {
  const p = playerAt(g);
  if (!p || g.interiors?.current?.()) return false;
  const arch = where(g, ARCH);
  const camp = where(g, CAMP);
  return (!!arch && Math.hypot(p.x - arch.x, p.z - arch.z) < NEAR_ARCH) || (!!camp && Math.hypot(p.x - camp.x, p.z - camp.z) < NEAR_CAMP);
}

/** Unit vector from the player toward the camp (the way they are walking). */
function ahead(g: Game, p: THREE.Vector3): THREE.Vector3 {
  const t = where(g, ARCH) ?? where(g, CAMP);
  const d = t ? new THREE.Vector3(t.x - p.x, 0, t.z - p.z) : new THREE.Vector3(0, 0, -1);
  return d.lengthSq() > 1e-6 ? d.normalize() : new THREE.Vector3(0, 0, -1);
}

/** The water-carrier stops the player a few steps ahead and says his piece. */
function warn(q: QuestContext) {
  const g = q.game;
  const p = playerAt(g);
  if (!p || q.vars.warned) return;
  q.vars.warned = true;
  const d = ahead(g, p);
  const at = streetPoint(g, { x: p.x + d.x * 3.5, y: p.y, z: p.z + d.z * 3.5 });
  stage(g, 'npc-aquarius-caelius', at, Math.atan2(p.x - at.x, p.z - at.z), 'stand');
  say(g, 'Water-carrier', WATER_CARRIER_WARNING, 6);
}

/** The man in the dark cloak, 12 m behind the player, closing in. */
function spawnSicarius(q: QuestContext) {
  const g = q.game;
  const p = playerAt(g);
  if (!p || q.vars.sicariusSpawned || q.flag('mq05-sicarius-dead')) return;
  const d = ahead(g, p);
  const at = streetPoint(g, { x: p.x - d.x * 12, y: p.y, z: p.z - d.z * 12 });
  if (spawnEnemyAt(g, 'sicarius', at, { id: SICARIUS, npc: SICARIUS, name: 'Man in a dark cloak', profile: SICARIUS_PROFILE, quest: QUEST_ID, tags: [QUEST_ID, 'sicarius'], aggro: 30 })) q.vars.sicariusSpawned = true;
}

function startFollower(q: QuestContext) {
  if ((q.stage !== 'summons' && q.stage !== 'night') || !nearCamp(q.game)) return;
  currentNight(q.game)?.dispose();
  q.setStage('followed');
}

// ------------------------------------------------------------------ the board

/** The board on Pudens's table: an interaction just behind where he stands. */
function placeBoard(q: QuestContext) {
  const g = q.game;
  const office = where(g, OFFICE);
  if (!office) return;
  const h = facing(g, office, PRINCIPIA_GATE);
  const at = { x: office.x - Math.sin(h) * 0.8, y: office.y, z: office.z - Math.cos(h) * 0.8 };
  mark(g, BOARD_EXAMINE, () => at, 0.95, 'Look at', 'The board', 2.8);
}

/** Pudens shows you what is in the middle of it; then the board itself, in the journal. */
function lookAtBoard(q: QuestContext) {
  const g = q.game;
  if (q.stage !== 'board') return;
  if (!q.flag(LIST_FLAG) && g.dialogue?.start('npc-pudens', { dialogueId: 'mq05-list' })) return;
  boardSeen(q);
}

function boardSeen(q: QuestContext) {
  if (q.stage !== 'board') return;
  showBoard(q.game);
  say(q.game, 'Pudens', PUDENS_SUMUP, 7);
  q.completeObjective('board');
}

/** Open the journal's Board page, if there is a UI. */
function showBoard(g: Game) {
  const ui = (g as unknown as { ui?: { openMenu?(tab: string): { showBoard?(): void } | undefined } }).ui;
  ui?.openMenu?.('journal')?.showBoard?.();
}

// ------------------------------------------------------------------ the poll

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
        tick(q);
      },
    }),
  );
}

function stopPoll(g: Game) {
  polls.get(g)?.();
  polls.delete(g);
}

function tick(q: QuestContext) {
  if (!q.running) return;
  if (q.vars.staged !== q.stage) stageNow(q);
  syncOpen(q);
  startFollower(q);
  // (near the camp: after a rescue he waits there, not on the Tiber Island)
  if (q.stage === 'followed' && nearCamp(q.game)) spawnSicarius(q);
}

/** Run `fn` after `seconds` of game time, if the quest is still in the stage it was set in. */
function afterIn(q: QuestContext, seconds: number, fn: () => void) {
  const at = q.stage;
  new Sequence(q.game)
    .at(seconds, () => {
      if (q.running && q.stage === at) fn();
    })
    .start();
}

/** Run `fn` after `seconds` of game time, whatever stage the quest is in by then. */
function later(q: QuestContext, seconds: number, fn: () => void) {
  new Sequence(q.game).at(seconds, () => q.running && fn()).start();
}

/** Mardonius takes over from the guard: his talk opens once, a moment after the gate's. */
function openMardonius(q: QuestContext) {
  const g = q.game;
  if (q.vars.mardoniusOpened || !actorExists(g, 'npc-mardonius')) return;
  if (g.dialogue?.active) return afterIn(q, 1.5, () => openMardonius(q));
  q.vars.mardoniusOpened = true;
  g.dialogue?.start('npc-mardonius');
}

/** In through the gate (the guard's word, or walking past him): on to Pudens. */
function passGate(q: QuestContext) {
  if (!BEFORE_GATE.has(q.stage) || q.stage === 'summons' || q.stage === 'followed') return;
  q.completeObjective('gate');
  q.setStage('pudens');
}

// ------------------------------------------------------------------ the quest

const summons: QuestStageDef = {
  journal:
    'Pudens wants to see me tomorrow, at the couriers’ camp on the Caelian. First light. He said it in front of the whole Forum. Until then there’s a bed for me over the lamp shop. It was Festus’s, and it’s shorter than I am.',
  objectives: [
    // Not shown until the camp opens (syncOpen), or until the night has gone wrong: before that there is one thing to do.
    { id: 'camp', text: 'Go to the camp on the Caelian', hidden: true, target: { kind: 'location', id: GATE } },
    { id: 'bed', text: 'Go to bed, over the lamp shop', target: { kind: 'location', id: 'insula-mariorum' } },
  ],
  onEnter: (q) => {
    // mq-04 ended after midnight, or the date is already past 12 May: "tomorrow" is today.
    if (hourOf(q.game) < 4) stepCalendar(q);
    if (pastTheColumn(q.game)) q.vars.calDone = true;
    ensurePoll(q);
    stageNow(q);
    syncOpen(q);
    placeStairs(q);
    startFollower(q);
  },
};

const nightStage: QuestStageDef = {
  journal:
    'A man has given Capito an as to tell him which is my bed. He’s coming back when the lights are out. I have six lamps that Fuscus isn’t happy with, what’s left of the beans, and the bronze pot.',
  objectives: [
    { id: 'stairs', text: 'Set the stairs over the lamp shop', optional: true, target: { kind: 'location', id: 'insula-mariorum' } },
    { id: 'light', text: 'Put out the light, and wait', target: { kind: 'location', id: 'insula-mariorum' } },
    // (nothing to walk to: no marker)
    { id: 'dark', text: 'Stay up here in the dark until he comes', hidden: true },
  ],
  onEnter: (q) => {
    q.vars.nightPhase = 'set';
    for (const k of ['setLamps', 'setBeans', 'setPot', 'setLampsEver', 'setBeansEver', 'setPotEver', 'hitLodger', 'hitLamps']) delete q.vars[k];
    q.completeObjective('bed');
    stageNow(q);
    placeStairs(q);
    new StairNight(q);
  },
};

const followed: QuestStageDef = {
  journal: 'A water-carrier on the hill says there’s been a man in a dark cloak behind me since the Colosseum. He told me not to look round. I looked round.',
  objectives: [{ id: 'follower', text: 'The man in the dark cloak', target: { kind: 'npc', id: SICARIUS } }],
  onEnter: (q) => {
    stageNow(q);
    warn(q);
    spawnSicarius(q);
  },
};

const search: QuestStageDef = {
  journal: 'He never said a word, not even at the end. There was something smeared on the knife. I don’t know anybody in Rome well enough for that.',
  objectives: [{ id: 'search', text: 'Search the man in the dark cloak', target: { kind: 'npc', id: SICARIUS } }],
  onEnter: (q) => {
    stageNow(q);
    placeStairs(q);
    unstage(q.game, 'npc-aquarius-caelius');
    if (q.vars.searched) {
      q.completeObjective('search');
      q.setStage('gate');
    }
  },
};

const gate: QuestStageDef = {
  journal:
    'He had a tablet in his belt. THE NEW ONE. AT THE LAMPS, OR BEFORE THE CAMP. That’s me. It’s red wax, and there’s a horseman with a spear stamped on the frame. It’s the same as the one Festus carried.',
  // One thing at a time: the camp is shut until first light, so until then the marker is on the bed (syncOpen).
  objectives: [
    { id: 'gate', text: 'Get into the camp on the Caelian: show the guard Gratus’s token', hidden: true, target: { kind: 'npc', id: 'npc-custos-peregrinus' } },
    { id: 'rest', text: 'Lie down until first light, over the lamp shop', target: { kind: 'location', id: 'insula-mariorum' } },
  ],
  onEnter: (q) => {
    stageNow(q);
    syncOpen(q);
    placeStairs(q);
  },
};

const pudens: QuestStageDef = {
  journal: 'Mardonius took me across the yard. He helped carry Festus, and he’s the only one here who’s said hello. Pudens is in the room on the right.',
  objectives: [
    { id: 'pudens', text: 'Speak to Pudens', target: { kind: 'npc', id: 'npc-pudens' } },
    { id: 'accept', text: 'Say yes to Pudens, or no', hidden: true, target: { kind: 'npc', id: 'npc-pudens' } },
    { id: 'gratus', text: 'See Gratus, in the sick-room', optional: true, target: { kind: 'npc', id: 'npc-gratus' } },
    { id: 'bitus', text: 'See Bitus in the cell', optional: true, hidden: true, target: { kind: 'npc', id: 'npc-bitus-vinctus' } },
  ],
  onEnter: (q) => {
    q.vars.walkedIn = true;
    placeStairs(q);
    unstage(q.game, 'npc-mardonius');
    q.vars.staged = '';
    stageNow(q);
  },
};

const board: QuestStageDef = {
  journal:
    'I work for Pudens now. It’s a hundred denarii, and if it goes badly we’ve never met. Somebody means to kill Caesar in October. Somebody in this camp is helping, so he can’t ask the people in this camp. He made me wipe my hands before he opened the chest.',
  objectives: [{ id: 'board', text: 'Look at the board', target: { kind: 'location', id: OFFICE } }],
  onEnter: (q) => {
    q.setFlag(BOARD_FLAG, true);
    stageNow(q);
    placeBoard(q);
  },
  next: 'done',
};

const done: QuestStageDef = {
  journal:
    'It’s Rufa’s list. It’s in the middle of the table with a thread to everything, and four grown men have been at it for two days. Round it there are four lots of three people, and Pudens hasn’t a name for any of them. He’d begin with the money. What I’d like to know is who sat in this camp and copied out my shopping.',
  onEnter: (q) => {
    const g = q.game;
    for (const id of [BOARD_EXAMINE, STAIRS, BED]) unmark(g, id);
    currentNight(g)?.dispose();
    // The spared archer stays in his cell; everyone else goes back to their own day.
    for (const id of ['npc-pudens', 'npc-gratus', 'npc-mardonius', 'npc-aquarius-caelius', CAPITO]) unstage(g, id);
    stopPoll(g);
    // Act II begins: the player picks a group by asking Pudens (mq-06, The Purse, is the first built).
    g.events.emit('ui:banner', { kind: 'generic', label: 'Act II', title: 'The Board', subtitle: 'Ask Pudens where to begin', duration: 7 });
  },
  end: 'complete',
};

export default defineQuest({
  id: QUEST_ID,
  title: 'The Board',
  latin: 'Tabula',
  category: 'main',
  giver: 'npc-pudens',
  summary: 'Pudens, who runs the couriers, wants to see me at first light. Somebody else wants to see me before that.',
  stages: {
    start: summons,
    summons,
    night: nightStage,
    followed,
    search,
    gate,
    pudens,
    board,
    done,
  },
  triggers: {
    'quest:completed': (q, e) => {
      if (e.questId === 'mq-04-columna') q.start('summons');
    },
    // A save from before this chapter existed, with the Column already done: start it now.
    'save:loaded': (q) => {
      if (q.quest('mq-04-columna')?.completed) q.start('summons');
    },
  },
  on: {
    'location:entered': (q, e) => {
      // Capito, from the foot of the stairs, to anybody who comes near them.
      if (e.locationId === 'insula-mariorum' && q.stage === 'summons' && !q.vars.nightOver && !q.vars.capitoCalled) {
        q.vars.capitoCalled = true;
        say(q.game, 'Capito', 'Are you going up? It’s an as.', 4);
      }
      if (e.locationId === GATE) {
        q.completeObjective('camp');
        hintShut(q);
      }
      if ((e.locationId === PRINCIPIA_GATE || e.locationId === OFFICE) && q.stage === 'gate') passGate(q);
      startFollower(q);
      stageNow(q);
    },
    'interior:exited': (q, e) => {
      if (e.id !== STAIR_CELL) return;
      if (q.stage === 'night' && currentNight(q.game)?.dark) nightLost(q, true);
      householdDown(q.game);
    },
    'dialogue:ended': (q, e) => {
      if (e.dialogueId === 'mq05-lodger' && q.stage === 'night') {
        if (!q.flag('mq05-lodger')) q.setFlag('mq05-lodger', 'down');
        currentNight(q.game)?.settle();
      }
      // Capito knows what he is to do: up you go.
      if (e.dialogueId === 'mq05-capito' && q.flag('mq05-capito')) startNight(q);
      if (e.dialogueId === 'mq05-list' && q.flag(LIST_FLAG)) boardSeen(q);
      // He stands between you and it: asked, he has said "come round to this side", and that is as good as looking.
      if (e.dialogueId === 'npc-pudens' && q.vars.cameRound) {
        q.vars.cameRound = false;
        lookAtBoard(q);
      }
    },
    'time:hour': (q, e) => {
      if (e.hour === 0) stepCalendar(q);
      syncOpen(q);
    },
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'mq05-after' && e.nodeId === 'a10f') currentNight(q.game)?.gather(['florus']);
      if (e.dialogueId === 'npc-custos-peregrinus' && e.nodeId === 'gateEnd') {
        passGate(q);
        afterIn(q, 1.2, () => openMardonius(q));
      }
      if (e.dialogueId === 'npc-pudens' && e.nodeId === 'tBoard') q.vars.cameRound = true;
      if (e.dialogueId === 'npc-pudens' && q.stage === 'pudens') {
        if (e.nodeId === 'offer') {
          q.completeObjective('pudens');
          q.reveal('accept');
        }
        if (e.nodeId === 'bitusCell') q.reveal('bitus');
        if (e.nodeId === 'acceptEnd') {
          q.completeObjective('pudens');
          q.completeObjective('accept');
          q.setStage('board');
        }
      }
      if (e.dialogueId === 'npc-gratus' && e.nodeId === 'g5' && (q.stage === 'pudens' || q.stage === 'board')) q.completeObjective('gratus');
      if (e.dialogueId === 'npc-bitus-vinctus' && e.nodeId === 'v1') {
        q.reveal('bitus');
        q.completeObjective('bitus');
      }
    },
    'content:interact': (q, e) => {
      if (e.id === BOARD_EXAMINE) lookAtBoard(q);
      else if (e.id === STAIRS) useStairs(q);
      else if (e.id === BED) lieDown(q);
      else if (e.id === LIGHT || (['lamps', 'beans', 'pot'] as const).some((t) => trapId(t) === e.id)) {
        currentNight(q.game)?.use(e.id);
        if (e.id === LIGHT) q.reveal('dark');
      }
    },
    'actor:killed': (q, e) => {
      if (base(e.victimId) !== SICARIUS) return;
      q.setFlag('mq05-sicarius-dead', true);
      if (q.stage === 'followed' || q.stage === 'night') {
        if (q.stage === 'night') {
          q.setFlag(NIGHT_FLAG, 'stairs');
          currentNight(q.game)?.over();
        }
        q.completeObjective('follower');
        q.setStage('search');
        if (q.flag(NIGHT_FLAG) === 'stairs') later(q, 4, () => household(q));
        // Knocked out rather than killed: there is no body to search, so the tablet is taken from him now.
        if (e.tags?.includes('ko') || e.tags?.includes('fled')) giveItem(q, TABLET);
      }
    },
    'item:added': (q, e) => {
      if (e.itemId !== TABLET) return;
      q.vars.searched = true;
      if (q.stage === 'search') {
        q.completeObjective('search');
        q.setStage('gate');
      }
    },
    // Beaten and carried off to the Tiber Island: the man left behind leaves the world, so he is put back
    // when the player comes to the camp again.
    'combat:rescued': (q) => {
      if (q.stage === 'followed') q.vars.sicariusSpawned = false;
      if (q.stage === 'night') nightLost(q, false);
    },
    'save:loaded': (q) => {
      // Staging, the poll, the board and the foe are not saved: put back what this stage needs.
      const g = q.game;
      q.vars.staged = '';
      q.vars.sicariusSpawned = false;
      for (const id of [BOARD_EXAMINE, STAIRS, BED]) unmark(g, id);
      ensurePoll(q);
      syncOpen(q);
      // The body is not saved: a dead follower can no longer be searched.
      if (q.stage === 'search') {
        q.completeObjective('search');
        q.setStage('gate');
      }
      if (q.stage === 'followed') spawnSicarius(q);
      // Saved in the middle of the night: the stairs are to be set again.
      if (q.stage === 'night') {
        q.vars.nightPhase = 'set';
        new StairNight(q);
      }
      placeStairs(q);
      if (q.stage === 'board') placeBoard(q);
      stageNow(q);
    },
  },
  rewards: { denarii: 100, skillXp: ['rhetoric'] },
});
