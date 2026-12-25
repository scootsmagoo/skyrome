/**
 * The animals by themselves: every kind and coat standing in a row on paving, one of each walking a circle, one feeding;
 * and at their work: a yoked pair, a mule in the shafts, the mill, a few lying down (x from 13 on). After dark, torches.
 *
 * URL options: &hour=<0-24> · &kind=ox|mule|dog (only that one). window.__animals for shot.mjs evals:
 * cam([x,y,z],[x,y,z],fov?) · hold(seconds) stops the animals' clock there · all: { name, animal } · tall() triangles.
 */
import * as THREE from 'three';
import type { Game } from '../core/Game';
import { getMaterial } from '../gfx/materials';
import { Quadruped, animalClock, type AnimalKind } from '../npc/animals';
import { COATS } from '../npc/animals/coat';
import { WorldRegistry } from '../world/WorldRegistry';
import { installSky } from '../world/sky';
import { Draw } from '../arch/fabric/draw';
import { CART_FOR, placeProp } from '../arch/props';
import { MeshBuilder } from '../gfx/MeshBuilder';
import { makeCart, makeMill } from '../npc/props';
import { Livestock } from '../world/landmarks/livestock';
import { putBulla } from '../quests/content/misc-hilara';
import { setupPlayer } from './common';
import type { SceneDef } from './types';

const scene: SceneDef = {
  title: 'Animals',
  description: 'Ox, mule and dog: coats, gaits, habits',
  setup(game: Game) {
    const q = new URLSearchParams(location.search);
    game.world = game.addSystem(new WorldRegistry(game));
    const g = new THREE.PlaneGeometry(120, 120, 60, 60).rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 120, uv.getY(i) * 120);
    const floor = new THREE.Mesh(g, getMaterial('paving_basalt'));
    floor.receiveShadow = true;
    game.scene.add(floor);
    game.physics.addBox({ x: 0, y: -0.5, z: 0 }, { x: 60, y: 0.5, z: 60 });
    const player = setupPlayer(game, new THREE.Vector3(0, 0.05, 30), Math.PI);
    player.root.visible = false;
    game.time.totalHours = Number(q.get('hour') ?? 10);
    installSky(game);
    const rig = game.getSystem('cameraRig');
    if (rig) game.removeSystem(rig);

    const all: { name: string; animal: Quadruped }[] = [];
    const walkers: { a: Quadruped; x: number; z: number; r: number; v: number; t: number }[] = [];
    const only = q.get('kind');
    (['ox', 'mule', 'dog'] as AnimalKind[]).forEach((kind, row) => {
      if (only && only !== kind) return;
      const z = row * -9;
      COATS[kind].forEach((_, i) => {
        const a = new Quadruped(kind, { coat: i, seed: 11 + i * 3, feeding: i === 3, harness: kind === 'mule' && i !== 2 });
        a.root.position.set(i * (kind === 'dog' ? 1 : 1.7), 0, z);
        a.root.rotation.y = 0;
        game.scene.add(a.root);
        all.push({ name: `${kind}-${i}`, animal: a });
      });
      const w = new Quadruped(kind, { coat: 0, seed: 5 });
      game.scene.add(w.root);
      all.push({ name: `${kind}-walk`, animal: w });
      walkers.push({ a: w, x: -6, z, r: 3, v: kind === 'dog' ? 2.2 : 1.25, t: 0 });
    });
    // Hilara, the barber's Molossian, with her bulla.
    const hilara = new Quadruped('dog', { size: 1.5, coat: 1 });
    hilara.root.position.set(6, 0, -18);
    putBulla(hilara, 1.5);
    game.scene.add(hilara.root);
    all.push({ name: 'hilara', animal: hilara });
    // At work. The yoked pair faces +z with its cart behind.
    const b = new MeshBuilder();
    const d = new Draw(b);
    const stock = new Livestock();
    const cart = d.at(15, 0, -4, Math.PI);
    placeProp(cart, 'cart', 0, 0, 0, 0, { variant: CART_FOR.pair });
    stock.yoked(cart, 0.55, -3.4);
    stock.add(d, 'ox', 20, 0, 0, Math.PI, { stance: 'lie', coat: 2 });
    stock.add(d, 'ox', 23, 0, 0, Math.PI, { stance: 'feed', coat: 4, size: 0.9 });
    stock.add(d, 'dog', 20, 0, 2.2, Math.PI, { stance: 'lie', coat: 0 });
    const built = b.build('animals-work');
    stock.on(built, 'work');
    game.scene.add(built);
    const mc = makeCart('marble');
    mc.group.position.set(27, 0, -3);
    const mule = new Quadruped('mule', { coat: 0 });
    mule.root.position.set(0, 0, 3.1);
    mc.group.add(mule.root);
    const mill = makeMill();
    mill.group.position.set(32, 0, -1);
    game.scene.add(mc.group, mill.group);
    all.push({ name: 'cart-mule', animal: mule });
    const hour = Number(q.get('hour') ?? 10);
    if (hour < 6 || hour > 19)
      for (const [x, z] of [[2, 2.8], [2, -6.2], [2, -15.5], [17, 2.5], [29, 2.5]]) {
        const l = new THREE.PointLight(0xff9329, 16, 13);
        l.position.set(x, 2.6, z);
        game.scene.add(l);
      }
    game.addSystem({
      name: 'animals-walk',
      priority: 10,
      update(dt: number) {
        mill.animate(dt);
        for (const w of walkers) {
          w.t += (dt * w.v) / w.r;
          w.a.root.position.set(w.x + Math.cos(w.t) * w.r, 0, w.z - Math.sin(w.t) * w.r);
          w.a.root.rotation.y = w.t + Math.PI;
        }
      },
    });
    const real = animalClock.now;
    const api = {
      all, walkers, Quadruped, THREE,
      cam(a: number[], b: number[], fov = 40) {
        game.camera.fov = fov;
        game.camera.updateProjectionMatrix();
        game.camera.position.set(a[0], a[1], a[2]);
        game.camera.lookAt(b[0], b[1], b[2]);
        game.camera.updateMatrixWorld(true);
        game.invalidate();
      },
      hold(t: number | null) {
        animalClock.now = t === null ? real : () => t;
      },
    };
    (window as unknown as { __animals: typeof api }).__animals = api;
    api.cam([4, 2.2, 7], [2, 0.9, 0]);
  },
};
export default scene;
