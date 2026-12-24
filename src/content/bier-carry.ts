/**
 * Carrying Festus (mq-04 'funeral'): the player has the back corner on the left, and it goes when they walk and
 * stops when they stop. Two stretches, in the frame of the Porta Capena (funus.ts):
 *
 *   in     from the trestles to the cart, in place of a fade ('wait' to 'arch')
 *   left   past the oxen, once Fuscus has moved over: the front goes left, and the back has to be taken after it;
 *          then the fade to the grave
 *
 * Three places where the paving is uneven: at a walk they go over it, in a hurry the bier lurches and somebody has
 * something to say. Nobody can drop him, and there is nothing to win.
 *
 * Without a gate, a street or a bier (tests, bare scenes) `carryBier` says no, and the quest fades as before.
 * Nothing is saved: a load puts the quest back at the start of the stretch.
 */
import * as THREE from 'three';
import type { Actor } from '../actors/Actor';
import type { Game } from '../core/Game';
import type { Npc } from '../npc/Npc';
import { handsFree, holdUp } from '../quests/play';
import { say, stage } from './director';
import { FUNUS_BIER, FUNUS_PLACES, FUNUS_PLAYER, gateHeading, gatePoint, type Funus } from './funus';
import { stageTicker } from './sequence';

export type Stretch = 'in' | 'left';

/** From the middle of the bier to its corners (m): along it, and across. */
const ALONG = 1.25;
const ACROSS = 0.45;
const UP = FUNUS_BIER.arch.height;
/** Metres a second at a walk, and when the player hurries; and above which a step is felt. */
const WALK = 0.95;
const HURRY = 1.7;
const STEADY = 1.25;
/** Uneven paving: where the back corner meets it (z in the gate's frame). */
const STEPS: Record<Stretch, number[]> = { in: [6.6, 2.9, -1.6], left: [-6.4, -10.2] };
const HURRIED: Record<Stretch, [string, string][]> = {
  in: [['Helpis', 'He’s not in a hurry.'], ['Mardonius', 'That was the nail.'], ['Fuscus', 'Level! I said level!']],
  left: [['Helpis', 'Let him have a look at them.'], ['Mardonius', 'That was the nail again.']],
};
/** The way of the middle of the bier, x and z; the last point of 'left' is where the fade begins. */
const WAY: Record<Stretch, [number, number][]> = {
  in: [[FUNUS_BIER.wait.x, FUNUS_BIER.wait.z], [-0.5, 4.5], [0.2, 0], [FUNUS_BIER.arch.x, FUNUS_BIER.arch.z]],
  left: [[FUNUS_BIER.arch.x, FUNUS_BIER.arch.z], [-0.55, -5.6], [-1.3, -7.2], [-1.35, -13.5]],
};
/** The oxen's side of the back corner: with its x over this it does not go past them. */
const OX = { x: -0.95, z: -5.05 };

let owner: Game | null = null;
let stop: (() => void) | null = null;
let holding: (() => void)[] = [];

export const carrying = (g: Game) => owner === g && !!stop;

export function dropBier() {
  stop?.();
  stop = null;
  for (const f of holding) f();
  holding = [];
  owner = null;
}

/** What is used of the population here (src/npc/NpcManager.ts). */
interface Street {
  near?(p: THREE.Vector3Like, r: number, filter: (n: Npc) => boolean): Npc[];
  direct?(n: Npc, x: number, z: number, speed: number, arrive?: number): boolean;
  undirect?(n: Npc): void;
  hush?(seconds: number): void;
  addNoGo?(f: (x: number, z: number) => boolean): () => void;
}

interface Bearer {
  id: string;
  actor: Actor;
  /** Corner of the bier: +1 is the right, the front. */
  side: 1 | -1;
  end: 1 | -1;
  x: number;
  z: number;
}

/** Take it up and carry it the next stretch; `there` when it has arrived. False when there is nothing to carry it through. */
export function carryBier(g: Game, f: Funus, stretch: Stretch, there: () => void): boolean {
  const p = g.player;
  const bier = f.carried?.();
  if (!bier || !p?.fly || !g.input?.moveAxes || !gatePoint(g, 0, 0)) return false;
  dropBier();
  owner = g;
  handsFree(g);
  const way = WAY[stretch];
  const find = (id: string) => g.actors?.get?.(id) ?? null;
  const fourth = find('tableau:aquarius') ? 'tableau:aquarius' : 'npc-gemellus';
  const spot = (id: string) => FUNUS_PLACES[stretch === 'in' ? 'wait' : 'arch'][id.replace('tableau:', '')];
  const bearers: Bearer[] = [];
  for (const [id, side, end] of [['npc-marius-fuscus', 1, 1], [fourth, -1, 1], ['npc-mardonius', 1, -1]] as const) {
    const actor = find(id);
    if (actor) bearers.push({ id, actor, side, end, x: spot(id).x, z: spot(id).z });
  }
  // He is there with his cart before they are.
  if (stretch === 'in') {
    const d = FUNUS_PLACES.arch['npc-dromo'];
    const at = gatePoint(g, d.x, d.z);
    if (at) stage(g, 'npc-dromo', at, gateHeading(g, d.face), 'stand');
  }
  const back = gateHeading(g, 0);
  // (the player in the gate's frame, from where they stand)
  const o = gatePoint(g, 0, 0)!;
  const lm = (v: THREE.Vector3) => {
    const dx = v.x - o.x;
    const dz = v.z - o.z;
    return { x: dx * Math.cos(back) - dz * Math.sin(back), z: dx * Math.sin(back) + dz * Math.cos(back) };
  };
  let me = lm(p.position);
  const canMove = p.canMove;
  p.canMove = false;

  let s = 0;
  let v = 0;
  let lift = stretch === 'in' ? 0 : 1;
  let t = 0;
  let still = 0;
  let asked = false;
  let left = 0;
  let sway = 0;
  let swayV = 0;
  let trod = 0;
  let caught = false;
  let shoved = 0;
  let clear = 0;
  const street = g.population as unknown as Street | undefined;
  const aside = new Set<Npc>();
  const lens = way.slice(1).map((q, i) => Math.hypot(q[0] - way[i][0], q[1] - way[i][1]));
  const total = lens.reduce((a, b) => a + b, 0);
  const along = (d: number) => {
    let i = 0;
    let r = Math.max(0, Math.min(total, d));
    while (i < lens.length - 1 && r > lens[i]) r -= lens[i++];
    const k = Math.min(1, r / lens[i]);
    return { x: way[i][0] + (way[i + 1][0] - way[i][0]) * k, z: way[i][1] + (way[i + 1][1] - way[i][1]) * k };
  };
  /** Somebody to a point of the gate's frame, on their feet, facing the way out (or the way they go). */
  const put = (a: Actor, x: number, z: number, face: number, dt: number) => {
    const at = gatePoint(g, x, z);
    if (!at) return;
    const c = a.position;
    a.fly({ x: (at.x - c.x) / dt, y: (at.y - c.y) / dt, z: (at.z - c.z) / dt }, dt);
    a.heading = face;
  };
  const step = (from: number, to: number, most: number) => from + Math.max(-most, Math.min(most, to - from));

  /** People step aside for a bier, and nobody on the street has anything to say to it. */
  const makeWay = (m: { x: number; z: number }) => {
    street?.hush?.(1.5);
    for (const [z, r] of [[m.z - 3, 2.4], [m.z, 2.2]]) {
      const c = gatePoint(g, m.x, z);
      if (!c || !street?.near || !street.direct) continue;
      for (const n of street.near(c, r, (n) => !!n.ambient && !aside.has(n))) {
        const q = lm(n.position);
        // (as far as the walls of the passage allow)
        const side = (q.x >= m.x ? 1 : -1) * (Math.abs(q.z) < 4.5 ? 1.9 : 3.1);
        const to = gatePoint(g, side, q.z);
        if (to && street.direct(n, to.x, to.z, 1.6, 0.5)) aside.add(n);
      }
    }
  };

  const fixed = (dt: number) => {
    if (g.paused) return;
    t += dt;
    // What the player wants, along the road out and across it.
    const ax = g.input.moveAxes();
    const yaw = p.yaw - back;
    const wx = ax.x * Math.cos(yaw) + ax.z * Math.sin(yaw);
    const wz = -ax.x * Math.sin(yaw) + ax.z * Math.cos(yaw);
    const push = Math.hypot(wx, wz);
    const on = lift >= 1 && push > 0.25 && (-wz > 0.3 || (stretch === 'left' && -wx > 0.3));
    let want = on ? (g.input.down('sprint') || p.sprinting ? HURRY : WALK) * Math.min(1, push) : 0;
    if (stretch === 'left') {
      // The front has gone over; the back goes over when it is taken over.
      if (-wx > 0.25 && on) left = Math.min(1, left + dt * 0.55);
      const z = along(s).z + ALONG;
      const x = FUNUS_PLAYER.arch.x * (1 - left) + (along(s).x - ACROSS) * left;
      if (x > OX.x && z < OX.z) {
        want = 0;
        if (on && !caught) {
          caught = true;
          say(g, 'Dromo', 'Left. More left, you’ve got him by the ear.', 3);
        }
        // Somebody who only ever pushes is brought over all the same.
        if (on && (shoved += dt) > 3) left = Math.min(1, left + dt * 0.3);
      }
    }
    v += (want - v) * (1 - Math.exp(-3 * dt));
    if (want === 0 && v < 0.05) v = 0;
    s = Math.min(total, s + v * dt);
    still = lift >= 1 && v === 0 && !caught ? still + dt : 0;
    if (still > 5 && !asked) {
      asked = true;
      say(g, 'Fuscus', 'What have we stopped for?', 2.4);
    }

    // Everybody to their corner, and then up.
    const m = along(s);
    const ahead = along(s + ALONG);
    const behind = along(s - ALONG);
    const front = { x: ahead.x, z: m.z - ALONG };
    const rear = { x: stretch === 'left' ? FUNUS_PLAYER.arch.x + ACROSS + (Math.min(behind.x, m.x) - FUNUS_PLAYER.arch.x - ACROSS) * left : behind.x, z: m.z + ALONG };
    if (s >= total && stretch === 'in') (front.x = m.x), (rear.x = m.x);
    const out = gateHeading(g, Math.PI);
    let ready = true;
    for (const b of bearers) {
      const c = b.end > 0 ? front : rear;
      const tx = c.x + b.side * ACROSS;
      const tz = c.z;
      const far = Math.hypot(tx - b.x, tz - b.z);
      const most = (lift >= 1 ? 3 : 1.3) * dt;
      const k = far > most ? most / far : 1;
      const walking = far > 0.15 && lift < 1;
      const face = walking ? gateHeading(g, Math.atan2(tx - b.x, tz - b.z)) : out;
      b.x += (tx - b.x) * k;
      b.z += (tz - b.z) * k;
      if (far > 0.08) ready = false;
      put(b.actor, b.x, b.z, face, dt);
    }
    const mine = { x: rear.x - ACROSS, z: rear.z };
    const far = Math.hypot(mine.x - me.x, mine.z - me.z);
    if (far > 0.08) ready = false;
    const k = Math.min(1, ((lift >= 1 ? 3 : 1.3) * dt) / (far || 1));
    me = { x: me.x + (mine.x - me.x) * k, z: me.z + (mine.z - me.z) * k };
    put(p, me.x, me.z, out, dt);
    if (lift < 1 && (ready || t > 4)) {
      if (lift === 0) say(g, 'Fuscus', 'And up! …Level!', 2.4);
      lift = Math.min(1, lift + dt / 1.1);
    }

    if ((clear -= dt) <= 0) {
      clear = 0.4;
      makeWay(m);
    }

    // The two who walk beside it.
    const flute = find('tableau:tibicen');
    if (flute && stretch === 'in') {
      const e = s / total;
      put(flute, step(1.9, 2, 1) , 7.6 + (-4.4 - 7.6) * e, out, dt);
    }
    const h = find('npc-helpis');
    if (h) {
      // Beside the back corner on the way in, on the flute-player's side. Past the oxen there is no room beside it:
      // she comes on behind, well behind (the camera is there).
      const from = spot('npc-helpis');
      if (stretch === 'in') {
        const e = Math.min(1, (s / total) * 3);
        put(h, from.x + (rear.x + 1.6 - from.x) * e, from.z + (rear.z + 0.3 - from.z) * e, out, dt);
      } else put(h, from.x + (m.x - from.x) * Math.min(1, s / 6), Math.min(from.z, m.z + 7), out, dt);
    }

    // Uneven paving under the player's feet.
    const steps = STEPS[stretch];
    if (trod < steps.length && me.z < steps[trod]) {
      const fast = v > STEADY;
      swayV += fast ? 2.6 : 0.8;
      if (fast) {
        const [who, line] = HURRIED[stretch][trod];
        say(g, who, line, 2.6);
        p.pitch = Math.max(-0.5, p.pitch - 0.05);
      } else if (trod === 0 && stretch === 'in') say(g, 'Fuscus', 'Step!', 1.6);
      // (the one thing he does not shout)
      else if (trod === 0) say(g, 'Fuscus', 'There’s a step.', 2);
      else if (trod === 1 && stretch === 'left') say(g, 'Dromo', 'Sorry, Festus.', 2.4);
      g.audio?.play?.('door.open', { rate: 0.7, volume: fast ? 0.5 : 0.25, position: p.position });
      trod++;
    }
    swayV += (-60 * sway - 6 * swayV) * dt;
    sway += swayV * dt;

    // And Festus.
    const a = gatePoint(g, front.x, front.z);
    const b = gatePoint(g, rear.x, rear.z);
    if (a && b) {
      const e = lift * lift * (3 - 2 * lift);
      const high = FUNUS_BIER.wait.height + (UP - FUNUS_BIER.wait.height) * e;
      bier.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + high - Math.abs(sway) * 0.25, (a.z + b.z) / 2);
      bier.rotation.set(-Math.atan2(a.y - b.y, 2 * ALONG) + sway * 0.35, out - Math.atan2(front.x - rear.x, 2 * ALONG), sway * 0.5 + Math.sin(s * 5) * 0.012 * Math.min(1, v), 'YXZ');
    }
    if (s >= total - 0.02) {
      dropBier();
      there();
    }
  };

  const undo: (() => void)[] = [];
  undo.push(stageTicker(g).add({ fixed }));
  undo.push(...handsOn(g, fourth, () => lift > 0.05));
  if (g.interactions) {
    g.interactions.only = () => false;
    undo.push(() => (g.interactions.only = null));
  }
  const lane = street?.addNoGo?.((x, z) => {
    const q = lm(new THREE.Vector3(x, 0, z));
    return Math.abs(q.x) < 2.6 && q.z < 11 && q.z > -15;
  });
  if (lane) undo.push(lane);
  // Whoever says "Left" is looked at; the road ahead is what the player sees.
  p.yaw = gateHeading(g, 0);
  p.pitch = -0.12;
  stop = () => {
    for (const f of undo) f();
    for (const n of aside) street?.undirect?.(n);
    p.canMove = canMove;
  };
  return true;
}

/** Stopped behind the cart: it stays on their shoulders while they argue (the player's too, unless they walk off). */
export function holdBier(g: Game) {
  dropBier();
  const at = gatePoint(g, FUNUS_PLAYER.arch.x, FUNUS_PLAYER.arch.z);
  const near = () => !!at && Math.hypot(g.player.position.x - at.x, g.player.position.z - at.z) < 1;
  holding = handsOn(g, g.actors?.get?.('tableau:aquarius') ? 'tableau:aquarius' : 'npc-gemellus', () => true, near);
}

/** The four hands on the poles, wherever the bearers are. */
function handsOn(g: Game, fourth: string, on: () => boolean, mine = on): (() => void)[] {
  const pole = UP + 0.02;
  const right = { R: { at: [-0.12, pole, 0.24], along: [0, 0, 1] } } as const;
  const left = { L: { at: [0.12, pole, 0.24], along: [0, 0, 1] } } as const;
  const avatar = (id: string) => () => (id === 'player' ? g.player?.avatar : g.actors?.get?.(id)?.avatar);
  // (the two on the left have it on the right shoulder)
  return [['player', right], [fourth, right], ['npc-marius-fuscus', left], ['npc-mardonius', left]].map(([id, arms]) => holdUp(g, avatar(id as string), () => ((id === 'player' ? mine() : on()) ? (arms as typeof right) : null)));
}
