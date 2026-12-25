/**
 * mq-06-sacculus "The Purse" (docs/STORY.md chapter 6). Main quest, Act II, from 13 May AD 113 at
 * the player's own pace: the first group on Pudens's board, the money behind the plot.
 *
 *   lead     find out who "…NARIVS AVIT…" is (Primigenius, keeper of the Horrea Agrippiana)  → names
 *   names    prove Euhodus (the arrow, or his shop boy's ledger page), Hermogenes (the drachm,
 *            or his clerk Lycus's tablets) and what Avitus keeps in his sealed bays: carry five sacks
 *            in as a porter (content/porterDay.ts), or Primigenius opens one by day once shown proof,
 *            or the night porter looks up at the sky; any order                          → avitus
 *            Optional: at the lamp shop Callistus counts heads for the rent.
 *   avitus   face Avitus in his counting-room: he pays and runs, or calls two knife-men; then
 *            arrest, let run or kill                                                   → report
 *   report   report to Pudens at the Castra Peregrina (optional: Avitus's papers, and what to do
 *            about the last line of them)                                               → done
 *   done     the banner "The Purse is broken"; end 'complete'
 *
 * Starts from Pudens ("The Purse", node sLead: stage `lead`) or from Primigenius naming the three
 * men (node hNames: stage `names`). Each man proven sets `board:<id>` and `board-how:<id>` (the
 * board, game/board/board.ts). Staging (Avitus in his counting-room) and the two interactions (the
 * sacks in the bay, the counting-room's chest) are applied on stage entry, on the 0.5 s poll until
 * the warehouse's spots exist, and on 'save:loaded'.
 */
import * as THREE from 'three';
import { Draw } from '../../arch/fabric/draw';
import { placeProp } from '../../arch/props';
import { MeshBuilder } from '../../gfx/MeshBuilder';
import type { Game } from '../../core/Game';
import { howFlag } from '../../game/board/board';
import { actorExists, hint, hourOf, say, spawnEnemyAt, stage, unstage } from '../../content/director';
import { AVITUS_KNIFE_PROFILE } from '../../content/profiles';
import { goneHome, onScale, otherLoaded, otherTalked, theOtherOne } from '../../content/otherOne';
import { LAMP_SHOP_TARGET, lampShop, sceneOver } from '../../content/lampShop';
import { giveItem, hasItem } from '../../content/questkit';
import { currentPorterDay, FALLEN, PILE, PorterDay, PUT_DOWN, SACK_ITEM } from '../../content/porterDay';
import { Sequence, stageTicker } from '../../content/sequence';
import { body, placeThing, removeThing, roomRound, saveBefore, stealthOf, walkable } from '../play';
import { defineQuest, type QuestContext, type QuestStageDef } from '../types';

export const QUEST_ID = 'mq-06-sacculus';

const AVITUS = 'npc-avitus';
const KNIVES = ['sica-aviti-1', 'sica-aviti-2'];
const KNIFE_KIND = 'grassator';
const DRACHM = 'quest-drachma-parthica';
const PAPERS = 'quest-chartae-aviti';
const PAGE = 'quest-rationes-euhodi';
const SACKS = 'mq06-sacks';
const CHEST = 'mq06-chest';

/** The warehouse's places (the Horrea Agrippiana's builder or content/places.ts). */
const GATE = 'agrippiana-gate';
const BAYS = 'agrippiana-bays';
const OFFICE = 'agrippiana-office';
const CAMP = 'castra-peregrina';
const KEEPER = 'npc-horrearius';
const CALLISTUS = 'npc-callistus';

/** How each man was proven: the line under his face on the board. */
const HOW: Record<string, string> = {
  arrow: 'He tried to sell me the same as he sold Pinarius.',
  ledger: 'There’s a page of his order-book, with a horse on the back.',
  drachm: 'He gave me a price for a Parthian coin before he’d picked it up.',
  lycus: 'His clerk writes the names in, but very small.',
  followed: 'I walked behind his silver all the way there. It went in a wheat sack, and it stopped to sit down.',
  carried: 'I carried his silver there myself. He weighed it, and told me what was still owing.',
  bays: 'Three of his sacks were heavier than wheat.',
};

const base = (id: string) => id.split('~')[0];
const daytime = (h: number) => h >= 6 && h < 19;

// Per game (not saved): the poll and the two interactions.
const polls = new WeakMap<Game, () => void>();
const marks = new WeakMap<Game, Map<string, () => void>>();

// ------------------------------------------------------------------ places, staging, interactions

function where(g: Game, id: string): THREE.Vector3 | null {
  const p = g.locations?.get(id)?.position;
  return p ? new THREE.Vector3(p.x, p.y ?? 0, p.z) : null;
}

/** Heading from a point toward another place. */
function facing(g: Game, from: THREE.Vector3, toward: string): number {
  const t = where(g, toward);
  return t ? Math.atan2(t.x - from.x, t.z - from.z) : 0;
}

/** An "examine" spot (the sacks, the chest) at a place; replaced if it already exists. */
function mark(g: Game, key: string, place: string, label: string, verb: string) {
  let m = marks.get(g);
  if (!m) marks.set(g, (m = new Map()));
  if (m.has(key)) return;
  const p = where(g, place);
  const inter = g.interactions as unknown as { add?(t: object): unknown } | undefined;
  if (!p || !inter?.add) return;
  const pos = new THREE.Vector3(p.x, p.y + 0.8, p.z);
  const off = inter.add({
    id: `content:${key}`,
    reach: 2.8,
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
    if (key && k !== key) continue;
    off();
    m.delete(k);
  }
}

// ------------------------------------------------------------------ the porter's morning

/** Five sacks for Primigenius (also after a load, if they were not all in). */
function startPorter(q: QuestContext) {
  if (q.flag('mq06-porter') !== 'hired' || currentPorterDay(q.game)) return;
  new PorterDay(q, {
    heavyIn: () => bayOpened(q, 'work'),
    finished: () => later(q, 5, () => paidOff(q)),
  });
}

/** Primigenius comes to look at them, and pays. */
function paidOff(q: QuestContext, up = false) {
  const g = q.game;
  if (q.flag('mq06-porter') !== 'hired') return;
  if (g.dialogue?.active || g.paused) return later(q, 1.5, () => paidOff(q));
  const bays = where(g, BAYS);
  const p = g.player?.position;
  // He is not going to shout it across the yard: he comes over, if the player is still by the sacks.
  if (bays && p && Math.hypot(p.x - bays.x, p.z - bays.z) < 9 && !up) {
    stage(g, KEEPER, { x: bays.x + 1.8, y: bays.y, z: bays.z }, Math.atan2(p.x - bays.x - 1.8, p.z - bays.z), 'stand');
    // A moment to be up off his bench: the camera takes the height of his head when he begins to speak.
    return later(q, 1.2, () => paidOff(q, true));
  }
  if (!up) {
    const k = g.actors?.get?.(KEEPER)?.position;
    if (k && p && Math.hypot(p.x - k.x, p.z - k.z) > 6) return later(q, 1.5, () => paidOff(q));
  }
  g.dialogue?.start(KEEPER, { dialogueId: 'mq06-foreman' });
}

/** Run `fn` after `seconds` of game time, if the quest is still running. */
function later(q: QuestContext, seconds: number, fn: () => void) {
  new Sequence(q.game).at(seconds, () => q.running && fn()).start();
}

// ------------------------------------------------------------------ two of them, with your hands

const LOOKING = new Set(['lead', 'names']);

/** The other porter crosses the Forum with Avitus's silver, once the five sacks are in (content/otherOne.ts). */
function otherOne(q: QuestContext) {
  const wanted = LOOKING.has(q.stage) && q.flag('mq06-porter') === 'paid' && !unmasked(q, 'hermogenes') && (!!q.vars.other || (hourOf(q.game) >= 7 && hourOf(q.game) < 15));
  theOtherOne(q, wanted, { weighed: (how) => unmask(q, 'hermogenes', how, 'Hermogenes', 'hermogenes') });
}

const BOOK = 'mq06-book';
const EUHODUS = 'npc-euhodus';
let bookOut: { game: Game; unwatch: () => void } | null = null;

/** Euhodus's order-book is on a stool a step behind him. Out of his sight it can be had for nothing; in it, for twelve. */
function orderBook(q: QuestContext) {
  const g = q.game;
  const him = body(g, EUHODUS);
  const p = g.player?.position;
  const wanted = LOOKING.has(q.stage) && !unmasked(q, 'euhodus') && !!him && !!p && Math.hypot(him.position.x - p.x, him.position.z - p.z) < 40;
  if (bookOut && (!wanted || bookOut.game !== g)) {
    bookOut.unwatch();
    bookOut = null;
    removeThing(BOOK);
  }
  if (!wanted || bookOut || !him) return;
  const h = him.heading;
  const at = walkable(g, { x: him.position.x - Math.sin(h) * 1.7 + Math.cos(h) * 1.3, z: him.position.z - Math.cos(h) * 1.7 - Math.sin(h) * 1.3 }, 1.5);
  bookOut = { game: g, unwatch: stealthOf(g).watch({ npcId: EUHODUS, street: true }) };
  placeThing(g, {
    id: BOOK, at, heading: h, object: orderBookModel, height: 0.65, reach: 2.2, verb: 'Tear a page out of', label: 'Euhodus’s order-book', detail: () => 'The one with a horse on the back', illegal: () => true,
    use: () => {
      const seen = stealthOf(g).seen(EUHODUS);
      if (seen && seen.level >= 35) return void g.dialogue?.start(EUHODUS, { dialogueId: 'mq06-caught' });
      if (!hasItem(q, PAGE)) giveItem(q, PAGE);
      // Somebody will be blamed for it.
      if (!q.flag('mq06-felix')) q.setFlag('mq06-felix', 'took');
      unmask(q, 'euhodus', 'ledger', 'Tiberius Claudius Euhodus', 'euhodus');
    },
  });
}

/** A stool with a stack of papyrus on it, tied down one side with string. */
function orderBookModel(): THREE.Object3D {
  const b = new MeshBuilder();
  const d = new Draw(b);
  placeProp(d, 'stool', 0, 0, 0, 0, { collide: false });
  for (let i = 0; i < 5; i++) d.box('fabric_white', (i % 2) * 0.012, 0.475 + i * 0.012, (i % 3) * 0.008, 0.24, 0.01, 0.3, { ry: (i - 2) * 0.03 });
  d.box('wood_dark', -0.1, 0.54, 0, 0.012, 0.012, 0.31);
  return b.build('mq06:order-book');
}

// ------------------------------------------------------------------ the count at the lamp shop

const COUNTING = new Set(['names', 'avitus', 'report']);

/** Callistus is indoors at the lamp shop, by day, until he has counted it (content/lampShop.ts). */
function countHeads(q: QuestContext) {
  const waiting = !q.flag('mq06-heads') && COUNTING.has(q.stage) && daytime(hourOf(q.game));
  lampShop(q, waiting ? { key: 'heads', dialogueId: 'mq06-heads', npc: CALLISTUS, guest: { npc: CALLISTUS, place: 'count', loop: 'stand' }, call: ['Capito', 'He’s in there. The landlord. He’s got a sheet.'] } : null);
}

/** Put this stage's people and interactions where they belong. False until the spots exist. */
function applyStaging(q: QuestContext): boolean {
  const g = q.game;
  if (!where(g, OFFICE)) return false;
  if (q.flag('mq06-bay-open') && !q.flag('mq06-knives-found')) mark(g, SACKS, BAYS, 'The heavy sack', 'Cut open');
  if (q.stage === 'avitus') {
    if (!q.flag('mq06-avitus-fate') && !q.vars.avitusGone) {
      const p = where(g, OFFICE)!;
      stage(g, AVITUS, p, facing(g, p, BAYS), 'stand');
    }
  }
  if ((q.stage === 'avitus' || q.stage === 'report') && q.flag('mq06-avitus-fate') && !q.vars.papers) mark(g, CHEST, OFFICE, 'Avitus’s chest', 'Search');
  return true;
}

function stageNow(q: QuestContext) {
  if (q.vars.staged === q.stage) return;
  if (applyStaging(q)) q.vars.staged = q.stage;
}

function restage(q: QuestContext) {
  q.vars.staged = '';
  stageNow(q);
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
        if (!q.running) return;
        if (q.vars.staged !== q.stage) stageNow(q);
        countHeads(q);
        otherOne(q);
        orderBook(q);
        if (q.stage === 'avitus' && !q.flag('mq06-avitus-fate')) saveBefore(q, OFFICE);
      },
    }),
  );
}

function stopPoll(g: Game) {
  polls.get(g)?.();
  polls.delete(g);
}

// ------------------------------------------------------------------ the three men

const unmasked = (q: QuestContext, id: string) => q.flag(`board:${id}`) === true;

/** A man proven: his face on the board, the line saying how, a word on screen. */
function unmask(q: QuestContext, id: 'euhodus' | 'hermogenes' | 'pinarius-avitus', how: keyof typeof HOW, name: string, objective: string) {
  if (unmasked(q, id)) return;
  q.setFlag(`board:${id}`, true);
  q.setFlag(howFlag(id), HOW[how]);
  q.completeObjective(objective);
  q.game.events.emit('ui:notify', { text: `Unmasked on the board: ${name}.`, kind: 'quest' });
  allThree(q);
}

/** All three proven: on to Avitus himself. */
function allThree(q: QuestContext) {
  if (q.stage !== 'names') return;
  if (unmasked(q, 'euhodus') && unmasked(q, 'hermogenes') && unmasked(q, 'pinarius-avitus')) q.setStage('avitus');
}

/** A bay is open (Primigenius by day, the porter by night, or you carried them in yourself): the sacks can be looked at. */
function bayOpened(q: QuestContext, by: 'keeper' | 'porter' | 'work') {
  if (q.flag('mq06-bay-open')) return;
  q.setFlag('mq06-bay-open', true);
  q.vars.bayBy = by;
  restage(q);
}

// ------------------------------------------------------------------ Avitus

/** On his way in: whoever let you at the sacks says so (and that you were asked about, if Mardonius was told). */
function warn(q: QuestContext) {
  if (q.vars.warned) return;
  q.vars.warned = true;
  const night = !daytime(hourOf(q.game));
  const who = night ? 'Night porter' : 'Primigenius';
  say(q.game, who, night ? 'He’s in there now, with a light lit! You could see that from above! And he’s got two with him, and they’re no porters.' : 'He’s come in to do his sums. He’s got two with him, and I said, are you the porters? And they walked straight by me.', 6);
  if (q.flag('mq05-told-mardonius') === true) later(q, 6.2, () => say(q.game, who, 'And there was a man from the Caelian here yesterday, a very nice man, he made me laugh. He wanted to know what you look like.', 5));
}

/** The two knife-men come out of the back room, either side of the counting-room; the second lets the first begin. */
function spawnKnives(q: QuestContext) {
  const g = q.game;
  if (q.vars.knivesSpawned || q.flag('mq06-knives-dead')) return;
  const p = where(g, OFFICE) ?? (g.player?.position ? new THREE.Vector3(g.player.position.x, g.player.position.y, g.player.position.z) : null);
  if (!p) return;
  const h = facing(g, p, BAYS);
  // His counting-room is a pocket four metres wide: they stand where there is room, not in its walls.
  const room = roomRound(g, p, KNIVES.length);
  KNIVES.forEach((id, i) => {
    const side = i === 0 ? 1 : -1;
    const free = room?.[i] ?? room?.[0];
    const at = free ? { x: free.x, y: p.y, z: free.z } : { x: p.x + Math.cos(h) * side * 2.2 - Math.sin(h) * 1.5, y: p.y, z: p.z - Math.sin(h) * side * 2.2 - Math.cos(h) * 1.5 };
    spawnEnemyAt(g, KNIFE_KIND, at, { id, name: 'Hired knife', profile: AVITUS_KNIFE_PROFILE, quest: QUEST_ID, tags: [QUEST_ID, 'avitus-knife'], aggro: 30, opener: i ? 'delayed-power' : undefined });
  });
  q.vars.knivesSpawned = true;
}

/** The player has decided (or Avitus is dead): to the report. */
function decided(q: QuestContext, fate: 'arrested' | 'ran' | 'killed') {
  if (q.flag('mq06-avitus-fate')) return;
  q.setFlag('mq06-avitus-fate', fate);
  q.completeObjective('face');
  if (fate !== 'killed') {
    q.vars.avitusGone = true;
    unstage(q.game, AVITUS);
  }
  q.setStage('report');
}

// ------------------------------------------------------------------ the quest

const drachmObjective = { id: 'drachm', text: 'Get the Parthian coin back from Pudens', optional: true, hidden: true, target: { kind: 'npc' as const, id: 'npc-pudens' } };

/** Without the drachm (Gratus kept it), Pudens has it for the player: an optional objective. */
function offerDrachm(q: QuestContext) {
  if (hasItem(q, DRACHM)) q.completeObjective('drachm');
  else q.reveal('drachm');
}

const lead: QuestStageDef = {
  journal:
    'I said I’d begin with the money. There’s half a name on the scraped tablet, “…NARIVS AVIT…”. He buys wheat for the army and keeps it at Agrippa’s warehouse on the Vicus Tuscus. They’re always short of porters.',
  objectives: [{ id: 'name', text: 'Find out who “…NARIVS AVIT…” is, at Agrippa’s warehouse', target: { kind: 'npc', id: 'npc-horrearius' } }, drachmObjective],
  onEnter: (q) => {
    ensurePoll(q);
    offerDrachm(q);
    stageNow(q);
  },
};

const names: QuestStageDef = {
  journal:
    'He’s called Sextus Pinarius Avitus. He has three bays at the back, with his own seal on them over Primigenius’s, which has hurt Primigenius. Euhodus comes to see him, who sells swords on the Sacred Way, and a banker called Hermogenes from the Basilica Aemilia. That’s all three names. Primigenius thinks I’m the porter.',
  objectives: [
    // Only while they last, and then before everything else.
    { id: 'load', text: 'Take the next sack from the pile at the gate', short: 'Take a sack from the gate', hidden: true, target: { kind: 'location', id: GATE } },
    { id: 'sacks', text: 'Carry the sacks into Avitus’s bay, right at the back', short: 'Carry the sacks into Avitus’s bay', count: 5, hidden: true, target: { kind: 'location', id: BAYS } },
    { id: 'scale', text: 'Put the sack down on the banker’s scale', hidden: true, target: { kind: 'npc', id: 'npc-hermogenes' } },
    { id: 'other', text: 'See where the other porter is going with that sack', short: 'See where the other porter is going', hidden: true, target: { kind: 'npc', id: 'npc-baiulus-alter' } },
    { id: 'euhodus', text: 'Find out what Euhodus sold Avitus', target: { kind: 'npc', id: 'npc-euhodus' } },
    { id: 'hermogenes', text: 'Find out what Hermogenes changes for him', target: { kind: 'npc', id: 'npc-hermogenes' } },
    { id: 'bays', text: 'See inside Avitus’s bays at the warehouse (they need a porter)', target: { kind: 'location', id: BAYS } },
    { id: 'heads', text: 'Look in at the lamp shop: Callistus is counting heads for the rent', optional: true, target: LAMP_SHOP_TARGET },
    drachmObjective,
  ],
  onEnter: (q) => {
    ensurePoll(q);
    q.completeObjective('name');
    offerDrachm(q);
    // Proven before this stage (a save, or a quick player): count it now.
    if (unmasked(q, 'euhodus')) q.completeObjective('euhodus');
    if (unmasked(q, 'hermogenes')) q.completeObjective('hermogenes');
    if (unmasked(q, 'pinarius-avitus')) q.completeObjective('bays');
    if (q.flag('mq06-heads')) q.completeObjective('heads');
    startPorter(q);
    restage(q);
    allThree(q);
  },
};

const avitus: QuestStageDef = {
  journal:
    'So the silver goes to Hermogenes and comes out as good money, Euhodus gets the good money, and Avitus gets two hundred knives in his wheat. Nobody has paid anybody the right amount. Avitus is in his counting-room, next to the bays.',
  objectives: [{ id: 'face', text: 'See Avitus in his counting-room', target: { kind: 'npc', id: AVITUS } }],
  onEnter: (q) => {
    ensurePoll(q);
    restage(q);
    warn(q);
  },
};

const report: QuestStageDef = {
  journal: 'That’s Avitus done with. There’s his chest to look in, if I want to, and then Pudens to tell.',
  objectives: [
    { id: 'report', text: 'Tell Pudens', target: { kind: 'npc', id: 'npc-pudens' } },
    { id: 'papers', text: 'Look in Avitus’s chest', optional: true, target: { kind: 'location', id: OFFICE } },
  ],
  onEnter: (q) => {
    ensurePoll(q);
    if (q.vars.papers) q.completeObjective('papers');
    restage(q);
    if (!daytime(hourOf(q.game))) hint(q.game, 'Pudens sees people by day. Press T to wait until morning.');
  },
};

const done: QuestStageDef = {
  journal:
    'That’s the money done. Pudens is leaving the sword man and the banker where they are, to see who calls. I had supper at the lamp shop. There was fish. Fuscus asked me what I’d been carrying, and I said wheat.',
  onEnter: (q) => {
    const g = q.game;
    unmark(g);
    unstage(g, AVITUS);
    unstage(g, CALLISTUS);
    unstage(g, KEEPER);
    goneHome(q);
    currentPorterDay(g)?.dispose();
    g.player?.inventory?.remove?.(SACK_ITEM, 1);
    stopPoll(g);
    const gold = ['mercator-piperis', 'asclepiodotus', 'mardonius'].every((id) => q.flag(`board:${id}`) === true);
    g.events.emit('ui:banner', { kind: 'generic', label: 'Act II', title: 'The Purse', subtitle: gold ? 'That’s two of the four' : 'That’s one of the four. Ask Pudens for the next', duration: 7 });
  },
  end: 'complete',
};

export default defineQuest({
  id: QUEST_ID,
  title: 'The Purse',
  latin: 'Sacculus',
  category: 'main',
  giver: 'npc-pudens',
  summary: 'Somebody is paying for all this. There are three men’s names on a scraped tablet, or bits of them.',
  stages: {
    start: lead,
    lead,
    names,
    avitus,
    report,
    done,
  },
  on: {
    'dialogue:node': (q, e) => {
      const { dialogueId: d, nodeId: n } = e;
      if (d === 'npc-horrearius' && n === 'hNames' && q.stage === 'lead') q.setStage('names');
      if (d === 'npc-horrearius' && n === 'hHire') startPorter(q);
      if (d === 'npc-horrearius' && n === 'hOpen') bayOpened(q, 'keeper');
      if (d === 'mq06-heads' && n === 'kEnd') q.completeObjective('heads');
      if (d === 'npc-ianitor-horreorum' && n === 'nOpen') bayOpened(q, 'porter');
      if (q.stage === 'names' || q.stage === 'lead') {
        if (d === 'npc-euhodus' && n === 'eConfessEnd') unmask(q, 'euhodus', 'arrow', 'Tiberius Claudius Euhodus', 'euhodus');
        if (d === 'npc-euhodus' && n === 'ePage') q.setFlag(howFlag('euhodus'), HOW.ledger);
        if (d === 'npc-puer-euhodi' && n === 'fLedger') unmask(q, 'euhodus', 'ledger', 'Tiberius Claudius Euhodus', 'euhodus');
        if ((d === 'npc-hermogenes' || d === 'npc-lycus') && n === 'scale') onScale(q);
        if (d === 'npc-hermogenes' && n === 'hgOthers') unmask(q, 'hermogenes', 'drachm', 'Hermogenes', 'hermogenes');
        if (d === 'mq06-caught' && n === 'cPage') unmask(q, 'euhodus', 'ledger', 'Tiberius Claudius Euhodus', 'euhodus');
        if (d === 'npc-lycus' && n === 'lTablets') unmask(q, 'hermogenes', 'lycus', 'Hermogenes', 'hermogenes');
      }
      if (d === 'npc-avitus' && q.stage === 'avitus') {
        if (n === 'aFight') spawnKnives(q);
        if (n === 'aTake' || n === 'aRun') decided(q, 'ran');
        if (n === 'aArrested') decided(q, 'arrested');
      }
      if (d === 'npc-pudens' && n === 'sDone' && q.stage === 'report') {
        q.completeObjective('report');
        q.setStage('done');
      }
    },
    'dialogue:ended': (q, e) => {
      if (e.dialogueId === 'mq06-heads') sceneOver(q, false);
      if (e.dialogueId === 'npc-baiulus-alter') otherTalked(q);
      if (e.dialogueId === 'mq06-foreman' && q.flag('mq06-porter') === 'paid') {
        currentPorterDay(q.game)?.dispose();
        unstage(q.game, KEEPER);
      }
    },
    'content:interact': (q, e) => {
      const g = q.game;
      if (e.id === PILE || e.id === FALLEN || e.id === PUT_DOWN) currentPorterDay(g)?.use(e.id);
      if (e.id === SACKS) {
        q.setFlag('mq06-knives-found', true);
        unmark(g, SACKS);
        say(g, '', 'There is a hand of wheat at the top. Under it are knives, tied in tens, and somebody has put a rag round the points.', 6);
        unmask(q, 'pinarius-avitus', 'bays', 'Sextus Pinarius Avitus', 'bays');
      }
      if (e.id === CHEST && !q.vars.papers) {
        q.vars.papers = true;
        unmark(g, CHEST);
        if (!hasItem(q, PAPERS)) giveItem(q, PAPERS);
        q.completeObjective('papers');
        // What is in them, and the last line of it.
        g.dialogue?.start(AVITUS, { dialogueId: 'mq06-papers' });
      }
    },
    'item:added': (q, e) => {
      if (e.itemId === DRACHM) q.completeObjective('drachm');
      if (e.itemId === PAPERS) {
        q.vars.papers = true;
        q.completeObjective('papers');
      }
    },
    'actor:killed': (q, e) => {
      const id = base(e.victimId);
      if (KNIVES.includes(id)) {
        q.vars.knivesKilled = Number(q.vars.knivesKilled ?? 0) + 1;
        if (Number(q.vars.knivesKilled) >= KNIVES.length) {
          q.setFlag('mq06-knives-dead', true);
          hint(q.game, 'Avitus is still at his table.');
        }
      }
      if (id === AVITUS) decided(q, 'killed');
    },
    'location:entered': (q, e) => {
      if (e.locationId === CAMP && q.stage === 'report' && !daytime(hourOf(q.game))) hint(q.game, 'Pudens sees people by day. Press T to wait until morning.');
      stageNow(q);
    },
    // Beaten and carried off to the Tiber Island: the knife-men don't wait for a second round (as after a load).
    'combat:rescued': (q) => {
      if (q.stage === 'avitus' && q.vars.knivesSpawned && !q.flag('mq06-knives-dead')) q.setFlag('mq06-knives-dead', true);
    },
    'save:loaded': (q) => {
      // Staging, the poll, the interactions and the knife-men are not saved: put back what this stage needs.
      const g = q.game;
      unmark(g);
      ensurePoll(q);
      q.vars.homeScene = q.vars.shopGuest = '';
      otherLoaded(q);
      currentPorterDay(g)?.dispose();
      startPorter(q);
      if (q.flag('mq06-porter') === 'hired' && Number(q.vars.sacksIn ?? 0) >= 5) later(q, 3, () => paidOff(q));
      // Knife-men who were fighting when the game was saved don't come back: the fight is over.
      if (q.stage === 'avitus' && q.vars.knivesSpawned && !q.flag('mq06-knives-dead') && !KNIVES.some((id) => actorExists(g, id))) q.setFlag('mq06-knives-dead', true);
      restage(q);
    },
  },
  rewards: { denarii: 150, skillXp: ['mercatura', 'rhetoric'] },
});
