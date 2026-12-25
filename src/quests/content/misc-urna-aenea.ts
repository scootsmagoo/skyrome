/**
 * misc-urna-aenea "The Bronze Pot" (docs/design/world-life.md §4.8 Q2; docs/design/quests-2026-12.md §5).
 *
 * A bronze pot has gone from Primus's coppersmith's shop in the Vicus Tuscus. His notice offers 65
 * sesterces for it and 20 more for the thief, in the words of a real Pompeian one (CIL IV 64) [A].
 * Offered by Cerdo's cry, a painted notice and Primus himself, after mq-01. Nothing here takes the
 * tracker from the main quest (QuestSystem.start sees to that).
 *
 *   start        question Felix, the apprentice: Rhetoric DC 25, or the dicers' word at the Silver Pig → fence
 *   fence        Crispina has the pot. Ask to see it and it stands in her doorway: pay 10 den., frighten
 *                her (Rhetoric DC 40), take it while her back is turned, or have the vigiles fetch it
 *                (the reward is smaller)                                                          → return
 *   return       carry it across Rome. It is very large and very shiny and everybody has read the notice.
 *                By day the dyers' boy, who has been looking for it for days, is on the way: he sees it and
 *                comes after the player, shouting. Outrun him, let him take the other handle, put it on
 *                your head (he is looking for a pot, not a hat), or go by night                   → thief
 *   thief        name Felix (+20 HS) or cover for him (better still if his 30 as at the dice are paid). With
 *                the dyers' boy there it is he who tells, unless he has been asked not to
 *                                                                      → done-named | done-cover(-paid)
 *
 * Crispina stays afterwards as Rome's fence (keeper-subura-receptatrix, vendor kind receptator): receivers
 * (receptatores) were punished like the thieves [P]. Fama plebs +3. The quest's nodes are written in
 * src/life/data/keepers/quests-f.ts (Primus, Felix, Crispina) and src/dialogue/content/misc-life-f.ts
 * (Cnaeus at the dice, the optio, Crocus the dyers' boy).
 *
 * Vars: out (the pot stands in her doorway), head (on the player's head), boy ('after' | 'with' | 'gone' |
 * 'fooled'), hushed (he will not name Felix), px/pz (where the pot stands, afterwards).
 */
import { hint, keepTalk, release, say, stage as put, unstage } from '../../content/director';
import { hasItem, takeItem } from '../../content/questkit';
import { Sequence, stageTicker } from '../../content/sequence';
import type { Game } from '../../core/Game';
import type { ItemDef } from '../../rpg/types';
import { body, carry, placeThing, remarks, removeThing, stealthOf, walkable, type Point } from '../play';
import { makePot } from '../play/props';
import { Walker } from '../play/walker';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'misc-urna-aenea';
const PRIMUS = 'keeper-tuscus-aerarius';
const FELIX = 'keeper-tuscus-aerarius-felix';
const CRISPINA = 'keeper-subura-receptatrix';
const CNAEUS = 'npc-cnaeus-aleator';
const OPTIO = 'npc-optio-vigilum';
const CROCUS = 'npc-crocus';
const POT = 'olla-aenea';

/** A conversation node was reached. */
const hit = (e: { dialogueId: string; nodeId: string }, dialogue: string, node: string) => e.dialogueId === dialogue && e.nodeId === node;

/** In denarii: 65 sesterces, 40 sesterces (the vigiles' road), 20 sesterces (the thief). */
const PAY = 65 / 4;
const PAY_VIGILES = 40 / 4;
const PAY_THIEF = 20 / 4;

export const items: ItemDef[] = [
  {
    id: POT,
    name: 'Primus’s Bronze Pot',
    latin: 'urna aenea',
    type: 'quest',
    questItem: true,
    weight: 3,
    value: 0,
    icon: '🏺',
    tags: ['conspicuous'],
    description: 'A very large bronze pot with two handles. You can see your face in it, and most of the street. There is a little hammer cut under the rim: Primus’s mark.',
  },
];

// ------------------------------------------------------------------ what is out in the world now (not saved)

/** Half the pot's width (m). */
const WIDE = 0.27;
let owner: Game | null = null;
let undo: (() => void)[] = [];
let held: (() => void) | null = null;
let boy: { walker: Walker; t: number; shout: number; far: number; line: number; run: number } | null = null;
let serving = 0;
let turned = false;
let faces = 0;
let watching: (() => void) | null = null;
let still = 0;

const dayTime = (g: Game) => (g.time?.hour ?? 12) > 5.2 && (g.time?.hour ?? 12) < 19.4;
const apart = (g: Game, p: Point | null | undefined) => (p && g.player?.position ? Math.hypot(p.x - g.player.position.x, p.z - g.player.position.z) : Infinity);

/** Is there a street with people in it? Without one (a bare test world) the pot changes hands in talk alone. */
function staged(g: Game): boolean {
  const pop = g.population as { direct?: unknown; stage?: unknown } | undefined;
  return !!pop?.direct && !!pop.stage;
}

function tidy(g: Game) {
  for (const f of undo) f();
  undo = [];
  watching?.();
  watching = null;
  held?.();
  held = null;
  removeThing('urna-out');
  if (boy) {
    boy.walker.stop();
    unstage(g, CROCUS);
  }
  boy = null;
  turned = false;
  serving = 0;
  still = 0;
}

/** What the quest keeps an eye on while it runs: her doorway, the way home, the boy. */
function attend(q: QuestContext) {
  const g = q.game;
  if (owner !== g) {
    undo = [];
    boy = null;
    watching = held = null;
  }
  tidy(g);
  owner = g;
  if (!staged(g)) return;
  let t = 0;
  undo.push(
    stageTicker(g).add({
      update(dt) {
        if (g.paused || !q.running || g.dialogue?.active) return;
        if (boy) boyMoves(q, dt);
        t += dt;
        if (t < 0.3) return;
        const step = t;
        t = 0;
        if (q.stage === 'fence' && q.vars.out) doorway(q, step);
        else if (q.stage === 'return') wayHome(q, step);
      },
    }),
    remarks(g, {
      when: () => q.stage === 'return' && !q.vars.head && dayTime(g) && hasItem(q, POT),
      lines: ['Is that Primus’s pot?', 'They’ve found it!', 'That’s sixty-five sesterces, that is, going down the road.', 'It’s bigger than they said.', 'I saw my own hat in that.', 'Where was it?'],
      every: 9,
    }),
    remarks(g, {
      when: () => q.stage === 'return' && !!q.vars.head && hasItem(q, POT),
      lines: ['Good morning. …Good morning.', 'You’ll walk into something.', 'Is it for a play?', 'My husband had one like that. It was smaller.'],
      every: 9,
    }),
  );
  if (q.stage === 'return') hold(q);
}

/** In both arms, or on the head. */
function hold(q: QuestContext) {
  held?.();
  held = q.vars.head
    ? carry(q.game, { object: () => makePot(WIDE, true), socket: 'head', at: [0, 0.42, 0], turn: [Math.PI, 0, 0] })
    : carry(q.game, { object: () => makePot(WIDE, true), socket: 'chest', at: [0, -0.42, 0.36] });
}

// ------------------------------------------------------------------ her doorway

const BUSY = ['No, the other shelf. That’s my aunt’s.', 'It isn’t for sale, dear, it’s my nephew’s. …Four.', 'Mind that. He was very ill when he left it.'];

/** The pot stands beside her. Every so often there is somebody indoors to see to, and she turns her back. */
function doorway(q: QuestContext, dt: number) {
  const g = q.game;
  const n = body(g, CRISPINA);
  if (!n || apart(g, n.position) > 30) {
    watching?.();
    watching = null;
    return;
  }
  if (!watching) {
    const front = n.heading;
    const p = { x: n.position.x + Math.sin(front) * 0.5 + Math.cos(front) * 1.25, z: n.position.z + Math.cos(front) * 0.5 - Math.sin(front) * 1.25 };
    placeThing(g, { id: 'urna-out', at: walkable(g, p, 1.5), object: () => makePot(WIDE, true), height: 0.4, reach: 2.4, verb: 'Take', label: 'Her cousin’s pot', illegal: () => true, use: () => take(q) });
    const off = stealthOf(g).watch({ npcId: CRISPINA, scale: () => (turned ? 0.1 : 1.3) });
    watching = () => {
      off();
      turned = false;
      release(g, CRISPINA);
    };
    faces = front;
    serving = 6;
  }
  serving -= dt;
  if (serving > 0) return;
  turned = !turned;
  const h = faces + (turned ? Math.PI : 0);
  (g.population as unknown as { pose?(n: unknown, loop: string, face: number): boolean }).pose?.(n, 'stand', Math.atan2(Math.sin(h), Math.cos(h)));
  keepTalk(g, CRISPINA);
  if (turned) say(g, 'Crispina', BUSY[Math.floor((g.rng?.next() ?? 0) * BUSY.length)], 3);
  serving = turned ? 7 : 9;
}

function take(q: QuestContext) {
  const g = q.game;
  const sees = !turned && (stealthOf(g).seen(CRISPINA)?.sight ?? true);
  if (sees && g.dialogue?.start(CRISPINA, { dialogueId: 'urna-caught' })) return;
  road(q, 'taken');
  hint(g, 'It’s a good deal heavier than it looks, and it’s ringing.');
  undo.push(...[new Sequence(g).at(4, () => say(g, 'Crispina', 'Where’s my cousin’s pot?', 2.6)).at(7, () => say(g, 'Voice upstairs', 'Which cousin?', 2))].map((x) => (x.start(), () => x.stop())));
}

// ------------------------------------------------------------------ across Rome with it

function wayHome(q: QuestContext, dt: number) {
  const g = q.game;
  if (!hasItem(q, POT)) return;
  const v = g.player.velocity;
  still = Math.hypot(v?.x ?? 0, v?.z ?? 0) < 0.3 ? still + dt : 0;
  const end = body(g, PRIMUS)?.position ?? g.locations?.get('compitum-vici-tusci')?.position;
  if (boy || !end || !dayTime(g)) return;
  if (q.vars.boy === 'with' || q.vars.boy === 'after') return boyComes(q, 6);
  if (q.vars.boy) return;
  // He is somewhere in the middle of the way, walking up it and looking at what people carry.
  const d = apart(g, end);
  const from = apart(g, body(g, CRISPINA)?.position);
  if (d < 70 || from < 45) return;
  boyComes(q, 30);
}

/** Puts him `ahead` metres along the way to Primus. */
function boyComes(q: QuestContext, ahead: number) {
  const g = q.game;
  const me = g.player.position;
  const end = body(g, PRIMUS)?.position ?? g.locations?.get('compitum-vici-tusci')?.position;
  if (!end) return;
  const nav = (g.population as { nav?: { findPath?(ax: number, az: number, bx: number, bz: number): Point[] | null } } | undefined)?.nav;
  let p: Point = { x: me.x + ((end.x - me.x) * ahead) / Math.max(1, apart(g, end)), z: me.z + ((end.z - me.z) * ahead) / Math.max(1, apart(g, end)) };
  // On the trail the player follows, when this is the quest it leads: further on than the crowd's grid can see.
  const r = g.questRoute;
  const trail = r && r.status === 'streets' && g.quests?.tracked === QUEST_ID ? r.legs[0] : undefined;
  if (trail && !trail.cell && trail.line.length > r!.along + ahead) p = trail.line.pointAt(r!.along + ahead, { x: 0, y: 0, z: 0, dx: 0, dz: 1 });
  let left = ahead;
  let last: Point = me;
  if (!trail) for (const s of nav?.findPath?.(me.x, me.z, end.x, end.z) ?? []) {
    const l = Math.hypot(s.x - last.x, s.z - last.z);
    if (l >= left) {
      p = { x: last.x + ((s.x - last.x) * left) / l, z: last.z + ((s.z - last.z) * left) / l };
      break;
    }
    left -= l;
    last = p = s;
  }
  p = walkable(g, p, 5);
  if (!put(g, CROCUS, p, Math.atan2(me.x - p.x, me.z - p.z), 'stand') || !body(g, CROCUS)) return;
  unstage(g, CROCUS);
  boy = { walker: new Walker(g, CROCUS), t: 0, shout: 2, far: 0, line: 0, run: 0 };
  if (q.vars.boy) return;
  undo.push(stealthOf(g).watch({ npcId: CROCUS, scale: () => (boy && !q.vars.boy ? (q.vars.head ? 0 : 2.2) : 0), onNoticed: () => seen(q) }));
}

function seen(q: QuestContext) {
  if (!boy || q.vars.boy) return;
  q.vars.boy = 'after';
  boy.shout = 5;
  say(q.game, 'Dyers’ boy', 'That’s ours! That’s our pot!', 3);
  }

/** How long he runs after a hat, seconds. */
const HAT = 12;

const AFTER = ['Stop! That’s our pot! …Excuse me. Stop!', 'That’s the pot! From the notice!', 'Stop them, somebody! No, don’t, they’ll drop it!', 'I’ve been looking for that since the Nones!'];
const WITH = ['Mind your backs! Dyers!', 'We’ve got it! It’s ours!', 'It’s lighter than I thought. …Are you carrying all of it?', 'That’s my aunt’s street, that is. I hope she’s looking.', 'Blue, mostly. It’s going to be for the blue.'];

function boyMoves(q: QuestContext, dt: number) {
  const g = q.game;
  const b = boy!;
  const n = b.walker.npc;
  if (!n || q.stage !== 'return') return;
  const d = apart(g, n.position);
  const me = g.player.position;
  b.t -= dt;
  b.shout -= dt;
  const mode = q.vars.boy;
  if (!mode || mode === 'fooled') {
    // Up the road towards the player, and past; from near by a hat is worth a question.
    if (d > 75) {
      // The player went another way: he comes up that one, before he gives it up.
      const missed = typeof q.vars.missed === 'number' ? q.vars.missed : 0;
      leave(q);
      if (mode || missed >= 2) return;
      q.vars.missed = missed + 1;
      delete q.vars.boy;
      return;
    }
    if (mode) return;
    if (d < 2.6 && g.dialogue?.start(CROCUS)) return;
    // Nobody goes past him in a hat like that without being asked: he runs after it, for a while.
    if (q.vars.head && !b.run && d < 12) {
      b.run = HAT;
      b.t = 0;
      say(g, 'Dyers’ boy', 'Excuse me! You in the hat!', 2.4);
    }
    if (b.run > 0) b.run = Math.max(0.01, b.run - dt);
    const hurry = b.run > 0.01;
    if (b.t <= 0) {
      b.t = hurry ? 0.4 : 1.2;
      b.walker.go(me, hurry ? 6.2 : 1.5, 1.6);
    }
    return;
  }
  if (d > 40) {
    b.far += dt;
    if (b.far > 4) {
      if (mode === 'after') hint(g, 'You can still hear him, but only just.');
      return leave(q);
    }
  } else b.far = 0;
  if (mode === 'after' && !b.line && d < 2.2) {
    b.line = 1;
    if (g.dialogue?.start(CROCUS)) return;
  }
  if (b.t <= 0) {
    b.t = 0.5;
    if (d > 2) b.walker.go(me, mode === 'with' ? (d > 6 ? 5.4 : 4.2) : 4, 1.7);
  }
  if (b.shout <= 0 && d < 30) {
    const lines = mode === 'with' ? WITH : AFTER;
    say(g, mode === 'with' ? 'Crocus' : 'Dyers’ boy', lines[Math.floor((g.rng?.next() ?? 0) * lines.length)], 3);
    b.shout = mode === 'with' ? 13 : 6;
  }
}

function leave(q: QuestContext) {
  boy?.walker.stop();
  unstage(q.game, CROCUS);
  boy = null;
  q.vars.boy = 'gone';
}

/** The prompt that puts it on the player's head, and takes it off: only for somebody who stands still, alone. */
function headPrompt(q: QuestContext) {
  const g = q.game;
  if (!g.interactions?.add || !staged(g)) return;
  undo.push(
    g.interactions.add({
      id: 'urna-head',
      reach: 3,
      common: true, // people and doors in front of it come first
      position: () => {
        const p = g.player.position;
        const h = -Math.PI + (g.player.yaw ?? 0);
        return p.clone().set(p.x + Math.sin(h) * 1.6, p.y + 1.3, p.z + Math.cos(h) * 1.6);
      },
      verb: () => (q.vars.head ? 'Take off' : 'Put on'),
      label: () => 'The pot',
      enabled: () => q.stage === 'return' && hasItem(q, POT) && still > 0.7 && !(boy && apart(g, body(g, CROCUS)?.position) < 5),
      interact: () => {
        if (q.vars.head) delete q.vars.head;
        else q.vars.head = true;
        g.audio?.play?.('block.metal', { rate: 0.5, volume: 0.35 });
        hold(q);
        if (q.vars.head) hint(g, 'It comes down to your eyebrows. You can hear yourself breathing.');
      },
    }) as () => void,
  );
}

/** Afterwards it stands by his anvil, on a chain. */
function onItsChain(q: QuestContext) {
  const { px, pz } = q.vars;
  if (!staged(q.game) || typeof px !== 'number' || typeof pz !== 'number') return;
  placeThing(q.game, { id: 'urna-chained', at: { x: px, z: pz }, object: () => makePot(WIDE, true), height: 0.45, reach: 2, verb: 'Look at', label: 'The pot', use: (g) => hint(g, 'There’s a chain through one handle, as thick as your thumb. It goes in at the door, through the shop and up the stairs.') });
}

/** He goes on up the road, asking people. After a little he has thought about it. */
function fooled(q: QuestContext) {
  const g = q.game;
  q.vars.boy = 'fooled';
  const s = new Sequence(g)
    .at(1, () => {
      const me = g.player.position;
      const p = body(g, CROCUS)?.position;
      if (p) boy?.walker.go({ x: p.x + (p.x - me.x) * 8, z: p.z + (p.z - me.z) * 8 }, 1.6);
    })
    .at(17, () => {
      if (!boy || q.stage !== 'return' || q.vars.boy !== 'fooled') return;
      q.vars.boy = 'after';
      boy.shout = 5;
      say(g, 'Dyers’ boy', 'That hat’s got handles!', 3);
    });
  s.start();
  undo.push(() => s.stop());
}

/** It is finished, or nobody wants it now. */
function over(q: QuestContext) {
  const chained = typeof q.vars.px === 'number';
  tidy(q.game);
  if (chained) onItsChain(q);
}

function setDown(q: QuestContext) {
  const n = body(q.game, PRIMUS);
  if (n) {
    q.vars.px = Math.round((n.position.x + Math.cos(n.heading) * 1.3) * 10) / 10;
    q.vars.pz = Math.round((n.position.z - Math.sin(n.heading) * 1.3) * 10) / 10;
  }
  held?.();
  held = null;
  onItsChain(q);
  // In the middle of the talk (a paused world draws only when told): it is out of the player's arms now.
  q.game.invalidate?.();
}

export default defineQuest({
  id: QUEST_ID,
  title: 'The Bronze Pot',
  latin: 'Urna Aenea',
  category: 'misc',
  giver: PRIMUS,
  summary: 'A coppersmith in the Vicus Tuscus has lost his biggest pot. Sixty-five sesterces for the pot, twenty more for the thief.',
  stages: {
    start: {
      journal: 'Primus the coppersmith has lost a pot. He showed me how wide with his arms. His nephew Felix was in the front of the shop when it went, and he didn’t hear anything.',
      objectives: [
        { id: 'felix', text: 'Ask Felix, the coppersmith’s boy, about the pot', target: { kind: 'npc', id: FELIX } },
        { id: 'dice', text: 'Ask about Felix at the dice, outside the Silver Pig, after dark', target: { kind: 'npc', id: CNAEUS }, optional: true },
      ],
      next: 'fence',
    },
    fence: {
      journal: 'It was Felix. He carried it across the Forum in a blanket and sold it for ten asses, and then he lost the ten asses. A woman called Crispina has it, in a doorway in the Argiletum. She’s there from the ninth hour, and at night.',
      objectives: [{ id: 'crispina', text: 'Get the pot back from Crispina, in the Argiletum (from the ninth hour, and at night)', short: 'Get the pot back from Crispina', target: { kind: 'npc', id: CRISPINA } }],
      onEnter: attend,
      next: 'return',
    },
    return: {
      journal: 'I’ve got the pot. It takes both arms and it shines like a bath-house. Primus is right on the other side of the Forum, and everybody I pass has read that notice.',
      objectives: [{ id: 'primus', text: 'Carry the pot across the Forum to Primus (stand still to put it on your head)', short: 'Carry the pot to Primus', target: { kind: 'npc', id: PRIMUS } }],
      onEnter: (q) => {
        delete q.vars.out;
        attend(q);
        headPrompt(q);
        if (staged(q.game)) hint(q.game, 'Stand still for a moment, and you can put the pot on your head.');
      },
      next: 'thief',
    },
    thief: {
      journal: 'Primus has his pot and I have my money. He wants to know who took it. Felix was standing there with a ladle.',
      objectives: [{ id: 'choose', text: 'Tell Primus who took it, or keep Felix’s secret', target: { kind: 'npc', id: PRIMUS } }],
      onEnter: (q) => setDown(q),
    },
    'done-named': {
      journal: 'Primus knows about Felix. I think he knew before. Felix has to polish the pot every morning, out in the street, and say why if anybody asks. People ask. They bring their friends.',
      onEnter: over,
      end: 'complete',
    },
    'done-cover': {
      journal: 'I said I never found out who took it. Primus has put it on a chain. Felix still owes thirty asses, and he says he’ll tell his uncle tomorrow.',
      onEnter: over,
      end: 'complete',
    },
    'done-cover-paid': {
      journal: 'I said I never found out who took it, and I paid Felix’s thirty asses at the dice. Primus has put the pot on a chain. The dyers sent four men for it, and they all went away again to think about the chain.',
      onEnter: over,
      end: 'complete',
    },
    'fail-primus': {
      journal: 'Primus is dead. Nobody wants the pot now but the dyers, and they’ve paid for it once.',
      onEnter: over,
      end: 'fail',
    },
    'fail-felix': {
      journal: 'Felix is dead, and I never found out what he did with the pot.',
      onEnter: over,
      end: 'fail',
    },
  },
  triggers: {
    // Primus's offer, accepted in his talk (the notice's "Note it down" and Cerdo's cry also start it).
    'dialogue:node': (q, e) => {
      if (hit(e, PRIMUS, 'urnaAccept')) q.start();
    },
    'save:loaded': (q) => {
      tidy(q.game);
      if (q.done) onItsChain(q);
    },
  },
  on: {
    'dialogue:node': (q, e) => {
      // The dice table: the coppersmith's boy owes thirty asses (an optional way to break Felix).
      if (hit(e, CNAEUS, 'cnaeusDebt') && q.stage === 'start') q.completeObjective('dice');
      // Felix confesses (Rhetoric, or the debt thrown in his face).
      if (hit(e, FELIX, 'felixConfession') && q.stage === 'start') q.completeObjective('felix');
      // Crispina, the three roads to the pot.
      if (q.stage === 'fence') {
        if (hit(e, CRISPINA, 'potShow')) q.vars.out = true;
        if (hit(e, CRISPINA, 'potBought') || hit(e, 'urna-caught', 'potBought')) road(q, 'bought');
        if (hit(e, CRISPINA, 'potScared')) road(q, 'scared');
        if (hit(e, OPTIO, 'reportPotDone')) road(q, 'vigiles');
      }
      // The dyers' boy: company on the road, a promise, or a hat.
      if (e.dialogueId === 'npc-crocus' && q.stage === 'return') {
        if (e.nodeId === 'cHandle') q.vars.boy = 'with';
        if (e.nodeId === 'cHome') q.vars.boy = 'with';
        if (e.nodeId === 'hEast' || e.nodeId === 'hNo') fooled(q);
        if (e.nodeId === 'wHush') q.vars.hushed = true;
      }
      // Primus gets his pot back and pays.
      if (hit(e, PRIMUS, 'urnaReturned') && q.stage === 'return' && takeItem(q, POT)) {
        q.giveReward({ denarii: q.flag('urna-road') === 'vigiles' ? PAY_VIGILES : PAY });
        q.completeObjective('primus');
      }
      // The thief: a name for twenty sesterces, or silence.
      if (q.stage === 'thief') {
        if (hit(e, PRIMUS, 'urnaNamed')) {
          q.setFlag('felix-named', true);
          q.giveReward({ denarii: PAY_THIEF, reputation: [{ faction: 'plebs', amount: 3 }] });
          q.completeObjective('choose');
          q.setStage('done-named');
        }
        if (hit(e, PRIMUS, 'urnaCover')) {
          q.giveReward({ reputation: [{ faction: 'plebs', amount: 3 }] });
          q.completeObjective('choose');
          q.setStage(q.flag('felix-debt-paid') ? 'done-cover-paid' : 'done-cover');
        }
      }
    },
    'save:loaded': (q) => {
      attend(q);
      if (q.stage === 'return') headPrompt(q);
      if (q.stage === 'thief') onItsChain(q);
    },
    'actor:killed': (q, e) => {
      if (e.victimId === PRIMUS) q.setStage('fail-primus');
      else if (e.victimId === FELIX && q.stage === 'start') q.setStage('fail-felix');
      // Crispina dead before the pot is back: it is on her, among the rest.
      else if (e.victimId === CRISPINA && q.stage === 'fence') road(q, 'looted');
    },
  },
});

/** The pot is in the player's hands by whichever road: remember it, then on to Primus. */
function road(q: QuestContext, how: string) {
  q.setFlag('urna-road', how);
  if (!hasItem(q, POT)) q.game.player?.inventory?.add(POT, 1, { source: 'quest' });
  q.completeObjective('crispina');
}
