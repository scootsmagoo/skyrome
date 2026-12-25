/**
 * A save at the door of a fight. Quest stages save at most every two minutes, and a stage that sends the player
 * across the city saves at the far end of it: to die in Avitus's counting-room was to walk back from the Sacred Way.
 */
import type { QuestContext } from '../types';

/** Ask for an autosave the first time the player comes within `within` m of a place, out of doors. Polled. */
export function saveBefore(q: QuestContext, placeId: string, within = 16): void {
  const key = `saved:${placeId}`;
  if (q.vars[key]) return;
  const g = q.game;
  const at = g.locations?.get(placeId)?.position;
  const p = g.player?.position;
  if (!at || !p || g.interiors?.current?.() || Math.hypot(p.x - at.x, p.z - at.z) > within) return;
  // (set first, so the save has it)
  q.vars[key] = true;
  g.events.emit('save:request', { reason: 'fight' });
}
