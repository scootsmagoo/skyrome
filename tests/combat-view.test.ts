/** The fight camera keeps player and foe in the picture, walls or not (src/combat/fightView.ts, PeopleFade.ts). */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { chooseShot, lookFrom, pastPlayer, SHOT, viewDown, type P3, type ShotRays, type ShotScene } from '../src/combat/fightView';
import { FADE, PeopleFade, besideLine, nearSolid } from '../src/combat/PeopleFade';
import { shoulderOut } from '../src/player/CameraRig';
import type { Actor } from '../src/actors/Actor';
import { FightCamera } from '../src/combat/FightCamera';
import type { CombatCore } from '../src/combat/CombatCore';
import type { Combatant } from '../src/combat/Combatant';
import type { Game } from '../src/core/Game';
import type { CameraRig } from '../src/player/CameraRig';

const player: P3 = { x: 0, y: 0, z: 0 };
/** The foe 1.8 m to the north: a camera with yaw 0 looks from the player to him. */
const scene = (o: Partial<ShotScene> = {}): ShotScene => ({ player, foe: { x: 0, y: 0, z: -1.8 }, side: 0.62, pivot: 1.55, dist: 3.9, halfV: 0.55, halfH: 0.8, up: SHOT.up, ...o });

/** Solid boxes: [x0, x1, y0, y1, z0, z1]. */
type Box = [number, number, number, number, number, number];
const hit = (boxes: Box[], a: P3, d: P3, max: number) => {
  let best = max;
  for (const b of boxes) {
    let t0 = 0;
    let t1 = best;
    for (const [o, v, lo, hi] of [[a.x, d.x, b[0], b[1]], [a.y, d.y, b[2], b[3]], [a.z, d.z, b[4], b[5]]]) {
      if (Math.abs(v) < 1e-9) {
        if (o < lo || o > hi) t1 = -1;
        continue;
      }
      const p = (lo - o) / v;
      const q = (hi - o) / v;
      t0 = Math.max(t0, Math.min(p, q));
      t1 = Math.min(t1, Math.max(p, q));
    }
    if (t1 >= t0) best = Math.min(best, t0);
  }
  return best;
};
const rays = (boxes: Box[], side = 0.62): ShotRays => ({
  shoulder: (yaw, up, k) => k * Math.min(Math.abs(side) * shoulderOut(up - 0.2), Math.max(0, hit(boxes, { x: 0, y: 1.55, z: 0 }, { x: Math.cos(yaw) * k, y: 0, z: -Math.sin(yaw) * k }, 0.84) - 0.22)),
  free: (a, d, max) => Math.min(max, hit(boxes, a, d, max + 0.22) - 0.22),
  clear: (a, b) => {
    const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    return hit(boxes, a, { x: (b.x - a.x) / l, y: (b.y - a.y) / l, z: (b.z - a.z) / l }, l) > l - 0.3;
  },
});
const high = 9;

describe('the fight camera', () => {
  it('straight behind the player the foe is hidden; a little to the side and above he is not', () => {
    expect(pastPlayer({ x: 0, y: 1.8, z: 3.9 }, player, { x: 0, y: 0, z: -1.8 })).toBe(0);
    const s = scene();
    expect(lookFrom(s, rays([]), 0.35, SHOT.up).foe).toBeGreaterThanOrEqual(0.75);
  });

  it('leaves the ordinary view alone in the open, on either shoulder and on an upright phone', () => {
    expect(chooseShot(scene(), rays([]), 0.35, null)).toBeNull();
    expect(chooseShot(scene({ side: -0.62 }), rays([], -0.62), -0.35, null)).toBeNull();
    expect(chooseShot(scene({ up: SHOT.upPortrait, halfH: 0.28 }), rays([]), 0.35, null)).toBeNull();
  });

  it('a man half behind the corner of a pier, or at the edge of a narrow phone, is not yet seen', () => {
    // A pier between the camera and the foe: as it comes further across he goes from seen to half seen to hidden.
    const s = scene({ foe: { x: -1.2, y: 0, z: -4 }, halfH: 0.8 });
    const foe = [0.6, 0.4, 0.2, 0, -0.2, -0.4, -0.6, -0.8, -1].map((x) => lookFrom(s, rays([[x, 4, 0, high, -2.4, -1.4]]), 0, SHOT.up).foe);
    expect(foe[0]).toBe(1);
    expect(foe.some((v) => v > 0.5 && v < 0.75)).toBe(true);
    expect(foe.at(-1)).toBeLessThan(0.3);
    // On an upright phone the turn that puts him near the edge of the picture is already too much.
    const phone = scene({ up: SHOT.upPortrait, halfH: 0.28, side: 0.4 });
    const far = [...Array(60)].map((_, k) => k / 40).filter((off) => lookFrom(phone, rays([], 0.4), off, SHOT.upPortrait).foe > 0).at(-1)!;
    expect(far).toBeLessThan(0.9);
  });

  const places: Record<string, Box[]> = {
    'a wall at his back': [[-20, 20, 0, high, 0.6, 2]],
    'a corner behind him': [[-20, 20, 0, high, 0.7, 2], [0.8, 3, 0, high, -20, 20]],
    'an alley 1.8 m wide': [[-20, -0.9, 0, high, -20, 20], [0.9, 20, 0, high, -20, 20]],
    'an alley with its end behind him': [[-20, -0.9, 0, high, -20, 20], [0.9, 20, 0, high, -20, 20], [-20, 20, 0, high, 0.7, 2]],
    'a low room': [[-20, 20, 2.7, 4, -20, 20], [-20, 20, 0, 3, 0.7, 2]],
  };
  for (const [name, boxes] of Object.entries(places))
    it(`sees both with ${name}`, () => {
      const got = chooseShot(scene(), rays(boxes), 0.35, null);
      const l = lookFrom(scene(), rays(boxes), got?.off ?? 0.35, got?.up ?? SHOT.up, got?.side);
      expect(l.foe).toBeGreaterThanOrEqual(0.75);
      expect(l.me).toBeGreaterThan(name === 'a low room' ? 0.5 : 0.8);
    });

  it('steps round to the open side when there is one', () => {
    // A pier behind the right shoulder only.
    const got = chooseShot(scene(), rays([[0.3, 2.5, 0, high, 0.6, 2]]), 0.35, null)!;
    expect([got.off < 0, got.side, got.dist > 1.5, got.up <= 0.6]).toEqual([true, -1, true, true]);
  });

  it('stays with the shot it has found while that one is good, and comes back when there is room to spare', () => {
    const wall = (z: number): Box[] => [[-20, 20, 0, high, z, z + 1]];
    const got = chooseShot(scene(), rays(wall(0.6)), 0.35, null)!;
    // Along the wall, not down from the sky.
    expect([Math.abs(got.off) > 0.7, got.up <= 0.6]).toEqual([true, true]);
    const still = chooseShot(scene(), rays(wall(0.7)), 0.35, got)!;
    expect([still.off, still.up]).toEqual([got.off, got.up]);
    expect(chooseShot(scene(), rays(wall(6)), 0.35, got)).toBeNull();
  });

  it('looks down no further than keeps the foe\'s head in the picture', () => {
    const cam = { x: 0.3, y: 3.4, z: 0.4 };
    const down = viewDown(cam, player, { x: 0, y: 0, z: -2 }, 0.55);
    expect(Math.atan2(cam.y - 1.7, 2.4)).toBeGreaterThan(down - 0.55);
  });
});

describe('the camera at work', () => {
  it('a wall at the player\'s back: round to the side of the fight, low, while the body goes on facing the foe', () => {
    const boxes: Box[] = [[-20, 20, 0, high, 0.6, 2]];
    const p = { viewMode: 'third', position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0.2, pitch: -0.2, zoom: 3.4, stanceTurn: 0 };
    const game = {
      player: p,
      elapsed: 0,
      input: { lookActive: false },
      camera: new THREE.PerspectiveCamera(60, 1.6),
      physics: {
        raycast: (a: P3, d: P3, max: number) => {
          const t = hit(boxes, a, d, max);
          return t < max ? { distance: t } : null;
        },
      },
    };
    game.camera.position.set(0, 2, 0.4);
    const me = { active: true, drawn: true, position: p.position } as unknown as Combatant;
    const foe = { id: 'foe', active: true, target: me, position: new THREE.Vector3(0, 0, -1.8), body: { height: 1.8 }, attacking: () => false } as unknown as Combatant;
    const core = { playerInCombat: true, list: [me, foe] } as unknown as CombatCore;
    const rig = { shoulderSide: 1, shoulderLent: 0, shoulderExtra: 0.38, currentDist: 2.4, framingDistance: 0, lift: 0, tilt: 0 };
    const view = new FightCamera(game as unknown as Game, core, { orbit: () => 1, struck: () => null });
    let fastest = 0;
    for (let i = 0; i < 150; i++) {
      const was = p.yaw;
      game.elapsed += 1 / 60;
      view.update(1 / 60, rig as unknown as CameraRig, me, null);
      fastest = Math.max(fastest, Math.abs(p.yaw - was) * 60);
    }
    expect(Math.abs(p.yaw)).toBeGreaterThan(0.7);
    expect(rig.lift).toBeLessThan(0.45);
    expect(fastest).toBeLessThan(1.6);
    // The stance's heading is the camera's plus this: straight at him.
    expect(p.yaw + p.stanceTurn).toBeCloseTo(0, 1);
    // The fight over, the body is the camera's again.
    (foe as { active: boolean }).active = false;
    for (let i = 0; i < 90; i++) view.update(1 / 60, rig as unknown as CameraRig, me, null);
    expect(p.stanceTurn).toBe(0);
    expect(rig.shoulderLent).toBe(0);
  });
});

describe('people in the way of a fight', () => {
  const person = (x: number, z: number) => {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
    return { root, avatar: {} } as unknown as Actor;
  };
  const eye = { x: 0, y: 2.4, z: 4 };

  it('go see-through between the camera and the fight, and come back', () => {
    const f = new PeopleFade();
    const you = person(0, 0);
    const foe = person(0.6, -1.8);
    const inWay = person(0.15, 1.6);
    const aside = person(2.5, 0);
    const mesh = inWay.root.children[0] as THREE.Mesh;
    for (let i = 0; i < 60; i++) f.update(1 / 60, eye, you.root, foe.root, [foe, inWay, aside]);
    expect(inWay.root.userData.fade).toBeLessThan(0.3);
    expect(foe.root.userData.fade).toBeUndefined();
    expect(aside.root.userData.fade).toBeUndefined();
    expect(Object.hasOwn(mesh, 'onBeforeRender')).toBe(true);
    for (let i = 0; i < 90; i++) f.update(1 / 60, eye, you.root, null, []);
    expect(f.active).toBe(false);
    expect(Object.hasOwn(mesh, 'onBeforeRender')).toBe(false);
    expect(mesh.renderOrder).toBe(0);
  });

  it('with no fight on, only the lens matters: who stands in it, and the player with it in his back', () => {
    const f = new PeopleFade();
    const you = person(0, 0);
    const close = person(0.5, 1.2);
    const passing = person(0.2, -1.5);
    const run = (z: number) => { for (let i = 0; i < 90; i++) f.update(1 / 60, { x: 0.3, y: 1.6, z }, you.root, null, [you, close, passing]); };
    run(3);
    expect(f.active).toBe(false);
    run(0.9);
    expect(close.root.userData.fade).toBeLessThan(0.1);
    expect(passing.root.userData.fade).toBeUndefined();
    expect(you.root.userData.fade ?? 1).toBeGreaterThan(0.6);
    // Pushed right into him by a wall: gone, not a picture of the inside of his head.
    run(0.1);
    expect(you.root.userData.fade).toBeLessThan(0.05);
    run(3);
    expect(f.active).toBe(false);
  });

  it('nobody is drawn solid right in front of the lens', () => {
    expect(nearSolid(0.6)).toBe(0);
    expect(nearSolid(1.05)).toBeLessThan(0.6);
    expect(nearSolid(FADE.near)).toBe(1);
    // The lens above somebody's head is as near as its height over it.
    expect(besideLine({ x: 0, y: 2.75, z: 0 }, { x: 0, y: 2.75, z: 0 }, { x: 0, y: 0, z: 0 })).toBeCloseTo(1);
  });
});
