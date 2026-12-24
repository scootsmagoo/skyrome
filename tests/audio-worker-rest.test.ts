import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { WorkerBaker } from '../src/audio/WorkerBaker';

const made: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: unknown = null;
  gone = false;
  constructor() { made.push(this); }
  postMessage(m: { seq: number }) { queueMicrotask(() => this.onmessage?.({ data: { seq: m.seq, variants: [new Float32Array(1)], ms: 1 } })); }
  terminate() { this.gone = true; }
}
beforeEach(() => (made.splice(0), vi.useFakeTimers(), vi.stubGlobal('Worker', FakeWorker)));
afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()));

it('lets the worker go when it has had nothing to do for a while, and starts another for the next sound', async () => {
  const b = WorkerBaker.create(1000)!;
  await b.bake('a');
  vi.advanceTimersByTime(900);
  await b.bake('b');
  vi.advanceTimersByTime(900);
  expect(made.map((w) => w.gone)).toEqual([false]);
  vi.advanceTimersByTime(200);
  expect(made.map((w) => w.gone)).toEqual([true]);
  expect((await b.bake('c')).variants).toHaveLength(1);
  expect(made.map((w) => w.gone)).toEqual([true, false]);
});

it('keeps it for good when not told to rest', async () => {
  const b = WorkerBaker.create()!;
  await b.bake('a');
  vi.advanceTimersByTime(1e6);
  expect(made.map((w) => w.gone)).toEqual([false]);
});
