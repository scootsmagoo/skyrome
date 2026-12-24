/**
 * Chapter 3, after the rite (docs/STORY.md chapter 3; docs/design/quests-2026-12.md §5): Gemellus at the corner in
 * his brother's cloak, and the player with Helpis' pot still in their hands. He runs for Tryphon's back
 * room through the Velabrum at midnight, past people who are all awake and have all just thrown
 * something at a ghost. He is faster than he looks, until he meets a mule.
 *
 *   caught    a word with him in the road (dialogue 'mq03-caught'); he says where he will be
 *   door      the player is near enough at the end to see which door he goes in at
 *   away      nobody saw where he went: the clues at the house, as ever
 *
 * Nothing here is saved: after a load in the middle he has got away (mq-03-lemuria.ts).
 */
import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Npc } from '../npc/Npc';
import { Quadruped } from '../npc/props';
import { body, carry, Chase, clearBetween, placeThing, removeThing, turnTo, walkable, type Point } from '../quests/play';
import { makeBeans, makePot } from '../quests/play/props';
import { say, stage, unstage } from './director';

const HE = 'npc-gemellus';
const FROM = 'insula-mariorum';
const TO = 'taberna-tryphonis';

export type ChaseEnd = 'caught' | 'door' | 'away';

let chase: Chase | null = null;
let owner: Game | null = null;
let jumped = 0;
let potOff: (() => void) | null = null;

/** The pot in the player's hand, from the moment Helpis gives it over. */
export function holdPot(game: Game) {
  potOff?.();
  potOff = carry(game, { object: () => makePot(0.13, false), socket: 'handL', at: [0, -0.2, 0.03] });
}

export function dropPot() {
  potOff?.();
  potOff = null;
}

export const twinRunning = (game: Game) => owner === game && !!chase?.active;
/** How far ahead he is (m); Infinity when he isn't running. */
export const twinDistance = (game: Game) => (twinRunning(game) ? chase!.distance : Infinity);

export function stopTwin(keep = false) {
  chase?.stop(keep);
  chase = null;
  removeThing('mq03-mule');
  removeThing('mq03-lentils');
}

/** The pot, on the run: he knows that sound. */
export function bangAtTwin(game: Game): boolean {
  if (!twinRunning(game)) return false;
  jumped++;
  if (chase!.distance < 16) {
    chase!.hold(0.9);
    if (jumped === 1) say(game, 'A man in a brown cloak', 'Please don’t do that!', 2.4);
  } else if (jumped === 1) say(game, 'Voice upstairs', 'It’s got a pot!', 2.4);
  return true;
}

/** Points about every `step` metres along the walkable way from the house to the bookshop. */
function way(game: Game): Point[] {
  const a = game.locations?.get(FROM)?.position;
  const b = game.locations?.get(TO)?.position;
  if (!a || !b) return [];
  const nav = (game.population as { nav?: { findPath?(ax: number, az: number, bx: number, bz: number): Point[] | null } } | undefined)?.nav;
  const from = walkable(game, { x: a.x + 9, z: a.z + 3 }, 6);
  const to = walkable(game, b, 6);
  const path = nav?.findPath?.(from.x, from.z, to.x, to.z);
  const line = path?.length ? [from, ...path] : [from, to];
  const out: Point[] = [from];
  let left = 12;
  for (let i = 1; i < line.length; i++) {
    let p = line[i - 1];
    let d = Math.hypot(line[i].x - p.x, line[i].z - p.z);
    while (d > left) {
      p = { x: p.x + ((line[i].x - p.x) * left) / d, z: p.z + ((line[i].z - p.z) * left) / d };
      out.push({ x: p.x, z: p.z });
      d -= left;
      left = 12;
    }
    left -= d;
  }
  out.push(to);
  return out;
}

/** Nothing solid between the player's eyes and somebody who stands at `p`? */
function inView(game: Game, p: Point): boolean {
  const y = game.heightmap?.heightAt?.(p.x, p.z) ?? game.player.position.y;
  return clearBetween(game, { position: new THREE.Vector3(p.x, y, p.z) } as Npc, game.player.position);
}

/** He runs. False when there is no street here to run in (then the quest goes by time). */
export function startTwin(game: Game, end: (how: ChaseEnd) => void): boolean {
  if (owner !== game) chase = null;
  stopTwin();
  owner = game;
  jumped = 0;
  const route = way(game);
  // He stands off at the corner, not at the player's elbow.
  const me = game.player.position;
  const off = (p: Point) => Math.hypot(p.x - me.x, p.z - me.z);
  const inSight = route.findIndex((p, i) => i <= route.length - 5 && off(p) > 9 && off(p) < 32 && inView(game, p));
  if (inSight > 0) route.splice(0, inSight);
  else if (inSight < 0) while (route.length > 5 && off(route[0]) < 14) route.shift();
  if (route.length < 5) return false;
  const face = (p: Point, q: Point) => Math.atan2(q.x - p.x, q.z - p.z);
  if (!stage(game, HE, route[0], face(route[0], game.player.position), 'stand') || !body(game, HE)) return false;
  unstage(game, HE);
  const n = route.length;
  const leg = (f: number) => Math.max(1, Math.min(n - 2, Math.round((n - 1) * f)));
  const muleAt = leg(0.62);
  // Across the road, with her head over the way he takes.
  const m = route[muleAt];
  const along = face(route[muleAt - 1], route[muleAt + 1]);
  const mule = { x: m.x + Math.cos(along) * 1.15, z: m.z - Math.sin(along) * 1.15 };
  placeThing(game, {
    id: 'mq03-mule', at: mule, heading: along - Math.PI / 2, object: () => new Quadruped('mule').root, height: 1.1, reach: 1.8, verb: 'Look at', label: 'A mule',
    use: (g) => say(g, 'Carter', 'She’ll go when she’s ready.', 2.6),
  });
  const at = new Map<number, () => void>([
    [leg(0.16), () => say(game, 'Voice upstairs', 'There’s one! …There’s two!', 2.6)],
    [leg(0.32), () => say(game, 'Man at a window', 'Not in here! We’ve done ours!', 2.6)],
    [
      leg(0.46),
      () => {
        say(game, 'Woman at a window', 'Out! Out, the pair of you! …They’re lentils. Throw them anyway!', 3.6);
        const p = game.player.position;
        placeThing(game, { id: 'mq03-lentils', at: { x: p.x, z: p.z }, object: () => makeBeans(30, 0.7, 5), height: 0.1, reach: 1.6, verb: 'Look at', label: 'Lentils', use: () => {} });
        game.audio?.play?.('clash.metal', { rate: 0.5, volume: 0.14, position: p });
      },
    ],
    [
      muleAt,
      () => {
        chase?.hold(3, face(m, mule));
        say(game, 'A man in a brown cloak', 'I’m sorry. Excuse me. I’m so sorry.', 2.8);
      },
    ],
    [leg(0.62) + 1, () => say(game, 'Carter', 'He said sorry to her.', 2.4)],
  ]);
  let blown = false;
  const over = (how: ChaseEnd) => {
    chase = null;
    removeThing('mq03-lentils');
    end(how);
  };
  chase = new Chase(game, {
    npcId: HE,
    route: route.slice(1),
    // Faster than a run for a quarter of the way; then he is a man who sits down all day.
    pace: (t) => (blown ? 3.9 : t < 7 ? 5.7 : 4.9),
    grab: 1.3,
    prompt: { verb: 'Take hold of', label: 'The cloak' },
    start: 1.5,
    escape: 46,
    onLeg: (i) => {
      // (the route handed over leaves out the point he starts from)
      if (i + 1 > muleAt) blown = true;
      at.get(i)?.();
    },
    onCaught: () => {
      faceToFace(game);
      over('caught');
    },
    onEnd: () => {
      const near = (chase?.distance ?? Infinity) < 26;
      over(near ? 'door' : 'away');
    },
    onAway: () => over('away'),
  });
  // There he is, at the corner: nobody should have to look for him.
  turnTo(game, () => body(game, HE)?.position);
  return true;
}

/** Pulled round by the cloak: he faces the player and the player's view turns to him, however they came together. */
function faceToFace(game: Game) {
  const n = body(game, HE);
  const p = game.player;
  if (!n) return;
  const dx = n.position.x - p.position.x;
  const dz = n.position.z - p.position.z;
  if (Math.hypot(dx, dz) < 0.05) return;
  p.yaw = Math.atan2(-dx, -dz);
  p.pitch = -0.08;
  n.heading = Math.atan2(-dx, -dz);
  if (n.root) n.root.rotation.y = n.heading;
}

/** Home to the back room on his own feet, or out of sight at once. */
export function twinGoesIn(game: Game) {
  const n = body(game, HE) as (ReturnType<typeof body> & { staged?: boolean }) | null;
  if (n) n.staged = false;
  (game.population as { undirect?(n: unknown): void } | undefined)?.undirect?.(n);
}
