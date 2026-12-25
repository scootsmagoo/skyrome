/**
 * misc-tesserae-falsae "Forged Tokens" (docs/design/quests-2026-12.md §6; world-life.md §4.8 Q4).
 * The grain dole at the Porticus Minucia was given by lead token (tessera frumentaria) [A/P]; the
 * forgery, and the spelling, are invented [G].
 *
 * The forged tokens are spelled right. The real ones say FRVMETVM: somebody left out an N when the
 * moulds were cut, and two hundred thousand went out before anybody read one. That is how the curator
 * can tell, and why he can't tell anybody how he can tell.
 *
 *   start      (a notice read first) talk to Eutychus, who has a token that is too good      → curator
 *   curator    ask the curator what is wrong with it                                         → lucrio
 *   lucrio     Pothinus dices in the Subura from the first watch. Praise his work, or beat him at
 *              tali, and he tells where the moulds are                                       → yard
 *              or sit by and go after him when he gets up                                    → follow
 *              or look over the lead-workers' yards oneself (three; one has a heap of pigs): empty while
 *              he dices, and with him asleep beside the heap the rest of the day             → choose | minted
 *   follow     he is on the move: home the long way round (a tail). Seen, or woken at his heap, he
 *              takes the moulds and runs, with a sack of lead (a chase, at a walk)           → yard | choose | lucrio
 *   yard       the heap is known: look under it                                              → choose | minted
 *   choose     the moulds in hand: the curator (20 den.), or Crispina (30 den., Infamia)     → done-curator | done-sold
 *   minted     or something scratched in them and put back. A mould prints backwards. Next morning at
 *              the dole people read what is on their tokens: FVR (thief) and he runs, or RVF, and a
 *              man called Rufus says yes                                                     → done-fur | rufus
 *   rufus      own up to the curator                                                         → done-rufus
 *
 * Flags: tess-scene (the scene at the dole was shown), tess-consent (Pothinus told where the moulds are:
 * taking them is no theft), tess-lucrio-taken (kept out of the world), tokens-still-about, tess-new-tokens,
 * tess-fur, tess-rufus (each read by a rumour).
 * Saved in q.vars: leg (how far on his way home), ran (he has run with the sack), bx/bz (where he dropped
 * the moulds), minted ('fur' | 'ruf'), mintAt, read.
 */
import { between } from '../../content/hours';
import { hint, release, say, stage, unstage } from '../../content/director';
import { giveItem, hasItem, takeItem } from '../../content/questkit';
import { Sequence, stageTicker } from '../../content/sequence';
import type { Game } from '../../core/Game';
import { STATIONS, stationAnchor, stationPoint } from '../../npc/crowd/stations';
import { attachProp } from '../../npc/props';
import type { LocationDef } from '../../npc/types';
import type { ItemDef } from '../../rpg/types';
import { body, Chase, clearBetween, placeThing, removeThing, stealthOf, Tail, walkable, type Point } from '../play';
import { LEAD_LAMP, makeLeadYard, makePig, makeSack } from '../play/props';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'misc-tesserae-falsae';
export const MOULDS = 'forma-tesserarum';
const CURATOR = 'keeper-minucia-curator';
const LUCRIO = 'npc-lucrio-plumbarius';
const EUTYCHUS = 'npc-eutychus-libertus';
const RUFUS = 'npc-rufus-pistor';
/** The fence of the Subura, if the QUESTS I crew's keeper exists (optional). */
export const CRISPINA = 'keeper-subura-receptatrix';
/** Her line is content only when she exists (src/dialogue/content/misc-life-g.ts), so it is named by constant. */
const FENCE_DIALOGUE = 'dlg-tess-crispina';
const FENCE_SELLS = 'sSell';

// ------------------------------------------------------------------ places

/** A point `out` m in front of and `side` m to the right of a station's anchor. */
function post(stationId: string, out: number, side: number): { x: number; z: number } {
  const def = STATIONS.find((s) => s.id === stationId);
  const a = def && stationAnchor(def);
  if (!a) throw new Error(`[quests-g] no station ${stationId}`);
  return stationPoint(a, out, side);
}

/** A point beside the Argiletum, `at` (0..1) of the way up it. */
function lane(at: number, out: number): Point & { heading: number } {
  const a = stationAnchor({ id: `tess-lane-${at}`, lane: 'argiletum', at, when: [], members: [] });
  if (!a) throw new Error('[quests-g] no Argiletum lane');
  // Facing the street from the side it stands on.
  return { ...stationPoint(a, out, 0), heading: Math.atan2(-a.ox * Math.sign(out || 1), -a.oz * Math.sign(out || 1)) };
}

/** The lead-workers' row, a little past the dice table: three yards, and only one with a heap of pigs. */
const YARDS = [
  { id: 'tess-yard-weights', at: 0.8, kind: 'weights', found: 'Weights. Under the weights, more weights. They are all a little light.' },
  { id: 'tess-yard-pigs', at: 0.86, kind: 'pigs', found: '' },
  { id: 'tess-yard-pipes', at: 0.92, kind: 'pipes', found: 'Pipes. There is nothing in any of the pipes. There is another pipe under the pipes.' },
] as const;
const YARD_OUT = 3.5;

export const locations: LocationDef[] = (() => {
  const dole = post('st-minucia-frumentatio', 2.4, 4.2);
  const dice = post('st-subura-alea', -3.4, 2.4);
  const { x, z } = lane(0.86, YARD_OUT);
  return [
    { id: 'minucia-dole', name: 'The Grain Dole', latin: 'frumentatio', position: dole, radius: 14, mapMarker: 'market' as const, discoverable: false },
    { id: 'lucrio-dice', name: 'The Dice Table in the Subura', position: dice, radius: 5, discoverable: false },
    { id: 'lucrio-yard', name: 'The Lead-worker’s Yard', position: { x, z }, radius: 5, discoverable: false },
    { id: 'lead-row', name: 'The Lead-workers’ Row', position: { x, z }, radius: 28, discoverable: false },
  ];
})();

// ------------------------------------------------------------------ items

export const items: ItemDef[] = [
  {
    id: MOULDS, name: 'Moulds for Dole Tokens', latin: 'formae tesserarum', type: 'quest', questItem: true, weight: 0, value: 0, icon: '◫',
    description: 'Two halves of a baked-clay mould, grey with lead. An ear of wheat, done with a pin. Round it, backwards, FRVMENTVM.',
    tags: ['evidence', 'forgery'],
  },
  {
    id: 'tessera-falsa', name: 'False Grain Token', latin: 'tessera falsa', type: 'quest', questItem: true, weight: 0, value: 0, icon: '◆',
    description: 'A lead token for the dole, with an ear of wheat and the word FRVMENTVM. Eutychus paid six denarii for it. There is nothing wrong with it.',
    tags: ['evidence'],
  },
];

// ------------------------------------------------------------------ helpers

const done = (q: QuestContext, id: string) => !!q.quest(id)?.done;
const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
const hourNow = (game: Game) => game.time?.hour ?? 12;
/** From the first watch to the third he is at the dice and his yard is empty. */
const dicing = (game: Game) => between(hourNow(game), 'v1', 'v3');
const doling = (game: Game) => between(hourNow(game), 'h3', 'h6');

function distanceTo(game: Game, p: Point): number {
  const me = game.player?.position;
  return me ? Math.hypot(me.x - p.x, me.z - p.z) : Infinity;
}

/** The scene at the dole: Eutychus turned away with a lead token (subtitles, a line at a time). */
function doleScene(q: QuestContext) {
  new Sequence(q.game)
    .at(0, () => say(q.game, 'Curator of the dole', 'This one’s false.', 2.4))
    .at(3, () => say(q.game, 'Eutychus', 'What’s wrong with it?', 2.4))
    .at(6, () => say(q.game, 'Curator of the dole', 'Nothing’s wrong with it.', 2.6))
    .at(9.2, () => say(q.game, 'Eutychus', 'Then what’s wrong with it?', 2.6))
    .at(12.6, () => say(q.game, 'Curator of the dole', 'Next.', 2))
    .start();
}

/** Keep a named NPC out of the world (the population module's holdNamed; a no-op without it). */
function hold(q: QuestContext, id: string) {
  // Deliberately unguarded and the release is dropped: the hold is permanent, and a load may have rebuilt
  // the population, so it is taken again on every save:loaded. Repeat holds of one id only stack harmlessly.
  q.game.population?.holdNamed?.(id);
}

/** Pothinus is out of the world, and kept out through a reload (the trigger below). */
function takeLucrio(q: QuestContext) {
  q.setFlag('tess-lucrio-taken', true);
  hold(q, LUCRIO);
}

// ------------------------------------------------------------------ what is out in the world now (not saved)

let tail: Tail | null = null;
let chase: Chase | null = null;
let scene: Sequence | null = null;
let ticker: (() => void) | null = null;
/** The game the ticker runs in (tests make many). */
let owner: Game | null = null;
let watched: (() => void) | null = null;
let yardsOut = false;
let asleep = false;
let pigs = 0;

function stopRunning() {
  tail?.stop();
  chase?.stop();
  scene?.stop();
  tail = chase = scene = null;
}

function wakeNoMore(q: QuestContext) {
  watched?.();
  watched = null;
  if (asleep) unstage(q.game, LUCRIO);
  asleep = false;
}

function clearYards(q: QuestContext) {
  for (const y of YARDS) removeThing(y.id);
  yardsOut = false;
  wakeNoMore(q);
}

function tidy(q: QuestContext) {
  stopRunning();
  ticker?.();
  ticker = null;
  clearYards(q);
  removeThing('tess-dropped');
  for (let i = 0; i < pigs; i++) removeThing(`tess-pig-${i}`);
  pigs = 0;
}

/** The yards, the sleeper and the morning at the dole, looked after twice a second while the quest runs. */
function attend(q: QuestContext) {
  if (ticker && owner === q.game) return;
  owner = q.game;
  let t = 0;
  ticker = stageTicker(q.game).add({
    update(dt) {
      t += dt;
      if (t < 0.5 || q.game.paused || !q.running) return;
      t = 0;
      if (!q.game.dialogue?.active) yards(q);
      if (q.stage === 'lucrio') comesToDice(q);
      if (q.stage === 'minted') atTheDole(q);
      if (q.stage === 'rufus') standRufus(q);
    },
  });
}

let late: { x: number; z: number; looks: number } | null = null;

/** Evenings he walks to the dice. If he has got no nearer for six seconds (shut in behind a house), he has got there. */
function comesToDice(q: QuestContext) {
  const g = q.game;
  const n = body(g, LUCRIO);
  const p = n && dicing(g) ? g.locations?.get('lucrio-dice')?.position : null;
  const me = g.player?.position;
  if (!n || !p || !me || n.talking || (n.inView && clearBetween(g, n, me)) || Math.hypot(n.position.x - p.x, n.position.z - p.z) < 5) return void (late = null);
  if (!late || Math.hypot(n.position.x - late.x, n.position.z - late.z) > 1.5) late = { x: n.position.x, z: n.position.z, looks: 0 };
  else if (++late.looks >= 12) {
    late = null;
    const to = walkable(g, p, 4);
    if (stage(g, LUCRIO, to, 0, 'stand')) unstage(g, LUCRIO);
  }
}

// ------------------------------------------------------------------ the lead-workers' row

const searching = (q: QuestContext) => q.stage === 'lucrio' || q.stage === 'yard';

function yards(q: QuestContext) {
  const g = q.game;
  const heap = lane(0.86, YARD_OUT);
  const d = distanceTo(g, heap);
  const on = (searching(q) || going(q)) && d < 90;
  if (!on) {
    if (yardsOut && d > 110) clearYards(q);
    else if (!searching(q)) wakeNoMore(q);
    return;
  }
  if (!yardsOut) {
    yardsOut = true;
    for (const y of YARDS) {
      const p = lane(y.at, YARD_OUT);
      const at = walkable(g, p, 5);
      placeThing(g, {
        id: y.id,
        at,
        heading: p.heading,
        object: () => makeLeadYard(y.kind),
        // Each yard leaves a lamp on its bench: what is being searched can be seen.
        lamp: LEAD_LAMP,
        verb: 'Search',
        label: y.kind === 'pigs' ? 'A heap of lead pigs' : y.kind === 'pipes' ? 'A stack of lead pipes' : 'A bench of lead weights',
        detail: () => 'Somebody’s',
        illegal: () => !(y.kind === 'pigs' && q.flag('tess-consent')),
        enabled: () => searching(q),
        height: 0.6,
        reach: 2.9,
        use: () => (y.found ? hint(g, y.found) : lookUnder(q)),
      });
    }
  }
  sleeper(q, heap);
}

/** When he isn't dicing he sleeps beside his heap, and hears. If he told where the moulds are, he doesn't care. */
function sleeper(q: QuestContext, heap: Point & { heading: number }) {
  const g = q.game;
  if (!searching(q) || dicing(g) || q.flag('tess-lucrio-dead') || !g.population) return wakeNoMore(q);
  if (asleep) return;
  const p = walkable(g, { x: heap.x + Math.cos(heap.heading) * 2.1, z: heap.z - Math.sin(heap.heading) * 2.1 }, 4);
  if (!stage(g, LUCRIO, p, heap.heading, 'sleep')) return;
  asleep = true;
  if (q.flag('tess-consent')) return;
  watched = stealthOf(g).watch({
    npcId: LUCRIO,
    asleep: () => true,
    onSuspicious: () => say(g, 'Pothinus', 'Wheat. Little ear of wheat.', 3),
    onNoticed: () => {
      if (searching(q)) runWithTheLot(q, 'Who’s that? Is that somebody?');
    },
  });
}

/** Under the heap: the moulds (a conversation with nobody in it: take them, or write in them). */
function lookUnder(q: QuestContext) {
  if (!searching(q) || hasItem(q, MOULDS)) return;
  if (!q.game.dialogue?.start(LUCRIO, { dialogueId: 'dlg-tess-yard', name: '' })) takeMoulds(q);
}

function theft(q: QuestContext) {
  if (q.flag('tess-consent')) return;
  const seen = q.game.population?.witnesses(q.game.player.position, 20) ?? [];
  const eyes = asleep ? seen.filter((n) => (n as unknown as { id?: string }).id !== LUCRIO) : seen;
  if (eyes.length) q.game.crime?.commit('furtum', { witnessed: eyes, value: 4 });
}

function takeMoulds(q: QuestContext) {
  if (!hasItem(q, MOULDS)) giveItem(q, MOULDS);
  removeThing('tess-dropped');
  delete q.vars.bx;
  if (q.stage !== 'choose') q.setStage('choose');
}

/** What the tokens will say: FVR scratched in a mould comes out RVF, and the other way about. */
function mint(q: QuestContext, reads: 'fur' | 'ruf') {
  q.vars.minted = reads;
  q.vars.mintAt = q.game.time?.totalHours ?? 0;
  q.setStage('minted');
}

// ------------------------------------------------------------------ Pothinus on the move

/** Home the long way round: down the street, a look behind him, back past his own dice, and up to the yard. */
function wayHome(game: Game): Point[] {
  const p = (at: number, out: number) => walkable(game, lane(at, out), 5);
  return [p(0.6, 0.8), p(0.5, -0.8), p(0.67, 0.8), p(0.8, -0.6), p(0.86, 1.8)];
}

function sendHome(q: QuestContext) {
  const g = q.game;
  const way = wayHome(g);
  const leg = Math.min(way.length - 1, num(q.vars.leg) ?? 0);
  if (!g.population) return;
  if (leg > 0 && !body(g, LUCRIO)) {
    stage(g, LUCRIO, way[leg - 1], 0, 'stand');
    unstage(g, LUCRIO);
  }
  const n = body(g, LUCRIO);
  if (n?.humanoid && !n.prop) {
    n.prop = attachProp(n.humanoid, 'torch');
    // As the crowd's torches are lit (NpcManager.giveProp): what the player follows is the light.
    n.light ??= g.lights?.request({ position: n.position, intensity: 9, distance: 10, flicker: true, night: true }) ?? null;
  }
  const mutter = ['Seventeen. Seventeen. Eighteen, if he pays.', 'Nobody. Good. There’s never anybody.', 'Has anybody been asking for me? No? Good.', '', ''];
  tail = new Tail(g, {
    npcId: LUCRIO,
    speed: 1.7,
    // It is dark, he has a torch and a bad conscience: he does look at whoever he meets.
    passing: 0.3,
    glance: [11, 18],
    doubleBack: 2,
    onDoubleBack: () => say(g, 'Pothinus', 'My purse. Where’s my purse? …No, it’s here.', 3),
    from: leg,
    legs: way.map((p, i) => ({
      ...p,
      wait: [4, 5, 3, undefined, 0.5][i],
      look: i < 2,
      then: () => {
        if (mutter[i] && distanceTo(g, p) < 20) say(g, 'Pothinus', mutter[i], 3.5);
      },
    })),
    onLeg: (i) => {
      q.vars.leg = i;
    },
    onWonders: () => hint(g, 'He has stopped to look. Stand still, or get out of his light.'),
    onNoticed: () => runHome(q),
    onLost: () => {
      giveBack(g);
      if (q.stage !== 'follow') return;
      q.notify('Pothinus has gone. He will be at the dice again tomorrow after dark.');
      q.setStage('lucrio');
    },
    onArrived: () => {
      giveBack(g);
      if (q.stage === 'follow') q.completeObjective('follow');
    },
  });
}

function dropProp(g: Game) {
  const n = body(g, LUCRIO);
  n?.prop?.dispose();
  n?.light?.remove();
  if (n) n.prop = n.light = null;
}

function giveBack(g: Game) {
  tail = chase = null;
  dropProp(g);
  release(g, LUCRIO);
}

/** He has seen who is behind him: straight home, to get to the moulds first. */
function runHome(q: QuestContext) {
  const g = q.game;
  tail = null;
  dropProp(g);
  say(g, 'Pothinus', 'I make pipes!', 2.5);
  hint(g, 'He is making for his yard. Catch him, or see what he does there.');
  chase = new Chase(g, {
    npcId: LUCRIO,
    route: [walkable(g, lane(0.86, 1.8), 5)],
    pace: () => 3.9,
    grab: 1.6,
    start: 1.2,
    escape: 60,
    onCaught: () => {
      chase = null;
      if (!g.dialogue?.start(LUCRIO, { dialogueId: 'dlg-tess-caught' })) q.setStage('yard');
    },
    onEnd: () => runWithTheLot(q, 'Where is it, where is it, where is it.'),
    onAway: () => gotAway(q),
  });
}

/** On his feet with the player after him: on his way home, or running with the sack. */
const going = (q: QuestContext) => q.stage === 'follow' || q.stage === 'run';

function gotAway(q: QuestContext) {
  giveBack(q.game);
  if (num(q.vars.bx) !== undefined || !going(q)) return;
  q.notify('Pothinus has gone, with the lead. Everybody on the street saw which way. He will be back at the dice after dark.');
  q.vars.ran = false;
  q.setStage('lucrio');
}

/**
 * The moulds are in a sack with his lead, and there is no time to take the lead out. He starts slower than
 * a man out for a walk. Every few steps a pig falls through the bottom, and he gets faster.
 */
function runWithTheLot(q: QuestContext, first: string) {
  const g = q.game;
  stopRunning();
  wakeNoMore(q);
  const at = walkable(g, lane(0.86, 1.8), 5);
  if (!body(g, LUCRIO)) stage(g, LUCRIO, at, 0, 'stand');
  unstage(g, LUCRIO);
  q.vars.ran = true;
  if (q.stage !== 'run') q.setStage('run');
  const n = body(g, LUCRIO);
  if (!n) return q.setStage('lucrio');
  if (n.humanoid && !n.prop) n.prop = attachProp(n.humanoid, 'sack');
  removeThing('tess-yard-pigs');
  say(g, 'Pothinus', first, 2.6);
  const falls = (line: string) => (b: { position: Point }) => {
    placeThing(g, {
      id: `tess-pig-${pigs++}`, at: { x: b.position.x, z: b.position.z }, object: makePig, height: 0.2, reach: 2, verb: 'Lift', label: 'A pig of lead',
      use: () => hint(g, 'It weighs what it looks as if it weighs.'),
    });
    if (line) say(g, 'Pothinus', line, 3);
  };
  chase = new Chase(g, {
    npcId: LUCRIO,
    route: [0.74, 0.6, 0.45, 0.3, 0.16].map((f, i) => walkable(g, lane(f, i % 2 ? -0.8 : 0.8), 5)),
    // A pig falls at 7, 14, 21 and 28 seconds.
    pace: (t) => 1.25 + Math.min(4, Math.floor(t / 7)) * 0.65 + (t > 28 ? 0.6 : 0),
    prompt: { verb: 'Take hold of', label: 'The sack' },
    start: 1,
    escape: 48,
    beats: [
      { at: 3.4, run: () => say(g, 'Pothinus', 'Go away. I’m running.', 2.6) },
      { at: 7, run: falls('Leave that. I’m coming back for that.') },
      { at: 11, run: () => say(g, 'Pothinus', 'Are you walking?', 2.4) },
      { at: 14, run: falls('That’s better. That’s a lot better.') },
      { at: 21, run: falls('') },
      { at: 23, run: () => say(g, 'Pothinus', 'You’ll have to run now!', 2.6) },
      { at: 28, run: falls('') },
      {
        at: 36,
        run: (b) => {
          q.vars.bx = Math.round(b.position.x * 10) / 10;
          q.vars.bz = Math.round(b.position.z * 10) / 10;
          dropProp(g);
          dropped(q);
          say(g, 'Pothinus', 'Have them! I can carve another one! I did that one in a night!', 4);
        },
      },
    ],
    onCaught: () => {
      chase = null;
      dropProp(g);
      if (num(q.vars.bx) !== undefined) return giveBack(g);
      if (!g.dialogue?.start(LUCRIO, { dialogueId: 'dlg-tess-caught' })) takeMoulds(q);
    },
    onEnd: () => giveBack(g),
    onAway: () => gotAway(q),
  });
}

/** The moulds, where he let go of them. */
function dropped(q: QuestContext) {
  const x = num(q.vars.bx);
  const z = num(q.vars.bz);
  if (x === undefined || z === undefined || hasItem(q, MOULDS)) return;
  placeThing(q.game, { id: 'tess-dropped', item: MOULDS, at: { x, z }, object: makeSack, height: 0.25, reach: 2.8, verb: 'Pick up', label: 'A sack with a hole in it', use: () => takeMoulds(q) });
}

// ------------------------------------------------------------------ the morning at the dole

/** Where he sells them: at the tail of the curator's own queue. */
const selling = (game: Game) => walkable(game, post('st-minucia-frumentatio', 6.4, 1.6), 5);

/** The next morning, with the player there, people read what is on their tokens. */
function atTheDole(q: QuestContext) {
  const g = q.game;
  if (scene || chase || q.vars.read || !doling(g) || (g.time?.totalHours ?? 0) - (num(q.vars.mintAt) ?? 0) < 4) return;
  const at = selling(g);
  if (distanceTo(g, at) > 26 || g.dialogue?.active) return;
  readTokens(q, at);
}

function readTokens(q: QuestContext, at: Point) {
  const g = q.game;
  const fur = q.vars.minted !== 'ruf';
  const line = (who: string, text: string, s = 2.4) => () => say(g, who, text, s);
  scene = new Sequence(g);
  scene.at(0.4, line('A woman in the queue', 'What does this say, on the edge?', 2.6));
  if (fur) {
    stage(g, LUCRIO, at, Math.PI, 'talk');
    scene
      .at(3.4, line('A man in the queue', 'Fur.'))
      .at(6, line('A woman in the queue', 'Who’s a thief?'))
      .at(8.8, line('A man in the queue', 'Mine says it as well.', 2.6))
      .at(12, line('Pothinus', 'That’s the maker’s name.', 3))
      .at(16, () => {
        scene = null;
        q.vars.read = true;
        q.completeObjective('read');
        q.reveal('tell');
        offHeGoes(q);
      });
  } else {
    if (q.stage === 'minted') placeRufus(q);
    scene
      .at(3.4, line('A man in the queue', 'Ruf.'))
      .at(6, line('A woman in the queue', 'Rufus?'))
      .at(8.8, line('A man by the bread', 'Yes?', 2))
      .at(11.4, line('A man in the queue', 'It’s got his name on it.', 2.6))
      .at(14.6, line('A man by the bread', 'What has?', 2.4))
      .at(17.4, () => {
        scene = null;
        q.vars.read = true;
        q.setStage('rufus');
      });
  }
  scene.start();
}

/** The queue goes after him; so may the player. */
function offHeGoes(q: QuestContext) {
  const g = q.game;
  unstage(g, LUCRIO);
  const n = body(g, LUCRIO);
  const me = g.player?.position;
  if (!n || !me) return takeLucrio(q);
  say(g, 'A woman in the queue', 'Is it?', 2);
  const h = Math.atan2(n.position.x - me.x, n.position.z - me.z);
  const away = (a: number, m: number): Point => ({ x: n.position.x + Math.sin(h + a) * m, z: n.position.z + Math.cos(h + a) * m });
  chase = new Chase(g, {
    npcId: LUCRIO,
    route: [away(0.2, 28), away(-0.3, 62), away(0.1, 105)],
    pace: (t) => (t < 2.5 ? 3.6 : 5.4),
    grab: 1.7,
    start: 1,
    beats: [
      { at: 2, run: () => say(g, 'A man in the queue', 'Fur! Fur!', 2) },
      { at: 5, run: () => say(g, 'Curator of the dole', 'Keep your places. Keep your places.', 3) },
    ],
    onCaught: () => {
      chase = null;
      if (!g.dialogue?.start(LUCRIO, { dialogueId: 'dlg-tess-caught' })) leaves(q);
    },
    onAway: () => leaves(q),
  });
}

/** Rome has seen the last of him. */
function leaves(q: QuestContext) {
  giveBack(q.game);
  takeLucrio(q);
}

let rufusOut = false;
function placeRufus(q: QuestContext) {
  const p = walkable(q.game, post('st-minucia-frumentatio', 1.5, -2.4), 4);
  rufusOut = stage(q.game, RUFUS, p, Math.PI / 2, 'stand');
}

/** He waits by the curator's table, mornings, until somebody clears him. */
function standRufus(q: QuestContext) {
  const near = doling(q.game) && distanceTo(q.game, post('st-minucia-frumentatio', 1.5, -2.4)) < 80;
  if (near && (!rufusOut || !body(q.game, RUFUS))) placeRufus(q);
  else if (!near && rufusOut) {
    rufusOut = false;
    unstage(q.game, RUFUS);
  }
}

export default defineQuest({
  id: QUEST_ID,
  title: 'Forged Tokens',
  latin: 'Tesserae Falsae',
  category: 'misc',
  giver: CURATOR,
  summary: 'Somebody is selling false tokens for the grain dole. The curator would like the mould, and would like not to say how he can tell.',
  // Deliberate deviation from the design: repeatable keeps the triggers live after the end, so they keep
  // Pothinus out of the world once he has gone (holdNamed is not saved). Nothing restarts the quest.
  repeatable: true,
  stages: {
    start: {
      journal: 'There is a notice up about false grain tokens. A man called Eutychus was turned away from the dole with one this morning and is still sitting there.',
      objectives: [{ id: 'eutychus', text: 'Speak to Eutychus at the grain dole', target: { kind: 'npc', id: EUTYCHUS } }],
      next: 'curator',
    },
    curator: {
      journal: 'Eutychus paid six denarii for his token to a man called Pothinus, who dices in the Subura. It looks all right to me. The curator says that it’s false and won’t say why.',
      objectives: [{ id: 'curator', text: 'Ask the curator of the dole what is wrong with the token (mornings, at the Porticus Minucia)', short: 'Ask the curator about the token', target: { kind: 'npc', id: CURATOR } }],
      next: 'lucrio',
    },
    lucrio: {
      journal: 'The real tokens are spelled wrong. The false ones are spelled right. That is how he can tell, and he would rather nobody knew. He wants the mould. Pothinus dices off the Argiletum from the first watch to the third, and has a yard further up with the other lead-workers.',
      objectives: [
        { id: 'find', text: 'Get it out of Pothinus, or see where he goes (at the dice in the Subura, 1st to 3rd watch)', target: { kind: 'npc', id: LUCRIO } },
        { id: 'row', text: 'Or look through the lead-workers’ yards, at the top of the Argiletum', optional: true, target: { kind: 'location', id: 'lead-row' } },
      ],
      onEnter: attend,
    },
    follow: {
      journal: 'Pothinus is on the move and I’m behind him. He keeps the moulds somewhere at the top of the Argiletum.',
      // No marker on him: he is the one with the torch.
      objectives: [{ id: 'follow', text: 'Stay behind Pothinus and his torch' }],
      onEnter: (q) => {
        attend(q);
        if (q.vars.ran) return;
        q.vars.leg = 0;
        sendHome(q);
      },
      next: 'yard',
    },
    run: {
      journal: 'Pothinus has put his moulds and all his lead into one sack, and he is running with it.',
      objectives: [{ id: 'sack', text: 'Get the moulds: they are in the sack Pothinus ran off with', short: 'Get the sack with the moulds', target: { kind: 'item', id: MOULDS } }],
      next: 'choose',
    },
    yard: {
      journal: 'The moulds are in one of the lead-workers’ yards at the top of the Argiletum, under a heap of lead pigs.',
      objectives: [{ id: 'moulds', text: 'Look under the heap of lead', target: { kind: 'location', id: 'lead-row' } }],
      onEnter: (q) => {
        stopRunning();
        release(q.game, LUCRIO);
        attend(q);
      },
      next: 'choose',
    },
    choose: {
      journal: 'I have both halves of the mould. The curator said twenty denarii. There’s a woman in a doorway on the Argiletum who would say more.',
      objectives: [{ id: 'decide', text: 'Decide who gets the moulds: the curator, or Crispina off the Argiletum', target: { kind: 'npc', id: CURATOR } }],
      onEnter: (q) => {
        const g = q.game;
        clearYards(q);
        if (chase || tail) stopRunning();
        dropProp(g);
      },
    },
    minted: {
      journal: 'I scratched three letters in the mould and put it back under the lead. He will pour a new batch in the night. He sells them at the curator’s own queue, in the morning.',
      objectives: [
        { id: 'read', text: 'Be at the grain dole in the morning (3rd to 6th hour)', target: { kind: 'location', id: 'minucia-dole' } },
        { id: 'tell', text: 'See what the curator makes of it', hidden: true, target: { kind: 'npc', id: CURATOR } },
      ],
      onEnter: (q) => {
        clearYards(q);
        attend(q);
      },
    },
    rufus: {
      journal: 'I wrote FVR. A mould prints backwards. The tokens say RVF, and there was a baker in the queue called Rufus. They have him by the curator’s table.',
      objectives: [{ id: 'own', text: 'Get Rufus out of it (the curator, mornings at the dole)', target: { kind: 'npc', id: CURATOR } }],
      onEnter: attend,
    },
    'done-curator': {
      journal: 'I gave the curator the moulds. He was going to break them. He looked at them for a while and then put them away in the box with his seals. From next month those are the real ones, he says, and everybody else’s are false.',
      onEnter: (q) => {
        takeItem(q, MOULDS);
        tidy(q);
        takeLucrio(q);
        q.setFlag('tess-new-tokens', true);
        q.giveReward({ denarii: 20, reputation: [{ faction: 'plebs', amount: 5 }], skills: [{ id: 'rhetoric', amount: 8 }] });
      },
      end: 'complete',
    },
    'done-sold': {
      journal: 'I sold the moulds to Crispina for thirty denarii. She can’t read. She has six people pouring tokens, and they are all spelled right.',
      onEnter: (q) => {
        takeItem(q, MOULDS);
        tidy(q);
        q.setFlag('tokens-still-about', true);
        q.game.standing?.addInfamia(5);
        q.giveReward({ denarii: 30 });
      },
      end: 'complete',
    },
    'done-fur': {
      journal: 'Every token Pothinus sold that morning said FVR on the edge, and one of his customers could read. He told them it was the maker’s name. The curator paid me what he had promised. He says that he can tell people what’s wrong with them now.',
      onEnter: (q) => {
        tidy(q);
        takeLucrio(q);
        q.setFlag('tess-fur', true);
        q.giveReward({ denarii: 20, reputation: [{ faction: 'plebs', amount: 5 }], skills: [{ id: 'stealth', amount: 12 }] });
      },
      end: 'complete',
    },
    'done-rufus': {
      journal: 'I told the curator that I had written it, and backwards. He put his head on the table for a bit. He let the baker go and gave me ten denarii, and asked me not to help him again.',
      onEnter: (q) => {
        tidy(q);
        unstage(q.game, RUFUS);
        rufusOut = false;
        q.setFlag('tess-rufus', true);
        q.giveReward({ denarii: 10, skills: [{ id: 'stealth', amount: 12 }] });
      },
      end: 'complete',
    },
  },
  triggers: {
    // The scene at the dole, the first morning the player is near after the opening night.
    'location:entered': (q, e) => {
      if (e.locationId !== 'minucia-dole' || q.done || q.flag('tess-scene')) return;
      if (!done(q, 'mq-01-madida-capena') || !doling(q.game)) return;
      q.setFlag('tess-scene', true);
      doleScene(q);
    },
    'dialogue:node': (q, e) => {
      // Eutychus tells his story and the player takes it up.
      if (e.dialogueId === 'dlg-tess-eutychus' && e.nodeId === 'eAccept' && !q.done) q.start('curator');
      // The curator, spoken to first by someone who knows (a notice) is handled while running.
    },
    // Pothinus stays gone after a reload.
    'save:loaded': (q) => {
      if (q.flag('tess-lucrio-taken')) hold(q, LUCRIO);
    },
  },
  on: {
    'dialogue:node': (q, e) => {
      const at = (dialogue: string, node: string) => e.dialogueId === dialogue && e.nodeId === node;
      if (at('dlg-tess-eutychus', 'eAccept') && q.stage === 'start') q.completeObjective('eutychus');
      if (at('dlg-tess-curator', 'cAccept') && q.stage === 'curator') q.completeObjective('curator');
      if (q.stage === 'lucrio') {
        // Praised or beaten at the table: he tells where the moulds are, and it is no theft.
        if (at('dlg-tess-lucrio', 'lPersuaded') || at('dlg-tess-lucrio', 'lStakeWin')) {
          q.setFlag('tess-consent', true);
          q.completeObjective('find');
          q.setStage('yard');
        }
        if (at('dlg-tess-lucrio', 'lFollow')) q.vars.sat = true;
      }
      if (at('dlg-tess-yard', 'yTake') && searching(q)) {
        theft(q);
        takeMoulds(q);
      }
      if (at('dlg-tess-yard', 'yFur') && searching(q)) mint(q, 'fur');
      if (at('dlg-tess-yard', 'yRuf') && searching(q)) mint(q, 'ruf');
      if (at('dlg-tess-caught', 'kSack') && going(q)) takeMoulds(q);
      if (at('dlg-tess-caught', 'kTold') && going(q)) {
        q.setFlag('tess-consent', true);
        q.setStage('yard');
      }
      if (at('dlg-tess-curator', 'cGive') && q.stage === 'choose') {
        q.completeObjective('decide');
        q.setStage('done-curator');
      }
      if (at('dlg-tess-curator', 'cFurPaid') && q.stage === 'minted') q.setStage('done-fur');
      if (at('dlg-tess-curator', 'cRufusPaid') && q.stage === 'rufus') q.setStage('done-rufus');
      if (e.dialogueId === FENCE_DIALOGUE && e.nodeId === FENCE_SELLS && q.stage === 'choose') {
        q.completeObjective('decide');
        q.setStage('done-sold');
      }
    },
    'dialogue:ended': (q, e) => {
      if (e.npcId !== LUCRIO) return;
      // He gets up when the talk is over, not in the middle of it.
      if (q.stage === 'lucrio' && q.vars.sat) {
        delete q.vars.sat;
        q.completeObjective('find');
        q.setStage('follow');
        return;
      }
      if (q.stage === 'minted' && q.vars.read && !q.flag('tess-lucrio-taken')) return leaves(q);
      // Caught with nothing said: he goes home, and the player has at least seen where that is.
      if (going(q) && !tail && !chase) {
        giveBack(q.game);
        q.setStage('yard');
      } else if (q.stage === 'choose' || q.stage === 'yard') giveBack(q.game);
    },
    'location:entered': (q, e) => {
      // With nobody to walk (no crowd), the way there is enough.
      if (e.locationId === 'lucrio-yard' && q.stage === 'follow' && !tail && !chase) q.completeObjective('follow');
    },
    // Killed at the table, Pothinus still leaves a way to his yard.
    'actor:killed': (q, e) => {
      if (e.victimId !== LUCRIO) return;
      q.setFlag('tess-lucrio-dead', true);
      if (q.stage !== 'lucrio' && !going(q)) return;
      stopRunning();
      q.notify('In his purse: seventeen tokens on a string, and a key with a lead tag that says “under the pigs”.');
      q.setStage('yard');
    },
    'save:loaded': (q) => {
      // Nothing of the last session is still about.
      stopRunning();
      ticker?.();
      ticker = null;
      watched?.();
      watched = null;
      asleep = rufusOut = false;
      for (const y of YARDS) removeThing(y.id);
      yardsOut = false;
      removeThing('tess-dropped');
      for (let i = 0; i < pigs; i++) removeThing(`tess-pig-${i}`);
      pigs = 0;
      if (['lucrio', 'follow', 'run', 'yard', 'minted', 'rufus'].includes(q.stage)) attend(q);
      if (!going(q)) return;
      if (num(q.vars.bx) !== undefined) dropped(q);
      // Saved while he ran with the sack: he got away.
      else if (q.vars.ran) gotAway(q);
      // Saved by the first version, which only had a marker on the yard: he has got home.
      else if (num(q.vars.leg) === undefined) q.setStage('yard');
      else sendHome(q);
    },
  },
});
