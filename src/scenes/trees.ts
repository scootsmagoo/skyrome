/**
 * The plants by themselves, on cobbles in the game's own light: every species, its variants side by side (a row each), and
 * the wall and bed greenery (ivy, creepers, a hedge, a vine) on the last row. `?scene=trees&hour=10`.
 *
 * window.__trees for shot.mjs evals: cam([x,y,z],[x,y,z],fov?) · at(species, variant) where one stands · far(on) draws them all as
 * their stand-ins · tris() triangles per species.
 */
import * as THREE from 'three';
import type { Game } from '../core/Game';
import { Rng } from '../core/Rng';
import { getMaterial, whenTexturesLoaded } from '../gfx/materials';
import { MeshBuilder } from '../gfx/MeshBuilder';
import { Draw } from '../arch/fabric/draw';
import { LeafBuilder, TREE_SPECIES, bush, creeper, emitLeaves, hedge, ivy, makeTree, tuft, vegetation, vineCanopy, type TreeSpecies } from '../arch/vegetation';
import { TreeLayer } from '../world/city/trees';
import { WorldRegistry } from '../world/WorldRegistry';
import { installSky } from '../world/sky';
import { setupPlayer } from './common';
import type { SceneDef } from './types';

const STEP = 15;

const scene: SceneDef = {
  title: 'Trees',
  description: 'Every plant, near and far',
  async setup(game: Game) {
    const q = new URLSearchParams(location.search);
    game.world = game.addSystem(new WorldRegistry(game));
    const g = new THREE.PlaneGeometry(400, 400, 80, 80).rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 400, uv.getY(i) * 400);
    const floor = new THREE.Mesh(g, getMaterial('cobbles'));
    floor.receiveShadow = true;
    game.scene.add(floor);
    game.physics.addBox({ x: 0, y: -0.5, z: 0 }, { x: 200, y: 0.5, z: 200 });
    const player = setupPlayer(game, new THREE.Vector3(0, 0.05, 60), Math.PI);
    player.root.visible = false;
    const spot = (s: TreeSpecies, v: number) => [v * STEP, TREE_SPECIES.indexOf(s) * -STEP] as const;
    const near = Number(q.get('near') ?? 45);
    const trees = new TreeLayer({ near, far: 1000, thinFrom: 900, variants: 3 });
    for (const s of TREE_SPECIES) for (let v = 0; v < 3; v++) {
      const [x, z] = spot(s, v);
      trees.add(s, x, 0, z, { variant: v, rotationY: 0.7 * v, scale: s === 'umbrella_pine' || s === 'plane' ? 0.75 : 1 });
    }
    // Greenery that is part of the houses: x from 60.
    const b = new MeshBuilder();
    const d = new Draw(b);
    d.span('plaster_ochre', 60, 0, 0, 84, 3, 0.4);
    creeper(d.at(64, 0, 0), 2.6, 2.6, 4);
    creeper(d.at(68, 0, 0), 2, 2.2, 5);
    ivy(d, 71, 5, 0.3, 2.4, new Rng(3));
    hedge(d, 60, -8, 68, -7.3, 0.9, 2);
    vineCanopy(d.at(76, 0, -7), 4, 5, 2.6, new Rng(5));
    // Beds: roses or a tub's laurel, cabbages, leeks, beans, weeds, a vine on its stake.
    const beds = new LeafBuilder();
    for (let i = 0; i < 4; i++) {
      bush(beds, 61 + i * 1.3, 0.7, -10, 0.5, 0.4, 22, i);
      tuft(beds, 67 + i * 0.5, 0, -10, 0.22, 0.28, i, 'fig');
      tuft(beds, 69.5 + i * 0.3, 0, -10, 0.05, 0.45, i, 'oleander');
      tuft(beds, 71.2, 0.05 + i * 0.36, -10, 0.24, 0.45, i, 'ivy');
      tuft(beds, 72 + i * 0.5, 0, -10, 0.2, 0.5, i, 'oleander');
      tuft(beds, 74.8, 0.2 + i * 0.26, -10, 0.25, 0.36, i, 'plane');
    }
    emitLeaves(d, beds);
    game.scene.add(b.build('greenery'));
    game.time.totalHours = Number(q.get('hour') ?? 10);
    installSky(game);
    const rig = game.getSystem('cameraRig');
    if (rig) game.removeSystem(rig);
    vegetation(game);
    await whenTexturesLoaded().catch(() => {});
    game.scene.add(trees.build());
    let forceFar = false;
    game.addSystem({ name: 'trees', priority: 104, lateUpdate: () => trees.update(game.camera, 1, forceFar) });
    const cam = (a: number[], l: number[], fov = 60) => {
      game.camera.fov = fov;
      game.camera.updateProjectionMatrix();
      game.camera.position.set(a[0], a[1], a[2]);
      game.camera.lookAt(l[0], l[1], l[2]);
      game.camera.updateMatrixWorld(true);
      player.teleport({ x: l[0], y: 0.05, z: l[2] + 3 }, 0);
      trees.update(game.camera, 1, true);
    };
    cam([-14, 3, 14], [10, 4, -30]);
    const tri = (gs: { geometry: THREE.BufferGeometry }[]) => gs.map((p) => (p.geometry.index?.count ?? p.geometry.getAttribute('position').count) / 3);
    (window as unknown as { __trees: unknown }).__trees = {
      cam, at: spot, layer: trees, far: (on: boolean) => { forceFar = on; },
      tris: () => Object.fromEntries(TREE_SPECIES.map((s) => [s, [0, 1, 2].map((v) => ({ near: tri(makeTree(s, v).near), far: tri(makeTree(s, v).far) }))])),
    };
  },
};
export default scene;
