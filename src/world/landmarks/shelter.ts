/**
 * How much open air each corner of a public building sees, baked once when it is built.
 *
 * The fill light (sky probe and environment map) is the same everywhere, so the back wall of a
 * portico, the inside of an arch and the front that faces the square were all lit alike, and a facade in
 * shade was one pale sheet (the screen-space AO reaches half a metre and fades out by 70 m). Here the
 * landmark's own triangles fill a coarse grid of cells, rays run from each vertex through it, and the
 * share of the sky they reach is kept as the LENGTH of the vertex normal: no new attribute, no
 * memory, no draw. The shader reads it as `vSkShelter` (textures/shelterPatch.ts) and dims the fill light only;
 * sunlight has its shadow map. Whatever renormalises a normal just goes back to "open".
 *
 * Columns and statues are instances of one shape, so they carry no shelter of their own: they stay light
 * before a darker wall, which is how a colonnade reads from afar. They do shade what is behind them.
 *
 * The sums (shelterGrid.ts) take about two seconds for the whole city, so while Rome is being built they run in a
 * worker (ShelterBaker) and each landmark is finished, in order, when its normals are back.
 */
import * as THREE from 'three';
import { CELL, bakeJob, type ShelterJob } from './shelterGrid';

export { COARSE_CELL, shelterOf } from './shelterGrid';

/** Not masonry: it neither shades nor is shaded. */
const SOFT = /fabric|foliage|leaf|ivy|grass|water|glow|flame|window|inscription|interior/i;

const done = new WeakSet<THREE.BufferGeometry>();
const v = new THREE.Vector3();

const plain = (a: THREE.BufferAttribute): a is THREE.BufferAttribute & { array: Float32Array } =>
  a.array instanceof Float32Array && a.itemSize === 3 && a.array.length === a.count * 3 && !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute;

/** A copy of an attribute's numbers as plain floats, xyz. */
function xyz(a: THREE.BufferAttribute): Float32Array {
  if (plain(a)) return a.array.slice();
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) (out[i * 3] = a.getX(i)), (out[i * 3 + 1] = a.getY(i)), (out[i * 3 + 2] = a.getZ(i));
  return out;
}

/** Vertices baked, landmarks (and by the worker), the main thread's time on them and its waits for the worker (ms). */
export const shelterStats = { ms: 0, landmarks: 0, vertices: 0, worker: 0, waited: 0 };

/** What the bake needs of the plain meshes under `root` (copies), and the geometries its normals go back to. */
function gather(root: THREE.Object3D, size: number): { job: ShelterJob; targets: THREE.BufferGeometry[] } {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const job: ShelterJob = { size, geometries: [], meshes: [], posts: [] };
  const targets: THREE.BufferGeometry[] = [];
  const im = new THREE.Matrix4();
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || o.name === 'forest' || o.name.includes(':lod') || o.name.includes('grove')) return;
    const mesh = o as THREE.Mesh;
    const mat = mesh.material as THREE.Material | undefined;
    if (mesh.isMesh && mat && !Array.isArray(mat) && !mat.transparent && !SOFT.test(mat.name) && !(mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      const g = mesh.geometry;
      const inst = o as THREE.InstancedMesh;
      if (inst.isInstancedMesh) {
        if (!g.boundingBox) g.computeBoundingBox();
        const b = g.boundingBox!;
        // Tall and slim: a column. It stands as a post of cells.
        if (b.max.y - b.min.y > 2.5 * Math.max(b.max.x - b.min.x, b.max.z - b.min.z))
          for (let i = 0; i < inst.count; i++) {
            inst.getMatrixAt(i, im);
            im.premultiply(mesh.matrixWorld).premultiply(inv);
            v.set((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2).applyMatrix4(im);
            const [x, y0, z] = [v.x, v.y, v.z];
            v.set((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2).applyMatrix4(im);
            if (v.y - y0 > 2) job.posts.push({ x, z, y0, y1: v.y });
          }
      } else if (g.getAttribute('position')?.array && g.getAttribute('normal')?.array && !done.has(g)) {
        let k = targets.indexOf(g);
        if (k < 0) {
          k = targets.push(g) - 1;
          const ix = g.index?.array;
          job.geometries.push({ pos: xyz(g.getAttribute('position') as THREE.BufferAttribute), nor: xyz(g.getAttribute('normal') as THREE.BufferAttribute), ix: ix ? ix.slice() : null });
        }
        const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
        job.meshes.push({ geometry: k, matrix: m.elements.slice(), normal: new THREE.Matrix3().getNormalMatrix(m).elements.slice(), metal: ((mat as THREE.MeshStandardMaterial).metalness ?? 0) > 0.5 });
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  for (const g of targets) done.add(g);
  return { job, targets };
}

/** Hand the shaded normals back to their geometries. Returns the vertices touched. */
function apply(targets: THREE.BufferGeometry[], normals: Float32Array[]): number {
  let n = 0;
  targets.forEach((g, k) => {
    const a = g.getAttribute('normal') as THREE.BufferAttribute;
    const N = normals[k];
    if (plain(a)) a.array = N;
    else for (let i = 0; i < a.count; i++) a.setXYZ(i, N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    a.needsUpdate = true;
    n += a.count;
  });
  return n;
}

/** Bake the shelter of every plain mesh under `root` into its normals, here and now. Returns the vertices touched. */
export function bakeShelter(root: THREE.Object3D, size = CELL): number {
  const t0 = performance.now();
  const { job, targets } = gather(root, size);
  const n = bakeJob(job) ? apply(targets, job.geometries.map((g) => g.nor)) : 0;
  shelterStats.ms += performance.now() - t0;
  shelterStats.landmarks++;
  shelterStats.vertices += n;
  return n;
}

/** The worker's answer: the shaded normals by geometry, null when there was nothing to shade. */
export interface ShelterAnswer {
  id: number;
  normals: Float32Array[] | null;
  error?: string;
}

interface Waiting {
  id: number;
  job: ShelterJob | null;
  targets: THREE.BufferGeometry[];
  vertices: number;
  answer: Float32Array[] | null | undefined;
  finish: () => void;
}

/** How long (ms) the build waits for one answer before it stops trusting the worker. */
const PATIENCE = 15_000;

const makeWorker = (): Worker | null => {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./shelter.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
};

/**
 * Bakes landmarks in a worker while the next ones are being built. `finish` runs once a landmark's normals are
 * in, always in the order the landmarks were given (the batches are filled in that order). Without a worker, or
 * should it fail, the bake is done on the spot: the picture is the same.
 */
export class ShelterBaker {
  private readonly queue: Waiting[] = [];
  private readonly wake: (() => void)[] = [];
  private worker: Worker | null;
  private next = 0;

  /** `most`: vertices that may wait at once (the landmarks' arrays live until their turn). */
  constructor(private readonly most = 6_000_000, worker: Worker | null = makeWorker()) {
    this.worker = worker;
    if (!worker) return;
    worker.onmessage = (e: MessageEvent<ShelterAnswer>) => {
      const w = this.queue.find((q) => q.id === e.data.id);
      if (!w) return;
      if (e.data.error) this.here(w);
      else (w.answer = e.data.normals), shelterStats.worker++;
      this.drain();
    };
    worker.onerror = () => this.giveUp();
  }

  add(root: THREE.Object3D, size: number | undefined, finish: () => void) {
    const t0 = performance.now();
    const { job, targets } = gather(root, size ?? CELL);
    const w: Waiting = { id: this.next++, job: null, targets, vertices: job.geometries.reduce((n, g) => n + g.pos.length / 3, 0), answer: undefined, finish };
    this.queue.push(w);
    shelterStats.landmarks++;
    if (!job.meshes.length) w.answer = null;
    else if (this.worker) {
      // The corners go (they are copies); the job is made again from `targets` should the worker fail.
      w.job = { ...job, geometries: [] };
      this.worker.postMessage({ id: w.id, job }, job.geometries.flatMap((g) => [g.pos.buffer, g.nor.buffer, ...(g.ix ? [(g.ix as Uint32Array).buffer] : [])]) as Transferable[]);
    } else {
      w.job = job;
      this.here(w);
    }
    shelterStats.ms += performance.now() - t0;
    this.drain();
  }

  /** Wait until there is room for another landmark, or (`all`) until every one is finished. */
  async settle(all = false) {
    const t0 = performance.now();
    while (this.queue.length && (all || this.queue.reduce((n, w) => n + w.vertices, 0) > this.most)) {
      const silent = setTimeout(() => this.giveUp(), PATIENCE);
      await new Promise<void>((r) => this.wake.push(r));
      clearTimeout(silent);
    }
    shelterStats.waited += performance.now() - t0;
    if (all) {
      this.worker?.terminate();
      this.worker = null;
    }
  }

  /** The worker failed or went silent: do the rest here. */
  private giveUp() {
    this.worker?.terminate();
    this.worker = null;
    for (const w of this.queue) if (w.answer === undefined) this.here(w);
    this.drain();
  }

  /** Bake on this thread. */
  private here(w: Waiting) {
    const job = w.job!;
    if (!job.geometries.length)
      job.geometries = w.targets.map((g) => ({ pos: xyz(g.getAttribute('position') as THREE.BufferAttribute), nor: xyz(g.getAttribute('normal') as THREE.BufferAttribute), ix: g.index?.array ?? null }));
    w.answer = bakeJob(job) ? job.geometries.map((g) => g.nor) : null;
  }

  private drain() {
    while (this.queue.length && this.queue[0].answer !== undefined) {
      const w = this.queue.shift()!;
      if (w.answer) shelterStats.vertices += apply(w.targets, w.answer);
      w.finish();
    }
    for (const r of this.wake.splice(0)) r();
  }
}
