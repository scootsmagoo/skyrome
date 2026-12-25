/**
 * Festus' funeral at the Capena Gate (mq-04 'funeral', the evening of 12 May): where everybody
 * stands, the bier, the wreath and the stone. The quest says which part it is ('wait' by the gate,
 * 'arch' half-way through with a cart in front, 'grave' by the Appian Way); this file only stages it.
 *
 * Positions are in the Porta Capena's own frame (landmarks/builders/palcirc-capena.ts): x to the
 * right of somebody walking out, the city at +z, the road out at -z. The night cart's oxen (world/landmarks/livestock.ts)
 * stand with their noses at about z = -6, x 0.4 to 1.6, so there is room to pass on the left (-x), which is
 * what Festus' father always said.
 *
 * Between 'wait' and 'arch' the player carries it (bier-carry.ts), with the group `carried` gives.
 */
import * as THREE from 'three';
import type { IdleLoop } from '../actors/Actor';
import type { Appearance } from '../actors/appearance';
import type { Game } from '../core/Game';
import { setTalkMark } from '../dialogue/cast';
import { animalNear } from '../npc/animals';
import { stage, unstage } from './director';
import { Tableau } from './tableau';

export type FunusPart = 'wait' | 'arch' | 'grave';

interface Place {
  x: number;
  z: number;
  /** Heading in the gate's frame: 0 faces the city, PI faces the road out. */
  face: number;
  loop?: IdleLoop;
}

const OUT = Math.PI;

/** Who stands where in each part (npc ids, and the two figures nobody has a name for). */
export const FUNUS_PLACES: Record<FunusPart, Record<string, Place>> = {
  wait: {
    'npc-marius-fuscus': { x: 0.5, z: 8.7, face: 0 },
    'npc-mardonius': { x: 0.7, z: 6.7, face: 0 },
    'npc-helpis': { x: 1.7, z: 9.7, face: -1.9 },
    'npc-gemellus': { x: -1.7, z: 6.6, face: 0.4 },
    aquarius: { x: -1.7, z: 6.6, face: 0.4 },
    tibicen: { x: 1.9, z: 7.6, face: -1.6 },
  },
  arch: {
    'npc-marius-fuscus': { x: 0.95, z: -6.1, face: OUT },
    'npc-gemellus': { x: 0.05, z: -6.1, face: OUT },
    aquarius: { x: 0.05, z: -6.1, face: OUT },
    'npc-mardonius': { x: 0.95, z: -3.6, face: OUT },
    'npc-helpis': { x: -1.3, z: -4.2, face: OUT },
    'npc-dromo': { x: -0.6, z: -7.9, face: 0 },
    tibicen: { x: 2.0, z: -4.4, face: OUT },
  },
  // The open corner on the right of the road, between the round bench and the baker's tomb (z -39 to -45):
  // the only ground by the gate that the city's blocks leave free.
  grave: {
    'npc-marius-fuscus': { x: 9.4, z: -41.1, face: 1.8, loop: 'work' },
    'npc-gemellus': { x: 9.6, z: -42.5, face: 0.75 },
    'npc-helpis': { x: 9.7, z: -39.5, face: -2.4 },
    'npc-dromo': { x: 7.9, z: -43.2, face: 2.6, loop: 'talk' },
    'npc-mardonius': { x: 9.3, z: -44.5, face: -0.8 },
    tibicen: { x: 7.8, z: -44.8, face: 0.4 },
    aquarius: { x: 10.8, z: -43.9, face: 0 },
    // If the brother didn't come home: by the baker's tomb, where he thinks he can't be seen.
    latens: { x: 11.6, z: -47.5, face: 0.2 },
  },
};

/** Where the player is put down at the start of a part (the back corner on the left; by the stone). */
export const FUNUS_PLAYER: Record<'arch' | 'grave', Place> = {
  arch: { x: 0.05, z: -3.6, face: OUT },
  grave: { x: 7.7, z: -40.4, face: 1.9 },
};

/** The bier (its middle) and the stone in each part. */
export const FUNUS_BIER: Record<FunusPart, { x: number; z: number; height: number }> = {
  wait: { x: -0.7, z: 8.0, height: 0.62 },
  arch: { x: 0.5, z: -4.85, height: 1.36 },
  grave: { x: 12.4, z: -41.9, height: 0.14 },
};
export const FUNUS_STONE: Record<'wait' | 'grave', Place> = {
  wait: { x: -2.1, z: 9.6, face: 1.2 },
  grave: { x: 10.5, z: -41.4, face: -1.5 },
};
/** The near ox of Dromo's cart: its head, the side it is seen from, and where it stands (between its feet). */
export const FUNUS_OX = { x: 0.45, z: -6.3, face: -Math.PI / 2, stands: { x: 0.45, z: -7.6 } };
/** Where the wreath lies on the bier (its own frame): on his chest; at the gate it has slid down to his feet. */
const WREATH = { chest: new THREE.Vector3(0, 0.26, 0.42), feet: new THREE.Vector3(0, 0.17, 0.95) };

/**
 * What the camera keeps out of, as balls (physics has only the cart): the two oxen under their yoke, and the bier
 * from end to end with its handles.
 */
const OXEN = [
  ...[0.45, 1.55].flatMap((x) => [-7.2, -7.8, -8.4].map((z) => ({ x, z, y: 1.15, r: 0.5 }))),
  // The yoke over their necks, and the pole between them.
  ...[0.1, 0.45, 1, 1.55, 1.9].map((x) => ({ x, z: -6.95, y: 1.5, r: 0.24 })),
  ...[-7.4, -7.9, -8.4].map((z) => ({ x: 1, z, y: 1.35, r: 0.24 })),
];
const solids = (part: FunusPart) => {
  const b = FUNUS_BIER[part];
  return [...OXEN, ...[-1.4, -0.95, -0.5, 0, 0.5, 0.95, 1.4].map((d) => ({ x: b.x, z: b.z + d, y: b.height + 0.1, r: 0.38 }))];
};

const above = (p: THREE.Vector3 | null, h: number) => p && p.setY(p.y + h);

/** Half the distance between the front bearers and the back ones. */
const HALF_CARRY = 1.25;

const GATE = 'porta-capena';
const UP = new THREE.Vector3(0, 1, 0);

/** A point of the gate's frame in the world, standing on the ground there; null until the gate is placed. */
export function gatePoint(game: Game, x: number, z: number): THREE.Vector3 | null {
  const lm = game.landmarks?.get(GATE);
  if (!lm) return null;
  const p = new THREE.Vector3(x, 0, z).applyAxisAngle(UP, lm.rotationY).add(lm.position);
  // From under the gate's vault inside the passage; from above head height on the road, which climbs.
  const from = z > -3.4 && z < 3.4 ? 3 : 7;
  p.y = game.physics?.groundHeight?.(p.x, p.z, lm.position.y + from, 14) ?? p.y;
  return p;
}

export function gateHeading(game: Game, face: number): number {
  return face + (game.landmarks?.get(GATE)?.rotationY ?? 0);
}

// ------------------------------------------------------------------ who has no name

const TIBICEN: Appearance = {
  sex: 'male', age: 'middle', build: 'slight', height: 1.63, skin: '#b07d58',
  hair: { style: 'receding', color: '#4a3424' }, beard: 'none',
  garments: [{ kind: 'tunica-long', color: '#b08a4a' }],
  footwear: 'soleae',
};
/** Gemellus, as far as anybody by the grave will say. */
const LATENS: Appearance = {
  sex: 'male', age: 'adult', build: 'average', height: 1.68, skin: '#c99a72',
  hair: { style: 'curly-short', color: '#2a1d14' }, beard: 'stubble',
  garments: [{ kind: 'tunica', color: '#d9d0bd' }, { kind: 'paenula', color: '#643c28' }],
  footwear: 'soleae',
};
const AQUARIUS: Appearance = {
  sex: 'male', age: 'adult', build: 'stocky', height: 1.58, skin: '#a87650',
  hair: { style: 'curly-short', color: '#1b1612' }, beard: 'short',
  garments: [{ kind: 'tunica-short', color: '#6f7a6a' }],
  footwear: 'barefoot',
};

// ------------------------------------------------------------------ the bier and the stone

const box = (w: number, h: number, d: number, m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

/** A ring of laurel in the xy plane: a thin twig and four rows of folded leaves, all lying the same way round. */
function wreathGeometry(radius: number): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  const tri = (c: THREE.Color, ...p: THREE.Vector3[]) => {
    for (const v of p) pos.push(v.x, v.y, v.z), col.push(c.r, c.g, c.b);
  };
  const LEAF = 92;
  const greens = ['#3f5a2b', '#557238', '#34492a', '#6d8148'].map((h) => new THREE.Color(h));
  const twig = new THREE.TorusGeometry(radius, 0.009, 4, 20).toNonIndexed().attributes.position;
  const brown = new THREE.Color('#4a3a26');
  for (let i = 0; i < twig.count; i++) pos.push(twig.getX(i), twig.getY(i), twig.getZ(i)), col.push(brown.r, brown.g, brown.b);
  for (let i = 0; i < LEAF; i++) {
    const a = (i / LEAF) * Math.PI * 2;
    const side = i * 2.4; // round the twig, by the golden angle
    const out = new THREE.Vector3(Math.cos(a), Math.sin(a), 0).multiplyScalar(Math.cos(side)).add(new THREE.Vector3(0, 0, Math.sin(side)));
    const along = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0);
    const dir = along.clone().addScaledVector(out, 0.55 + 0.2 * Math.sin(i * 5.1)).normalize();
    const wide = new THREE.Vector3().crossVectors(dir, out).normalize();
    const up = new THREE.Vector3().crossVectors(wide, dir);
    const long = 0.062 + 0.014 * Math.sin(i * 7.7);
    const base = new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0);
    const mid = base.clone().addScaledVector(dir, long * 0.45);
    const tip = base.clone().addScaledVector(dir, long).addScaledVector(up, -0.006);
    const c = greens[(i * 7) % greens.length];
    for (const s of [-1, 1]) {
      const edge = mid.clone().addScaledVector(wide, s * 0.013).addScaledVector(up, 0.006);
      if (s < 0) tri(c, base, mid, edge), tri(c, mid, tip, edge);
      else tri(c, base, edge, mid), tri(c, mid, edge, tip);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A board on two poles, somebody under a brown cloak, and a wreath. Feet first: +z is the way out. */
function buildBier() {
  const g = new THREE.Group();
  g.name = 'funus-bier';
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4d30', roughness: 0.9 });
  const cloak = new THREE.MeshStandardMaterial({ color: '#643c28', roughness: 1 });
  const leaf = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
  const board = box(0.62, 0.05, 1.95, wood);
  g.add(board);
  const poleGeo = new THREE.CylinderGeometry(0.032, 0.032, 3.0, 8).rotateX(Math.PI / 2);
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(poleGeo, wood);
    pole.position.set(s * 0.34, -0.04, 0);
    g.add(pole);
  }
  // The body, under the cloak: feet, legs, chest, head.
  const lump = (rx: number, ry: number, rz: number, z: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), cloak);
    m.scale.set(rx, ry, rz);
    m.position.set(0, 0.02, z);
    g.add(m);
  };
  lump(0.15, 0.24, 0.13, 0.78);
  lump(0.2, 0.17, 0.6, 0.35);
  lump(0.27, 0.23, 0.45, -0.3);
  lump(0.13, 0.22, 0.17, -0.76);
  const wreath = new THREE.Mesh(wreathGeometry(0.145), leaf);
  wreath.rotation.x = Math.PI / 2;
  wreath.position.copy(WREATH.chest);
  g.add(wreath);
  const trestles = new THREE.Group();
  for (const z of [-0.7, 0.7]) {
    const top = box(0.8, 0.06, 0.08, wood);
    top.position.set(0, -0.1, z);
    trestles.add(top);
    for (const s of [-1, 1]) {
      const leg = box(0.05, 0.56, 0.05, wood);
      leg.position.set(s * 0.32, -0.36, z);
      leg.rotation.z = s * 0.14;
      trestles.add(leg);
    }
  }
  g.add(trestles);
  g.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return { group: g, wreath, trestles };
}

/** FESTV: he began at the left-hand edge, in good big letters. */
function stoneFace(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 320;
  const x = cv.getContext('2d');
  if (!x) return null;
  x.fillStyle = '#cfc6b2';
  x.fillRect(0, 0, 256, 320);
  x.font = '700 74px "Times New Roman", Georgia, serif';
  x.textBaseline = 'middle';
  const letters = 'FESTV';
  let at = 14;
  for (const l of letters) {
    x.fillStyle = '#efe8d8';
    x.fillText(l, at + 2, 92);
    x.fillStyle = '#5d5142';
    x.fillText(l, at, 90);
    at += x.measureText(l).width + 1;
  }
  x.strokeStyle = 'rgba(93,81,66,.45)';
  x.beginPath();
  x.moveTo(8, 128);
  x.lineTo(248, 128);
  x.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildStone() {
  const g = new THREE.Group();
  g.name = 'funus-stone';
  const side = new THREE.MeshStandardMaterial({ color: '#c4bba6', roughness: 0.95 });
  const map = stoneFace();
  const front = map ? new THREE.MeshStandardMaterial({ map, roughness: 0.95 }) : side;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.7, 0.12), [side, side, side, side, front, side]);
  m.position.y = 0.35;
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return g;
}

/** An egg and the end of a loaf. */
function buildEgg() {
  const g = new THREE.Group();
  g.name = 'funus-egg';
  const egg = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), new THREE.MeshStandardMaterial({ color: '#e9dcc4', roughness: 0.6 }));
  egg.scale.set(1, 1, 1.32);
  egg.position.y = 0.024;
  const bread = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#9a6a38', roughness: 1 }));
  bread.scale.set(1, 0.75, 0.8);
  bread.position.set(0.13, 0, 0.03);
  g.add(egg, bread);
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

function dispose(o: THREE.Object3D) {
  o.removeFromParent();
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      (mat as THREE.MeshStandardMaterial).map?.dispose();
      mat.dispose();
    }
  });
}

// ------------------------------------------------------------------ the stage

export interface Funus {
  readonly part: FunusPart | null;
  /** Put everybody and everything in their places. False while the gate is not in the world. */
  set(part: FunusPart, who: { gemellus: boolean; wreath: boolean }): boolean;
  /** The ox has it in its mouth; and then it has had it. */
  eatWreath(): void;
  /** Helpis puts the egg on the nearest ledge to her. */
  layEgg(): void;
  /** Where the bier is, for the prompt on it; null when there is none. */
  bier(): THREE.Vector3 | null;
  /** The bier off its trestles, for whoever carries it (bier-carry.ts); null when there is none. */
  carried(): THREE.Group | null;
  /** Give one of them back to their own life before the rest (mq-05 wants Mardonius). */
  release(id: string): void;
  dispose(): void;
}

const NAMED = ['npc-marius-fuscus', 'npc-helpis', 'npc-mardonius', 'npc-dromo', 'npc-gemellus'];

export function createFunus(game: Game): Funus {
  let part: FunusPart | null = null;
  let tableau: Tableau | null = null;
  let bier: ReturnType<typeof buildBier> | null = null;
  let stone: THREE.Group | null = null;
  let egg: THREE.Group | null = null;
  let offNoGo: (() => void) | null = null;
  let offEating: (() => void) | null = null;
  let offMarks: (() => void)[] = [];
  const released = new Set<string>();

  const ring = (): (() => void) | null => {
    const pop = (game as unknown as { population?: { addNoGo?(t: (x: number, z: number) => boolean): () => void } }).population;
    const c = part ? gatePoint(game, FUNUS_BIER[part].x, FUNUS_BIER[part].z) : null;
    return c ? (pop?.addNoGo?.((x, z) => Math.hypot(x - c.x, z - c.z) < 5) ?? null) : null;
  };

  /** Names the dialogue uses for people and things of the scene (dialogue/cast.ts). */
  const putMarks = (next: FunusPart) => {
    for (const off of offMarks) off();
    offMarks = [
      setTalkMark(game, 'Flute-player', { actor: 'tableau:tibicen' }),
      setTalkMark(game, 'cloak', { actor: 'tableau:latens', fixed: true }),
      setTalkMark(game, 'ox', { at: () => above(gatePoint(game, FUNUS_OX.x, FUNUS_OX.z), 1.35), size: 1.1, from: gateHeading(game, FUNUS_OX.face) }),
      ...solids(next).map((o, i) => setTalkMark(game, `solid-${i}`, { at: () => above(gatePoint(game, o.x, o.z), o.y), solid: o.r })),
      setTalkMark(game, 'stone', { at: () => (stone?.visible ? above(stone.position.clone(), 0.42) : null), size: 1, from: next === 'arch' ? undefined : gateHeading(game, FUNUS_STONE[next].face) }),
      setTalkMark(game, 'egg', { at: () => (egg ? above(egg.position.clone(), 0.05) : null), size: 0.9 }),
    ];
    // Under the bier they can turn their heads and nothing else.
    if (next === 'arch') for (const id of ['npc-marius-fuscus', 'npc-gemellus', 'npc-mardonius', 'tableau:aquarius']) offMarks.push(setTalkMark(game, id, { actor: id, fixed: true }));
  };

  return {
    get part() {
      return part;
    },

    set(next, who) {
      if (!gatePoint(game, 0, 0)) return false;
      part = next;
      const places = FUNUS_PLACES[next];
      for (const id of NAMED) {
        const pl = places[id];
        const p = pl && (id !== 'npc-gemellus' || who.gemellus) ? gatePoint(game, pl.x, pl.z) : null;
        if (p) stage(game, id, p, gateHeading(game, pl.face), pl.loop ?? 'stand');
        else if (id !== 'npc-gemellus' || who.gemellus) unstage(game, id);
      }
      tableau?.dispose();
      tableau = new Tableau(game);
      const figure = (id: string, appearance: Appearance) => {
        const pl = places[id];
        const p = gatePoint(game, pl.x, pl.z);
        return p ? tableau!.add({ id, appearance, x: p.x, y: p.y, z: p.z, heading: gateHeading(game, pl.face), loop: 'stand' }) : null;
      };
      const player = figure('tibicen', TIBICEN);
      const hand = (player?.avatar as { getSocket?(n: string): THREE.Object3D } | null | undefined)?.getSocket?.('handR');
      if (hand) {
        // The double pipe, in one hand while he waits to be told.
        const m = new THREE.MeshStandardMaterial({ color: '#8a6a3c', roughness: 0.6 });
        for (const s of [-1, 1]) {
          const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.42, 8), m);
          pipe.position.set(s * 0.016, 0.06, 0.03);
          hand.add(pipe);
        }
      }
      // The water man takes the fourth corner when the brother isn't there to.
      if (!who.gemellus) figure('aquarius', AQUARIUS);
      if (!who.gemellus && next === 'grave') figure('latens', LATENS);
      putMarks(next);

      if (game.scene?.add) {
        if (!bier) game.scene.add((bier = buildBier()).group);
        const b = FUNUS_BIER[next];
        const front = gatePoint(game, b.x, b.z - HALF_CARRY)!;
        const back = gatePoint(game, b.x, b.z + HALF_CARRY)!;
        bier.group.position.set((front.x + back.x) / 2, (front.y + back.y) / 2 + b.height, (front.z + back.z) / 2);
        bier.group.rotation.set(-Math.atan2(front.y - back.y, 2 * HALF_CARRY), gateHeading(game, OUT), 0, 'YXZ');
        if (bier.trestles.parent === bier.group) bier.trestles.visible = next === 'wait';
        offEating?.();
        bier.wreath.visible = who.wreath;
        bier.wreath.position.copy(next === 'arch' ? WREATH.feet : WREATH.chest);
        bier.wreath.rotation.set(next === 'arch' ? -0.35 : Math.PI / 2, 0, 0); // on his chest; or stood up against his feet
        if (next !== 'arch') {
          if (!stone) game.scene.add((stone = buildStone()));
          const s = FUNUS_STONE[next];
          const at = gatePoint(game, s.x, s.z)!;
          stone.position.set(at.x, at.y - (next === 'grave' ? 0.08 : 0), at.z);
          stone.rotation.set(next === 'wait' ? -0.12 : 0, gateHeading(game, s.face), next === 'grave' ? 0.05 : 0, 'YXZ');
          stone.visible = true;
        } else if (stone) stone.visible = false;
      }
      offNoGo?.();
      offNoGo = ring();
      return true;
    },

    eatWreath() {
      const w = bier?.wreath;
      if (!w || !w.visible) return;
      const stands = gatePoint(game, FUNUS_OX.stands.x, FUNUS_OX.stands.z);
      const ox = stands && typeof requestAnimationFrame === 'function' ? animalNear('ox', stands, 1.5) : null;
      if (!ox) {
        w.visible = false; // Nobody there to see it (or no ox): it is eaten all the same.
        return;
      }
      // The world stands still in a conversation. This one goes on: it stretches out its neck, takes the wreath, and
      // draws back with it hanging from its mouth, and there is less and less of it.
      const home = bier!.group;
      const t0 = performance.now();
      let frame = 0;
      let has = false;
      ox.directed = true;
      ox.reach(w.getWorldPosition(new THREE.Vector3()));
      const step = () => {
        const t = (performance.now() - t0) / 1000;
        if (!has && t > 1.8) {
          has = true;
          ox.mouth.add(w);
          w.position.set(0, -0.125, 0.01);
          w.rotation.set(0, Math.PI / 2 - 0.4, 0.15); // the ring is seen from the side the camera is on
          ox.reach(null);
          ox.chew(9);
        }
        if (has) w.scale.setScalar(Math.max(0.05, 1 - Math.max(0, t - 4) / 5));
        if (t > 9) return offEating?.();
        game.invalidate?.();
        frame = requestAnimationFrame(step);
      };
      offEating = () => {
        offEating = null;
        cancelAnimationFrame(frame);
        ox.reach(null);
        ox.directed = false;
        w.visible = false;
        w.scale.setScalar(1);
        home.add(w);
      };
      step();
    },

    layEgg() {
      const from = game.actors?.get?.('npc-helpis')?.position;
      if (!from || egg || !game.scene?.add) return;
      // The nearest thing by her that is between knee and chest high; the ground if there is none.
      let best: THREE.Vector3 | null = null;
      for (let r = 0.6; r <= 3 && !best; r += 0.3)
        for (let a = 0; a < 16 && !best; a++) {
          const x = from.x + Math.cos((a / 8) * Math.PI) * r;
          const z = from.z + Math.sin((a / 8) * Math.PI) * r;
          const y = game.physics?.groundHeight?.(x, z, from.y + 2, 4);
          if (y != null && y > from.y + 0.35 && y < from.y + 1.3) best = new THREE.Vector3(x, y, z);
        }
      egg = buildEgg();
      egg.position.copy(best ?? new THREE.Vector3(from.x + 0.5, from.y, from.z));
      game.scene.add(egg);
    },

    bier() {
      if (!part) return null;
      const p = gatePoint(game, FUNUS_BIER[part].x, FUNUS_BIER[part].z);
      return p ? p.setY(p.y + FUNUS_BIER[part].height) : null;
    },

    carried() {
      if (!bier || !part || part === 'grave') return null;
      // The trestles stay where they are.
      if (bier.trestles.parent === bier.group && bier.trestles.visible) game.scene.attach(bier.trestles);
      return bier.group;
    },

    release(id) {
      unstage(game, id);
      released.add(id);
    },

    dispose() {
      offEating?.();
      part = null;
      for (const id of NAMED) if (!released.has(id)) unstage(game, id);
      tableau?.dispose();
      tableau = null;
      if (bier) for (const o of [bier.group, bier.trestles]) dispose(o);
      if (stone) dispose(stone);
      if (egg) dispose(egg);
      egg = null;
      for (const off of offMarks) off();
      offMarks = [];
      bier = null;
      stone = null;
      offNoGo?.();
      offNoGo = null;
    },
  };
}
