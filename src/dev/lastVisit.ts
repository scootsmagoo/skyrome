/** What the `?diag=1` panel noted of a visit, twice a second (dev/diag.ts). */
export interface Visit {
  /** Seconds since the page opened. */
  t: number;
  /** The loading step, or '' once playing. */
  step: string;
  /** Metres on foot, and where (game m). */
  walked: number;
  x: number;
  z: number;
  /** The page was left in the ordinary way. */
  closed: boolean;
}

/** How the visit before this one ended, in words ('' for none). */
export function lastVisit(v: Visit | null): string {
  if (!v) return '';
  const when = `${v.t.toFixed(0)} s`;
  if (v.closed) return `closed after ${when}, ${v.walked.toFixed(0)} m walked`;
  return v.step ? `DIED LOADING after ${when}, at "${v.step}"` : `DIED IN PLAY after ${when}, ${v.walked.toFixed(0)} m walked, at ${v.x.toFixed(0)}, ${v.z.toFixed(0)}`;
}
