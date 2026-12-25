/** Places every atlas landmark in the world using its builder (custom → category → fallback). */
import * as THREE from 'three';
import { releaseStaticMeshes } from '../../gfx/release';
import { installStaticFreeze } from '../../gfx/freeze';
import { installShadowLod, trackLandmarkShadow } from '../../gfx/shadowLod';
import type { Game } from '../../core/Game';
import { Rng } from '../../core/Rng';
import { bearingToRotationY } from '../../core/math';
import { MeshBuilder, registerColliders, weldLater } from '../../gfx/MeshBuilder';
import { WORLD_SCALE, toGame } from '../coords';
import type { Heightmap } from '../terrain/heightmap';
import { LANDMARK_DETAIL_DISTANCE, bakeLandmarkFar } from './farBake';
import { COARSE_CELL, ShelterBaker, shelterStats } from './shelter';
import { fillsAtRuntime, landmarkBatcherFor } from './landmarkBatch';
import { landmarkLodStats } from './landmarkLod';
import { builderFor } from './registry';
import type { LandmarkData, Spot } from './types';
import { lite } from '../../gfx/mobileLite';
import { clearUp } from '../../gfx/collect';
import { addSlab, clearSlabs } from '../city/slabs';
import { keepBare } from '../terrain/bare';
import { uploadTexturesNow, uploadWaitingNow } from '../city/uploadNow';

export interface PlacedLandmark {
  lm: LandmarkData;
  object: THREE.Object3D;
  /** Game-space position of the local origin. */
  position: THREE.Vector3;
  rotationY: number;
  /** Spots transformed to world space. */
  spots: Spot[];
  builder: string;
}

declare module '../../core/Game' {
  interface Game {
    landmarks: Map<string, PlacedLandmark>;
  }
}

export interface BuildLandmarksOptions {
  /** Only these ids (viewer scenes). */
  only?: string[];
  /** Skip landmarks whose center lies outside these REAL-meter bounds. */
  bounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Landmarks with priority > maxPriority are built at 'low' detail. */
  highDetailPriority?: number;
  onProgress?: (done: number, total: number, name: string) => void;
}

const OFF = new URLSearchParams(globalThis.location?.search ?? '').get('lodoff') ?? '';

export async function buildLandmarks(
  game: Game,
  landmarks: readonly LandmarkData[],
  hm: Heightmap | null,
  opts: BuildLandmarksOptions = {},
): Promise<Map<string, PlacedLandmark>> {
  const placed = new Map<string, PlacedLandmark>();
  game.landmarks = placed;
  // Unit tests build landmarks against a fake game without a renderer: no shadow or batch tricks there.
  const perf = !!game.renderer && typeof game.addSystem === 'function';
  if (perf) {
    installShadowLod(game);
    installStaticFreeze(game);
  }
  const list = landmarks.filter((lm) => {
    if (opts.only && !opts.only.includes(lm.id)) return false;
    const b = opts.bounds;
    if (b && (lm.center[0] < b.minX || lm.center[0] > b.maxX || lm.center[1] < b.minZ || lm.center[1] > b.maxZ)) return false;
    return true;
  });
  let i = 0;
  clearSlabs();
  // (phones: at most a million vertices, 24 MB of copies, wait for the worker at once; 300 k held the build up 1.2 s)
  const shelter = new ShelterBaker(lite.flush ? 1_000_000 : undefined);
  for (const lm of list) {
    i++;
    const builder = builderFor(lm);
    if (!builder) continue;
    const [gx, gz] = toGame(lm.center[0], lm.center[1]);
    const baseY = hm ? hm.heightAt(gx, gz) : 0;
    const rotY = bearingToRotationY(lm.rotation);
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const detail = (lm.priority ?? 3) <= (opts.highDetailPriority ?? 2) ? 'high' : 'low';
    const groundLocal = (lx: number, lz: number) => {
      if (!hm) return 0;
      // local → world (rotation.y = rotY): x' = x cos + z sin, z' = -x sin + z cos
      const wx = gx + lx * cos + lz * sin;
      const wz = gz - lx * sin + lz * cos;
      return hm.heightAt(wx, wz) - baseY;
    };
    const paving: MeshBuilder['paving'] = (pts, solid) => addSlab(pts.map(([lx, lz]) => [gx + lx * cos + lz * sin, gz - lx * sin + lz * cos]), solid);
    try {
      const built = builder.build({
        game,
        lm,
        S: WORLD_SCALE,
        rng: new Rng(`landmark:${lm.id}`),
        detail,
        builder: () => {
          // Props settle onto the ground in the landmark's frame (MeshBuilder.settleProps).
          const mb = new MeshBuilder();
          mb.ground = groundLocal;
          mb.paving = paving;
          return mb;
        },
        groundAt: groundLocal,
        paving,
        bare: (lx, lz, r) => keepBare(gx + lx * cos + lz * sin, gz - lx * sin + lz * cos, r),
      });
      const obj = built.object;
      obj.name = `landmark:${lm.id}`;
      obj.position.set(gx, baseY, gz);
      obj.rotation.y = rotY;
      obj.updateMatrixWorld(true);
      registerColliders(game, built.colliders, obj.matrixWorld, { landmarkId: lm.id });
      const cull = built.cullDistance ?? (lm.height * WORLD_SCALE > 20 ? 1600 : 700);
      // Tree groves keep their own range (they have their own near/far LOD); the landmark itself
      // switches to a one-draw baked stand-in beyond LANDMARK_DETAIL_DISTANCE (see farBake.ts).
      const groves: THREE.Object3D[] = [];
      obj.traverse((o) => { if (o !== obj && isGrove(o)) groves.push(o); });
      const bake = cull > LANDMARK_DETAIL_DISTANCE ? bakeLandmarkFar(built.far ?? obj, isGrove) : null;
      let far = built.far;
      if (bake) {
        if (built.far) built.far.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
        far = bake.mesh;
        far.name = `landmark:${lm.id}:far`;
        for (const [i, g] of groves.entries()) {
          game.scene.attach(g);
          game.world.add(`landmark:${lm.id}:grove:${i}`, g, { cullDistance: cull });
        }
      }
      if (far) {
        far.position.copy(obj.position);
        far.rotation.y = rotY;
      }
      const entry = game.world.add(`landmark:${lm.id}`, obj, {
        cullDistance: bake ? LANDMARK_DETAIL_DISTANCE : cull,
        far,
        farDistance: built.far ? 3000 : bake ? cull : undefined,
        // A baked landmark counts half its radius: the far end of a big complex goes simple.
        radiusWeight: bake ? 0.5 : undefined,
      });
      // Far from the camera the baked stand-in casts the shadow in place of the detailed meshes.
      if (bake && perf) trackLandmarkShadow(obj, far!, entry.sphere);
      const finish = () => {
        try {
          // A static landmark's meshes join the shared batches (landmarkBatch.ts): a few draw calls for
          // all of them, culled per piece, with coarser twins by distance. Ones whose instanced meshes
          // fill in at runtime (the Colosseum, the Circus) manage their own meshes.
          if (perf && !OFF.includes('batch') && !fillsAtRuntime(obj)) landmarkBatcherFor(game).add(obj);
          // What stays a mesh of its own (not batched; a builder's far mesh kept) is welded now: the
          // builders leave it to here, as the batches and the far bake take their meshes unwelded.
          weldLater(obj);
        } catch (err) {
          console.error(`[landmarks] failed to finish ${lm.id}`, err);
        }
      };
      // How sheltered each wall is, for the fill light: baked in a worker while the next landmarks are built. The
      // batches copy the normals, so a landmark is finished when they are back (after the far bake, which needs none).
      if (OFF.includes('shelter')) finish();
      else shelter.add(obj, detail === 'low' ? COARSE_CELL : undefined, finish);
      if (far && !bake) weldLater(far);
      const spots = (built.spots ?? []).map((s) => ({ ...s, position: s.position.clone().applyMatrix4(obj.matrixWorld), heading: (s.heading ?? 0) + rotY }));
      placed.set(lm.id, { lm, object: obj, position: obj.position.clone(), rotationY: rotY, spots, builder: builder.handles[0] });
    } catch (err) {
      console.error(`[landmarks] failed to build ${lm.id}`, err);
    }
    opts.onProgress?.(i, list.length, lm.name);
    // Yield to the browser now and then so the loading screen can paint.
    if (i % 8 === 0) await new Promise((r) => setTimeout(r, 0));
    await shelter.settle();
    // Phones: the library's textures that have arrived go up as the build goes on, freeing their pixels (world/city/uploadNow.ts).
    if (lite.flush && perf) {
      uploadTexturesNow(game);
      if (lite.gens) await landmarkBatcherFor(game).flushRetired(game);
    }
  }
  await shelter.settle(true);
  // Every landmark is built and baked: their static shapes now only need to reach the GPU once
  // (~400 MB of vertex arrays freed after upload, gfx/release). After the loop, because builders
  // share instance shapes and the far bakes read them.
  for (const p of placed.values()) releaseStaticMeshes(p.object);
  if (perf && game.getSystem('landmarkBatch')) {
    const b = landmarkBatcherFor(game);
    // Phones: each batch is finished and goes to the GPU in turn, its arrays freed (world/city/uploadNow.ts).
    if (lite.flush) {
      uploadTexturesNow(game);
      await b.finishAndUpload(game);
      await uploadWaitingNow(game);
      await clearUp();
    }
    else b.finish();
    console.info('[landmarks] shelter', JSON.stringify(shelterStats));
    console.info('[landmarks] batched', JSON.stringify(b.stats), 'lods', JSON.stringify(landmarkLodStats()));
  }
  return placed;
}

/** A vegetation Forest's group (arch/vegetation/Forest.ts names it 'forest'). */
function isGrove(o: THREE.Object3D): boolean {
  return o.name === 'forest';
}
