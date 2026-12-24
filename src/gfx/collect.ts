/**
 * Garbage while loading. Safari's engine collects when what it has been asked for since the last time passes a share
 * (half and more) of what it holds: while Rome is built that let some 500 MB of dead arrays and objects pile up beside
 * the living, and a phone kills the page at the top of that heap, not at its level. A page cannot ask for a collection,
 * but it can make one due: buffers nobody writes to count in full and cost nothing, as the system only gives them real
 * memory when they are written (measured in WebKit: docs/research/mobile-crash-2026-10.md).
 *
 * Phones only, WebKit only (gfx/mobileLite `collect`).
 */
import { lite } from './mobileLite';

/** Buffers and their size: 256 MB on paper. */
const COUNT = 4, BYTES = 64 << 20;
/** Milliseconds from one to the next: a collection takes a tenth of a second or two of a phone's other cores. */
const APART = 300;

/** Is this WebKit (Safari, and every browser on an iPhone)? Others count and collect in their own way: left alone. */
export function isWebKit(ua: string, chrome: boolean): boolean {
  return /AppleWebKit/.test(ua) && !/Chrom(e|ium)\/|Edg\//.test(ua) && !chrome;
}

const on = lite.collect && typeof navigator !== 'undefined' && isWebKit(navigator.userAgent, 'chrome' in globalThis);
let last = -Infinity;

/** A good moment to clear up: a step of the loading has ended, arrays have gone to the GPU. Cheap; does nothing when called too often. */
export function collectSoon(): boolean {
  const now = performance.now();
  if (!on || now - last < APART) return false;
  last = now;
  const paper: ArrayBuffer[] = [];
  try {
    for (let i = 0; i < COUNT; i++) paper.push(new ArrayBuffer(BYTES));
  } catch {
    /* no room even on paper: the engine has just collected */
  }
  return paper.length > 0;
}

/**
 * After a heavy step of the loading: a collection, and a moment of nothing. The engine gives emptied memory back only
 * while the page is idle, in small slices, and a loading is never idle: what the city's plan had used (400 MB) stayed
 * until the end. Returns at once anywhere but on an iPhone.
 */
export async function clearUp(ms = 400): Promise<void> {
  if (!on) return;
  last = -Infinity;
  collectSoon();
  await new Promise((r) => setTimeout(r, ms));
}
