/** The heightmap's natural ground sampled in workers is the ground sampled on the spot (src/world/rome/naturalGround.ts). */
import { describe, expect, it } from 'vitest';
import * as atlas from '../src/data/atlas';
import { sampleGround, type GroundWorker } from '../src/world/rome/naturalGround';
import type { GroundJob } from '../src/world/rome/naturalGround.worker';
import { buildHeightmap, heightGrid, naturalRows, type TerrainSource } from '../src/world/terrain/heightmap';

const src = { ...atlas, bounds: { minX: -700, maxX: 500, minZ: -300, maxZ: 700 } } as unknown as TerrainSource;
const opts = { spacing: 4 };
let live = 0;
/** A worker on this thread, answering later and out of order. */
const local = (): GroundWorker => {
  live++;
  const w: GroundWorker = {
    onmessage: null,
    onerror: null,
    terminate: () => void live--,
    postMessage: (job: GroundJob) => void setTimeout(() => w.onmessage?.call(w as Worker, { data: { iz0: job.iz0, rows: naturalRows(job.src, job.opts, job.iz0, job.iz1) } } as MessageEvent), (job.iz0 * 7) % 5),
  };
  return w;
};

describe('sampleGround', () => {
  it('gives the same ground and the same heightmap', async () => {
    const { nz } = heightGrid(src, 4);
    const got = await sampleGround(src, opts, local, 4);
    const want = naturalRows(src, opts, 0, nz);
    expect(got).toEqual(want);
    expect(want.band.some((v) => v > 0)).toBe(true);
    expect(buildHeightmap(src, { ...opts, natural: got! }).heights).toEqual(buildHeightmap(src, opts).heights);
    expect(live).toBe(0);
  });

  it('gives up (null) when a worker fails, and stops them all', async () => {
    let k = 0;
    const bad = () => {
      const w = local();
      if (k++ === 1) w.postMessage = () => void setTimeout(() => w.onerror?.call(w as Worker, new Event('error') as ErrorEvent), 1);
      return w;
    };
    expect(await sampleGround(src, opts, bad, 4)).toBeNull();
    expect(live).toBe(0);
    expect(await sampleGround(src, opts, () => { throw new Error('no workers'); }, 4)).toBeNull();
  });
});
