/**
 * An objective in two parts: what to do, short enough for a banner and for a phone, and the where
 * and when that the tracker shows small beneath it. The journal has the whole sentence. An objective
 * may give its own `short`; without one, the brackets at the end are the hint, and a sentence that is
 * still long is cut where its first clause ends, the rest going to the hint. Pure.
 */
export interface ObjectiveParts {
  short: string;
  /** Where and when: the brackets at the end, and what was cut ('' when there is neither). */
  hint: string;
}

/** Longer than this, the text is cut at a clause. */
export const SHORT_OBJECTIVE = 44;
const LEAST = 14;

export function objectiveParts(text: string, short?: string): ObjectiveParts {
  const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(text);
  const body = (m ? m[1] : text).trim();
  const hint = m ? m[2].trim() : '';
  if (short) return { short, hint };
  if (body.length <= SHORT_OBJECTIVE) return { short: body, hint };
  // The first clause, when it says enough by itself.
  const cut = /[:;,]\s/g;
  for (let c = cut.exec(body); c; c = cut.exec(body)) {
    if (c.index < LEAST) continue;
    const rest = body.slice(c.index + c[0].length);
    return { short: body.slice(0, c.index), hint: hint ? `${rest}; ${hint}` : rest };
  }
  return { short: body, hint };
}
