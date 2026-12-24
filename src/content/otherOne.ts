/**
 * The other porter (mq-06, docs/STORY.md chapter 6). Primigenius has asked for two all month and stood at his gate
 * till dark for the second. The second has been carrying Avitus's silver across the Forum, in a wheat sack, to the
 * banker, and sitting down on the way. When the five sacks are in he comes out with one.
 *
 * Three ways, and all of them get there: go after him without his seeing you (quests/play/tail.ts), or be seen, and
 * he takes you for the other one and hands you the sack; or be seen and send him on, and walk behind him openly.
 * Lost, he is by again an hour later. The sack goes on the banker's table, and the banker says what it weighs.
 *
 * In the quest's vars, so a save in the middle goes on: other ('off' on his way, 'known' he has met you, 'bag' you
 * have the sack, 'in' it is there), otherLeg, otherAt (when he was lost, in game hours).
 */
import type { Game } from '../core/Game';
import { attachProp } from '../npc/props';
import { body, placeThing, removeThing, Tail, walkable, type Point, type TailLeg } from '../quests/play';
import type { QuestContext } from '../quests/types';
import { say, stage, unstage } from './director';
import { giveItem, hasItem } from './questkit';
import { Sequence } from './sequence';

export const OTHER = 'npc-baiulus-alter';
export const SILVER_ITEM = 'quest-saccus-argenti';
export const SCALES = 'mq06-scales';

export interface OtherHooks {
  /** The banker has said what it weighs, and whose it is. */
  weighed(how: 'followed' | 'carried'): void;
}

const GATE = 'agrippiana-gate';
const BANK = 'tabernae-aemiliae';
/** Where he sits down, and what he says to the sack. */
const RESTS: { at: string; line: string }[] = [
  { at: 'temple-castor-pollux:front', line: 'That’s one. That’s the best one, that step, it’s been in the sun.' },
  { at: 'basilica-julia-gradus', line: 'Two. You can see everybody go by, from two.' },
  { at: 'signum-vortumni', line: 'Three. I don’t need this one, but I’d miss it.' },
];
const AGAIN_HOURS = 1;

const tails = new WeakMap<Game, Tail>();
const scalesOut = new WeakSet<Game>();
const hooks = new WeakMap<Game, OtherHooks>();

const place = (g: Game, id: string) => g.locations?.get(id)?.position;
const hours = (g: Game) => (g.time?.dayIndex ?? 0) * 24 + (g.time?.hour ?? 0);
const near = (g: Game, id: string, d: number) => {
  const a = place(g, id);
  const p = g.player?.position;
  return !!a && !!p && Math.hypot(a.x - p.x, a.z - p.z) < d;
};

function legs(g: Game): TailLeg[] {
  const out: TailLeg[] = [];
  for (const r of RESTS) {
    const p = place(g, r.at);
    if (p) out.push({ x: p.x, z: p.z, wait: 5, loop: 'sitGround', look: true, then: () => near(g, r.at, 24) && say(g, 'The other porter', r.line, 4) });
  }
  const bank = place(g, BANK);
  if (bank) out.push({ x: bank.x + 1.6, z: bank.z, wait: 0.5 });
  return out;
}

/** Polled while Hermogenes is still to be found out: he comes out when the player is at the gate, or goes on after a load. */
export function theOtherOne(q: QuestContext, wanted: boolean, hook: OtherHooks) {
  const g = q.game;
  hooks.set(g, hook);
  const now = q.vars.other;
  if (now === 'in') {
    if (!q.vars.otherAway && !near(g, BANK, 45)) (q.vars.otherAway = true), putAway(g);
    return;
  }
  if (!wanted) {
    if (now) goneHome(q);
    return;
  }
  if (tails.get(g)?.active) return;
  if (now === 'bag') return bagOut(q);
  if (g.dialogue?.active || g.paused) return;
  if (now === 'off' || now === 'known') return setOut(q);
  if (typeof q.vars.otherAt === 'number' && hours(g) - q.vars.otherAt < AGAIN_HOURS) return;
  if (!near(g, GATE, 26)) return;
  q.vars.other = 'off';
  q.vars.otherLeg = 0;
  say(g, 'Primigenius', 'That’s him! That’s the other one! …Where’s he going with that?', 5);
  setOut(q);
}

/** What the player is doing about him, on the quest list: after him, or with the sack to the scale, or nothing. */
function doing(q: QuestContext, what: 'other' | 'scale' | null) {
  for (const o of ['other', 'scale'] as const) if (o === what) q.reveal(o);
    else q.hide(o);
}

/** On his way, from the leg he had got to. */
function setOut(q: QuestContext) {
  const g = q.game;
  doing(q, q.vars.other === 'bag' ? 'scale' : 'other');
  const way = legs(g);
  const at = Math.min(Number(q.vars.otherLeg ?? 0), way.length - 1);
  const from: Point | undefined = at > 0 ? way[at - 1] : place(g, GATE);
  if (!from || at < 0) return;
  if (!body(g, OTHER)) {
    // Staged there (that spawns him), then let go: a posed person can't walk.
    const p = walkable(g, from);
    if (!stage(g, OTHER, { x: p.x, y: place(g, GATE)?.y ?? 0, z: p.z }, 0, 'stand')) return;
    unstage(g, OTHER);
  }
  const n = body(g, OTHER);
  if (n?.humanoid && !n.prop && q.vars.other !== 'bag') n.prop = attachProp(n.humanoid, 'sack');
  tails.set(
    g,
    new Tail(g, {
      npcId: OTHER,
      speed: 1.7,
      from: at,
      legs: way,
      // Once he has met you he doesn't look round for you.
      scale: q.vars.other === 'off' ? 0.8 : 0,
      loseAt: q.vars.other === 'off' ? 32 : 45,
      onLeg: (i) => (q.vars.otherLeg = i),
      onNoticed: () => met(q),
      onLost: () => lost(q),
      onArrived: () => (q.vars.other === 'bag' ? say(g, 'The other porter', 'There. On there. Mind the clerk, he’s on the floor a good deal.', 5) : weigh(q, 'followed')),
    }),
  );
}

/** He has seen you, and it is a great relief to him. */
function met(q: QuestContext) {
  const g = q.game;
  if (g.dialogue?.active || g.paused) return void new Sequence(g).at(1, () => q.running && met(q)).start();
  g.dialogue?.start(OTHER);
}

function lost(q: QuestContext) {
  const g = q.game;
  tails.delete(g);
  // (with the sack on your own back it doesn't matter where he is)
  if (q.vars.other === 'bag') return;
  q.vars.other = '';
  q.vars.otherAt = hours(g);
  doing(q, null);
  putAway(g);
  q.notify('He sat down somewhere, and you have lost him. He’ll be by the warehouse again in an hour.');
}

/** His conversation is over: he goes on, with the sack or without it. */
export function otherTalked(q: QuestContext) {
  const g = q.game;
  if (!q.vars.other || q.vars.other === 'in') return;
  tails.get(g)?.stop(true);
  tails.delete(g);
  if (hasItem(q, SILVER_ITEM)) {
    q.vars.other = 'bag';
    const n = body(g, OTHER);
    n?.prop?.dispose();
    if (n) n.prop = null;
    bagOut(q);
  } else q.vars.other = 'known';
  setOut(q);
}

/** The sack is on the player: the banker's table is where it goes. */
function bagOut(q: QuestContext) {
  const g = q.game;
  if (!hasItem(q, SILVER_ITEM)) giveItem(q, SILVER_ITEM);
  const at = place(g, BANK);
  if (!at || scalesOut.has(g)) return;
  scalesOut.add(g);
  placeThing(g, { id: SCALES, at: { x: at.x, z: at.z }, height: 0.9, reach: 3, verb: 'Put down', label: 'The sack', use: () => weigh(q, 'carried') });
}

/** On the scale, and what it comes to. */
function weigh(q: QuestContext, how: 'followed' | 'carried') {
  const g = q.game;
  if (q.vars.other === 'in') return;
  q.vars.other = 'in';
  g.player?.inventory?.remove?.(SILVER_ITEM, 1);
  tails.get(g)?.stop(true);
  tails.delete(g);
  clearScales(g);
  q.setFlag('mq06-other', how);
  // Hermogenes keeps his table till the seventh hour; after that there is Lycus.
  const h = g.time?.hour ?? 9;
  const lines: [string, string, number][] =
    h < 12
      ? [
          ['Hermogenes', 'It says wheat. It has said wheat since March, and it has been silver every time.', 5],
          ['Hermogenes', 'Eleven pounds and an ounce. He’s had the good money for that already. So it is still four thousand and eleven.', 6],
        ]
      : [
          ['Lycus', 'Not on the table! Sorry. On the scale. He’s at the basilica, and I’m not to write down who it’s from.', 5],
          ['Lycus', 'Eleven pounds and an ounce. From Pinarius. And he still owes us four thousand and eleven. …I said that out loud, didn’t I?', 6],
        ];
  const s = new Sequence(g);
  let t = 0.6;
  for (const [who, text, secs] of lines) {
    s.at(t, () => say(g, who, text, secs));
    t += secs + 0.3;
  }
  s.at(t, () => {
    if (!q.running) return;
    q.setFlag('mq06-debt', true);
    q.completeObjective(how === 'carried' ? 'scale' : 'other');
    hooks.get(g)?.weighed(how);
    say(g, 'The other porter', 'Is that the time? …Is there anywhere to sit?', 4);
  });
  s.start();
}

/** Put down through the conversation of whoever stands at the table. */
export function onScale(q: QuestContext) {
  if (q.vars.other === 'bag') weigh(q, 'carried');
}

function clearScales(g: Game) {
  removeThing(SCALES);
  scalesOut.delete(g);
}

function putAway(g: Game) {
  const n = body(g, OTHER);
  unstage(g, OTHER);
  if (n) (g.population as unknown as { despawn?(n: unknown): void } | undefined)?.despawn?.(n);
}

/** Not wanted any more (Hermogenes was found out another way, or the chapter has gone on). */
export function goneHome(q: QuestContext) {
  const g = q.game;
  tails.get(g)?.stop(true);
  tails.delete(g);
  clearScales(g);
  g.player?.inventory?.remove?.(SILVER_ITEM, 1);
  if (q.vars.other !== 'in') q.vars.other = '';
  doing(q, null);
  putAway(g);
}

/** After a load: he is where the leg says (the tail is not saved). */
export function otherLoaded(q: QuestContext) {
  tails.get(q.game)?.stop(true);
  tails.delete(q.game);
  clearScales(q.game);
}
