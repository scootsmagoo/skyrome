/**
 * What the player looks like to somebody who judges by clothes, and what they are lugging.
 *
 * `plain`: only a tunic (or less), nothing in the hands, nothing on the head. That is what a slave
 * of the baths, a porter or a kitchen boy looks like, and nobody looks at those twice.
 */
import type { Game } from '../../core/Game';

/** Items with this tag are looked at in the street (a bundle of other people's cloaks). */
export const CONSPICUOUS = 'conspicuous';

const SHOWY = ['cloak', 'body', 'head', 'mainHand', 'offHand'] as const;

/** The first thing that gives the player away as somebody (a slot name), or null when they pass for staff. */
export function givesAway(game: Game): (typeof SHOWY)[number] | null {
  const inv = game.player?.inventory;
  for (const slot of SHOWY) if (inv?.equipped?.(slot)) return slot;
  return null;
}

export function plain(game: Game): boolean {
  return givesAway(game) === null;
}

/** Does the player carry something people look at? */
export function conspicuous(game: Game): boolean {
  const inv = game.player?.inventory;
  if (!inv) return false;
  return (game.items?.all() ?? []).some((d) => d.tags?.includes(CONSPICUOUS) && inv.count(d.id) > 0);
}
