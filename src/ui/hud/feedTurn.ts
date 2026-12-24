/**
 * One thing at a time: whose turn it is on the HUD, the banner in the middle or the notes at the top
 * left. A quest step used to put up a banner, three notes and the tracker's new text in one moment,
 * and on a phone they lay on top of each other. Now a banner waits until the notes on screen have
 * been read, notes wait while a banner is up, and only a warning (somebody saw you) breaks in. Pure.
 */
export interface FeedState {
  bannerUp: boolean;
  bannerWaiting: boolean;
  notesUp: boolean;
  /** A warning is waiting, or on screen. */
  warning: boolean;
}

export interface FeedTurn {
  startBanner: boolean;
  startNotes: boolean;
  /** Notes on screen go as soon as they have been up long enough to read. */
  hurryNotes: boolean;
  /** The banner makes way (and comes back if it was hardly seen). */
  cutBanner: boolean;
}

export function feedTurn(s: FeedState): FeedTurn {
  if (s.bannerUp) return { startBanner: false, startNotes: false, hurryNotes: false, cutBanner: s.warning };
  if (s.warning || !s.bannerWaiting) return { startBanner: false, startNotes: true, hurryNotes: false, cutBanner: false };
  return { startBanner: !s.notesUp, startNotes: false, hurryNotes: s.notesUp, cutBanner: false };
}
