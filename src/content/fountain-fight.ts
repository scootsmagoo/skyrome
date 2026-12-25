/**
 * The brawl at the Sweating Post (misc-meta-sudans-rixa; docs/design/quests-2026-12.md §8): the basin counts, and so does
 * the lamb. A man who is hit with the water behind him goes over the rim and sits in it, and is out of the fight. When two
 * of the three are down the one woman both leaders are afraid of comes to ask where her oil is, and
 * that is the end of it.
 *
 * Without a street, or without the fountain, there is only the fight. Nothing here is saved.
 */
import * as THREE from 'three';
import type { Actor } from '../actors/Actor';
import type { Appearance } from '../actors/appearance';
import type { Game } from '../core/Game';
import { body, puff, walkable, type Point } from '../quests/play';
import { makeLadle } from '../quests/play/props';
import { Walker } from '../quests/play/walker';
import { WORLD_SCALE } from '../world/coords';
import { groundAt, say, stage, unstage } from './director';
import { stageTicker } from './sequence';
import { Tableau } from './tableau';

/** The basin: the outside of its rim, the ring people sit in, and its floor (builders/colos-fountains.ts). */
const RIM = 8 * WORLD_SCALE;
const SEAT = RIM - 1.1;
const FLOOR = 0.08;
const WATER = 0.42;
/** A man whose feet are no further from the rim than this goes over it (m): after a blow, after a heavy one. */
const NEAR = 1.15;
const NEAR_HEAVY = 1.9;

const BASSA: Appearance = {
  sex: 'female', age: 'middle', build: 'stocky', height: 1.58, skin: '#b07d58',
  hair: { style: 'long-tied', color: '#1b1612' },
  garments: [{ kind: 'tunica-long', color: '#b86a4a' }],
  footwear: 'soleae',
};

interface Fighter {
  status?: string;
}
interface CombatLike {
  get?(id: string): Fighter | undefined;
  despawn?(c: Fighter): void;
  core?: { remove?(c: Fighter): void; yieldNpc?(c: Fighter, by: null): void; releaseYielded?(c: Fighter): void };
}
const combat = (g: Game) => (g as unknown as { combat?: CombatLike }).combat;

export interface FountainHooks {
  /** The ids of the other side who can still go in. */
  foes(): string[];
  inWater(id: string): void;
}

let owner: Game | null = null;
let undo: (() => void)[] = [];
let tableau: Tableau | null = null;
let wet = 0;
const swimmers = new Set<string>();

function centre(g: Game): THREE.Vector3 | null {
  return g.landmarks?.get('meta-sudans')?.position ?? null;
}

export const inBasin = (id: string) => swimmers.has(id);

export function leaveFountain() {
  for (const f of undo) f();
  undo = [];
  tableau?.dispose();
  tableau = null;
  swimmers.clear();
  wet = 0;
  owner = null;
}

export function attendFountain(g: Game, hooks: FountainHooks) {
  leaveFountain();
  if (!centre(g) || !(g.population as { stage?: unknown } | undefined)?.stage) return;
  owner = g;
  undo.push(
    g.events.on('combat:hit', (e) => {
      if (e.attackerId === e.targetId || e.blocked || !hooks.foes().includes(e.targetId) || hooks.foes().includes(e.attackerId)) return;
      const c = centre(g);
      const him = g.actors?.get?.(e.targetId);
      const by = g.actors?.get?.(e.attackerId)?.position ?? (e.attackerId === g.player?.id ? g.player.position : null);
      if (!c || !him || !by || swimmers.has(e.targetId)) return;
      const inX = c.x - him.position.x;
      const inZ = c.z - him.position.z;
      const r = Math.hypot(inX, inZ);
      if (r - RIM > (e.power || e.stagger === 'heavy' ? NEAR_HEAVY : NEAR)) return;
      const dx = him.position.x - by.x;
      const dz = him.position.z - by.z;
      // Struck toward the water, not along the rim or away from it.
      if ((dx * inX + dz * inZ) / ((Math.hypot(dx, dz) || 1) * (r || 1)) < 0.35) return;
      over(g, him as Actor, hooks);
    }),
    // Fists at a fountain: whoever has had enough says so and gets up. The choice over a man on his knees
    // (rob him, kill him), which combat opens 1.2 s after he yields, has no place here.
    g.events.on('actor:yielded', (e) => {
      if (!hooks.foes().includes(e.actorId)) return;
      if (e.byId) say(g, NAME[e.actorId] ?? 'Drunken fan', ENOUGH[e.actorId] ?? 'I only came for the wine.', 2.4);
      undo.push(
        stageTicker(g).add(
          later(0.9, () => {
            const c = combat(g)?.get?.(e.actorId);
            if (c) combat(g)?.core?.releaseYielded?.(c);
          }),
        ),
      );
    }),
  );
}

/** Over the rim: a figure with his looks goes in, and sits there. */
function over(g: Game, him: Actor, hooks: FountainHooks) {
  const id = him.id;
  const c = centre(g)!;
  const look = (him.avatar as { appearance?: Appearance } | null)?.appearance;
  const from = him.position.clone();
  const a = Math.atan2(from.x - c.x, from.z - c.z);
  swimmers.add(id);
  const f = combat(g)?.get?.(id);
  if (body(g, id)) {
    if (f) combat(g)?.core?.remove?.(f);
    const free = (g.population as unknown as { holdNamed?(id: string): () => void }).holdNamed?.(id);
    if (free) undo.push(free);
  } else if (f) combat(g)?.despawn?.(f);
  tableau ??= new Tableau(g);
  const seat = new THREE.Vector3(c.x + Math.sin(a) * SEAT, c.y + FLOOR, c.z + Math.cos(a) * SEAT);
  const fig = tableau.add({ id: `wet-${id}`, appearance: look, x: from.x, y: from.y, z: from.z, heading: a, loop: 'stand' });
  (fig?.avatar as { play?(clip: string): void } | null)?.play?.('stagger');
  let t = 0;
  const LEAP = 0.5;
  const at = from.clone();
  const off = stageTicker(g).add({
    fixed(dt) {
      t += dt;
      const k = Math.min(1, t / LEAP);
      const x = from.x + (seat.x - from.x) * k;
      const z = from.z + (seat.z - from.z) * k;
      const y = from.y + (seat.y - from.y) * k + Math.sin(k * Math.PI) * 0.75;
      fig?.fly?.({ x: (x - at.x) / dt, y: (y - at.y) / dt, z: (z - at.z) / dt }, dt);
      at.set(x, y, z);
      if (k < 1) return;
      off();
      if (fig) {
        fig.velocity.set(0, 0, 0);
        tableau?.loop(`wet-${id}`, 'sitGround');
      }
      const top = { x: seat.x, y: c.y + WATER + 0.15, z: seat.z };
      puff(g, { at: top, push: { x: 0, y: 1.9, z: 0 }, n: 16, size: 0.7, spread: 0.45, life: 1.1, color: 0xdfe8ea });
      g.audio?.play?.('step.water.run', { rate: 0.6, volume: 1, position: top });
      g.audio?.play?.('body.fall', { rate: 0.9, volume: 0.6, position: top });
      const n = wet++;
      if (id.startsWith('npc-anicetus')) say(g, 'Anicetus', 'I can still see!', 2.6);
      else if (id.startsWith('npc-bassulus')) say(g, 'Bassulus', 'If this was a big one I’d be dry!', 2.8);
      else say(g, 'Drunken fan', n ? 'Budge up.' : 'Oh, that’s lovely.', 2.4);
    },
  });
  undo.push(off);
  hooks.inWater(id);
}

// ------------------------------------------------------------------ the lamb

export interface LambHooks {
  /** The leader of the player's side, and the other one. */
  ours: string;
  theirs: string;
  /** Those of the other side who are still on their feet. */
  standing(): string[];
}

const NAME: Record<string, string> = { 'npc-bassulus': 'Bassulus', 'npc-anicetus': 'Anicetus' };
const ENOUGH: Record<string, string> = { 'npc-bassulus': 'All right, small! Small ones! They’re lovely!', 'npc-anicetus': 'All right, big! Big ones! They’re lovely!' };

/** She comes round the fountain. False when there is nowhere for her to come from. */
export function lamb(g: Game, hooks: LambHooks): boolean {
  if (owner !== g || tableau?.get('bassa')) return false;
  const me = g.player?.position;
  const nav = g.population as unknown as { isVisible?(x: number, y: number, z: number): boolean; nav?: { findPath?(ax: number, az: number, bx: number, bz: number): Point[] | null } };
  const ours = body(g, hooks.ours);
  const goal = ours?.position ?? me;
  if (!me || !goal) return false;
  let from: Point | null = null;
  for (let i = 0; i < 12 && !from; i++) {
    const a = g.player.yaw + (i % 2 ? -1 : 1) * (0.9 + 0.2 * i);
    const p = walkable(g, { x: me.x - Math.sin(a) * 17, z: me.z - Math.cos(a) * 17 }, 4);
    if (nav.isVisible?.(p.x, groundAt(g, p).y + 1, p.z)) continue;
    from = p;
  }
  from ??= walkable(g, { x: me.x + 17, z: me.z }, 6);
  tableau ??= new Tableau(g);
  const y = groundAt(g, from).y;
  const she = tableau.add({ id: 'bassa', appearance: BASSA, x: from.x, y, z: from.z, heading: 0, loop: 'stand' });
  if (!she) return false;
  (she.avatar as { getSocket?(n: string): THREE.Object3D } | null)?.getSocket?.('handR')?.add(makeLadle());

  let way: Point[] = [];
  const go = (to: Point, v: number) => {
    way = nav.nav?.findPath?.(she.position.x, she.position.z, to.x, to.z)?.slice() ?? [];
    way.push(to);
    pace = v;
    tableau?.walk('bassa', way[0], v);
  };
  let pace = 2.3;
  const apart = (p: { x: number; z: number }) => Math.hypot(p.x - she.position.x, p.z - she.position.z);
  const toward = Math.atan2(from.x - goal.x, from.z - goal.z);
  const stop = { x: goal.x + Math.sin(toward) * 1.7, z: goal.z + Math.cos(toward) * 1.7 };
  go(stop, 2.3);

  const theirsTalks = () => swimmers.has(hooks.theirs) || combat(g)?.get?.(hooks.theirs)?.status !== 'ko';
  const him = new Walker(g, hooks.ours);
  const other = new Walker(g, hooks.theirs);
  const home = walkable(g, { x: from.x, z: from.z }, 4);
  const lines: [number, () => void][] = [
    [2.4, () => say(g, NAME[hooks.ours], 'He had the money.', 2.2)],
    [4.7, () => theirsTalks() && say(g, NAME[hooks.theirs], 'I gave it to him! I gave it to him at the tannery!', 2.8)],
    [7.8, () => say(g, 'Bassa', 'One jar of oil! Since the eighth hour! You could sole a shoe with that lamb.', 4)],
    [12.2, () => say(g, 'Bassa', 'Home. In front of me, where I can see you.', 2.8)],
    [14.4, () => {
      him.go(home, 1.3);
      if (!swimmers.has(hooks.theirs) && combat(g)?.get?.(hooks.theirs)?.status !== 'ko') other.go({ x: home.x + 1.2, z: home.z }, 1.25);
    }],
    [15.6, () => go(home, 1.2)],
    [17.4, () => say(g, NAME[hooks.ours], hooks.ours === 'npc-bassulus' ? 'Big.' : 'Small.', 1.6)],
    [19.2, () => theirsTalks() && say(g, NAME[hooks.theirs], hooks.ours === 'npc-bassulus' ? 'Small.' : 'Big.', 1.6)],
  ];
  let t = -1;
  let i = 0;
  let old = 0;
  undo.push(
    stageTicker(g).add({
      update(dt) {
        if (g.paused) return;
        old += dt;
        while (way.length > 1 && apart(way[0]) < 0.6) tableau?.walk('bassa', (way.shift(), way[0]), pace, 'stand');
        if (t < 0) {
          // Everybody hears her before they see her.
          if (apart(goal) > 10 && old < 9) return;
          t = 0;
          say(g, 'Bassa', 'Where’s my oil?', 2.4);
          for (const id of hooks.standing()) {
            const c = combat(g)?.get?.(id);
            if (!c) continue;
            combat(g)?.core?.yieldNpc?.(c, null);
            undo.push(stageTicker(g).add(later(2.2, () => combat(g)?.core?.releaseYielded?.(c))));
          }
          return;
        }
        t += dt;
        while (i < lines.length && t >= lines[i][0]) lines[i++][1]();
        if (i < lines.length || (g.player && Math.hypot(she.position.x - g.player.position.x, she.position.z - g.player.position.z) < 28 && t < 60)) return;
        him.stop();
        other.stop();
        tableau?.remove('bassa');
      },
    }),
  );
  return true;
}

function later(s: number, f: () => void) {
  let done = false;
  return {
    update(dt: number) {
      if (done || (s -= dt) > 0) return;
      done = true;
      f();
    },
  };
}

/** The night watch has the city from about sunset. */
const DUSK = 19.1;

/** The watch turns up, now that it is over: he comes to whoever is left standing, and asks. */
export function patrol(g: Game, live: () => boolean) {
  const me = g.player?.position;
  if (owner !== g || !me || !centre(g)) return;
  const h = g.time?.hour ?? 12;
  const night = h >= DUSK || h < 5;
  const who = night ? 'npc-primigenius' : 'npc-verecundus';
  // Not into the middle of what she has to say.
  let wait = tableau?.get('bassa') ? 21 : 4;
  let walker: Walker | null = null;
  let shout = false;
  let asked = false;
  let step = 0;
  const off = stageTicker(g).add({
    update(dt) {
      if (g.paused || g.dialogue?.active || (wait -= dt) > 0) return;
      if (!live()) return leave();
      const p = g.player.position;
      if (!walker) {
        const a = g.player.yaw + 2.6;
        const from = walkable(g, { x: p.x - Math.sin(a) * 19, z: p.z - Math.cos(a) * 19 }, 6);
        if (!stage(g, who, { x: from.x, y: 0, z: from.z }, Math.atan2(p.x - from.x, p.z - from.z), 'stand') || !body(g, who)) return void (wait = 1);
        unstage(g, who);
        walker = new Walker(g, who);
      }
      const n = body(g, who);
      if (!n) return void ((walker = null), (wait = 1));
      const d = Math.hypot(n.position.x - p.x, n.position.z - p.z);
      if (!shout && d < 14) {
        shout = true;
        say(g, night ? 'Primigenius' : 'Verecundus', 'Break it up! …Oh. You have.', 2.8);
      }
      if (d < 2.4 && !asked) {
        asked = true;
        if (g.dialogue?.start(who)) return;
      }
      if ((step -= dt) > 0) return;
      step = 0.6;
      if (d > 2) walker.go(p, d > 9 ? 3.2 : 1.7, 1.7);
    },
  });
  const leave = () => {
    off();
    walker?.stop();
    walker = null;
  };
  undo.push(leave);
}

/** They are left as they are (sitting in the water) until the player has gone. */
export function untilGone(g: Game) {
  const c = centre(g);
  if (owner !== g || !c) return;
  undo.push(
    stageTicker(g).add({
      update() {
        const p = g.player?.position;
        if (p && Math.hypot(p.x - c.x, p.z - c.z) > 60) leaveFountain();
      },
    }),
  );
}
