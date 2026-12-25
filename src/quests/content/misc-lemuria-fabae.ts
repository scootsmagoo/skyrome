/**
 * misc-lemuria-fabae "Black Beans" (docs/design/quests-2026-12.md §8; docs/CONTENT.md §3.3.2; GDD §11.1).
 * The Lemuria of 9, 11 and 13 May; the player may keep the watch on any night after midnight.
 *
 * Florus the cooper throws black beans behind him for his father's ghost. He isn't allowed to look
 * round, so he doesn't know who stands behind him: the player, who gets the last handful in the face
 * and may be taken for the father. Then somebody comes down for the beans.
 *
 *   start   be at Florus' door after midnight: the rite, and a word with him if you like      → watch
 *   watch   get out of the way. Thallusa, his old housekeeper, gathers them by a lantern, and
 *           carries them off in an apron with a hole in it (a tail; tread on a bean and she hears)
 *             seen:  she takes you for a ghost and throws the lot at you. You pick them up, and
 *                    walk with her
 *             lost:  follow the beans                                                          → choice
 *   choice  at the lean-to by the crossroads shrine: what Florus is to be told                 → done
 *   done    nine beans on the stair
 *
 * Vars: rite, picked (heaps gathered), leg (of her way), met (she saw you), lost, dropped, beans (picked up by you).
 * Flags: fabae ('lie' | 'cooked' | 'persuade' | 'truth'), fabae-decided, fabae-father (you answered for the father),
 * florus-feeds-family.
 */
import { at } from '../../content/hours';
import { groundAt, hint, release, say, stage, unstage, walkTo } from '../../content/director';
import { Sequence, stageTicker } from '../../content/sequence';
import type { Game } from '../../core/Game';
import { attachProp } from '../../npc/props';
import type { Npc } from '../../npc/Npc';
import { body, clearBetween, placeThing, removeThing, stealthOf, Tail, walkable, type Point } from '../play';
import { makeBeans, makeLeanTo } from '../play/props';
import { Walker } from '../play/walker';
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'misc-lemuria-fabae';
const FLORUS = 'npc-florus';
const THALLUSA = 'npc-thallusa';
const HOUSE = 'insula-tuccii';
const SHRINE = 'compitum-velabri';
const HEAPS = 5;

const hourNow = (game: Game) => game.time?.hour ?? 12;
const hour = (q: QuestContext) => hourNow(q.game);
const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);
const inside = (q: QuestContext, id: string) => !!q.game.locations?.isInside?.(id);
/** From the rite until the sky turns grey. */
const night = (q: QuestContext) => hour(q) < 4.4;
const spotOf = (game: Game, id: string): Point | null => game.locations?.get(id)?.position ?? null;

/** Is there a street with people in it? Without one (a bare test world) the watch is a matter of time and place. */
function staged(game: Game): boolean {
  const pop = game.population as { direct?: unknown; stage?: unknown } | undefined;
  return !!pop?.direct && !!pop.stage;
}

function distanceTo(game: Game, p: Point | null): number {
  const me = game.player?.position;
  return me && p ? Math.hypot(me.x - p.x, me.z - p.z) : Infinity;
}

// ------------------------------------------------------------------ without a street: time and place

function tryWatch(q: QuestContext) {
  if (staged(q.game)) return attend(q);
  if (q.stage === 'start' && inside(q, HOUSE) && hour(q) < 2.45) q.completeObjective('watch');
}

function trySee(q: QuestContext) {
  if (staged(q.game)) return;
  if (q.stage === 'watch' && inside(q, HOUSE) && hour(q) >= 0.5 && hour(q) < 3) q.completeObjective('see');
}

function tryFollow(q: QuestContext) {
  if (staged(q.game)) return;
  if (q.stage === 'watch' && q.isObjectiveDone('see') && inside(q, SHRINE) && hour(q) >= 2.45 && hour(q) < 5) q.completeObjective('follow');
}

// ------------------------------------------------------------------ the way from his door to the shrine

type Nav = { findPath?(ax: number, az: number, bx: number, bz: number): Point[] | null };
const navOf = (game: Game) => (game.population as { nav?: Nav } | undefined)?.nav;

/** Points every `step` metres along the way she takes: by the bakery, where there is a light, and the basin. */
function way(game: Game): Point[] {
  const stops = [HOUSE, 'pistrinum-velabri', 'lacus-velabri', SHRINE].map((id) => spotOf(game, id)).filter((p): p is Point => !!p).map((p) => walkable(game, p, 6));
  const out: Point[] = [];
  for (let i = 1; i < stops.length; i++) {
    const path = navOf(game)?.findPath?.(stops[i - 1].x, stops[i - 1].z, stops[i].x, stops[i].z);
    out.push(...(path?.length ? path : [stops[i - 1], stops[i]]));
  }
  return out;
}

/** The point `d` metres along a line of points. */
function along(line: readonly Point[], d: number): Point {
  let left = d;
  for (let i = 1; i < line.length; i++) {
    const s = Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z);
    if (s > 0 && left <= s) return { x: line[i - 1].x + ((line[i].x - line[i - 1].x) * left) / s, z: line[i - 1].z + ((line[i].z - line[i - 1].z) * left) / s };
    left -= s;
  }
  return line[line.length - 1];
}

const lengthOf = (line: readonly Point[]) => line.reduce((n, p, i) => (i ? n + Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z) : 0), 0);

// ------------------------------------------------------------------ what is out in the world now (not saved)

let owner: Game | null = null;
let ticker: (() => void) | null = null;
let rite: Sequence | null = null;
let tail: Tail | null = null;
let gather: { walker: Walker; heap: number; busy: number; look: number; off: () => void } | null = null;
let wait = 0;
let out = new Set<string>();
let trail: { id: string; at: Point }[] = [];
let lastDrop: Point | null = null;
let inBed: (() => void) | null = null;
let ghosting = false;

function put(id: string) {
  out.add(id);
  return id;
}

function clear(id: string) {
  out.delete(id);
  removeThing(id);
}

function lamp(game: Game, on: boolean) {
  const n = body(game, THALLUSA);
  if (!n) return;
  if (on && n.humanoid && !n.prop) {
    n.prop = attachProp(n.humanoid, 'lantern');
    n.light ??= game.lights?.request({ position: n.position, intensity: 7, distance: 9, flicker: true, night: true }) ?? null;
  } else if (!on) {
    n.prop?.dispose();
    n.light?.remove();
    n.prop = n.light = null;
  }
}

function stopAll(game: Game) {
  rite?.stop();
  tail?.stop();
  gather?.off();
  rite = tail = gather = null;
  ghosting = false;
  lamp(game, false);
}

function tidy(q: QuestContext) {
  stopAll(q.game);
  ticker?.();
  ticker = null;
  for (const id of [...out]) clear(id);
  trail = [];
  lastDrop = null;
  inBed?.();
  inBed = null;
}

function attend(q: QuestContext) {
  if (ticker && owner === q.game) return;
  // Another game (a load makes none, a test does): nothing of the last one is about here.
  if (owner !== q.game) {
    rite = tail = gather = inBed = null;
    ghosting = false;
    trail = [];
  }
  owner = q.game;
  wait = 0;
  let t = 0;
  ticker = stageTicker(q.game).add({
    update(dt) {
      if (q.game.paused || !q.running) return;
      if (gather) picking(q, dt);
      treading(q);
      t += dt;
      if (t < 0.3) return;
      const step = t;
      t = 0;
      if (q.game.dialogue?.active) return;
      if (q.stage === 'start') atDoor(q);
      else if (q.stage === 'watch') onWatch(q, step);
      else if (q.stage === 'choice') atShrine(q);
    },
  });
}

// ------------------------------------------------------------------ the rite

function atDoor(q: QuestContext) {
  const g = q.game;
  if (rite || !night(q) || hour(q) >= 3 || distanceTo(g, spotOf(g, HOUSE)) > 9) return;
  const door = spotOf(g, HOUSE)!;
  const me = g.player.position;
  // He stands with his back to whoever is there.
  const face = Math.atan2(door.x - me.x, door.z - me.z);
  const at = walkable(g, { x: me.x + Math.sin(face) * 3, z: me.z + Math.cos(face) * 3 }, 4);
  if (!stage(g, FLORUS, at, face, 'stand')) return;
  const throws = () => body(g, FLORUS)?.humanoid?.play('throw');
  rite = new Sequence(g)
    .at(0.6, () => say(g, 'Florus', 'These I throw! With these I buy back me and mine! There!', 3.2))
    .at(1.6, throws)
    .at(2.2, () => heapsOut(q, 2))
    .at(4.6, () => say(g, 'Florus', 'And there! And that’s good beans, Father, that’s what we eat ourselves!', 3.6))
    .at(5.4, throws)
    .at(6, () => heapsOut(q, 4))
    .at(9, () => say(g, 'Florus', 'And nine! Now out! Ghosts of my fathers, get out!', 3))
    .at(9.6, throws)
    .at(10.4, () => {
      heapsOut(q, HEAPS);
      g.audio?.play?.('block.metal', { rate: 1.6, volume: 0.25 });
      q.vars.rite = true;
      if (distanceTo(g, at) > 12 || !g.dialogue?.start(FLORUS, { dialogueId: 'npc-fabae' })) goesIn(q);
    });
  rite.start();
}

/** Back up his stairs, without a look behind him. */
function goesIn(q: QuestContext) {
  const g = q.game;
  if (q.stage !== 'start') return;
  unstage(g, FLORUS);
  walkTo(g, FLORUS, HOUSE, 1.5);
  rite = new Sequence(g).at(3, () => {
    inBed = g.population?.holdNamed?.(FLORUS) ?? null;
  });
  rite.start();
  q.completeObjective('watch');
}

/** The heaps of beans in front of his door: `n` of them are out, less those she has gathered. */
function heapsOut(q: QuestContext, n: number) {
  const g = q.game;
  const line = way(g);
  if (line.length < 2) return;
  for (let i = num(q.vars.picked) ?? 0; i < n; i++) {
    const id = `fabae-heap-${i}`;
    if (out.has(id)) continue;
    placeThing(g, { id: put(id), at: heapAt(g, line, i), object: () => makeBeans(26, 0.42, i + 1), height: 0.15, reach: 2.2, verb: 'Look at', label: 'Black beans', use: () => hint(g, 'Beans. They were for his father.') });
  }
}

function heapAt(g: Game, line: readonly Point[], i: number): Point {
  const p = along(line, 1.5 + i * 1.7);
  return walkable(g, { x: p.x + (i % 2 ? 0.5 : -0.5), z: p.z + (i % 3 ? 0.4 : -0.4) }, 2);
}

// ------------------------------------------------------------------ somebody comes down for them

function onWatch(q: QuestContext, dt: number) {
  const g = q.game;
  if (tail || gather || ghosting) return;
  if (q.vars.lost) {
    layTrail(q);
    if (distanceTo(g, spotOf(g, SHRINE)) < 9) arrive(q);
    return;
  }
  if (num(q.vars.leg) !== undefined) return setsOff(q);
  const d = distanceTo(g, spotOf(g, HOUSE));
  if (!night(q) || d > 45) return;
  heapsOut(q, HEAPS);
  // She waits until nobody stands in front of the door; and then she has waited long enough.
  wait += dt;
  if (wait < 5 || (d < 6 && wait < 22)) return;
  comesDown(q);
}

function comesDown(q: QuestContext) {
  const g = q.game;
  const line = way(g);
  if (line.length < 2 || !stage(g, THALLUSA, line[0], 0, 'stand')) return;
  unstage(g, THALLUSA);
  lamp(g, true);
  const off = stealthOf(g).watch({
    npcId: THALLUSA,
    // Alone in the dark with other people's beans, she looks up at everything.
    scale: () => (distanceTo(g, body(g, THALLUSA)?.position ?? null) < 6 ? 5 : 2),
    onSuspicious: () => say(g, 'Somebody', 'Who’s that? …It’s nobody.', 2.4),
    onNoticed: () => ghost(q),
  });
  gather = { walker: new Walker(g, THALLUSA), heap: num(q.vars.picked) ?? 0, busy: -1, look: 0, off };
  gather.walker.go(heapAt(g, line, gather.heap), 1.1, 0.7);
}

/** From heap to heap: down, and a handful into the apron. */
function picking(q: QuestContext, dt: number) {
  const g = q.game;
  const it = gather!;
  const n = it.walker.npc;
  if (g.dialogue?.active) return;
  if (!n) return lostHer(q);
  if (it.look > 0) {
    // Up again, and a look round before the next: towards whoever is near enough to feel there.
    it.look -= dt;
    if (it.look <= 0) it.walker.go(heapAt(g, way(g), it.heap), 1.1, 0.7);
    return;
  }
  if (it.busy >= 0) {
    it.busy -= dt;
    if (it.busy > 0) return;
    clear(`fabae-heap-${it.heap}`);
    it.heap++;
    q.vars.picked = it.heap;
    // Two heaps on, and the player has had a look at her.
    if (it.heap >= 2 && !q.isObjectiveDone('see') && distanceTo(g, n.position) < 40 && clearBetween(g, n, g.player.position)) q.completeObjective('see');
    it.busy = -1;
    if (it.heap >= HEAPS) {
      it.off();
      gather = null;
      return setsOff(q);
    }
    const me = g.player.position;
    const near = distanceTo(g, n.position) < 12;
    it.look = 1.7;
    it.walker.stand('stand', near ? Math.atan2(me.x - n.position.x, me.z - n.position.z) : n.heading + 2.4);
    return;
  }
  if (!it.walker.there) {
    if (!n.mover?.active) it.walker.go(heapAt(g, way(g), it.heap), 1.1, 0.7);
    return;
  }
  it.walker.stand('stand');
  n.humanoid?.play('pickupGround');
  it.busy = 2.3;
  if (it.heap === 1) say(g, 'Somebody', 'He might throw them all in one place.', 3);
}

// ------------------------------------------------------------------ her way, with a hole in her apron

const TALK = [
  'Mind the step. There’s a step.',
  'He counts the oil. He counts the eggs. He doesn’t count these, they’re for the dead.',
  'She was let go in March. Free! And nobody has to feed you, once you’re free.',
];

function setsOff(q: QuestContext) {
  const g = q.game;
  if (!staged(g)) return;
  const stops = ['pistrinum-velabri', 'lacus-velabri', SHRINE].map((id) => spotOf(g, id)).filter((p): p is Point => !!p).map((p) => walkable(g, p, 6));
  const leg = Math.min(stops.length - 1, num(q.vars.leg) ?? 0);
  q.vars.leg = leg;
  // She has what she came for: from here it is "where", not "who".
  if (!q.isObjectiveDone('see')) q.completeObjective('see');
  if (!body(g, THALLUSA)) {
    const from = leg > 0 ? stops[leg - 1] : walkable(g, spotOf(g, HOUSE)!, 6);
    stage(g, THALLUSA, from, 0, 'stand');
    unstage(g, THALLUSA);
  }
  lamp(g, true);
  const met = !!q.vars.met;
  const quiet = ['Morning, Thallusa. You’re late.', 'One, two… no. Two.', ''];
  tail = new Tail(g, {
    npcId: THALLUSA,
    from: leg,
    speed: met ? 1.55 : 1.45,
    // She knows about you, or she is seventy and deaf on both sides: it is the feet she hears.
    scale: met ? 0 : 0.7,
    passing: 0.3,
    glance: met ? undefined : [12, 20],
    doubleBack: met ? undefined : 0,
    onDoubleBack: () => say(g, 'Somebody', 'Where’s it all going? There was more than this.', 3),
    loseAt: 30,
    witness: 40,
    legs: stops.map((p, i) => ({
      ...p,
      wait: [3, 3.5, 0.5][i],
      look: i < 2,
      then: () => {
        if (distanceTo(g, p) > 22) return;
        if (met) say(g, 'Thallusa', TALK[i], 5);
        else if (quiet[i]) say(g, i ? 'Thallusa' : 'The baker’s boy', quiet[i], 3);
      },
    })),
    onLeg: (i) => {
      q.vars.leg = i;
    },
    onWonders: () => hint(g, 'She has stopped. Stand still. And mind the beans.'),
    onNoticed: () => ghost(q),
    onLost: () => lostHer(q),
    onArrived: () => arrive(q),
  });
  lastDrop = null;
}

/** One lot of beans on the paving behind her every few steps, and the player's feet among them. */
function treading(q: QuestContext) {
  const g = q.game;
  const n = tail?.active ? body(g, THALLUSA) : null;
  if (n && n.mover?.active) {
    const p = n.position;
    if (!lastDrop) lastDrop = { x: p.x, z: p.z };
    else if (Math.hypot(p.x - lastDrop.x, p.z - lastDrop.z) > 6.5) {
      dropAt(q, { x: p.x - Math.sin(n.heading) * 0.5, z: p.z - Math.cos(n.heading) * 0.5 });
      lastDrop = { x: p.x, z: p.z };
    }
  }
  const pl = g.player;
  if (!pl?.position || pl.sneaking || !n || q.vars.met) return;
  if (Math.hypot(pl.velocity?.x ?? 0, pl.velocity?.z ?? 0) < 0.6) return;
  const on = trail.find((b) => Math.hypot(b.at.x - pl.position.x, b.at.z - pl.position.z) < 0.42);
  if (!on) return;
  lift(on.id);
  g.audio?.play?.('clash.metal', { rate: 0.5, volume: 0.12, position: pl.position });
  hint(g, 'You trod on a bean.');
  if (Math.hypot(n.position.x - pl.position.x, n.position.z - pl.position.z) < 24) tail!.startle(24);
}

function lift(id: string) {
  clear(id);
  trail = trail.filter((b) => b.id !== id);
}

function dropAt(q: QuestContext, p: Point) {
  const g = q.game;
  const i = (num(q.vars.dropped) ?? 0) + 1;
  q.vars.dropped = i;
  const id = `fabae-bean-${i}`;
  trail.push({ id, at: p });
  placeThing(g, {
    id: put(id), at: p, object: () => makeBeans(9, 0.2, i + 9), height: 0.12, reach: 2, verb: 'Pick up', label: 'A few beans',
    use: () => {
      lift(id);
      q.vars.beans = (num(q.vars.beans) ?? 0) + 1;
    },
  });
  if (trail.length > 18) lift(trail[0].id);
}

/** Out of sight: she has gone on, and what the player has is the beans. */
function lostHer(q: QuestContext) {
  const g = q.game;
  gather?.off();
  gather = null;
  tail?.stop();
  tail = null;
  if (q.stage !== 'watch') return;
  q.vars.lost = true;
  for (let i = 0; i < HEAPS; i++) clear(`fabae-heap-${i}`);
  lamp(g, false);
  sitDown(g);
  layTrail(q);
  q.notify('She has gone. There are beans on the paving, a few, and a few more farther on.');
}

/** Beans all the way to the shrine (after she was lost, or a load). */
function layTrail(q: QuestContext) {
  if (q.vars.laid === trail.length && trail.length) return;
  for (const b of [...trail]) lift(b.id);
  const line = way(q.game);
  const len = lengthOf(line);
  q.vars.dropped = 0;
  for (let d = 5; d < len - 4 && trail.length < 18; d += Math.max(6.5, len / 18)) dropAt(q, along(line, d));
  q.vars.laid = trail.length;
}

// ------------------------------------------------------------------ she has seen a ghost

function ghost(q: QuestContext) {
  const g = q.game;
  if (ghosting || q.stage !== 'watch') return;
  gather?.off();
  gather = null;
  tail?.stop(true);
  tail = null;
  ghosting = true;
  if (!q.isObjectiveDone('see')) q.completeObjective('see');
  const n = body(g, THALLUSA);
  const me = g.player.position;
  if (n) {
    unstage(g, THALLUSA);
    new Walker(g, THALLUSA).go(n.position, 1);
    n.brain?.scriptStand('stand', Math.atan2(me.x - n.position.x, me.z - n.position.z));
  }
  const throws = () => {
    const b = body(g, THALLUSA);
    b?.humanoid?.play('throw');
  };
  rite = new Sequence(g)
    .at(0, () => say(g, 'Thallusa', 'Get out! Get out! Go home, you’re dead!', 2.6))
    .at(0.3, throws)
    .at(1, () => atFeet(q, 0))
    .at(1.5, throws)
    .at(2.2, () => atFeet(q, 1))
    .at(3, () => {
      q.vars.met = true;
      release(g, THALLUSA);
      if (!g.dialogue?.start(THALLUSA, { dialogueId: 'npc-fabae' })) together(q);
    });
  rite.start();
}

function atFeet(q: QuestContext, i: number) {
  const p = q.game.player.position;
  placeThing(q.game, { id: put(`fabae-feet-${i}`), at: { x: p.x + (i ? 0.5 : -0.4), z: p.z + (i ? -0.3 : 0.5) }, object: () => makeBeans(24, 0.5, i + 31), height: 0.12, reach: 2, verb: 'Look at', label: 'Black beans', use: () => hint(q.game, 'Your beans, now.') });
}

/** Picked up again, and on: the player walks with her. */
function together(q: QuestContext) {
  ghosting = false;
  for (const id of ['fabae-feet-0', 'fabae-feet-1']) clear(id);
  for (let i = 0; i < HEAPS; i++) clear(`fabae-heap-${i}`);
  q.vars.picked = HEAPS;
  setsOff(q);
}

// ------------------------------------------------------------------ the lean-to by the shrine

function leanTo(game: Game) {
  const p = spotOf(game, SHRINE);
  if (!p) return;
  const at = walkable(game, { x: p.x + 2.6, z: p.z + 1.6 }, 4);
  placeThing(game, { id: 'fabae-tent', at, heading: Math.atan2(p.x - at.x, p.z - at.z), object: makeLeanTo, height: 0.7, reach: 2.4, verb: 'Look at', label: 'A sheet on two poles', use: (g) => hint(g, 'Straw, a pot, a blanket with a red patch. It is very tidy.') });
}

function sitDown(game: Game) {
  const p = spotOf(game, SHRINE);
  if (!p) return;
  const at = walkable(game, { x: p.x + 1.1, z: p.z + 1.9 }, 3);
  stage(game, THALLUSA, at, Math.atan2(p.x - at.x, p.z - at.z), 'sitGround');
}

function arrive(q: QuestContext) {
  const g = q.game;
  tail?.stop(true);
  tail = null;
  if (q.stage !== 'watch') return;
  lamp(g, false);
  release(g, THALLUSA);
  sitDown(g);
  if (!q.isObjectiveDone('see')) q.completeObjective('see');
  q.completeObjective('follow');
}

/** Until it gets light she stays with them; then everybody has a day to begin. */
function atShrine(q: QuestContext) {
  const g = q.game;
  if (night(q)) return;
  if (inBed) {
    inBed();
    inBed = null;
  }
  if (distanceTo(g, spotOf(g, SHRINE)) < 30 && !q.flag('fabae-decided')) return;
  unstage(g, THALLUSA);
}

/** Morning, and nobody was followed: it is all to do again after the next midnight. */
function morning(q: QuestContext) {
  if (q.stage !== 'watch' || !staged(q.game) || night(q) || tail || gather || ghosting) return;
  if (q.vars.lost) return;
  for (const id of [...out]) if (id !== 'fabae-tent') clear(id);
  trail = [];
  for (const k of ['picked', 'leg', 'met', 'dropped', 'laid']) delete q.vars[k];
  wait = 0;
}

export default defineQuest({
  id: QUEST_ID,
  title: 'Black Beans',
  latin: 'Fabae Nigrae',
  category: 'misc',
  giver: FLORUS,
  summary: 'Florus the cooper throws out beans for his father’s ghost, and in the morning they’ve gone. He isn’t allowed to look round.',
  stages: {
    start: {
      journal: 'Florus the cooper throws beans behind him at midnight, for his father. In the morning they’ve gone, and he’s not allowed to look. I said I’d look.',
      objectives: [{ id: 'watch', text: 'Be at Florus’s door when he throws the beans (after midnight; T to wait)', short: 'Be at Florus’s door after midnight', target: { kind: 'location', id: HOUSE } }],
      onEnter: (q) => {
        if (staged(q.game)) {
          leanTo(q.game);
          out.add('fabae-tent');
        }
        tryWatch(q);
      },
      next: 'watch',
    },
    watch: {
      journal: 'He threw them, and some of them hit me. He never looked round once. Now there’s somebody on his stairs with no shoes on.',
      objectives: [
        { id: 'see', text: 'See who comes for the beans (keep away from the door)', target: { kind: 'location', id: HOUSE } },
        { id: 'follow', text: 'See where the beans go, and don’t tread on any', short: 'See where the beans go' },
      ],
      onEnter: (q) => {
        wait = 0;
        if (staged(q.game)) {
          attend(q);
          hint(q.game, 'Somebody is on the stairs. Get away from the door, where it’s dark.');
        }
        trySee(q);
        tryFollow(q);
      },
      next: 'choice',
    },
    choice: {
      journal: 'It’s Thallusa, who keeps house for Florus. She takes the beans to her daughter and the daughter’s two children, and they live under a sheet by the crossroads shrine. I’ve got to tell Florus something.',
      objectives: [
        { id: 'decide', text: 'Decide what to tell Florus', target: { kind: 'npc', id: THALLUSA } },
        { id: 'tell', text: 'Tell Florus, by day, at his door', hidden: true, target: { kind: 'npc', id: FLORUS } },
      ],
      next: 'done',
    },
    done: {
      journal: 'I went up Florus’s stairs afterwards, and there was one black bean on every step. Nine of them. She’d picked up the lot. I watched her do it.',
      onEnter: (q) => {
        tidy(q);
        if (staged(q.game)) leanTo(q.game);
        q.giveReward({ skills: [{ id: 'stealth', amount: 15 }, ...(q.flag('florus-feeds-family') ? [{ id: 'rhetoric', amount: 10 }] : [])] });
      },
      end: 'complete',
    },
  },
  triggers: {
    'dialogue:node': (q, e) => {
      if (e.dialogueId === 'npc-fabae' && e.nodeId === 'accept') q.start();
    },
    'save:loaded': (q) => {
      tidy(q);
      if (q.done && staged(q.game)) leanTo(q.game);
    },
  },
  on: {
    'location:entered': (q) => {
      tryWatch(q);
      trySee(q);
      tryFollow(q);
    },
    'time:hour': (q) => {
      tryWatch(q);
      trySee(q);
      tryFollow(q);
      morning(q);
    },
    'dialogue:node': (q, e) => {
      if (e.dialogueId !== 'npc-fabae' || q.stage !== 'choice') return;
      if (['florusLie', 'florusPork', 'florusPersuaded', 'florusTold'].includes(e.nodeId)) {
        q.completeObjective('decide');
        q.completeObjective('tell');
      }
    },
    'dialogue:ended': (q, e) => {
      // What to say is settled: he is the one to go to now.
      if (e.npcId === THALLUSA && q.stage === 'choice' && q.flag('fabae-decided')) {
        q.completeObjective('decide');
        q.reveal('tell');
      }
      if (!staged(q.game)) return;
      if (e.npcId === FLORUS && q.stage === 'start' && q.vars.rite) goesIn(q);
      else if (e.npcId === THALLUSA && ghosting) together(q);
    },
    'save:loaded': (q) => {
      tidy(q);
      if (!staged(q.game)) return;
      leanTo(q.game);
      out.add('fabae-tent');
      attend(q);
      if (q.stage === 'start') delete q.vars.rite;
      if (q.stage === 'choice' && night(q)) sitDown(q.game);
    },
  },
});
