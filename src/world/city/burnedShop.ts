/**
 * The burned shop of chapter 2, in the row on the Vicus Tuscus (`BURNED_SHOP` in data.ts has its place and frame): a shell
 * without a roof or an upper floor. Its two shop fronts stand open to the street, the back wall is still taller than a man
 * and has a doorway to the yard, and a passage beside the shell goes round to it: somebody can stand behind the back wall
 * and listen, and go in at the front while the Mouse looks at the yard (src/content/burned-shop.ts plays there).
 *
 * Frame: x along the street, z in from it, floor y = 0, as `shopPoint(x, z)`. Built with the street cells.
 */
import * as THREE from 'three';
import { Rng } from '../../core/Rng';
import { Draw } from '../../arch/fabric/draw';
import { sootRun } from '../../arch/fabric/stains';
import { groundIn, placeProp } from '../../arch/props/props';
import type { MeshBuilder } from '../../gfx/MeshBuilder';
import type { MaterialId } from '../../gfx/materialIds';
import { BURNED_SHOP, shopPoint } from './data';

type HeightFn = (x: number, z: number) => number;

const TH = 0.5;
/** Below the floor: the shell's footing. */
const FOOT = -0.6;

/** The shop's frame in the world, its floor on the ground at the middle of the room. */
export function shopFrame(b: MeshBuilder, H: HeightFn): Draw {
  const { o, u } = BURNED_SHOP;
  const [cx, cz] = shopPoint(0, BURNED_SHOP.d / 2);
  return new Draw(b).at(o[0], H(cx, cz), o[1], Math.atan2(-u[1], u[0]));
}

/** Heights along a broken wall: [distance, height] corners, straight between them. */
type Profile = readonly (readonly [number, number])[];
const along = (p: Profile, s: number) => {
  for (let i = 0; i + 1 < p.length; i++) if (s <= p[i + 1][0]) {
    const [a, ha] = p[i], [b, hb] = p[i + 1];
    return ha + ((hb - ha) * (s - a)) / (b - a || 1);
  }
  return p[p.length - 1][1];
};

/**
 * A wall the fire has left, along +x of `f` from 0 to `len`, its faces at z = ±TH/2: the top broken off in steps of a few
 * courses, bare brick where the plaster went with it, plaster below and black above the line the smoke stood at (`soot`, a
 * height for the face at −z and one for the other), with the soot thinning out in runs below it.
 */
export function brokenWall(f: Draw, len: number, top: Profile, plaster: MaterialId, soot: readonly [number, number], rng: Rng) {
  const n = Math.max(2, Math.round(len / 0.42)), w = len / n;
  const h: number[] = [];
  for (let i = 0; i < n; i++) h.push(Math.max(0.35, Math.round((along(top, (i + 0.5) * w) + rng.range(-0.22, 0.22)) / 0.17) * 0.17));
  const quad = (mat: MaterialId, z: number, xa: number, xb: number, ya: number, yb: number, ta: number, tb: number) => {
    // (bottom at ya, yb; top at ta, tb; seen from the wall's own side)
    if (ta - ya < 0.01 && tb - yb < 0.01) return;
    const p = z < 0 ? [xb, yb, xa, ya, xa, ta, xb, tb] : [xa, ya, xb, yb, xb, tb, xa, ta];
    f.tris(mat, [p[0], p[1], z, p[2], p[3], z, p[4], p[5], z, p[0], p[1], z, p[4], p[5], z, p[6], p[7], z]);
  };
  for (const side of [0, 1]) {
    const z = side ? TH / 2 : -TH / 2;
    // The line of the smoke, and the ragged edge the plaster ends at.
    const line: number[] = [], edge: number[] = [];
    for (let i = 0; i <= n; i++) {
      const t = Math.min(h[Math.max(0, i - 1)], h[Math.min(n - 1, i)]);
      line.push(soot[side] + 0.16 * Math.sin(i * 0.55 + side * 2) + 0.1 * Math.sin(i * 1.31 + 1) + rng.range(-0.04, 0.04));
      edge.push(Math.max(0.2, t - 0.2 - 0.14 * Math.sin(i * 0.8 + side) - rng.range(0, 0.12)));
    }
    for (let i = 0; i < n; i++) {
      const xa = i * w, xb = xa + w, a = Math.min(line[i], edge[i]), b = Math.min(line[i + 1], edge[i + 1]);
      // Black for certain only in the upper half of the smoke: what the coats below have made dark already hides where it starts.
      const ma = a + (edge[i] - a) * 0.5, mb = b + (edge[i + 1] - b) * 0.5;
      quad(plaster, z, xa, xb, FOOT, FOOT, ma, mb);
      quad('plaster_dark', z, xa, xb, ma, mb, edge[i], edge[i + 1]);
      // The soot: coats from the broken edge down, each longer and further on along the sheet, so it thins out over a metre and a half.
      if (edge[i] - a > 0.02 || edge[i + 1] - b > 0.02) {
        const F = side ? f.at(len, 0, TH / 2, Math.PI) : f.at(0, 0, -TH / 2);
        const [x0, x1, y0, y1] = side ? [len - xb, len - xa, edge[i + 1], edge[i]] : [xa, xb, edge[i], edge[i + 1]];
        const deep = soot[side], full = along(top, len / 2) - deep;
        [[0.65, 0.1], [0.75, 0.2], [0.85, 0.3], [1, 0.3], [1, 0.5], [1, 0.8], [1, 1.2], [1, 1.6]].forEach(([k, l], c) => {
          const h = Math.min(Math.max(0.3, full * k) + l, Math.min(y0, y1) - 0.02);
          if (h > 0.1) sootRun(F, x0, x1, y0, y1, h, c * 1.37, -0.01 - c * 0.002);
        });
      }
      quad('brick', z * 0.94, xa, xb, edge[i] - 0.05, edge[i + 1] - 0.05, h[i], h[i]);
    }
  }
  // The tops, and the steps between them.
  const t2 = (TH / 2) * 0.94;
  for (let i = 0; i < n; i++) {
    const xa = i * w, xb = xa + w, y = h[i];
    f.tris('brick', [xa, y, t2, xb, y, t2, xb, y, -t2, xa, y, t2, xb, y, -t2, xa, y, -t2]);
    const next = i + 1 < n ? h[i + 1] : FOOT, prev = i ? h[i - 1] : FOOT;
    if (y > next) f.tris('brick', [xb, next, t2, xb, next, -t2, xb, y, -t2, xb, next, t2, xb, y, -t2, xb, y, t2]);
    if (y > prev) f.tris('brick', [xa, prev, -t2, xa, prev, t2, xa, y, t2, xa, prev, -t2, xa, y, t2, xa, y, -t2]);
  }
  // Colliders: runs of about the same height.
  for (let i = 0; i < n; ) {
    let j = i + 1;
    while (j < n && Math.abs(h[j] - h[i]) < 0.45) j++;
    f.solid(i * w, FOOT, -TH / 2, j * w, Math.min(...h.slice(i, j)) + 0.1, TH / 2);
    i = j;
  }
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A burnt timber from a to b: black, thinner where the fire had more of it, with a lighter split along it. */
function charred(d: Draw, a: THREE.Vector3, b: THREE.Vector3, t = 0.11) {
  const m = a.clone().lerp(b, 0.62);
  d.rod('black', a, m, t, 5, { rTop: t * 0.86 });
  d.rod('black', m, b, t * 0.86, 5, { rTop: t * 0.35 });
  const o = V(0.02, t * 0.42, 0.015);
  d.rod('wood_dark', a.clone().add(o), a.clone().lerp(b, 0.4).add(o), t * 0.66, 4);
}

/** What came down: a low mound with tiles and bricks in it. */
function heap(d: Draw, x: number, z: number, r: number, h: number, rng: Rng) {
  const ring = 9, pos: number[] = [];
  const at = (i: number, k: number) => {
    const a = (i / ring) * Math.PI * 2, q = r * k * (0.82 + 0.3 * Math.abs(Math.sin(i * 2.3 + x)));
    return [x + Math.cos(a) * q, k > 0.8 ? -0.06 : h * (0.72 + 0.2 * Math.sin(i * 1.9)), z + Math.sin(a) * q];
  };
  for (let i = 0; i < ring; i++) {
    const a = at(i % ring, 1), b = at((i + 1) % ring, 1), c = at((i + 1) % ring, 0.45), e = at(i % ring, 0.45);
    pos.push(...a, ...e, ...b, ...b, ...e, ...c, ...e, x, h, z, ...c);
  }
  d.tris('mud', pos);
  for (let i = 0; i < r * 13; i++) {
    const a = rng.range(0, 6.28), q = Math.sqrt(rng.next()) * r * 1.12, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q;
    const y = Math.max(0.03, h * (1 - q / r) * 0.95 + 0.03), tile = rng.chance(0.62);
    d.box(tile ? 'roof_tile' : 'brick', px, y, pz, tile ? 0.42 : 0.26, tile ? 0.035 : 0.09, tile ? 0.3 : 0.15, { rx: rng.range(-0.5, 0.5), ry: rng.range(0, 6), rz: rng.range(-0.5, 0.5) });
  }
}

export function drawBurnedShop(b: MeshBuilder, H: HeightFn) {
  const d = shopFrame(b, H), { w, d: D } = BURNED_SHOP;
  const rng = new Rng('burned-shop');
  const wall: MaterialId = 'plaster_ochre';
  const side = -Math.PI / 2; // (a wall in from the street: its −z face looks to +x)

  // ---- the shell. Smoke stood lower inside than out; the corner by the neighbour's wall kept a piece of the upper floor.
  brokenWall(d.at(-w + TH / 2, 0, 0, side), D, [[0, 3.7], [2.2, 3.3], [4.2, 3.0], [5.6, 4.5], [7, 5.3], [D, 5.5]], wall, [1.25, 9], rng);
  brokenWall(d.at(w - TH / 2, 0, 0, side), D, [[0, 3.3], [1.6, 2.7], [3, 1.5], [4.6, 0.95], [5.6, 1.7], [7, 2.6], [D, 2.9]], wall, [2.5, 1.15], rng);
  const back = d.at(0, 0, D - TH / 2);
  brokenWall(back.at(-w + TH, 0, 0), 5.6, [[0, 5.4], [1, 4.9], [2, 3.6], [3.4, 2.9], [5.6, 2.45]], wall, [1.05, 2.0], rng);
  brokenWall(back.at(3.2, 0, 0), w - 3.2, [[0, 2.3], [w - 3.2, 2.9]], wall, [1.1, 1.7], rng);
  const front = d.at(0, 0, TH / 2);
  brokenWall(front.at(-w, 0, 0), 0.95, [[0, 3.7], [0.95, 3.4]], 'plaster_red', [2.1, 1.2], rng);
  brokenWall(front.at(0.6, 0, 0), 0.85, [[0, 3.0], [0.85, 3.1]], 'plaster_red', [1.9, 1.1], rng);
  brokenWall(front.at(3.5, 0, 0), w - 3.5, [[0, 3.1], [w - 3.5, 3.4]], 'plaster_red', [2.3, 1.2], rng);
  // The small window's counter, faced with odd bits of marble, one jar still in it.
  front.box('plaster_red', 2.48, 0.42, 0, 2.06, 1.0, 0.62, { collide: true });
  front.box('marble', 2.2, 0.95, 0, 1.3, 0.06, 0.72, { ry: 0.02 });
  front.box('marble_giallo', 3.18, 0.945, 0.02, 0.6, 0.05, 0.66, { ry: -0.05 });
  // Thresholds.
  front.box('travertine', -1.42, -0.02, -0.02, 4.05, 0.16, 0.66);
  back.box('travertine', 2.46, -0.02, 0, 1.5, 0.14, 0.6);

  // ---- floor: ash over the earth
  d.poly('mud', [V(-w + 0.3, 0.035, 0.3), V(-w + 0.3, 0.035, D - 0.3), V(w - 0.3, 0.035, D - 0.3), V(w - 0.3, 0.035, 0.3)]);

  // ---- timber: a lintel still up, its neighbour fallen; stubs of the upper floor's joists; one joist hanging
  charred(d, V(1.2, 2.86, TH / 2), V(3.75, 2.9, TH / 2), 0.13);
  charred(d, V(-3.75, 2.75, TH / 2), V(-2.35, 0.12, 1.05), 0.13);
  for (const [z, l] of [[1.1, 0.35], [2.0, 0.6], [4.9, 0.9], [5.8, 1.5], [6.7, 2.2], [7.6, 1.2]] as const) charred(d, V(-w + 0.2, 2.95, z), V(-w + 0.45 + l, 2.93 - l * 0.05, z), 0.085);
  for (const x of [-2.6, -1.7]) charred(d, V(x, 2.95, D - 0.2), V(x + 0.05, 2.8, D - 1.0), 0.085);
  charred(d, V(-w + 0.3, 3.0, 3.9), V(-2.3, 0.08, 3.2), 0.1);
  d.solid(-3.2, 0, 3.1, -2.3, 0.6, 3.7);
  // A few boards of the upper floor on the last joists.
  for (let i = 0; i < 5; i++) d.box(i % 2 ? 'black' : 'wood_dark', -w + 0.5 + rng.range(0.4, 0.8), 3.07, 5.75 + i * 0.36, rng.range(0.9, 1.7), 0.035, 0.31, { ry: rng.range(-0.03, 0.03) });
  charred(d, V(3.75, 1.6, 6.4), V(2.75, 0.1, 5.7), 0.1);
  charred(d, V(-0.7, 0.13, 7.75), V(1.3, 0.1, 7.45), 0.11);
  // The shutter of the big window: three boards of it, leaning where they were put.
  for (let i = 0; i < 3; i++) d.box(i === 1 ? 'black' : 'wood_dark', -3.62 + i * 0.27, 1.0 - i * 0.12, 0.72, 0.24, 2.0 - i * 0.28, 0.05, { rx: -0.16 });

  // ---- what came down
  heap(d, 3.0, 1.75, 1.05, 0.62, rng);
  heap(d, 3.4, 4.9, 0.75, 0.42, rng);
  heap(d, -3.55, 2.1, 0.55, 0.3, rng);
  heap(d.at(0, 0, 0), 4.9, 4.4, 0.55, 0.24, rng); // (over the broken wall, into the passage)
  for (let i = 0; i < 26; i++) {
    const x = rng.range(-3.7, 3.7), z = rng.range(0.9, 8), t = rng.chance(0.6);
    d.box(t ? 'roof_tile' : 'black', x, 0.055, z, t ? rng.range(0.1, 0.3) : 0.32, 0.03, t ? 0.18 : 0.06, { ry: rng.range(0, 6), rz: rng.range(-0.1, 0.1) });
  }

  // ---- the yard behind: the old cistern head, a trough, jars nobody came back for, the neighbour's logs
  const g = groundIn(d, H);
  const put = (kind: Parameters<typeof placeProp>[1], x: number, z: number, ry: number, variant = 0) => placeProp(d, kind, x, g(x, z), z, ry, { rng, variant, ground: g });
  put('dolium', -3.5, 13.4, 0.4);
  put('dolium', -2.5, 13.7, 2.1, 1);
  put('trough', 1.6, 13.9, 0);
  for (let i = 0; i < 9; i++) {
    const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = i - [0, 4, 7][row];
    d.rod('bark', V(-1.6 + k * 0.27 + row * 0.13, 0.12 + row * 0.22 + g(-1, 13.7), 12.75), V(-1.55 + k * 0.27 + row * 0.13, 0.12 + row * 0.22 + g(-1, 13.7), 14.3), 0.125, 6);
  }
  d.solid(-1.75, -0.2, 12.75, -0.55, 0.7, 14.3);
}
