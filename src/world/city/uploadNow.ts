/**
 * Upload finished static geometry to the GPU now, a piece at a time, instead of all of it on the first
 * drawn frame. three.js sends a mesh's vertex arrays the first time the mesh is drawn, and gfx/release
 * frees the CPU copies right after; so until the first frame every copy of every batch lives at once,
 * and on a phone that spike (plus the copy each upload makes for the GPU process) is what gets the tab
 * killed. Here each geometry is drawn once, one triangle of it, by a stand-in mesh with the plainest
 * material into a 1 x 1 target: three.js uploads all of it and frees its arrays.
 *
 * (The batches themselves used to be drawn, in the scene's lights. That compiled every material a
 * second time, for the light of a scene without a sky: 40 programs never drawn with again.)
 *
 * Phones only (gfx/mobileLite `flush`). Only for geometry that is finished: its arrays are freed by the
 * upload, so nothing may be added to it or edited afterwards (Batch.finish).
 */
import * as THREE from 'three';
import type { Game } from '../../core/Game';
import { fastCullSwitches } from '../../gfx/fastCull';
import { allMaterials } from '../../gfx/materials';
import { collectSoon } from '../../gfx/collect';
import { freeArray } from '../../gfx/release';

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Upload each group's geometries, with a yield between groups (so the browser can free what the upload
 * released). `before(i)` runs just before group i goes (the caller finishes its batches there, so only
 * one group's arrays are rebuilt at a time).
 */
export async function uploadBatchesNow(game: Game, groups: readonly (readonly THREE.Mesh[])[], before?: (i: number) => void): Promise<void> {
  const { renderer } = game;
  if (!groups.length) return;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 10);
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const material = new THREE.MeshBasicMaterial();
  const stage = new THREE.Scene();
  const sm = renderer.shadowMap;
  const saved = { auto: sm.autoUpdate, need: sm.needsUpdate, pre: fastCullSwitches.precull, rt: renderer.getRenderTarget(), xr: renderer.xr.enabled };
  try {
    sm.autoUpdate = false;
    sm.needsUpdate = false;
    fastCullSwitches.precull = false;
    renderer.xr.enabled = false;
    renderer.setRenderTarget(target);
    for (let i = 0; i < groups.length; i++) {
      before?.(i);
      const ranges: [THREE.BufferGeometry, number, number][] = [];
      for (const g of new Set(groups[i].map((m) => m.geometry))) {
        ranges.push([g, g.drawRange.start, g.drawRange.count]);
        g.setDrawRange(0, 3);
        const proxy = new THREE.Mesh(g, material);
        proxy.frustumCulled = false;
        stage.add(proxy);
      }
      try {
        renderer.render(stage, camera);
      } catch (err) {
        console.warn('[upload] draw failed', err);
      }
      for (const [g, start, count] of ranges) g.setDrawRange(start, count);
      stage.clear();
      collectSoon(); // (the arrays that have just gone up are garbage now)
      await tick();
    }
  } finally {
    sm.autoUpdate = saved.auto;
    sm.needsUpdate = saved.need;
    fastCullSwitches.precull = saved.pre;
    renderer.xr.enabled = saved.xr;
    renderer.setRenderTarget(saved.rt);
    target.dispose();
    material.dispose();
  }
}

/**
 * Every static geometry in the scene that still waits for its first draw to be freed (gfx/release): the levels
 * of detail and far stand-ins of landmarks the player may never come near held 50 MB of arrays for the whole
 * play. Returns how many went up.
 */
export async function uploadWaitingNow(game: Game): Promise<number> {
  const groups: THREE.Mesh[][] = [];
  const seen = new Set<THREE.BufferGeometry>();
  let group: THREE.Mesh[] = [];
  let bytes = 0;
  game.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || seen.has(m.geometry) || !waits(m.geometry)) return;
    seen.add(m.geometry);
    group.push(m);
    for (const a of Object.values(m.geometry.attributes)) bytes += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
    if (bytes < 4e6) return;
    groups.push(group);
    group = [];
    bytes = 0;
  });
  if (group.length) groups.push(group);
  await uploadBatchesNow(game, groups);
  return seen.size;
}

/** Marked to be freed after its upload, and not uploaded yet. */
export function waits(g: THREE.BufferGeometry | undefined): boolean {
  if (!g) return false;
  for (const a of Object.values(g.attributes)) if ((a as THREE.BufferAttribute).onUploadCallback === freeArray && (a as THREE.BufferAttribute).array) return true;
  return false;
}

const MAP_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap'] as const;

/**
 * Upload the textures of the material library that are loaded already (procedural sets, KTX2 sets
 * that have arrived), so their CPU pixels are freed now (gfx/release) instead of at the first frame.
 * Textures still loading are skipped; the first frame takes them as before. Returns how many went up.
 */
export function uploadTexturesNow(game: Game): number {
  let n = 0;
  const seen = new Set<THREE.Texture>();
  for (const m of allMaterials().values()) {
    const mat = m as unknown as Record<string, THREE.Texture | null>;
    for (const k of MAP_KEYS) {
      const t = mat[k];
      if (!t || !t.isTexture || seen.has(t)) continue;
      seen.add(t);
      const ready = (t as THREE.CompressedTexture).isCompressedTexture ? (t as THREE.CompressedTexture).mipmaps?.length > 0 : !!t.image;
      if (!ready) continue;
      try {
        game.renderer.initTexture(t);
        n++;
      } catch {
        /* not uploadable yet: left to the first frame */
      }
    }
  }
  return n;
}
