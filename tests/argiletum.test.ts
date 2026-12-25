/**
 * The mouth of the Argiletum: out of the Forum of Nerva, between the Forum of Caesar and the end of the Basilica
 * Aemilia, down past the Curia into the Forum. It is the way from the Subura to the Forum; the basilica's corner
 * stood in it, and every quest that crosses there went round by Trajan's forum.
 */
import * as THREE from 'three';
import { expect, it } from 'vitest';
import * as atlas from '../src/data/atlas';
import type { Game } from '../src/core/Game';
import { Rng } from '../src/core/Rng';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { WORLD_SCALE } from '../src/world/coords';
import { buildHeightmap } from '../src/world/terrain/heightmap';
import { landmarkPads } from '../src/world/rome/buildRome';
import { frameOf } from '../src/world/landmarks/builders/capfora/frame';
import type { LandmarkContext, LandmarkData } from '../src/world/landmarks/types';
import { builders as basilicas } from '../src/world/landmarks/builders/forum-basilicas';
import { builders as curia } from '../src/world/landmarks/builders/forum-curia';
import { builders as caesar } from '../src/world/landmarks/builders/capfora-caesar';
import { builders as nerva } from '../src/world/landmarks/builders/capfora-nerva';

it('three people abreast walk out of the Forum of Nerva into the Forum', () => {
  const hm = buildHeightmap({ ...atlas, bounds: { minX: -100, maxX: 400, minZ: -300, maxZ: 200 } } as never, { spacing: 2, pads: landmarkPads(atlas.CITY_BOUNDS) });
  const game = { heightmap: hm, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), addSystem: <T>(s: T) => s, removeSystem: () => {} } as unknown as Game;
  const boxes: { inv: THREE.Matrix4; half: THREE.Vector3; of: string }[] = [];
  for (const id of ['basilica-aemilia', 'curia-julia', 'forum-caesar', 'forum-nerva']) {
    const lm = atlas.LANDMARK_BY_ID[id] as unknown as LandmarkData;
    const fr = frameOf(game, lm);
    const ctx = {
      game, lm, S: WORLD_SCALE, rng: new Rng(`landmark:${id}`), detail: 'high', builder: () => new MeshBuilder(),
      groundAt: (x: number, z: number) => { const p = new THREE.Vector3(x, 0, z).applyMatrix4(fr.matrix); return hm.heightAt(p.x, p.z) - fr.y; },
    } as LandmarkContext;
    const built = [...basilicas, ...curia, ...caesar, ...nerva].find((b) => b.handles.includes(id))!.build(ctx);
    for (const c of built.colliders) {
      if (c.kind !== 'box') continue;
      const m = new THREE.Matrix4().compose(c.center, c.rotation ?? new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)).premultiply(fr.matrix);
      boxes.push({ inv: m.invert(), half: c.half, of: id });
    }
  }
  /** Whose wall is within `r` of a point at the height of a person's chest (`up` metres over the ground). */
  const wall = (x: number, z: number, r: number, up = 1.6) => {
    const y = Math.max(hm.heightAt(x, z), 0) + up;
    for (const b of boxes) {
      const p = new THREE.Vector3(x, y, z).applyMatrix4(b.inv);
      if (Math.hypot(Math.max(0, Math.abs(p.x) - b.half.x), Math.max(0, Math.abs(p.z) - b.half.z)) < r && Math.abs(p.y) < b.half.y) return b.of;
    }
    return null;
  };
  // The lane beside it, up to Trajan's forum, begins between the Forum of Caesar's corner and the wall: no column in it.
  const free = (way: number[][], r: number, up?: number) => {
    for (let i = 1; i < way.length; i++) for (let k = 0; k <= 1; k += 0.1) {
      const x = way[i - 1][0] + (way[i][0] - way[i - 1][0]) * k, z = way[i - 1][1] + (way[i][1] - way[i - 1][1]) * k;
      expect(wall(x, z, r, up), `${x.toFixed(1)}, ${z.toFixed(1)}`).toBeNull();
    }
  };
  free([[83.2, -39.5], [82.6, -42], [82.3, -43.5], [83.4, -45], [85.2, -46.6]], 0.7);
  free([[83.2, -39.5], [83.2, -42]], 0.5, 0.4); // (its pedestal)
  // The way the quest route is drawn.
  free([[73, -30.6], [68.6, -27.6], [63, -26], [59, -21]], 1);
});
