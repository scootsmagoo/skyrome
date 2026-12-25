/** The lamp shop as a room (src/world/interiors/named/lucernaria.ts): who comes in with the player, and that they fit. */
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Game } from '../src/core/Game';
import { initPhysics, Layer } from '../src/core/Physics';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { CellCast } from '../src/world/interiors/named/cast';
import { LAMP_SHOP, lampShopCell, PLACES } from '../src/world/interiors/named/lucernaria';
import { addColliders, makeWorld } from './arch.walker';

beforeAll(initPhysics);

describe('the lamp shop', () => {
  it('has room for the house and a guest: everybody stands clear of the furniture and of each other', () => {
    const built = lampShopCell.build({ game: {} as Game, builder: () => new MeshBuilder() });
    const w = makeWorld(false);
    addColliders(w.physics, { colliders: built.colliders } as MeshBuilder);
    w.physics.step(1 / 60);
    const all = Object.entries(PLACES);
    for (const [name, p] of all) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const hit = w.physics.raycast({ x: p.position.x, y: 0.6, z: p.position.z }, { x: Math.cos(a), y: 0, z: Math.sin(a) }, 0.28, Layer.World);
        expect(hit, `${name} has something ${hit?.distance.toFixed(2)} m to the side`).toBeNull();
      }
      for (const [other, o] of all) if (o !== p) expect(Math.hypot(o.position.x - p.position.x, o.position.z - p.position.z), `${name} ~ ${other}`).toBeGreaterThan(1);
    }
  });

  function shop(column: boolean) {
    const at = new Map([['npc-helpis', new THREE.Vector3(1, 0, 1)]]);
    const log: string[] = [];
    let inside: string | null = LAMP_SHOP;
    const game = {
      time: { hour: 18 },
      quests: { status: () => ({ completed: column }) },
      interiors: { current: () => inside, spot: (_c: string, s: string) => ({ position: new THREE.Vector3().copy(PLACES[s].position as THREE.Vector3).setY(-250), heading: 0 }), cellAt: (p: { y: number }) => (p.y < -200 ? LAMP_SHOP : null) },
      population: {
        get: (id: string) => (at.has(id) ? { id, position: at.get(id)! } : undefined),
        stage: (id: string, x: number, z: number, _h: number, _l: unknown, y?: number) => (at.set(id, new THREE.Vector3(x, y ?? 0, z)), log.push(`in ${id}`), true),
        unstage: () => {},
        despawn: (n: { id: string }) => void (at.delete(n.id), log.push(`out ${n.id}`)),
      },
    } as unknown as Game;
    return { cast: new CellCast(game), log, leave: () => (inside = null) };
  }

  it('Helpis and Fuscus come in from the street with the player, and go out again after', () => {
    const w = shop(true);
    w.cast.update(1);
    expect(w.log).toEqual(['in npc-helpis', 'in npc-marius-fuscus']);
    w.leave();
    w.cast.update(1);
    expect(w.log.slice(2)).toEqual(['out npc-helpis', 'out npc-marius-fuscus']);
  });

  it('not before the Column is done: their chapters have them in the street', () => {
    const w = shop(false);
    w.cast.update(1);
    expect(w.log).toEqual([]);
  });
});
