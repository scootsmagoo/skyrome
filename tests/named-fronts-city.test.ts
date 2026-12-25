/**
 * The street doors hung on the town's own walls (interiors/named/front.ts) in the town as it is planned: the whole city's plan and the smaller
 * one of a phone (gfx/mobileLite `area`), whose houses are dealt out differently. A door without a wall is a chapter without its end.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import * as atlas from '../src/data/atlas';
import { CONTENT_LOCATIONS } from '../src/content/places';
import type { Game } from '../src/core/Game';
import { addColliders } from '../src/world/city/streamer';
import { fillUnits } from '../src/world/city/fill';
import { wholeCity } from '../src/world/city/index';
import { layoutBlock } from '../src/world/city/massing';
import { scaleBounds, type CityPlan } from '../src/world/city/plan';
import { findHatchSpot, findWall, findWallNear } from '../src/world/interiors/named/front';
import { NAMED_FRONTS } from '../src/world/interiors/named';
import { buildLandmarks } from '../src/world/landmarks/buildLandmarks';
import { landmarkPads } from '../src/world/rome/buildRome';
import { buildHeightmap, type Heightmap } from '../src/world/terrain/heightmap';
import { initPhysics } from '../src/core/Physics';
import { makeWorld } from './arch.walker';
import { gameFixture } from './city.fixture';
import { fakeGame } from './rpg-fakes';

beforeAll(() => initPhysics());

function phonePlan() {
  const c = atlas.CORE_BOUNDS;
  const pads = landmarkPads({ minX: c.minX - 150, maxX: c.maxX + 150, minZ: c.minZ - 150, maxZ: c.maxZ + 150 });
  const hm = buildHeightmap({ ...atlas, bounds: atlas.CITY_BOUNDS } as never, { spacing: 2, pads });
  return { hm, plan: wholeCity(atlas, hm, { bounds: scaleBounds(c, 450) }).plan };
}

/** The ground and the houses within 45 m of a place. */
async function around(hm: Heightmap, plan: CityPlan, x: number, z: number): Promise<Game> {
  const world = makeWorld(false);
  const { game } = fakeGame();
  const scene = new THREE.Scene();
  Object.assign(game as object, {
    physics: world.physics, heightmap: hm, scene, camera: new THREE.PerspectiveCamera(),
    world: { add: (_: string, o: THREE.Object3D) => scene.add(o), remove() {}, refreshAll() {} },
    lights: { request: () => ({ remove() {} }) },
  });
  const r = 170 / atlas.WORLD_SCALE;
  const [rx, rz] = [x / atlas.WORLD_SCALE, z / atlas.WORLD_SCALE];
  await buildLandmarks(game, atlas.LANDMARKS, hm, { bounds: { minX: rx - r, maxX: rx + r, minZ: rz - r, maxZ: rz + r }, highDetailPriority: 2 });
  const s = hm.spacing;
  const cx = Math.floor((x - 60 - hm.minX) / s), cz = Math.floor((z - 60 - hm.minZ) / s);
  const n = Math.round(120 / s) + 1;
  const h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = hm.heights[(cz + j) * hm.nx + cx + i];
  world.physics.addHeightfield(hm.minX + cx * s, hm.minZ + cz * s, (n - 1) * s, (n - 1) * s, n - 1, n - 1, h);
  const H = (px: number, pz: number) => hm.heightAt(px, pz);
  for (const b of plan.blocks) {
    if (!(b.kind === 'built' || b.walled) || Math.hypot(b.centroid[0] - x, b.centroid[1] - z) > b.radius + 45) continue;
    for (const u of fillUnits(b, layoutBlock(b, H), 'full', H)) addColliders(game, u.builder.colliders, { city: b.id });
  }
  world.physics.step(1 / 60);
  return game;
}

describe('the street doors in the town', () => {
  for (const [name, make] of [['the whole city', gameFixture], ['a phone’s plan', phonePlan]] as const)
    it(`${name}: each finds its wall`, async () => {
      const { hm, plan } = make();
      const got: string[] = [];
      for (const f of NAMED_FRONTS) {
        const p = CONTENT_LOCATIONS.find((l) => l.id === f.spot)!.position;
        const game = await around(hm, plan, p.x, p.z);
        const y = hm.heightAt(p.x, p.z);
        const a = [p.x, p.z, y, f.reach ?? 11, f.width, f.height, f.margin] as const;
        const at = f.hatch ? findHatchSpot(game, p.x + f.hatch.dx, p.z + f.hatch.dz, y) : (findWall(game, ...a) ?? findWallNear(game, ...a));
        // Near enough that somebody at the marker has the door in sight.
        if (!at || ('distance' in at && at.distance > 13)) got.push(`${f.id}: ${at ? 'too far' : 'no wall'}`);
      }
      expect(got).toEqual([]);
    }, 120_000);
});
