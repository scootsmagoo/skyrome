/**
 * Room for the fight camera. Streets are narrow: with a wall close behind the player the camera is squeezed
 * into the back of his head, or through it, in the middle of a fight. When the angle the framing wants has no room
 * behind it, this finds one near it that has, on either side of the line to the foe; the foe stays in view and
 * inside the aim assist's cone.
 */

export const ROOM = {
  /** This much behind the player is enough (m). */
  enough: 2.3,
  /** Back to the wanted angle only when it has this much more (m), so that the view doesn't swing to and fro. */
  more: 0.4,
  /** Angles off the line to the foe worth trying (rad), beside the wanted one. */
  tries: [0.3, 0.55, 0.8],
  /** What a turn costs against room (m per rad), and the least gain worth one (m). */
  perRad: 0.7,
  gain: 0.7,
  /** Looked at this often (s). */
  every: 0.25,
} as const;

/**
 * The angle off the line to the foe the view should take: null = the wanted one will do.
 * `clear(off)`: metres free behind the player at an angle; `held`: the angle found last time.
 */
export function roomyAngle(want: number, held: number | null, clear: (off: number) => number): number | null {
  const at = (off: number) => Math.min(ROOM.enough, clear(off));
  const now = clear(want);
  if (now >= ROOM.enough + (held === null ? 0 : ROOM.more)) return null;
  // The one held still has room: stay with it.
  if (held !== null && at(held) >= ROOM.enough) return held;
  const from = held ?? want;
  let best: number | null = null;
  let score = Math.min(ROOM.enough, now) + ROOM.gain;
  for (const t of ROOM.tries) {
    for (const off of [t, -t]) {
      const s = at(off) - Math.abs(off - from) * ROOM.perRad;
      if (s > score) {
        best = off;
        score = s;
      }
    }
  }
  return best;
}
