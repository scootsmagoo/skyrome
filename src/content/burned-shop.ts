/**
 * Chapter 2, the burned shop off the Vicus Tuscus (docs/STORY.md chapter 2; docs/design/quests-2026-12.md §5): the
 * Mouse on his strongbox, two men in the cellar under him, and the player trying to get their own bag
 * back. Around the talking (dialogue 'npc-mus') there is now something to do:
 *
 *   listen    keep out of his sight, within hearing, until the argument is over ('mus-overheard')
 *   the beam  a burnt beam leaning on the outside of the back wall falls if it is pushed. He goes out to look,
 *             and his key stays behind on the box
 *   the fourth man   seen creeping about, the player is taken for the man who has not been paid since
 *             the Kalends (dialogue 'mus-fourth'), and may be put in charge of the box ('mus-fourth')
 *
 * The shop is a shell without a roof (src/world/city/burnedShop.ts): he sits in the middle of the floor with his face to
 * the street; the back wall, the yard and the passage beside the shop are for whoever does not want to be seen.
 *
 * Without a street (tests, bare scenes) nothing of this is there, and the quest goes by place and time.
 * Nothing is saved: the quest puts it back on 'save:loaded'.
 */
import * as THREE from 'three';
import type { Game } from '../core/Game';
import { body, placeThing, removeThing, stealthOf, walkable, type Point } from '../quests/play';
import { Walker } from '../quests/play/walker';
import { makeBurntBeam } from '../quests/play/props';
import { SHOP_SEAT, shopPoint } from '../world/city/data';
import { groundAt, release, say } from './director';
import { stageTicker } from './sequence';

export const MOUSE = 'npc-mus';
const KEY = 'clavis-cellae-muris';
const UNDER = 'Voice under the floor';
/** How far his voice carries (m). */
export const HEARING = 11;

export interface ShopHooks {
  /** The Mouse can still be robbed, paid or fought. */
  live(): boolean;
  /** Somebody within hearing whom he has not seen: the argument may begin. */
  hears(): void;
  /** Out of hearing again (or he has got up). */
  misses(): void;
  /** He looks round and there is somebody. */
  seen(): void;
  /** The key has been lifted while he was looking at the beam. */
  tookKey(): void;
}

let owner: Game | null = null;
let undo: (() => void)[] = [];
let walker: Walker | null = null;
/** 0 he sits; 1 on his way to the noise; 2 looking at it; 3 on his way back. */
let away = 0;
let left = 0;
let seat: Point | null = null;
let seatHeading = 0;
/** The seat is the one in the burned shop (a scene may have none). */
let inShop = false;
/** He has been put on it. */
let seated = false;
let noise: Point | null = null;
let leaving: Point | null = null;

export const staged = (g: Game) => !!(g.population as { direct?: unknown } | undefined)?.direct && !!(g.population as { stage?: unknown } | undefined)?.stage;

const apart = (g: Game, p: Point | null | undefined) => (p && g.player?.position ? Math.hypot(p.x - g.player.position.x, p.z - g.player.position.z) : Infinity);
/** The Mouse sits within hearing of the player. */
export const inHearing = (g: Game) => apart(g, body(g, MOUSE)?.position) < HEARING;
export const lookingAtNoise = () => away > 0;

export function leaveShop() {
  for (const f of undo) f();
  undo = [];
  walker?.stop();
  walker = null;
  away = 0;
  if (owner) standUp(owner);
  if (noise && owner) keepRuin(owner, noise);
  seat = noise = null;
  removeThing('mus-key');
}

/** Off his box and his own man again (a fight, an errand, the end of it). */
export function standUp(g: Game) {
  if (!seated) return;
  seated = false;
  posing(g).unstage?.(MOUSE);
}

interface Posing {
  stage?(id: string, x: number, z: number, heading: number, loop: string): boolean;
  unstage?(id: string): void;
}
const posing = (g: Game) => g.population as unknown as Posing;

/** On his box, facing the street. */
const sitDown = (g: Game) => void (seated = !!posing(g).stage?.(MOUSE, seat!.x, seat!.z, seatHeading, 'sit') || seated);

/** The beam is there until the player is far off: it does not vanish because the Mouse has. */
function keepRuin(g: Game, at: Point) {
  const off = stageTicker(g).add({
    update() {
      if (noise === at) return off();
      if (apart(g, at) < 80 && noise === null) return;
      off();
      if (noise === null) removeThing('mus-beam');
    },
  });
}

export function attendShop(g: Game, hooks: ShopHooks) {
  if (owner !== g) {
    undo = [];
    walker = null;
    noise = null;
  }
  leaveShop();
  owner = g;
  if (!staged(g)) return;
  let t = 0;
  undo.push(
    stageTicker(g).add({
      update(dt) {
        if (g.paused || g.dialogue?.active) return;
        t += dt;
        if (t < 0.25) return;
        const step = t;
        t = 0;
        if (!hooks.live()) return leaveShop();
        const n = body(g, MOUSE);
        if (!n || n.isFighting?.()) return;
        if (away) {
          hooks.misses();
          return errand(g, step);
        }
        if (apart(g, n.position) > 75) return;
        if (!seat) settle(g, hooks);
        if (inHearing(g)) hooks.hears();
        else hooks.misses();
      },
    }),
  );
}

/** Somebody or something to talk to, open or read stands here already. */
const taken = (g: Game, p: Point) =>
  [...((g.interactions as unknown as { items?: Iterable<{ position(): THREE.Vector3 }> } | undefined)?.items ?? [])].some((i) => {
    const q = i.position();
    return Math.hypot(q.x - p.x, q.z - p.z) < 3;
  });

/** The player has come near for the first time: he watches the road, and the beam leans where it leans. */
function settle(g: Game, hooks: ShopHooks) {
  const n = body(g, MOUSE)!;
  const [sx, sz] = shopPoint(...SHOP_SEAT);
  inShop = Math.hypot(n.position.x - sx, n.position.z - sz) < 6;
  seat = inShop ? { x: sx, z: sz } : { x: n.position.x, z: n.position.z };
  seatHeading = inShop ? towards(SHOP_SEAT, [0, 0]) : n.heading;
  if (inShop) sitDown(g);
  undo.push(
    stealthOf(g).watch({
      npcId: MOUSE,
      // He is listening to Bassus with most of his head; and on the way to the beam it is the beam he looks at.
      scale: () => (away === 3 ? 1 : away ? 0.3 : 0.45),
      onSuspicious: () => !away && say(g, 'The Mouse', 'What was that?', 2),
      onNoticed: () => {
        stealthOf(g).reset(MOUSE);
        hooks.seen();
      },
    }),
  );
  if (inShop) {
    // Outside the back wall, by the passage: he has to go out at the back to look, and there is time to go round.
    const [x, z] = shopPoint(3.95, 9.5), [lx, lz] = shopPoint(4.4, 10.7);
    return lean(g, hooks, { x, z }, towards([0, 0], [0, 1]), { x: lx, z: lz });
  }
  // A scene without the shop: behind him, seven metres off, on ground as high as his.
  let best: Point | null = null;
  let least = Infinity;
  const floor = groundAt(g, { x: seat.x, z: seat.z }).y;
  for (let i = 0; i < 12; i++) {
    const a = seatHeading + Math.PI + (i - 5.5) * 0.35;
    const want = { x: seat.x + Math.sin(a) * 7, z: seat.z + Math.cos(a) * 7 };
    const p = walkable(g, want, 2);
    if (Math.hypot(p.x - seat.x, p.z - seat.z) < 5) continue;
    // Off the paving: a shop, not a thing left in the road.
    const road = [0, 1.6, -1.6].filter((o) => g.terrain?.surfaceAt?.(p.x + o, p.z + o) === 'paved').length;
    // And not in the middle of somebody's stall.
    const score = road * 3 + (taken(g, p) ? 8 : 0) + Math.abs(groundAt(g, { x: p.x, z: p.z }).y - floor) + Math.hypot(p.x - want.x, p.z - want.z) + Math.abs(i - 5.5) * 0.12;
    if (score >= least) continue;
    least = score;
    best = p;
  }
  if (best) lean(g, hooks, best, Math.atan2(seat.x - best.x, seat.z - best.z), best);
}

/** The heading from one point of the shop's frame to another. */
function towards(p: readonly [number, number], q: readonly [number, number]) {
  const a = shopPoint(p[0], p[1]), b = shopPoint(q[0], q[1]);
  return Math.atan2(b[0] - a[0], b[1] - a[1]);
}

/** The beam leans at `best` with its back to the wall; `look` is where he goes to see what fell. */
function lean(g: Game, hooks: ShopHooks, best: Point, face: number, look: Point) {
  noise = look;
  placeThing(g, {
    id: 'mus-beam', at: best, heading: face, object: () => makeBurntBeam(false), height: 1.2, reach: 2.2, verb: 'Push', label: 'A burnt beam',
    enabled: () => !away && hooks.live(),
    use: () => {
      placeThing(g, { id: 'mus-beam', at: best, heading: face, object: () => makeBurntBeam(true), height: 0.2, reach: 0.1, verb: 'Look at', label: 'A burnt beam', enabled: () => false, use: () => {} });
      g.audio?.play?.('body.fall', { rate: 0.6, volume: 0.9, position: groundOf(g, best) });
      g.audio?.play?.('block.shield', { rate: 0.5, volume: 0.9, position: groundOf(g, best) });
      sent(g, hooks);
    },
  });
}

const groundOf = (g: Game, p: Point) => new THREE.Vector3(p.x, g.player.position.y, p.z);

/** "Bassus, go and look." */
function sent(g: Game, hooks: ShopHooks) {
  const n = body(g, MOUSE);
  if (!n || !noise || !seat) return;
  stealthOf(g).reset(MOUSE);
  away = 1;
  left = 4.2;
  say(g, 'The Mouse', 'What was that? Bassus! Go and look!', 2.2);
  walker = new Walker(g, MOUSE);
  const key = walkable(g, { x: seat.x + 0.5, z: seat.z + 0.4 }, 1.5);
  placeThing(g, {
    id: 'mus-key', at: key, height: 0.6, reach: 2.2, verb: 'Take', label: 'A key, on the Mouse’s stool', illegal: () => true,
    // Not under his nose: once he has got up and gone.
    enabled: () => away > 1 || (away === 1 && left <= 0),
    use: () => {
      removeThing('mus-key');
      hooks.tookKey();
    },
  });
}

function errand(g: Game, dt: number) {
  const w = walker!;
  if (away === 1) {
    if (left > 0) {
      const was = left;
      left -= dt;
      if (was > 2 && left <= 2) say(g, UNDER, 'You go. I’ve only got the one sock on.', 2.4);
      if (left > 0) return;
      standUp(g);
      w.go(noise!, 1.3, inShop ? 0.8 : 1.4);
      return;
    }
    if (w.there) {
      away = 2;
      left = 7;
      w.stand('stand', null);
      say(g, 'The Mouse', 'It’s only a beam. …It was up this morning.', 3);
    }
    return;
  }
  if (away === 2) {
    left -= dt;
    if (left <= 0) {
      away = 3;
      w.go(seat!, 1.3, 0.4);
      left = 2;
    }
    return;
  }
  if (!w.there) return;
  // (the last step to the box itself, so that sitting down does not move him)
  const at = w.npc!.position;
  if ((left -= dt) > 0 && Math.hypot(at.x - seat!.x, at.z - seat!.z) > 0.45) return;
  away = 0;
  removeThing('mus-key');
  w.stop();
  walker = null;
  if (inShop) sitDown(g);
}

/** He has a fourth man on the box, and goes off up the road to look for forty with blue thread on. */
export function goesOut(g: Game, then: () => void) {
  const n = body(g, MOUSE);
  leaveShop();
  if (!n || !staged(g)) return then();
  const me = g.player.position;
  const a = Math.atan2(n.position.x - me.x, n.position.z - me.z);
  leaving = walkable(g, { x: n.position.x + Math.sin(a) * 34, z: n.position.z + Math.cos(a) * 34 }, 14);
  const w = new Walker(g, MOUSE);
  w.go(leaving, 1.7, 2);
  let t = 0;
  const off = stageTicker(g).add({
    update(dt) {
      if (g.paused) return;
      t += dt;
      if (t < 25 && !w.there) return;
      off();
      w.stop();
      release(g, MOUSE);
    },
  });
  then();
}

export const heldKey = KEY;
