/**
 * The natural ground of the heightmap, sampled in a few workers while the page is still setting itself up (it was 1 s of the
 * main thread at the start of every boot, 4 s on a phone). The same numbers as `naturalRows` over the whole grid on the spot;
 * null when workers cannot be had or fail, and the heightmap then samples it itself.
 */
import { heightGrid, type HeightmapOptions, type NaturalGround, type TerrainSource } from '../terrain/heightmap';
import type { GroundJob } from './naturalGround.worker';

/** What the ground is sampled on: `postMessage` and the two handlers of a Worker. */
export type GroundWorker = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror'>;

const spawn = (): GroundWorker => new Worker(new URL('./naturalGround.worker.ts', import.meta.url), { type: 'module' });

export function sampleGround(src: TerrainSource, opts: HeightmapOptions, make: () => GroundWorker = spawn, cores = globalThis.navigator?.hardwareConcurrency ?? 1): Promise<NaturalGround | null> {
  if (make === spawn && typeof Worker === 'undefined') return Promise.resolve(null);
  const { nx, nz } = heightGrid(src, opts.spacing);
  const n = Math.min(4, Math.max(1, cores - 1));
  // Two bands a worker, handed out as they finish: the river's rows cost several times the plain's.
  const step = Math.ceil(nz / (n * 2));
  const out: NaturalGround = { real: new Float32Array(nx * nz), band: new Float32Array(nx * nz), cliff: new Float32Array(nx * nz) };
  return new Promise((resolve) => {
    const workers: GroundWorker[] = [];
    const end = (v: NaturalGround | null) => {
      for (const w of workers) w.terminate();
      resolve(v);
    };
    let next = 0, left = Math.ceil(nz / step);
    const feed = (w: GroundWorker) => {
      if (next >= nz) return;
      w.postMessage({ src, opts, iz0: next, iz1: Math.min(nz, next + step) } satisfies GroundJob);
      next += step;
    };
    try {
      for (let i = 0; i < n; i++) {
        const w = make();
        workers.push(w);
        w.onmessage = (e: MessageEvent<{ iz0: number; rows: NaturalGround }>) => {
          const { iz0, rows } = e.data;
          for (const k of ['real', 'band', 'cliff'] as const) out[k].set(rows[k], iz0 * nx);
          if (--left === 0) end(out);
          else feed(w);
        };
        w.onerror = (e) => {
          (e as Event).preventDefault?.();
          end(null);
        };
        feed(w);
      }
    } catch {
      end(null);
    }
  });
}
