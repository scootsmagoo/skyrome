/** CityStreamer over a big flat city: what is built, shown and dropped as the camera walks (src/world/city/streamer.ts). */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BatchHandle } from '../src/world/city/batches';
import { CityStreamer, type BlockRec, type CellRec } from '../src/world/city/streamer';

class Shown extends BatchHandle {
  on = true;
  constructor() {
    super([]);
  }
  override setVisible(v: boolean) {
    this.on = v;
  }
}

const N = 30, C = 128;
function city() {
  const made = { cells: 0 };
  const game = { camera: { position: new THREE.Vector3(1900, 2, 1900) }, world: { distanceScale: 1 }, stats: { triangles: 0 }, backgroundMs: 0, physics: {} };
  const pool = { sync() {}, setShadows() {}, addGroup: () => (made.cells++, new BatchHandle([])) };
  const cells: CellRec[] = [], blocks: BlockRec[] = [];
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      cells.push({ work: { key: `${i},${j}`, items: [() => {}], detail: [() => {}] }, bounds: { minX: i * C, maxX: (i + 1) * C, minZ: j * C, maxZ: (j + 1) * C }, y: 0, near: null, detail: null, far: new Shown(), d: Infinity } as unknown as CellRec);
      blocks.push({ blk: { id: `b${i},${j}`, radius: 40, detailed: true }, layout: null, far: new Shown(), levels: {}, colliders: null, spots: null, center: new THREE.Vector3((i + 0.5) * C, 0, (j + 0.5) * C), d: Infinity } as unknown as BlockRec);
    }
  return { game, blocks, cells, made, s: new CityStreamer(game as never, pool as never, blocks, cells, () => 0, { cellR: 230, detailR: 110, farMax: 1200 }) };
}

describe('CityStreamer', () => {
  it('keeps the streets round a walker built and the rest as ribbons, all the way across the city', () => {
    const { game, blocks, cells, s } = city();
    const p = game.camera.position;
    s.prime(p.clone());
    for (let k = 0; k < 260; k++) {
      p.x -= 5; // 1.3 km, five metres a frame
      p.z -= 3;
      for (let f = 0; f < 6; f++) s.lateUpdate();
      if (k % 13) continue;
      s.settle(p.clone(), 1e4);
      for (const c of cells) {
        const d = Math.hypot(Math.max(c.bounds.minX - p.x, 0, p.x - c.bounds.maxX), Math.max(c.bounds.minZ - p.z, 0, p.z - c.bounds.maxZ));
        if (d < 199) expect(c.near, `${c.work.key} at ${d}`).toBeTruthy();
        if (d < 109) expect(c.detail).toBeTruthy();
        if (d > 230 * 1.5 + 25) expect(c.near, `${c.work.key} at ${d}`).toBeNull();
        if (Math.abs(d - 1200) > 25) expect((c.far as Shown).on, `${c.work.key} at ${d}`).toBe(!c.near && d < 1200);
      }
      for (const b of blocks) {
        const d = Math.hypot(b.center.x - p.x, b.center.z - p.z, 1) - 32;
        if (Math.abs(d - 1200) > 25) expect((b.far as Shown).on).toBe(d < 1200);
      }
    }
  });

  it('looks at the near part of the city only, frame after frame', () => {
    const { game, cells, s } = city();
    s.prime(game.camera.position.clone());
    let reads = 0;
    for (const c of cells) {
      const b = c.bounds;
      Object.defineProperty(c, 'bounds', { get: () => (reads++, b) });
    }
    for (let f = 0; f < 40; f++) {
      game.camera.position.x += 0.1;
      s.lateUpdate();
    }
    expect(reads).toBeGreaterThan(0);
    // Two or more evaluations in these frames would read the bounds of all 900 cells several times each.
    expect(reads).toBeLessThan(900 * 2);
  });
});
