/**
 * The content in the REAL world geometry: the terrain's heightfield, the Tiber's quay walls and
 * every landmark of the content's area built by its builder (fallback blocks, river district) with
 * its colliders, in one physics world. Then installContent places everything, as in the game.
 *
 *  - every prompt (shrine, text, landmark thing, container) can be focused by a player standing
 *    somewhere around it, with the same rules as src/interaction/Interactions.ts (reach, the 30°
 *    cone, line of sight, the best-scoring target wins), aiming at it in first person;
 *  - no prompt or lamp is inside a building or under a roof;
 *  - every place an NPC schedule, a patrol route or a quest objective uses as a position is at
 *    street level (not on a podium, a roof or the top of the Porta Capena);
 *  - the opening (spawn, cart, ambush) stands on open ground in front of the player.
 */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as atlas from '../src/data/atlas';
import type { Game } from '../src/core/Game';
import { Layer, initPhysics } from '../src/core/Physics';
import { registerColliders } from '../src/gfx/MeshBuilder';
import type { Interactable } from '../src/interaction/Interactions';
import { buildLandmarks } from '../src/world/landmarks/buildLandmarks';
import { landmarkPads } from '../src/world/rome/buildRome';
import { buildHeightmap, type Heightmap } from '../src/world/terrain/heightmap';
import { chain, resolveQuays } from '../src/world/terrain/riverbanks';
import { buildQuay } from '../src/world/water/quays';
import { WORLD_SCALE } from '../src/world/coords';
import { installContent, type ContentService } from '../src/content/install';
import { CONTENT_LOCATIONS, OPENING_SPOTS } from '../src/content/places';
import { isSolidLandmark } from '../src/content/ground';
import { STATIONS, stationAnchor, stationPoint } from '../src/npc/crowd/stations';
import { loadNpcContent } from '../src/npc/registry';
import { loadQuestContent } from '../src/quests/QuestSystem';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { pointInLot } from '../src/arch/fabric/quad';
import { layoutBlock } from '../src/world/city/massing';
import { signedDistPoly } from '../src/world/city/raster';
import { gameFixture, phoneFixture } from './city.fixture';
import { makeWorld, type TestWorld } from './arch.walker';
import { fakeGame } from './rpg-fakes';

let hm: Heightmap;
let world: TestWorld;
let game: Game;
let content: ContentService;
const items: Interactable[] = [];
const lights: THREE.Vector3[] = [];

/** The content's area (real metres): the Porta Capena to the Forum of Trajan, the island to the Ludus. */
const BOUNDS = { minX: -650, maxX: 1000, minZ: -480, maxZ: 1060 };

beforeAll(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await initPhysics();
  hm = buildHeightmap({ ...atlas, bounds: BOUNDS } as never, { spacing: 2, pads: landmarkPads(atlas.CITY_BOUNDS) });
  world = makeWorld(false);
  const n = 65;
  for (let cz = 0; cz < hm.nz - 1; cz += n - 1) {
    for (let cx = 0; cx < hm.nx - 1; cx += n - 1) {
      const sx = Math.min(n, hm.nx - cx);
      const sz = Math.min(n, hm.nz - cz);
      if (sx < 2 || sz < 2) continue;
      const h = new Float32Array(sx * sz);
      for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) h[z * sx + x] = hm.heights[(cz + z) * hm.nx + cx + x];
      world.physics.addHeightfield(hm.minX + cx * hm.spacing, hm.minZ + cz * hm.spacing, (sx - 1) * hm.spacing, (sz - 1) * hm.spacing, sx - 1, sz - 1, h);
    }
  }
  const fg = fakeGame();
  game = fg.game;
  const g = game as unknown as Record<string, unknown>;
  g.physics = world.physics;
  g.heightmap = hm;
  g.scene = new THREE.Scene();
  g.camera = new THREE.PerspectiveCamera(); // the Forum builders plant trees (vegetation LOD reads it): without one four of them fail to build
  g.world = { add: (_id: string, o: THREE.Object3D) => (g.scene as THREE.Scene).add(o), remove: () => {}, refreshAll: () => {} };
  for (const river of hm.features!.rivers) {
    for (const rq of resolveQuays(hm.features!.quays, river.id, chain(river.centerline))) {
      const q = buildQuay(river, rq, (x, z) => hm.heightAt(x, z), WORLD_SCALE);
      registerColliders(game, q.colliders);
    }
  }
  await buildLandmarks(game, atlas.LANDMARKS, hm, { bounds: BOUNDS, highDetailPriority: 2 });
  installRpg(game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  g.interactions = { add: (i: Interactable) => (items.push(i), () => items.splice(items.indexOf(i), 1)), remove: () => {} };
  g.lights = { request: (r: { position: THREE.Vector3Like }) => (lights.push(new THREE.Vector3().copy(r.position)), { remove: () => {} }) };
  content = installContent(game);
  // Let the queries see the stand-ins' colliders too (they block sight lines like any wall).
  world.physics.step(1 / 60);
}, 240_000);

afterAll(() => vi.restoreAllMocks());

/** Street level under (x, z) from above (null: nothing). */
function top(x: number, z: number): number | null {
  return world.physics.groundHeight(x, z, hm.heightAt(x, z) + 30, 60);
}

/** Can a player standing at (x, z), aiming at `target` in first person, focus it? (Interactions.lateUpdate, first person.) */
function focusFrom(x: number, z: number, target: Interactable): boolean {
  const ground = top(x, z);
  if (ground === null || ground - hm.heightAt(x, z) > 0.9) return false; // not a place to stand
  if (world.physics.overlapSphere({ x, y: ground + 0.95, z }, 0.3, Layer.World).length) return false;
  const feet = new THREE.Vector3(x, ground, z);
  const eye = new THREE.Vector3(x, ground + 1.6, z);
  const look = target.position().clone().sub(eye).normalize();
  let best: Interactable | null = null;
  let bestScore = Infinity;
  const to = new THREE.Vector3();
  for (const it of items) {
    if (it.enabled && !it.enabled()) continue;
    const p = it.position();
    const reach = it.reach ?? 3;
    to.subVectors(p, eye);
    const dist = to.length();
    if (dist > reach + 1.5) continue;
    if (p.distanceTo(feet) > reach + 1.2) continue;
    to.divideScalar(dist || 1);
    const cos = to.dot(look);
    if (cos < 0.86) continue;
    const score = (1 - cos) * 10 + dist * 0.15;
    if (score < bestScore) {
      const hit = world.physics.raycast(eye, to, Math.max(0, dist - 0.4), Layer.World);
      if (hit) continue;
      best = it;
      bestScore = score;
    }
  }
  return best === target;
}

describe('content in the built world', () => {
  // The city's houses are not in this physics world (in the game most stand up only when the player comes near, after the content
  // was placed): the plan keeps the ground of every place clear (city/data.ts STORY_GROUND).
  // A phone plans a smaller city, and its houses are dealt out differently (Gemellus sat behind a yard's wall there and nowhere else).
  it.each([['the whole city', gameFixture], ["a phone's city", phoneFixture]] as const)("%s: stands nothing in a house, and no place of the story in a block's yard", (_, make) => {
    const { hm: h, plan } = make();
    const built = plan.blocks.filter((b) => b.kind === 'built').map((b) => ({ b, l: layoutBlock(b, (x, z) => h.heightAt(x, z)) }));
    const at = (x: number, z: number) => built.filter(({ b }) => Math.hypot(x - b.centroid[0], z - b.centroid[1]) < b.radius);
    const inHouse = (x: number, z: number) => at(x, z).some(({ l }) => [...l.lots, ...l.back].some((f) => pointInLot([x, z], f, -0.3)));
    expect(items.length).toBeGreaterThan(100);
    expect(items.filter((it) => inHouse(it.position().x, it.position().z)).map((it) => it.id)).toEqual([]);
    // The crowd's stations: a keeper, a customer or a stall in a house or behind a garden wall is out of reach.
    const shut = (x: number, z: number) => plan.blocks.some((b) => (b.kind === 'built' || b.walled) && Math.hypot(x - b.centroid[0], z - b.centroid[1]) < b.radius && signedDistPoly(x, z, b.outline) < -0.3);
    expect(STATIONS.filter((d) => {
      const a = stationAnchor(d);
      return a && [...d.members, ...(d.dressing ?? [])].map((m) => stationPoint(a, m.out, m.side)).some((p) => shut(p.x, p.z));
    }).map((d) => d.id)).toEqual([]);
    expect(CONTENT_LOCATIONS.filter((l) => at(l.position.x, l.position.z).some(({ b }) => signedDistPoly(l.position.x, l.position.z, b.outline) < -0.3)).map((l) => l.id)).toEqual([]);
  });

  it('places everything and gives it something to see', () => {
    // The world is really there: the landmarks of the area with their colliders.
    expect(game.landmarks.size).toBeGreaterThan(80);
    expect(game.landmarks.has('temple-castor-pollux') && game.landmarks.has('porta-capena') && game.landmarks.has('forum-boarium')).toBe(true);
    for (const id of ['curia-julia', 'horrea-agrippiana', 'atrium-vestae', 'regia', 'lacus-curtius', 'velia-vestibule']) expect(game.landmarks.has(id), `${id} failed to build`).toBe(true);
    expect(world.physics.groundHeight(304.2, 573, 60, 80)! - hm.heightAt(304.2, 573)).toBeGreaterThan(4); // the gate's block
    expect(content.shrines).toBeGreaterThanOrEqual(13);
    expect(content.texts).toBeGreaterThanOrEqual(40);
    expect(content.things).toBeGreaterThanOrEqual(54);
    expect(content.containers).toBeGreaterThanOrEqual(40);
    expect(content.props).toBeGreaterThanOrEqual(150);
    // Street lamps are hung on walls where there are walls; the rest of the lamps stand on posts or altars.
    expect(content.lamps).toBeGreaterThanOrEqual(45);
  });

  it('every prompt can be focused from somewhere around it (rings at 1.6 and 2.3 m, aiming at it)', () => {
    const bad: string[] = [];
    for (const it of items) {
      if (it.enabled && !it.enabled()) continue;
      const p = it.position();
      let ok = false;
      for (const r of [1.3, 1.6, 2.0, 2.3]) {
        for (let k = 0; k < 16 && !ok; k++) {
          const a = (k / 16) * Math.PI * 2;
          ok = focusFrom(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, it);
        }
        if (ok) break;
      }
      if (!ok) bad.push(`${it.id} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`);
    }
    expect(bad).toEqual([]);
  });

  it('no prompt or lamp is inside a building or under a roof', () => {
    const bad: string[] = [];
    for (const it of items) {
      const p = it.position();
      if (world.physics.overlapSphere(p, 0.08, Layer.World).length) bad.push(`${it.id}: inside a collider`);
      const roof = world.physics.raycast({ x: p.x, y: p.y + 0.3, z: p.z }, { x: 0, y: 1, z: 0 }, 6, Layer.World);
      if (roof) bad.push(`${it.id}: roof ${roof.distance.toFixed(1)} m above`);
    }
    for (const l of lights) {
      if (world.physics.overlapSphere(l, 0.05, Layer.World).length) bad.push(`lamp (${l.x.toFixed(1)}, ${l.z.toFixed(1)}): inside a collider`);
      const g = top(l.x, l.z);
      if (g !== null && l.y - g > 3.2) bad.push(`lamp (${l.x.toFixed(1)}, ${l.z.toFixed(1)}): ${(l.y - g).toFixed(1)} m up in the air`);
    }
    expect(bad).toEqual([]);
  });

  it('every place a schedule, a patrol or a quest uses as a position is at street level', () => {
    const TERRACES = new Set(['piperataria-malchus', 'piperataria-clerk']);
    const used = new Set<string>();
    for (const d of loadNpcContent()) {
      if (d.home) used.add(d.home);
      for (const e of d.schedule ?? []) {
        used.add(e.at);
        for (const r of e.route ?? []) used.add(r);
      }
    }
    const bad: string[] = [];
    for (const id of used) {
      const lm = atlas.LANDMARK_BY_ID[id];
      if (lm) {
        if (isSolidLandmark(lm)) bad.push(`${id}: a solid building (use ${id}:front)`);
        continue;
      }
      if (id === 'night-cart') continue; // the cart itself stands there
      const l = CONTENT_LOCATIONS.find((x) => x.id === id);
      if (!l) continue; // conditional places (mus-latebra) and the world's own
      const g = top(l.position.x, l.position.z);
      const lift = g === null ? 0 : g - hm.heightAt(l.position.x, l.position.z);
      // (Malchus and the clerk stand on the Horrea Piperataria's paved terrace, a built plaza 1.2 m over the Sacred Way: the warehouse's own floor level.)
      if (lift > 0.9 && !TERRACES.has(id)) bad.push(`${id}: ${lift.toFixed(1)} m above the street`);
    }
    // The quests' spawn and staging points too.
    for (const q of loadQuestContent()) {
      for (const st of Object.values(q.stages)) {
        for (const o of st.objectives ?? []) {
          const t = o.target;
          if (t?.kind !== 'location') continue;
          const l = CONTENT_LOCATIONS.find((x) => x.id === t.id && !atlas.LANDMARK_BY_ID[x.id]);
          if (!l || l.radius > 25) continue;
          const g = top(l.position.x, l.position.z);
          const lift = g === null ? 0 : g - hm.heightAt(l.position.x, l.position.z);
          if (lift > 0.9) bad.push(`${q.id} → ${t.id}: ${lift.toFixed(1)} m above the street`);
        }
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('the builders\' own places replace the fallbacks and stand in the open: the opening at the Porta Capena, the Leaning Insula and Tuccius\' house on the Vicus Tuscus', () => {
    const ids = [
      'spawn-capena', 'night-cart', 'night-cart-driver', 'courier-ambush', 'capena-grassator-a', 'capena-grassator-b',
      'insula-nutans', 'insula-nutans-taberna', 'insula-nutans-scalae', 'insula-nutans-tectum', 'insula-nutans-cenaculum', 'insula-tuccii',
    ];
    expect(content.worldSpots).toEqual(expect.arrayContaining(ids));
    for (const id of ids) {
      const l = game.locations!.get(id)!;
      const p = { x: l.position.x, y: l.position.y ?? 0, z: l.position.z };
      // On the ground there (looked for from just above, so the passage under the arch counts), a person's height clear of every collider.
      const ground = world.physics.groundHeight(p.x, p.z, p.y + 0.6, 60);
      expect(ground, id).not.toBeNull();
      expect(Math.abs(p.y - ground!), `${id} floats or sinks`).toBeLessThan(0.3);
      expect(world.physics.overlapSphere({ x: p.x, y: p.y + 0.45, z: p.z }, 0.28, Layer.World).length, `${id} is in a wall at the feet`).toBe(0);
      expect(world.physics.overlapSphere({ x: p.x, y: p.y + 1.5, z: p.z }, 0.28, Layer.World).length, `${id} is in a wall at the head`).toBe(0);
      // Not on a roof or a podium: the street under the open sky, except the passage of the gate.
      if (!/capena-grassator-b/.test(id)) expect(top(p.x, p.z)! - hm.heightAt(p.x, p.z), `${id} is above the street`).toBeLessThan(0.9);
    }
    // The cart stands outside the gate, on the road well before the arcade and the gate block (the builder puts it 11 m out).
    const gate = game.landmarks.get('porta-capena')!;
    const cart = game.locations!.get('night-cart')!.position;
    expect(Math.hypot(cart.x - gate.position.x, cart.z - gate.position.z)).toBeGreaterThan(9);
    // The insulae are the builder's blocks: the fallbacks moved off them, onto the street.
    for (const id of ['insula-nutans', 'insula-tuccii']) {
      const f = CONTENT_LOCATIONS.find((x) => x.id === id)!.position;
      const l = game.locations!.get(id)!.position;
      expect(Math.hypot(f.x - l.x, f.z - l.z), `${id}: fallback near the building`).toBeLessThan(14);
    }
  });

  it('the Forum builders\' street-level places replace the fallbacks: the strongroom door, the foot of the Curia\'s stair, the clothier\'s shop', () => {
    const pairs: [string, string][] = [['castor-strongroom', 'castor-loculi'], ['curia-forecourt', 'curia-julia:front'], ['horrea-agrippiana-taberna-0', 'taberna-vestiarii']];
    expect(content.worldSpots).toEqual(expect.arrayContaining(pairs.map(([w]) => w)));
    for (const [w, id] of pairs) {
      const l = game.locations!.get(id)!.position;
      const f = CONTENT_LOCATIONS.find((x) => x.id === id)!.position;
      expect(game.locations!.get(w)!.position, `${w} and ${id} are one place`).toMatchObject({ x: l.x, z: l.z });
      for (const [what, p] of [['the builder', l], ['the fallback', f]] as const) {
        const g = top(p.x, p.z)!;
        expect(g - hm.heightAt(p.x, p.z), `${id} (${what}) is above the street`).toBeLessThan(0.9);
        expect(world.physics.overlapSphere({ x: p.x, y: g + 0.95, z: p.z }, 0.3, Layer.World).length, `${id} (${what}) is in a wall`).toBe(0);
      }
      // The fallback is where the builder's spot is, to the metre (a world without the builder keeps the same place).
      expect(Math.hypot(f.x - l.x, f.z - l.z), `${id}: fallback off the builder's spot`).toBeLessThan(1.5);
    }
  });

  it('stages the opening on open ground: the spawn, the cart, Festus, Dromo and the ambush are at street level', () => {
    for (const s of OPENING_SPOTS) {
      const g = top(s.position.x, s.position.z)!;
      expect(g - hm.heightAt(s.position.x, s.position.z), s.id).toBeLessThan(0.9);
      expect(world.physics.overlapSphere({ x: s.position.x, y: g + 0.95, z: s.position.z }, 0.3, Layer.World).length, s.id).toBe(0);
    }
  });
});


