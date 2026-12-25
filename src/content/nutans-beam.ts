/**
 * The Leaning Insula, once everybody has been told (misc-insula-nutans; docs/design/quests-2026-12.md §8): they have
 * all gone in for their things, and the beam over the stair door slips. The player gets under the low end
 * and stands there while four households come out past them, one lot at a time, with what they could not
 * leave. Then the player lets go, and the back of the house comes down.
 *
 * What the player does is stand still, with a house on their shoulders, and look at who comes by. Stepping away
 * lets the beam down again and sends whoever is on the stair back up it. Once, for a man with a door on
 * his back, it has to go up a bit.
 *
 * Without a street (tests, bare scenes) there is none of this, and the quest goes by the hour as before.
 * Nothing is saved but how many lots are out (the quest's `out`); the quest puts it back on 'save:loaded'.
 */
import * as THREE from 'three';
import type { Actor } from '../actors/Actor';
import type { Appearance } from '../actors/appearance';
import type { Game } from '../core/Game';
import { body, handsFree, holdUp, placeThing, puff, removeThing, walkable, type Point } from '../quests/play';
import { makeBeam, makeDoor, makeDough, makeRubble, makeShoes } from '../quests/play/props';
import { Walker } from '../quests/play/walker';
import { groundAt, keepTalk, say, stage, unstage } from './director';
import { stageTicker } from './sequence';
import { Tableau } from './tableau';

const DOOR = 'insula-nutans-scalae';
const PRIMA = 'npc-prima';
const FELIX = 'npc-sutor-nutans';
const FABIA = 'npc-senes-nutans';
const ABDES = 'npc-syri-nutans';
const CALLISTUS = 'npc-callistus';

/** In the frame of the door: `u` along the wall (the player's end is +u), `out` from the wall into the street (m). */
const SPOT = { u: 0.95, out: 0.78 };
const PIVOT = { u: -1.2, out: 0.5, y: 2.62 };
const LENGTH = 2.75;
/** Height of the low end's middle: on the ground, on the player's hands, and what one push adds. */
const LOW = 0.35;
const HELD = 1.86;
const PUSH = 0.1;
/** So far from where they took it the player has let go (m), and so far from the wall they are out from under it. */
const LET_GO = 0.55;
const CLEAR = 4.2;

export interface BeamHooks {
  /** It has come down across the stair door. */
  slipped(): void;
  /** The beam is on the player's shoulders for the first time. */
  taken(): void;
  /** So many lots of people are out in the street. */
  out(n: number): void;
  /** Everybody is out, and the player may go. */
  free(): void;
  /** The house has come down. */
  fallen(): void;
}

const child = (sex: 'male' | 'female', height: number, skin: string, hair: string, cloth: string): Appearance => ({
  sex, age: 'child', build: 'slight', height, skin,
  hair: { style: sex === 'female' ? 'long-tied' : 'cropped', color: hair }, beard: 'none',
  garments: [{ kind: 'tunica', color: cloth }],
  footwear: 'barefoot',
});

const LOOKS: Record<string, Appearance> = {
  'prima-boy': child('male', 1.05, '#c99a72', '#2a1d14', '#8a7a5c'),
  'prima-girl': child('female', 1.18, '#c99a72', '#2a1d14', '#7c5a48'),
  'abdes-boy': child('male', 1.0, '#b07d58', '#1b1612', '#b08a4a'),
  'abdes-wife': {
    sex: 'female', age: 'adult', build: 'average', height: 1.57, skin: '#b07d58',
    hair: { style: 'veiled', color: '#1b1612' },
    garments: [{ kind: 'tunica-long', color: '#6b3a6e' }, { kind: 'palla', color: '#c8a45a' }],
    footwear: 'soleae',
  },
  gnaeus: {
    sex: 'male', age: 'old', build: 'slight', height: 1.6, skin: '#ddb48f',
    hair: { style: 'receding', color: '#d8d4cc' }, beard: 'stubble',
    garments: [{ kind: 'tunica', color: '#b8ab90' }],
    footwear: 'soleae',
  },
};

interface Person {
  id: string;
  /** Seconds after the lot starts. */
  at: number;
  /** Where they stand and look at it afterwards. */
  to: { u: number; out: number };
  speed?: number;
  load?: { object: () => THREE.Object3D; socket: 'handL' | 'handR' | 'back'; at: [number, number, number]; turn?: [number, number, number] };
  /** Goes back in after he has come out, and out again (s after the lot starts). */
  back?: [number, number];
  /** Stops in the doorway until the beam has been pushed up so many times. */
  lifts?: number;
}

interface Lot {
  people: Person[];
  say: [number, string, string][];
  /** (the player has their hands full) */
  gift?: number;
}

const LOTS: Lot[] = [
  {
    people: [
      { id: 'prima-boy', at: 3.4, to: { u: -2.1, out: 7.4 }, speed: 1.0 },
      { id: 'prima-girl', at: 4.7, to: { u: -2.9, out: 7.7 }, speed: 1.0 },
      { id: PRIMA, at: 6, to: { u: -2.5, out: 8.3 }, speed: 1.15 },
    ],
    say: [
      [0, 'Iulia Prima', 'What are we?'],
      [1.5, 'Prima’s boy', 'Cats.'],
      [2.8, 'Iulia Prima', 'Then be cats. On the left.'],
      [6.6, 'Prima’s girl', 'Is that the new beam?'],
    ],
  },
  {
    people: [{ id: FELIX, at: 0.4, to: { u: -4.2, out: 8 }, speed: 1.1, load: { object: () => makeShoes(11), socket: 'handL', at: [-0.2, -0.08, 0.16] } }],
    say: [[2, 'Felix the cobbler', 'Mm. Don’t get up.']],
  },
  {
    people: [
      { id: 'abdes-wife', at: 0.2, to: { u: 0.6, out: 8.2 }, speed: 0.95, load: { object: makeDough, socket: 'handL', at: [-0.22, -0.02, 0.2] } },
      { id: 'abdes-boy', at: 1.8, to: { u: 1.3, out: 7.6 }, speed: 1.5, back: [4.6, 8.6] },
      { id: ABDES, at: 3, to: { u: 1.5, out: 8.4 }, speed: 1.05 },
    ],
    say: [
      [1.6, 'Abdes', 'My wife is asking if you have eaten.'],
      [6.2, 'Abdes', 'He has gone back. It is the snail.'],
      [9.6, 'Abdes’s youngest', 'I’ve got him!'],
      [11.2, 'Abdes', 'Now we are out.'],
    ],
    gift: 2.6,
  },
  {
    people: [
      { id: FABIA, at: 0.2, to: { u: -0.9, out: 7.8 }, speed: 0.9 },
      { id: 'gnaeus', at: 4.4, to: { u: -0.3, out: 8.4 }, speed: 0.75, load: { object: makeDoor, socket: 'back', at: [0, 0.12, -0.16], turn: [0.12, 0, 0] }, lifts: 2 },
    ],
    say: [[1, 'Fabia', 'Gnaeus! Come on! …He says he’s bringing the door.']],
  },
];
export const LOT_COUNT = LOTS.length;

type Phase = 'slips' | 'down' | 'held' | 'free' | 'going' | 'over';

let owner: Game | null = null;
let phase: Phase | null = null;
let hooks: BeamHooks | null = null;
let undo: (() => void)[] = [];
let tableau: Tableau | null = null;
let beam: THREE.Mesh | null = null;
let frame: { x: number; y: number; z: number; h: number } | null = null;
let end = HELD;
let shake = 0;
let lot = 0;
let t = 0;
let clock = 0;
let creak = 6;
let creaks = 0;
let pushed = 0;
let asked = 0;
let took: Point | null = null;
/** Who of this lot is where: 0 upstairs, 1 on the way out, 2 out of the door, 3 across the street. */
const where = new Map<string, number>();
const went = new Set<string>();
/** Tenants who have gone in for their things (out of the world until they come out). */
const inside = new Map<string, () => void>();
const walkers = new Map<string, Walker>();

type Pop = { direct?: unknown; stage?: unknown; holdNamed?(id: string): () => void; addNoGo?(f: (x: number, z: number) => boolean): () => void };
const pop = (g: Game) => g.population as unknown as Pop | undefined;

/** Is there a street here to play it in? */
export const beamStage = (g: Game) => !!pop(g)?.direct && !!pop(g)?.stage && !!pop(g)?.holdNamed && !!g.locations?.get(DOOR);
export const beamPhase = (g: Game): Phase | null => (owner === g ? phase : null);
/** On whose shoulders the house is: it does not come down of itself meanwhile. */
export const beamBusy = (g: Game) => owner === g && (phase === 'held' || phase === 'free' || phase === 'going' || phase === 'over');

function doorway(g: Game) {
  const id = DOOR;
  for (const l of g.landmarks?.values() ?? []) {
    const s = l.spots.find((x) => x.id === id);
    if (s) return { x: s.position.x, y: s.position.y, z: s.position.z, h: s.heading ?? 0 };
  }
  const p = g.locations?.get(id)?.position;
  return p ? { x: p.x, y: groundAt(g, { x: p.x, z: p.z }).y - 0.05, z: p.z, h: 0 } : null;
}

/** The spot at the stair door is this far in front of the wall (m). */
const SPOT_OUT = 0.6;

function at(u: number, out: number, y = 0): THREE.Vector3 {
  const f = frame!;
  const o = out - SPOT_OUT;
  return new THREE.Vector3(f.x + Math.cos(f.h) * u + Math.sin(f.h) * o, f.y + y, f.z - Math.sin(f.h) * u + Math.cos(f.h) * o);
}
const local = (p: Point) => {
  const f = frame!;
  const dx = p.x - f.x;
  const dz = p.z - f.z;
  return { u: dx * Math.cos(f.h) - dz * Math.sin(f.h), out: dx * Math.sin(f.h) + dz * Math.cos(f.h) + SPOT_OUT };
};

const seen = (g: Game, p: THREE.Vector3) => !!(g.population as unknown as { isVisible?(x: number, y: number, z: number): boolean }).isVisible?.(p.x, p.y + 1, p.z) && Math.hypot(p.x - g.player.position.x, p.z - g.player.position.z) < 30;

/** A tenant who has been told goes in at the stair door for their things. */
export function goIn(g: Game, id: string, now = false) {
  if (!beamStage(g)) return;
  if (owner !== g) leaveBeam();
  owner = g;
  if (inside.has(id)) return;
  const f = doorway(g);
  if (!f) return;
  const w = new Walker(g, id);
  // (Prima may be up at the shrine: time enough to walk home)
  let left = now || !w.npc ? 0 : 6 + Math.hypot(w.npc.position.x - f.x, w.npc.position.z - f.z) / 1.4;
  const vanish = () => {
    w.stop();
    inside.set(id, pop(g)!.holdNamed!(id));
  };
  if (!left || !w.go({ x: f.x, z: f.z }, 1.5, 0.7)) {
    if (now || !w.npc) return vanish();
  }
  inside.set(id, () => {});
  const off = stageTicker(g).add({
    update(dt) {
      if (g.paused) return;
      const n = w.npc;
      if (!inside.has(id)) return off();
      if (n && !w.there && ((left -= dt) > 0 || (left > -40 && seen(g, n.position)))) return;
      off();
      vanish();
    },
  });
}

export const isInside = (id: string) => inside.has(id);
/** The tenants of the lots from `n` on, by name. */
export const stillIn = (n: number) => LOTS.slice(n).flatMap((l) => l.people.map((p) => p.id)).filter((id) => !LOOKS[id]);
/** Everybody who is still to come out is through the door. */
const allIn = (g: Game) => stillIn(lot).every((id) => inside.has(id) && !body(g, id));

export function leaveBeam() {
  for (const f of undo) f();
  undo = [];
  tableau?.dispose();
  tableau = null;
  beam?.removeFromParent();
  beam = null;
  for (const f of inside.values()) f();
  inside.clear();
  if (owner) for (const id of [PRIMA, FELIX, FABIA, ABDES, CALLISTUS]) if (walkers.has(id)) unstage(owner, id);
  for (const w of walkers.values()) w.stop();
  walkers.clear();
  where.clear();
  went.clear();
  phase = null;
  took = null;
  hooks = null;
}

/** The scene, from the lot that is next. False without a street. */
export function attendBeam(g: Game, from: number, h: BeamHooks): boolean {
  if (!beamStage(g)) return false;
  if (owner !== g) leaveBeam();
  if (phase) return true;
  frame = doorway(g);
  if (!frame) return false;
  owner = g;
  hooks = h;
  phase = 'slips';
  lot = Math.min(from, LOTS.length);
  clock = t = asked = pushed = creaks = 0;
  creak = 6;
  end = HELD + 0.35;
  tableau = new Tableau(g);
  undo.push(stageTicker(g).add({ update: (dt) => !g.paused && step(g, dt) }));
  const c = at(0, 2);
  const off = pop(g)?.addNoGo?.((x, z) => Math.hypot(x - c.x, z - c.z) < 5);
  if (off) undo.push(off);
  if (g.scene) {
    beam = makeBeam(LENGTH);
    g.scene.add(beam);
    lay();
  }
  const grip = new THREE.Vector3();
  if (g.interactions?.add) {
    undo.push(
      g.interactions.add({
        id: 'nutans-beam',
        reach: 2.6,
        position: () => grip.copy(phase === 'down' ? at(SPOT.u, 0.6, 0.75) : at(SPOT.u - 0.25, 0.45, 1.6)),
        verb: () => (phase === 'held' ? 'Push up' : 'Get under'),
        label: () => 'The beam',
        enabled: () => phase === 'down' || (phase === 'held' && wantsLift()),
        interact: (game) => (phase === 'held' ? pushUp(game) : take(game)),
      }) as () => void,
    );
  }
  if (g.interactions) {
    g.interactions.only = (i) => (phase !== 'held' && phase !== 'free') || i.id === 'nutans-beam';
    undo.push(() => (g.interactions.only = null));
  }
  undo.push(
    holdUp(g, () => g.player?.avatar, () => {
      if (phase !== 'held' && phase !== 'free') return null;
      const p = g.player;
      const y = beamAt(SPOT.u) - 0.06 - (p.position.y - frame!.y);
      const slope = (PIVOT.y - end) / LENGTH;
      const along = [1, slope, 0] as const;
      const back = [-1, -slope, 0] as const;
      return { L: { at: [0.27, y + 0.27 * slope, 0.25], along }, R: { at: [-0.27, y - 0.27 * slope, 0.25], along: back } };
    }),
  );
  const seat = walkable(g, at(4.6, 8.6), 3);
  stage(g, CALLISTUS, { x: seat.x, z: seat.z }, frame.h + Math.PI, 'stand');
  walkers.set(CALLISTUS, new Walker(g, CALLISTUS));
  return true;
}

/** Height of the beam's middle over the pavement at `u`. */
const beamAt = (u: number) => PIVOT.y + ((end - PIVOT.y) * (u - PIVOT.u)) / (LENGTH - 0.25);

function lay() {
  if (!beam || !frame) return;
  const a = at(PIVOT.u, PIVOT.out, PIVOT.y);
  const drop = Math.asin(Math.max(-1, Math.min(1, (PIVOT.y - end) / LENGTH)));
  beam.position.copy(a);
  // Its own +x runs along the wall, toward the player's end.
  beam.rotation.set(0, frame.h, -drop + shake * 0.02 * Math.sin(clock * 60), 'YXZ');
}

const sound = (g: Game, id: string, rate: number, volume: number) => g.audio?.play?.(id, { rate, volume, position: at(0, 0.6, 2) });

function groan(g: Game, hard: boolean) {
  shake = 1;
  sound(g, 'door.open', 0.42, hard ? 0.9 : 0.6);
  puff(g, { at: at(PIVOT.u + 0.4 + Math.random() * 1.6, 0.45, 2.75), push: { x: 0, y: -0.7, z: 0 }, n: hard ? 12 : 6, size: hard ? 1 : 0.6, spread: 0.35, life: 2.4 });
}

function drop(g: Game) {
  sound(g, 'body.fall', 0.6, 0.9);
  sound(g, 'block.shield', 0.5, 0.9);
  puff(g, { at: at(0.6, 0.6, 0.4), push: { x: Math.sin(frame!.h) * 0.8, y: 0.4, z: Math.cos(frame!.h) * 0.8 }, n: 12, size: 1.1, spread: 0.6 });
}

function take(g: Game) {
  const p = g.player;
  if (phase !== 'down' || !p) return;
  handsFree(g);
  const s = at(SPOT.u, SPOT.out);
  // The step or two to the place under it.
  let left = 0.4;
  const off = stageTicker(g).add({
    fixed(dt) {
      const dx = s.x - p.position.x;
      const dz = s.z - p.position.z;
      const d = Math.hypot(dx, dz);
      if ((left -= dt) <= 0 || d < 0.05) return off();
      const v = Math.min(d / Math.max(left, dt), 6);
      p.fly?.({ x: (dx / d) * v, y: 0, z: (dz / d) * v }, dt);
    },
  });
  if (typeof p.fly !== 'function') p.position.set(s.x, p.position.y, s.z);
  took = { x: s.x, z: s.z };
  phase = 'held';
  clock = 0;
  t = -0.9;
  face(g);
  groan(g, false);
  hooks?.taken();
}

/** The player looks at the door they are standing in. */
function face(g: Game) {
  const p = g.player;
  const h = frame!.h + Math.PI;
  p.heading = h;
  if (p.root) p.root.rotation.y = h;
  // Along the wall, past the player: whoever comes out of the door is seen, and the street they go to.
  p.yaw = h + Math.PI + 0.75;
  p.pitch = -0.06;
}

const wantsLift = () => {
  const need = LOTS[lot]?.people.find((p) => p.lifts && where.get(p.id) === 1);
  return !!need && asked > 0 && pushed < need.lifts!;
};

function pushUp(g: Game) {
  pushed++;
  groan(g, false);
}

function letGo(g: Game) {
  took = null;
  drop(g);
  if (phase === 'free') {
    phase = 'going';
    clock = 0;
    return;
  }
  phase = 'down';
  t = 0;
  asked = pushed = 0;
  for (const p of LOTS[lot]?.people ?? []) {
    // Out of the door already: on they go. Under it: back in.
    if (where.get(p.id) !== 1) continue;
    putAway(g, p.id);
    where.set(p.id, 0);
  }
  say(g, 'Voice on the stair', 'Back up! Everybody back up!', 2.6);
}

function putAway(g: Game, id: string) {
  if (LOOKS[id]) return tableau?.remove(id);
  walkers.get(id)?.stop();
  inside.set(id, pop(g)!.holdNamed!(id));
}

const figure = (g: Game, id: string): Actor | null => (LOOKS[id] ? (tableau?.get(id) ?? null) : (body(g, id) as unknown as Actor | null));

/** Somebody at the top of the last step, in the doorway. */
function appear(g: Game, p: Person) {
  const d = at(-0.3, 0.35);
  const out = frame!.h;
  if (LOOKS[p.id]) tableau!.add({ id: p.id, appearance: LOOKS[p.id], x: d.x, y: groundAt(g, { x: d.x, y: d.y, z: d.z }).y, z: d.z, heading: out, loop: 'stand' });
  else {
    inside.get(p.id)?.();
    inside.delete(p.id);
    stage(g, p.id, { x: d.x, z: d.z }, out, 'stand');
    unstage(g, p.id);
    walkers.set(p.id, walkers.get(p.id) ?? new Walker(g, p.id));
  }
  if (p.load && !went.has(p.id)) {
    const hand = (figure(g, p.id)?.avatar as { getSocket?(n: string): THREE.Object3D } | null | undefined)?.getSocket?.(p.load.socket);
    if (hand) {
      const o = p.load.object();
      o.position.set(...p.load.at);
      if (p.load.turn) o.rotation.set(...p.load.turn);
      hand.add(o);
      undo.push(() => o.removeFromParent());
    }
  }
}

function send(g: Game, p: Person, to: { u: number; out: number }, speed: number) {
  const q = at(to.u, to.out);
  if (LOOKS[p.id]) tableau!.walk(p.id, q, speed, 'stand');
  else walkers.get(p.id)?.go(q, speed, 0.6);
}

function step(g: Game, dt: number) {
  clock += dt;
  shake = Math.max(0, shake - dt * 1.8);
  const p = g.player;
  if (!p) return;
  const me = local(p.position);
  const want = phase === 'slips' ? HELD + 0.35 : phase === 'down' || phase === 'going' || phase === 'over' ? LOW : HELD + PUSH * pushed;
  end += (want - end) * (1 - Math.exp(-(phase === 'down' || phase === 'going' ? 14 : 7) * dt));
  lay();

  if (phase === 'slips') {
    // Not before they are all through the door, and the player is there to see it.
    if (!allIn(g) || g.dialogue?.active || Math.hypot(me.u, me.out) > 16) clock = Math.min(clock, 0.5);
    else if (clock > 2.5) {
      phase = 'down';
      clock = 0;
      drop(g);
      say(g, 'Voice on the stair', 'That was the beam! Nobody move!', 3);
      hooks?.slipped();
    }
    return;
  }
  if (phase === 'going') return leaving(g, me.out);
  if (phase !== 'held' && phase !== 'free') return;
  // The street has nothing to say meanwhile.
  (g.population as unknown as { hush?(s: number): void }).hush?.(1.5);

  if (took && Math.hypot(p.position.x - took.x, p.position.z - took.z) > LET_GO && clock > 0.6) return letGo(g);
  if ((creak -= dt) <= 0) {
    creak = 8 + (creaks % 3) * 2;
    groan(g, creaks % 2 === 1);
    if (creaks === 0) say(g, 'Callistus', 'It’s only settling! Let it settle!', 2.8);
    creaks++;
  }
  if (phase === 'free') return;

  const L = LOTS[lot];
  if (!L) return allOut(g);
  const was = t;
  t += dt;
  for (const [when, who, text] of L.say) if (was < when && t >= when && !went.has(`${lot}:${when}`)) {
    went.add(`${lot}:${when}`);
    say(g, who, text, Math.max(2, text.length * 0.07));
  }
  if (L.gift !== undefined && was < L.gift && t >= L.gift && !went.has('gift')) {
    went.add('gift');
    p.inventory?.add?.('panis', 1);
    g.events.emit('rpg:notify', { text: 'You have no hands free. She puts a loaf under your arm.', kind: 'info' });
  }
  let across = 0;
  for (const who of L.people) {
    const w = where.get(who.id) ?? 0;
    const f = figure(g, who.id);
    const pos = f ? local(f.position) : null;
    if (w === 0) {
      if (t < who.at) continue;
      appear(g, who);
      where.set(who.id, 1);
      if (who.lifts) asked = 0;
      send(g, who, { u: -0.45, out: who.lifts ? 0.45 : 2.2 }, who.speed ?? 1.1);
    } else if (w === 1) {
      if (who.lifts && pushed < who.lifts) {
        if (asked === 0 && t > who.at + 1.2) (asked = 1), say(g, 'Gnaeus', 'Up a bit.', 2);
        else if (asked === 1 && pushed === 1) (asked = 2), say(g, 'Gnaeus', 'Bit more.', 2);
      } else {
        if (who.lifts && asked < 3) (asked = 3), say(g, 'Gnaeus', 'It’s mine. I hung it.', 2.6), send(g, who, { u: -0.45, out: 2.2 }, who.speed ?? 0.8);
        if ((pos && pos.out > 1.7) || t > who.at + 9) {
          where.set(who.id, 2);
          send(g, who, who.back ? { u: -0.6, out: 3.4 } : who.to, who.speed ?? 1.1);
        }
      }
    } else if (w === 2) {
      if (who.back && !went.has(who.id)) {
        // In again for something, and out again with it.
        if (t >= who.back[0] && !went.has(`${who.id}:in`)) went.add(`${who.id}:in`), send(g, who, { u: -0.45, out: 0.4 }, 2.2), groan(g, true);
        if (t >= who.back[1]) went.add(who.id), send(g, who, who.to, 1.9);
        continue;
      }
      if (who.back && t < who.back[1] + 1.4) continue;
      went.add(who.id);
      if (!pos || pos.out > 3) {
        where.set(who.id, 3);
        across++;
      }
    } else across++;
  }
  const spoken = Math.max(...L.say.map(([w]) => w)) + 1;
  if (across === L.people.length && t > spoken) {
    lot++;
    t = -1.2;
    asked = 0;
    pushed = 0;
    hooks?.out(lot);
    if (lot >= LOTS.length) allOut(g);
  }
}

/** The people who are across turn round and look at their house. */
function lookBack(g: Game) {
  const h = frame!.h + Math.PI;
  for (const L of LOTS) for (const p of L.people) if (LOOKS[p.id]) tableau?.face(p.id, h);
  else walkers.get(p.id)?.stand('stand', h);
}

function allOut(g: Game) {
  phase = 'free';
  clock = 0;
  groan(g, true);
  say(g, 'Iulia Prima', 'That’s everybody! Let go! Come here, come away from it!', 3.4);
  hooks?.free();
}

function leaving(g: Game, out: number) {
  if (out < CLEAR) {
    if (clock > 3.5) {
      clock = 0;
      groan(g, true);
      say(g, 'Iulia Prima', 'Over here! Come over here!', 2.4);
    }
    return;
  }
  phase = 'over';
  const w = Math.sin(frame!.h);
  const v = Math.cos(frame!.h);
  sound(g, 'body.fall', 0.35, 1);
  sound(g, 'block.shield', 0.3, 1);
  sound(g, 'arrow.impact.stone', 0.4, 1);
  for (const [u, y, n, size] of [[0, 1, 22, 2.8], [-1.4, 2.6, 12, 2.2], [1.6, 2.8, 12, 2.2], [0, 5.5, 12, 2.6]] as const) puff(g, { at: at(u, 0.7, y), push: { x: w * 3, y: 0.5, z: v * 3 }, n, size, spread: 0.9, life: 5 });
  beam?.removeFromParent();
  beam = null;
  const f = frame!;
  placeThing(g, { id: 'nutans-rubble', at: at(0, 1), heading: f.h, object: makeRubble, height: 0.8, reach: 2.6, verb: 'Look at', label: 'The stair', use: (x) => say(x, '', 'That was the third step.', 2.6) });
  lookBack(g);
  let k = 0;
  let said = false;
  let told = false;
  const off = stageTicker(g).add({
    update(dt) {
      if (g.paused) return;
      k += dt;
      if (!said && k > 4.2) (said = true), say(g, 'Callistus', 'There. It’s settled.', 3);
      if (!told && k > 7.5) {
        told = true;
        for (const id of [PRIMA, FELIX, FABIA, ABDES]) keepTalk(g, id);
        hooks?.fallen();
        hooks = null;
      }
      // They stand and look at it until the player has gone.
      if (!told) return;
      const p = g.player.position;
      if (Math.hypot(p.x - f.x, p.z - f.z) < 70) return;
      removeThing('nutans-rubble');
      leaveBeam();
    },
  });
  undo.push(off);
}
