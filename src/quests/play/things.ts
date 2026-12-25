/**
 * Things quests put in the street for as long as they need them: an object to look at with one
 * prompt on it (a peg with a cloak, a heap of lead, a bundle somebody dropped), and the remarks
 * people make at a player who carries something odd.
 */
import * as THREE from 'three';
import type { Game } from '../../core/Game';
import { groundAt, say } from '../../content/director';
import { stageTicker } from '../../content/sequence';
import type { Npc } from '../../npc/Npc';
import type { Point } from './walker';

export interface ThingSpec {
  id: string;
  /** The item it is, for quest markers on that item. */
  item?: string;
  at: Point;
  /** What is seen there (its origin on the ground). None: a prompt only. */
  object?: () => THREE.Object3D;
  heading?: number;
  verb: string;
  label: string;
  detail?: () => string | null;
  /** Red prompt: this is somebody's. */
  illegal?: () => boolean;
  enabled?: () => boolean;
  /** Height of the prompt above the ground (m). */
  height?: number;
  reach?: number;
  /** A small lamp standing on it (the thing's own metres), lit from dusk to dawn; one of the pool's lights, never a new one. */
  lamp?: { x: number; y: number; z: number };
  use: (game: Game) => void;
}

const placed = new Map<string, () => void>();
/** Where they are, by the item each one is: a marker `{ kind: 'item', id }` points there while it is out. */
const spots = new Map<string, { thing: string; at: THREE.Vector3 }>();

/** Put a thing down (again: it replaces the one with this id). It stays until `removeThing`. */
export function placeThing(game: Game, spec: ThingSpec) {
  removeThing(spec.id);
  const foot = groundAt(game, { x: spec.at.x, z: spec.at.z });
  const undo: (() => void)[] = [];
  const obj = game.scene ? spec.object?.() : undefined;
  if (obj) {
    obj.position.copy(foot).setY(foot.y - 0.05);
    obj.rotation.y = spec.heading ?? 0;
    game.scene.add(obj);
    undo.push(() => obj.removeFromParent());
  }
  if (spec.lamp) {
    const h = spec.heading ?? 0;
    const { x, y, z } = spec.lamp;
    const lamp = game.lights?.request?.({
      position: { x: foot.x + x * Math.cos(h) + z * Math.sin(h), y: foot.y + y, z: foot.z - x * Math.sin(h) + z * Math.cos(h) },
      intensity: 7, distance: 8, flicker: 0.2, night: true, glow: 0.16, priority: 1.4,
    });
    if (lamp) undo.push(() => lamp.remove());
  }
  const p = foot.clone().setY(foot.y + (spec.height ?? 0.8));
  if (game.interactions?.add) {
    undo.push(
      game.interactions.add({
        id: `thing:${spec.id}`,
        reach: spec.reach ?? 2.6,
        position: () => p,
        verb: () => spec.verb,
        label: () => spec.label,
        detail: spec.detail,
        illegal: spec.illegal,
        enabled: spec.enabled,
        interact: (g) => spec.use(g),
      }) as () => void,
    );
  }
  placed.set(spec.id, () => undo.forEach((f) => f()));
  if (spec.item) {
    spots.set(spec.item, { thing: spec.id, at: foot.clone() });
    game.quests?.registerResolver?.('item', (t) => (t.kind === 'item' ? (spots.get(t.id)?.at.clone() ?? null) : null));
  }
}

export function removeThing(id: string) {
  const f = placed.get(id);
  if (!f) return;
  placed.delete(id);
  for (const [item, s] of spots) if (s.thing === id) spots.delete(item);
  f();
}

/** Is this thing out? (tests) */
export const thingPlaced = (id: string) => placed.has(id);

// ------------------------------------------------------------------ remarks

export interface RemarkSpec {
  /** While this is true people have something to say. */
  when: () => boolean;
  lines: readonly string[];
  /** Seconds between two remarks. */
  every?: number;
}

/** Passers-by say things to the player while `when` holds; returns the undo. Never the same line twice running. */
export function remarks(game: Game, spec: RemarkSpec): () => void {
  let t = 4;
  let last = -1;
  return stageTicker(game).add({
    update(dt) {
      if (game.paused) return;
      t -= dt;
      if (t > 0) return;
      t = 1;
      const p = game.player?.position;
      if (!p || !spec.when() || game.dialogue?.active) return;
      const pop = game.population as { near?(p: THREE.Vector3Like, r: number, f?: (n: Npc) => boolean): Npc[] } | undefined;
      const who = pop?.near?.(p, 7, (n) => !!n.ambient && !n.scripted && !n.talking && !n.isFighting())[0];
      if (!who) return;
      let i = Math.floor((game.rng?.next() ?? Math.random()) * spec.lines.length);
      if (i === last) i = (i + 1) % spec.lines.length;
      last = i;
      t = spec.every ?? 11;
      say(game, who.name, spec.lines[i], 3.4);
    },
  });
}
