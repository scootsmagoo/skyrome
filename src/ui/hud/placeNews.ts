/**
 * How a discovered place is announced. Places come thick in the middle of Rome (one every few
 * seconds on the way into the Forum), and a banner for each kept one across the screen for minutes.
 * So: a banner at most every `PLACE_BANNER_GAP_S`, and none during a fight; the others are a line
 * in the notifications, and every place still counts as discovered. Time is the HUD's own (it
 * stands still while the HUD is hidden). Pure.
 */
export const PLACE_BANNER_GAP_S = 22;
/** A place's banner that waited this long behind quest news is dropped: the player has moved on. */
export const PLACE_BANNER_WAIT_S = 12;

export class PlaceNews {
  private clock = 0;
  private last = -Infinity;

  tick(dt: number) {
    this.clock += dt;
  }

  /**
   * A place was discovered: null for a plain line, or the banner's `stale` test (asked when its
   * turn comes).
   */
  announce(fighting: () => boolean): (() => boolean) | null {
    if (fighting() || this.clock - this.last < PLACE_BANNER_GAP_S) return null;
    const at = this.clock;
    this.last = at;
    return () => fighting() || this.clock - at > PLACE_BANNER_WAIT_S;
  }
}
