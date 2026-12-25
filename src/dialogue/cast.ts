/**
 * Who, or what, a line of dialogue is about in the world. `DialogueNode.speaker`, `look` and `to` are
 * 'npc', 'player', an actor's id, or a name; the names of a staged scene (the flute-player, the ox, the
 * stone) are put up as marks by whoever stages it and taken down with it.
 *
 *   const off = setTalkMark(game, 'ox', { at: () => point, size: 1.2 });
 *   castOf(game, view, 'Flute-player')   the actor behind a name, or null
 */
import type { Actor } from '../actors/Actor';
import type { Game } from '../core/Game';

type V3 = { x: number; y: number; z: number };

export interface TalkMark {
  /** The name belongs to this actor. */
  actor?: string;
  /** They don't turn to whoever they talk to (hands full): the head only. */
  fixed?: boolean;
  /** A thing: where its middle is, null while it isn't there. */
  at?: () => V3 | null;
  /** How much of the picture's height it needs (m). */
  size?: number;
  /** The heading it is best seen from (the camera stands on that side of it); default the player's side. */
  from?: number;
  /** Something large that physics knows nothing of (an ox): nobody is filmed through it. Its radius about `at` (m). */
  solid?: number;
}

const byGame = new WeakMap<object, Map<string, TalkMark>>();

/** Put up a mark; returns how to take it down again. */
export function setTalkMark(game: Game, name: string, mark: TalkMark): () => void {
  let m = byGame.get(game);
  if (!m) byGame.set(game, (m = new Map()));
  m.set(name, mark);
  return () => {
    if (m.get(name) === mark) m.delete(name);
  };
}

export function talkMark(game: Game, name: string): TalkMark | undefined {
  return byGame.get(game)?.get(name);
}

/** Whether one of the things marked `solid` stands on the line from the subject at `a` to `b`, or `b` is in it (`a` may be: the ox itself). */
export function talkSolid(game: Game, a: V3, b: V3): boolean {
  for (const m of byGame.get(game)?.values() ?? []) {
    const c = m.solid ? m.at?.() : null;
    if (!c || Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z) < m.solid!) continue;
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const t = Math.max(0, Math.min(1, ((c.x - a.x) * d.x + (c.y - a.y) * d.y + (c.z - a.z) * d.z) / (d.x * d.x + d.y * d.y + d.z * d.z || 1)));
    if (Math.hypot(a.x + d.x * t - c.x, a.y + d.y * t - c.y, a.z + d.z * t - c.z) < m.solid!) return true;
  }
  return false;
}

/** A name nobody put a mark up for belongs to the nearest person of that name, no further off than this (m). */
const NAME_REACH = 12;

/** The actor behind a speaker's name in this conversation, or null (a voice from the crowd, a thing). */
export function castOf(game: Game, view: { npcId: string }, name: string): Actor | null {
  if (name === 'narrator') return null;
  if (name === 'player') return (game.player as unknown as Actor | undefined) ?? null;
  const id = name === 'npc' ? view.npcId : name;
  // (a scene's own figure may stand for the person the conversation belongs to)
  const a = game.actors?.get(talkMark(game, id)?.actor ?? id);
  if (a) return a;
  const p = game.player?.position;
  if (!p) return null;
  return game.actors.near?.(p, NAME_REACH, (o) => (o as Actor & { name?: string }).name === name)[0] ?? null;
}
