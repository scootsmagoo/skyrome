/**
 * A street for quests to be played in without a renderer: named people who walk straight to where
 * they are sent (`direct`), stand where they are put (`stage`) and are looked up by id. Flat ground, no
 * walls unless `walls.blocked`. `run(s, each)` moves everybody and steps the game.
 */
import { Vector3 } from 'three';
import type { Game } from '../src/core/Game';
import type { FakeGame } from './rpg-fakes';

export interface Body {
  id: string;
  name: string;
  dead: boolean;
  ambient: boolean;
  scripted: boolean;
  talking: boolean;
  staged?: boolean;
  position: Vector3;
  heading: number;
  mover: { active: boolean; speed: number; goal: Vector3; arrive: number };
  brain: { arrived: boolean; loop: string | null; scriptStand(loop: string | null, face: number | null): void };
  interactable: { enabled(): boolean };
  humanoid: { play(clip: string): void };
  played: string[];
  prop: unknown;
  light: unknown;
  isFighting(): boolean;
}

export function street(fg: Pick<FakeGame, 'game' | 'step'>) {
  const game = fg.game as Game;
  const bodies = new Map<string, Body>();
  const held = new Set<string>();
  const walls = { blocked: false };
  const make = (id: string, x: number, z: number): Body => {
    const b: Body = {
      id, name: id, dead: false, ambient: false, scripted: false, talking: false, position: new Vector3(x, 0, z), heading: 0,
      mover: { active: false, speed: 0, goal: new Vector3(), arrive: 1 },
      brain: { arrived: false, loop: null, scriptStand: (loop, face) => {
        b.mover.active = false;
        b.brain.loop = loop;
        if (face !== null) b.heading = face;
      } },
      interactable: { enabled: () => true },
      played: [], humanoid: { play: (c) => void b.played.push(c) },
      prop: { dispose() {} }, light: null, isFighting: () => false,
    };
    bodies.set(id, b);
    return b;
  };
  const pop = {
    get: (id: string) => bodies.get(id),
    near: (p: Vector3, r: number, f?: (n: unknown) => boolean) => [...bodies.values()].filter((o) => Math.hypot(o.position.x - p.x, o.position.z - p.z) <= r && (!f || f(o))),
    direct: (n: Body, x: number, z: number, speed: number, arrive = 1) => {
      Object.assign(n.mover, { active: true, speed, arrive });
      n.mover.goal.set(x, 0, z);
      n.brain.arrived = false;
      return true;
    },
    undirect: (n: Body) => void (n.mover.active = false),
    stage: (id: string, x: number, z: number, heading = 0, loop: string | null = 'stand') => {
      if (held.has(id)) return false;
      const b = bodies.get(id) ?? make(id, x, z);
      b.position.set(x, 0, z);
      b.heading = heading;
      b.mover.active = false;
      b.brain.loop = loop;
      return true;
    },
    unstage: () => {},
    holdNamed: (id: string) => {
      held.add(id);
      bodies.delete(id);
      return () => void held.delete(id);
    },
    hush: () => {},
    deadNamed: new Set<string>(),
    witnesses: () => [],
  };
  Object.assign(game, { population: pop, lights: { request: () => ({ remove() {} }) }, physics: { raycast: () => (walls.blocked ? {} : null), groundHeight: () => 0 } });
  const player = game.player as unknown as { position: Vector3; velocity: Vector3; heading: number; id: string; sneaking: boolean };
  player.velocity ??= new Vector3();
  player.id = 'player';
  const said: string[] = [];
  game.events.on('ui:subtitle', (e) => void said.push(e.text));
  const run = (s: number, each?: (t: number) => void | boolean) => {
    for (let t = 0; t < s; t += 0.05) {
      if (each?.(t) === false) return;
      for (const b of bodies.values()) {
        const m = b.mover;
        if (!m.active) continue;
        const dx = m.goal.x - b.position.x;
        const dz = m.goal.z - b.position.z;
        const d = Math.hypot(dx, dz);
        if (d <= m.arrive) {
          m.active = false;
          b.brain.arrived = true;
        } else {
          b.heading = Math.atan2(dx, dz);
          b.position.x += (dx / d) * Math.min(d, m.speed * 0.05);
          b.position.z += (dz / d) * Math.min(d, m.speed * 0.05);
        }
      }
      fg.step(1, 0.05);
      for (const b of bodies.values()) b.brain.arrived = false;
    }
  };
  /** The player follows `id` at `d` metres, standing whenever they stand. */
  const behind = (id: string, d: number) => () => {
    const b = bodies.get(id);
    if (!b) return;
    const moving = b.mover.active;
    const dx = b.position.x - player.position.x;
    const dz = b.position.z - player.position.z;
    const far = Math.hypot(dx, dz);
    const go = moving && far > d;
    if (go) player.position.set(player.position.x + (dx / far) * Math.min(far - d, 0.2), 0, player.position.z + (dz / far) * Math.min(far - d, 0.2));
    player.velocity.set(go ? (dx / far) * 2 : 0, 0, go ? (dz / far) * 2 : 0);
  };
  return { game, bodies, make, held, walls, player, said, run, behind };
}

/** Figures of a Tableau without bodies: they walk (and are thrown) as told. */
export const stubFigures = {
  create: (def: { id: string; heading: number }, at: { x: number; y: number; z: number }) => {
    const move = (v: { x: number; y?: number; z: number }, dt: number) => void a.position.set(a.position.x + v.x * dt, a.position.y + (v.y ?? 0) * dt, a.position.z + v.z * dt);
    const a = { id: def.id, position: new Vector3(at.x, at.y, at.z), velocity: new Vector3(), heading: def.heading, avatar: null, disposed: false, locomote: move, fly: move };
    return a as never;
  },
  destroy: () => {},
};
