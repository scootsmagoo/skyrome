/**
 * What stands on the open ground between the blocks (commons.ts plans it): one drawing per use of a plot, the
 * dry-stone terraces and the rocks of the slopes. Street furniture: built near the player with the street cells.
 *
 * A plot's frame: x along its front (the middle at 0), z in from it, y = 0 the ground at the middle of the plot; everything
 * stands on the ground where it is (`g`), as plots lie on slopes of up to one in five.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/Rng';
import { pergola } from '../../arch/fabric/awnings';
import { Draw } from '../../arch/fabric/draw';
import { groundIn, placeProp, type PropKind } from '../../arch/props/props';
import { emitLeaves, tuft, vineCanopy } from '../../arch/vegetation/decor';
import { LeafBuilder, type LeafKind } from '../../arch/vegetation/leaves';
import type { MeshBuilder } from '../../gfx/MeshBuilder';
import type { MaterialId } from '../../gfx/materialIds';
import { brokenWall } from './burnedShop';
import { plotPoint, type Fence, type Plot, type Rock, type Terrace, type Use } from './commons';
import type { TreeSpot } from './vegetation';

type HeightFn = (x: number, z: number) => number;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The tools of one plot: its frame, its ground, its size and its luck. */
class Ground {
  readonly g: (x: number, z: number) => number;
  readonly hw: number;
  constructor(readonly d: Draw, H: HeightFn, readonly w: number, readonly depth: number, readonly r: Rng) {
    this.g = groundIn(d, H);
    this.hw = w / 2;
  }
  /** A point `y` above the ground. */
  p(x: number, y: number, z: number) { return V(x, this.g(x, z) + y, z); }
  prop(kind: PropKind, x: number, z: number, rot = 0, o: { variant?: number; collide?: boolean; scale?: number } = {}) {
    placeProp(this.d, kind, x, this.g(x, z), z, rot, { rng: this.r, ground: this.g, maxStep: 0.6, ...o });
  }
  box(mat: MaterialId, x: number, y: number, z: number, w: number, h: number, dd: number, ry = 0, collide = false) {
    this.d.box(mat, x, this.g(x, z) + y, z, w, h, dd, { ry, collide });
  }
  /**
   * A fence through the points: posts, and between them woven rods ('wattle'), three bars ('bars'), or a low dry wall
   * ('stone'). Panels of about 1.7 m, each at the height of its own ground.
   */
  fence(pts: readonly (readonly [number, number])[], kind: 'wattle' | 'bars' | 'stone', h = 0.95) {
    const { d } = this;
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.7));
      const rot = Math.atan2(-(bz - az), bx - ax);
      for (let i = 0; i < n; i++) {
        const at = (t: number) => [ax + ((bx - ax) * t) / n, az + ((bz - az) * t) / n] as const;
        const [x0, z0] = at(i), [x1, z1] = at(i + 1), y0 = this.g(x0, z0), y1 = this.g(x1, z1), xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, l = L / n;
        const tilt = Math.atan2(y1 - y0, l), len = Math.hypot(l, y1 - y0), f = d.at(xm, (y0 + y1) / 2, zm, rot);
        if (kind === 'stone') {
          const hh = h * this.r.range(0.86, 1.06);
          f.box('tufa', 0, hh / 2 - 0.15, 0, len + 0.05, hh + 0.3, 0.42, { rz: tilt });
          for (let q = 0; q < 3; q++) f.box('rock', -l / 2 + ((q + 0.5) * l) / 3, hh + ((q - 1) * l * Math.tan(tilt)) / 3 + 0.02, 0, l / 3 - 0.04, this.r.range(0.1, 0.2), 0.4, { rz: tilt, ry: this.r.range(-0.1, 0.1) });
        } else {
          const hp = h + this.r.range(0.02, 0.2);
          d.rod('bark', V(x0, y0 - 0.2, z0), V(x0 + this.r.range(-0.04, 0.04), y0 + hp, z0), 0.045, 5);
          if (i === n - 1) d.rod('bark', V(x1, y1 - 0.2, z1), V(x1, y1 + hp, z1), 0.045, 5);
          if (kind === 'wattle') {
            const rows = Math.round(h / 0.13);
            for (let q = 0; q < rows; q++) f.box(q % 3 === 1 ? 'bark' : 'wood', 0, 0.1 + q * 0.13, q % 2 ? 0.035 : -0.035, len, 0.1, 0.035, { rz: tilt + this.r.range(-0.012, 0.012) });
          } else for (const y of [0.35, 0.65, 0.95]) f.box('wood', 0, y * h, 0.04, len + 0.15, 0.075, 0.045, { rz: tilt + this.r.range(-0.02, 0.02) });
        }
        f.solid(-l / 2, -0.3, -0.1, l / 2, h, 0.1);
      }
    }
  }
  /** Round the plot, with a way in of `gap` m in the front. */
  round(kind: 'wattle' | 'bars' | 'stone', h = 0.95, gap = 1.5, at = 0) {
    const { hw, depth: D } = this, e = 0.1;
    this.fence([[at - gap / 2, e], [-hw + e, e], [-hw + e, D - e], [hw - e, D - e], [hw - e, e], [at + gap / 2, e]], kind, h);
  }
  /** Plants (their middle at y, `r` wide and `h` high to each side) in one mesh. */
  leaves(list: { x: number; y: number; z: number; r: number; h?: number }[], kind: LeafKind = 'fig') {
    if (!list.length) return;
    const b = new LeafBuilder();
    list.forEach((l, i) => tuft(b, l.x, this.g(l.x, l.z) + l.y - (l.h ?? l.r) * 0.9, l.z, l.r, (l.h ?? l.r) * 1.8, i, kind));
    emitLeaves(this.d, b);
  }
  /** A bed of dug earth with its long side along x. */
  bed(x: number, z: number, w: number, l: number, h = 0.16) {
    const y = this.g(x, z), sx = (this.g(x + w / 2, z) - this.g(x - w / 2, z)) / w, sz = (this.g(x, z + l / 2) - this.g(x, z - l / 2)) / l;
    const at = (a: number, b: number, t: number) => [x + a, y + sx * a + sz * b + t, z + b] as const;
    const W = w / 2, L = l / 2, i = 0.14, o = -0.08;
    const A = [at(-W, -L, o), at(W, -L, o), at(W, L, o), at(-W, L, o)], B = [at(-W + i, -L + i, h), at(W - i, -L + i, h), at(W - i, L - i, h), at(-W + i, L - i, h)];
    const pos: number[] = [...B[0], ...B[2], ...B[1], ...B[0], ...B[3], ...B[2]];
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; pos.push(...A[k], ...B[k], ...A[n], ...A[n], ...B[k], ...B[n]); }
    this.d.tris('mud', pos);
  }
  /** An open shed: four posts and a lean-to roof of tiles or straw, high at the front. */
  shed(x: number, z: number, w: number, l: number, rot: number, roof: 'tile' | 'boards' = 'tile') {
    const y = Math.max(...[[0, 0], [w / 2, l / 2], [-w / 2, l / 2], [w / 2, -l / 2], [-w / 2, -l / 2]].map(([a, b]) => this.g(x + a, z + b)));
    const f = this.d.at(x, y, z, rot), hf = 2.5, hb = 1.95;
    for (const s of [-1, 1]) {
      f.span('wood_dark', s * (w / 2 - 0.08) - 0.08, -0.7, -l / 2, s * (w / 2 - 0.08) + 0.08, hf, -l / 2 + 0.16, { collide: true });
      f.span('wood_dark', s * (w / 2 - 0.08) - 0.08, -0.7, l / 2 - 0.16, s * (w / 2 - 0.08) + 0.08, hb, l / 2, { collide: true });
    }
    f.box('wood_dark', 0, hf, -l / 2 + 0.08, w + 0.3, 0.14, 0.12);
    f.box('wood_dark', 0, hb, l / 2 - 0.08, w + 0.3, 0.14, 0.12);
    const rx = Math.atan2(hf - hb, l - 0.16), sl = Math.hypot(hf - hb, l) + 0.5;
    if (roof === 'boards') {
      const c = f.sub(new THREE.Matrix4().makeTranslation(0, (hf + hb) / 2 + 0.12, 0).multiply(new THREE.Matrix4().makeRotationX(rx)));
      const n = Math.max(6, Math.round((w + 0.4) / 0.3)), b = (w + 0.4) / n;
      for (let i = 0; i < n; i++) c.box(i % 5 === 3 ? 'wood_dark' : 'wood', -(w + 0.4) / 2 + (i + 0.5) * b, (i % 2) * 0.03, ((i * 7) % 5) * 0.03 - 0.06, b + 0.03, 0.035, sl);
      for (const z1 of [-0.3, 0.32]) c.box('wood_dark', 0, 0.07, z1 * sl, w + 0.3, 0.06, 0.09);
    } else {
      f.box('roof_tile', 0, (hf + hb) / 2 + 0.13, 0, w + 0.45, 0.07, sl, { rx });
      const c = f.sub(new THREE.Matrix4().makeTranslation(0, (hf + hb) / 2 + 0.18, 0).multiply(new THREE.Matrix4().makeRotationX(rx)));
      const n = Math.round((w + 0.4) / 0.42);
      for (let i = 0; i <= n; i++) c.box('roof_tile', -(w + 0.4) / 2 + ((w + 0.4) * i) / n, 0, 0, 0.13, 0.08, sl);
    }
  }
  /** Logs lying along x in a wedge, `n` in the lowest row. */
  logs(x: number, z: number, n: number, len: number, r: number, rot = 0) {
    const y = this.g(x, z), f = this.d.at(x, y, z, rot);
    let rows = 0;
    for (let k = n; k > 0 && rows < 4; k--, rows++) for (let i = 0; i < k; i++) {
      const a = this.r.range(-0.2, 0.2), rr = r * this.r.range(0.85, 1.05), cz = (i - (k - 1) / 2) * r * 2.02, cy = r + rows * r * 1.72;
      f.rod(this.r.chance(0.3) ? 'wood' : 'bark', { x: a - len / 2, y: cy, z: cz }, { x: a + len / 2, y: cy, z: cz }, rr, 7);
    }
    for (const s of [-1, 1]) f.rod('wood_dark', { x: s * len * 0.3, y: -0.2, z: -n * r - 0.06 }, { x: s * len * 0.3, y: r * 3, z: -n * r - 0.12 }, 0.05, 5);
    f.solid(-len / 2, -0.2, -n * r, len / 2, r * 1.8 * Math.min(rows, 2), n * r);
  }
  /** Sawn boards in a stack, with laths between the courses. */
  boards(x: number, z: number, w: number, len: number, courses: number, rot = 0) {
    const f = this.d.at(x, this.g(x, z), z, rot);
    for (const s of [-1, 0, 1]) f.box('wood_dark', s * len * 0.38, 0.06, 0, 0.12, 0.16, w + 0.1);
    for (let k = 0; k < courses; k++) {
      const y = 0.18 + k * 0.1;
      f.box(k % 3 === 2 ? 'wood_dark' : 'wood', this.r.range(-0.08, 0.08), y, this.r.range(-0.04, 0.04), len * this.r.range(0.94, 1), 0.055, w);
      if (k + 1 < courses) for (const s of [-1, 1]) f.box('wood_dark', s * len * 0.38, y + 0.05, 0, 0.05, 0.045, w);
    }
    f.solid(-len / 2, 0, -w / 2, len / 2, 0.18 + courses * 0.1, w / 2);
  }
  /** A pile of loose stuff: sand, chips, lime, muck, hay. */
  heap(mat: MaterialId, x: number, z: number, r: number, h: number) {
    const n = 10, pos: number[] = [], q = this.r.range(0, 6);
    const ring = (k: number, y: number) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, rr = r * k * (0.88 + 0.16 * Math.sin(i * 2.1 + q)), px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr; return [px, this.g(px, pz) + y, pz]; });
    const A = ring(1, -0.06), B = ring(0.55, h * 0.62), top = [x, this.g(x, z) + h, z];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; pos.push(...A[i], ...B[i], ...A[j], ...A[j], ...B[i], ...B[j], ...B[i], ...top, ...B[j]); }
    this.d.tris(mat, pos);
    this.d.solid(x - r * 0.55, this.g(x, z) - 0.1, z - r * 0.55, x + r * 0.55, this.g(x, z) + h * 0.5, z + r * 0.55);
  }
  /** A squared block, on two sleepers when it is worth keeping dry. */
  block(mat: MaterialId, x: number, z: number, w: number, h: number, l: number, ry: number) {
    this.box(mat, x, h / 2 + 0.06, z, w, h, l, ry, true);
    this.box('wood_dark', x, 0.03, z, w * 0.8, 0.12, l * 0.3, ry);
  }
}

type Drawing = (G: Ground) => void;

/** Rows from the front to the back of a plot: [z of the middle, ...]. */
const rows = (from: number, to: number, step: number) => { const n = Math.max(1, Math.floor((to - from) / step)), s = (to - from) / n; return Array.from({ length: n }, (_, i) => from + s * (i + 0.5)); };

const DRAW: Record<Use, Drawing> = {
  /** A vegetable garden: wattle round it, beds of cabbage, leeks and beans on poles, a jar of water. */
  hortus(G) {
    const { hw, depth: D, r, d } = G;
    G.round('wattle', 0.9, 1.3, hw > 4 ? -hw * 0.4 : 0);
    const leaf: { x: number; y: number; z: number; r: number; h?: number }[] = [], tall: typeof leaf = [], leeks: typeof leaf = [];
    rows(0.9, D - 0.5, 1.5).forEach((z, k) => {
      for (const [a, b] of hw > 3.4 ? [[-hw + 0.6, -0.35], [0.35, hw - 0.6]] : [[-hw + 0.6, hw - 0.6]]) {
        const w = b - a, x = (a + b) / 2, crop = (k + (a > 0 ? 1 : 0) + r.int(0, 1)) % 4;
        G.bed(x, z, w, 1.05);
        if (crop === 0) for (let q = a + 0.35; q < b - 0.2; q += 0.55) for (const s of [-0.25, 0.25]) leaf.push({ x: q + r.range(-0.05, 0.05), y: 0.25, z: z + s, r: r.range(0.17, 0.25), h: 0.15 });
        else if (crop === 1) { // beans up their poles
          for (let q = a + 0.4; q < b - 0.2; q += 0.8) {
            const y = 1.75;
            for (const s of [-1, 1]) d.rod('bark', G.p(q, 0, z + s * 0.4), G.p(q + 0.05, y, z - s * 0.06), 0.018, 4);
            for (let t = 0; t < 4; t++) tall.push({ x: q + r.range(-0.1, 0.1), y: 0.3 + t * 0.38, z: z + r.range(-0.1, 0.1) * (4 - t), r: 0.24 - t * 0.03, h: 0.26 });
          }
          d.rod('bark', G.p(a + 0.3, 1.62, z), G.p(b - 0.2, 1.62, z), 0.018, 4);
        } else if (crop === 2) for (let q = a + 0.25; q < b - 0.15; q += 0.3) for (const s of [-0.3, 0, 0.3]) leeks.push({ x: q, y: 0.3, z: z + s, r: 0.05, h: 0.24 });
        else if (r.chance(0.5)) for (let q = a + 0.3; q < b - 0.2; q += 0.4) leaf.push({ x: q, y: 0.2, z: z + r.range(-0.3, 0.3), r: r.range(0.08, 0.14), h: 0.1 });
      }
    });
    G.leaves(leaf);
    G.leaves(leeks, 'oleander');
    G.leaves(tall, 'ivy');
    G.prop('dolium', hw - 0.75, 0.75, 0, { variant: 1 });
    G.prop('basket', (hw > 4 ? -hw * 0.4 : 0) + 1.1, 0.55, 1);
  },
  /** A timber yard: logs, stacks of boards, a log up on trestles with the saw in it, a shed. */
  timber(G) {
    const { hw, depth: D, r, d } = G;
    G.shed(hw - 2, D - 1.5, 3.4, 2.4, Math.PI, 'tile');
    G.boards(hw - 2.1, D - 1.5, 0.9, 2.5, 5);
    G.logs(-hw + 2.2, D - 1.5, 4, 3.8, 0.2);
    G.boards(-hw + 1.9, D - 3.5, 1.1, 3.2, r.int(5, 9), 0.04);
    // The saw pit's poor relation: a log on two trestles, half cut to boards.
    const x = hw - 2.4, z = 1.6, y = 1.05;
    for (const s of [-1, 1]) for (const t of [-1, 1]) { d.rod('wood_dark', G.p(x + s * 1.1 - 0.35, 0, z + t * 0.3), G.p(x + s * 1.1 + 0.3, y + 0.25, z + t * 0.12), 0.05, 5); d.rod('wood_dark', G.p(x + s * 1.1 + 0.35, 0, z + t * 0.3), G.p(x + s * 1.1 - 0.3, y + 0.25, z + t * 0.12), 0.05, 5); }
    d.rod('bark', G.p(x - 1.9, y + 0.12, z), G.p(x + 0.1, y + 0.12, z), 0.21, 8);
    for (const s of [-0.12, 0, 0.12]) G.box('wood', x + 1, y + 0.12, z + s, 1.9, 0.34, 0.06);
    G.box('iron', x + 0.05, y + 0.1, z + 0.06, 0.05, 1.5, 0.12);
    for (const s of [-0.7, 0.9]) G.box('wood_dark', x + 0.05, y + 0.1 + s, z + 0.06, 0.06, 0.06, 0.5);
    G.d.solid(x - 1.9, G.g(x, z), z - 0.3, x + 1.9, G.g(x, z) + 1.3, z + 0.3);
    G.heap('sand', x + 0.2, z + 0.5, 0.7, 0.16);
    // Poles stood up against each other.
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; d.rod('bark', G.p(-0.4 + Math.cos(a) * 0.75, 0, D * 0.45 + Math.sin(a) * 0.75), G.p(-0.4 + Math.cos(a + 2.8) * 0.15, 3.1 + r.range(-0.3, 0.3), D * 0.45 + Math.sin(a + 2.8) * 0.15), 0.05, 5); }
    d.solid(-0.9, G.g(0, D * 0.45), D * 0.45 - 0.5, 0.1, G.g(0, D * 0.45) + 2, D * 0.45 + 0.5);
  },
  /** The fullers' drying ground: cloth over frames and lines, the wicker cage they smoke it on, tubs. */
  fullones(G) {
    const { hw, depth: D, r, d } = G;
    const cloth: MaterialId[] = ['fabric_white', 'fabric_white', 'fabric_ochre', 'fabric_white', 'fabric_red', 'fabric_blue'];
    rows(0.6, D - 0.4, 2.2).forEach((z) => {
      const a = -hw + 0.4, b = hw - (r.chance(0.5) ? 0.4 : 1.8), n = Math.max(1, Math.round((b - a) / 3));
      for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n; d.rod('wood', G.p(x, -0.2, z), G.p(x, 2.05, z), 0.05, 5); d.solid(x - 0.06, G.g(x, z), z - 0.06, x + 0.06, G.g(x, z) + 2, z + 0.06); }
      for (let i = 0; i < n; i++) {
        const x0 = a + ((b - a) * i) / n, x1 = a + ((b - a) * (i + 1)) / n;
        d.rod('wood_dark', G.p(x0, 1.95, z), G.p(x1, 1.95, z), 0.025, 4);
        let x = x0 + 0.15;
        while (x < x1 - 0.7) {
          const w = Math.min(x1 - 0.1 - x, r.range(0.8, 1.7));
          if (r.chance(0.85)) hang(G, r.pick(cloth), x, x + w, z, 1.99, r.range(0.9, 1.6));
          x += w + r.range(0.08, 0.4);
        }
      }
    });
    // The cage: a beehive of rods with a cloak spread over half of it.
    const x = hw - 0.9, z = D * 0.5;
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; d.rod('bark', G.p(x + Math.cos(a) * 0.6, 0, z + Math.sin(a) * 0.6), G.p(x + Math.cos(a) * 0.2, 1.05, z + Math.sin(a) * 0.2), 0.02, 4); }
    d.cyl('bark', x, G.g(x, z) + 0.5, z, 0.47, 0.05, 9);
    d.solidCyl(x, G.g(x, z) + 0.5, z, 0.5, 1);
    G.prop('vat', -hw + 0.9, D - 0.8);
    G.prop('basket', -hw + 1.9, 0.9, 0.4);
  },
  /** A mason's yard: rough blocks, a column drum and a shaft on rollers, a tripod hoist, chips. */
  marmorarius(G) {
    const { hw, depth: D, r, d } = G;
    const stones: MaterialId[] = ['marble', 'travertine', 'marble_veined', 'travertine', 'marble_giallo', 'peperino'];
    rows(-hw + 0.8, hw - 1.4, 1.75).forEach((x, i) => G.block(stones[i % stones.length], x, D - 0.9, r.range(0.9, 1.4), r.range(0.5, 1), r.range(0.8, 1.1), r.range(-0.12, 0.12)));
    const z = D * 0.5;
    // The shaft, half fluted by nobody yet, on rollers.
    const len = Math.min(4.2, hw * 1.2);
    d.rod('marble_veined', G.p(-hw + 0.7, 0.52, z), G.p(-hw + 0.7 + len, 0.52, z + 0.1), 0.34, 14, { rTop: 0.3 });
    for (let k = 0; k < 4; k++) { const x = -hw + 1.1 + (k * (len - 0.8)) / 3; d.rod('wood_dark', G.p(x, 0.09, z - 0.65), G.p(x + 0.05, 0.09, z + 0.7), 0.085, 6); }
    d.solid(-hw + 0.7, G.g(-hw + 2, z), z - 0.35, -hw + 0.7 + len, G.g(-hw + 2, z) + 0.85, z + 0.4);
    // The hoist, with a block in its rope.
    const x = hw - 1.6, y = 3.3;
    for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.28 + 0.5; d.rod('wood', G.p(x + Math.cos(a) * 1.25, 0, z + Math.sin(a) * 1.25), V(x, G.g(x, z) + y, z), 0.07, 6); }
    d.rod('dry_grass', V(x, G.g(x, z) + y, z), V(x, G.g(x, z) + 1.05, z), 0.02, 4);
    G.box('travertine', x, 0.72, z, 0.95, 0.62, 0.7, 0.3, true);
    G.box('wood_dark', x, 0.2, z, 0.7, 0.3, 0.9, 0.3);
    G.heap('gravel', 0.2, 1.1, 1, 0.24);
    G.block('marble', -hw + 1.2, 1.1, 0.6, 0.85, 0.6, 0.2);
    G.prop('stool', -hw + 2.1, 0.8, 1);
  },
  /** A pen: hurdles, a straw roof in the corner, a trough, hay, muck. */
  pen(G) {
    const { hw, depth: D } = G;
    G.round('bars', 1.1, 1.4, hw * 0.4);
    G.shed(-hw + 1.7, D - 1.35, 2.9, 2.1, Math.PI, 'boards');
    G.heap('dry_grass', -hw + 1.7, D - 1.1, 0.85, 0.75);
    G.prop('trough', hw - 1.1, D - 0.9, 0);
    G.heap('mud', hw - 1.2, D * 0.4, 0.8, 0.3);
  },
  /** A vine on a trellis, with a table and benches under it. */
  vinea(G) {
    const { hw, depth: D, r, d } = G;
    const w = Math.min(G.w - 0.6, 6), l = Math.min(D - 0.6, 6), z = D / 2;
    const y = Math.max(...[-1, 1].flatMap((a) => [-1, 1].map((b) => G.g((a * w) / 2, z + (b * l) / 2))));
    // (the posts go down to whatever the ground does)
    const f = d.at(0, y, z);
    const can = pergola(f, w, l, 2.25);
    for (const a of [-1, 0, 1]) for (const b of [-1, 1]) f.span('wood', (a * w) / 2 - 0.07, -1.1, (b * l) / 2 - 0.07, (a * w) / 2 + 0.07, 0.02, (b * l) / 2 + 0.07);
    vineCanopy(f, can.w, can.l, can.y, r);
    for (const a of [-1, 1]) for (const b of [-1, 1]) d.rod('bark', G.p((a * w) / 2 + 0.16, 0, z + (b * l) / 2), G.p((a * w) / 2 + 0.05, 2.3, z + (b * l) / 2 + 0.1), 0.05, 5, { rTop: 0.025 });
    G.prop('table', 0, z, r.range(-0.1, 0.1));
    G.prop('bench', 0, z - 0.95, 0);
    G.prop('bench', 0.1, z + 0.95, 0);
    G.prop('amphora_globular', hw * 0.6, z + l * 0.3, 1);
    G.box('dry_grass', -w * 0.3, 0.02, z + l * 0.3, 1.1, 0.05, 0.8, 0.3);
  },
  /** Somebody will build here: tiles and bricks in stacks, sand, a lime box, a ladder on the ground. */
  builder(G) {
    const { hw, depth: D, r, d } = G;
    rows(-hw + 0.5, hw * 0.3, 1.25).forEach((x, i) => {
      if (i % 3 === 2) { // roof tiles on edge
        for (let k = 0; k < 9; k++) G.box('roof_tile', x - 0.45 + k * 0.1, 0.3, D - 0.8, 0.055, 0.6, 0.45);
        d.solid(x - 0.5, G.g(x, D - 0.8), D - 1.05, x + 0.45, G.g(x, D - 0.8) + 0.6, D - 0.55);
      } else {
        const n = r.int(3, 7);
        for (let k = 0; k < n; k++) G.box('brick', x + r.range(-0.03, 0.03), 0.1 + k * 0.2, D - 0.8, 0.95, 0.19, 0.6, r.range(-0.03, 0.03));
        d.solid(x - 0.5, G.g(x, D - 0.8), D - 1.1, x + 0.5, G.g(x, D - 0.8) + n * 0.2, D - 0.5);
      }
    });
    G.heap('sand', hw - 1.4, D - 1.4, 1.15, 0.75);
    // The lime: a box of boards, white inside.
    const x = hw - 1.5, z = 1.1;
    for (const s of [-1, 1]) { G.box('wood', x, 0.16, z + s * 0.6, 2, 0.32, 0.05); G.box('wood', x + s, 0.16, z, 0.05, 0.32, 1.2); }
    G.box('plaster_white', x, 0.12, z, 1.95, 0.12, 1.15);
    d.solid(x - 1, G.g(x, z) - 0.1, z - 0.6, x + 1, G.g(x, z) + 0.3, z + 0.6);
    d.rod('wood', G.p(x + 0.3, 0.2, z), G.p(x + 1.1, 1.5, z + 0.75), 0.025, 5);
    for (const s of [-0.22, 0.22]) d.rod('wood', G.p(-hw + 0.5, 0.06, 1 + s), G.p(-hw + 4.2, 0.06, 1.2 + s), 0.035, 5);
    for (let k = 0; k < 9; k++) d.rod('wood', G.p(-hw + 0.8 + k * 0.4, 0.07, 0.8 + k * 0.02), G.p(-hw + 0.8 + k * 0.4, 0.07, 1.24 + k * 0.02), 0.02, 4);
    G.prop('handcart', -hw + 1.7, D * 0.5, 0.5);
    G.prop('basket', hw - 2.9, D - 1.2, 0.5);
  },
  /** Where the carters leave their carts by day (nobody drives one before the tenth hour). */
  carters(G) {
    const { hw, depth: D, r, d } = G;
    rows(-hw + 0.3, hw - 1.6, 3).forEach((x) => { if (r.chance(0.85)) G.prop('cart', x, D * 0.58, r.range(-0.12, 0.12) + (r.chance(0.5) ? Math.PI : 0)); });
    G.prop('trough', hw - 0.8, D * 0.45, Math.PI / 2);
    G.heap('dry_grass', hw - 1.1, D - 1.1, 0.95, 0.8);
    // Wheels waiting for a wheelwright.
    for (let i = 0; i < 3; i++) d.cyl('wood_dark', hw - 0.5 - i * 0.14, G.g(hw - 0.6, 1.2) + 0.52, 1.2, 0.54, 0.07, 14, { rx: Math.PI / 2, rz: 0.24 + i * 0.03 });
    d.solid(hw - 1.3, G.g(hw - 0.7, 1.2), 1.0, hw, G.g(hw - 0.7, 1.2) + 1, 1.4);
    // A rail to tie to.
    for (const x of [-hw + 0.5, -hw + 2.7]) d.rod('wood_dark', G.p(x, -0.2, 0.6), G.p(x, 1.1, 0.6), 0.055, 6);
    d.rod('wood', G.p(-hw + 0.3, 1.02, 0.6), G.p(-hw + 2.9, 1.02, 0.6), 0.045, 6);
    d.solid(-hw + 0.3, G.g(-hw + 1.6, 0.6), 0.54, -hw + 2.9, G.g(-hw + 1.6, 0.6) + 1.1, 0.66);
  },
  /** A few fruit trees (the tree layer has them) behind a low dry wall, a ladder, baskets. */
  pomarium(G) {
    const { hw, depth: D, d } = G;
    G.round('stone', 0.7, 1.6, -hw * 0.3);
    G.prop('basket', hw * 0.35, D * 0.4, 0.3);
    G.prop('basket', hw * 0.35 + 0.6, D * 0.4 + 0.3, 1.9);
    const x = hw * 0.5, z = D * 0.32;
    for (const s of [-0.2, 0.2]) d.rod('wood', G.p(x + s, 0, z), G.p(x + s * 0.7, 2.6, z + 0.85), 0.03, 5);
    for (let k = 1; k < 8; k++) d.rod('wood', V(x - 0.2, G.g(x, z) + k * 0.32, z + k * 0.105), V(x + 0.2, G.g(x, z) + k * 0.32, z + k * 0.105), 0.018, 4);
    G.prop('bench', -hw * 0.45, D - 1, 0);
  },
  /** A house that fell down and that nobody has paid to put up again. */
  ruin(G) {
    const { hw, depth: D, r, d } = G;
    const wall = (x: number, z: number, len: number, rot: number, top: [number, number][]) => {
      let y = Infinity;
      for (let s = 0; s <= len; s += 0.5) y = Math.min(y, G.g(x + Math.cos(rot) * s, z - Math.sin(rot) * s));
      brokenWall(d.at(x, y, z, rot), len, top, 'plaster_ochre', [false, false], r);
    };
    wall(-hw + 0.3, D - 0.4, G.w - 0.6, 0, [[0, 2.8], [G.w * 0.3, 2.1], [G.w * 0.6, 0.9], [G.w, 0.6]]);
    wall(-hw + 0.3, 0.6, D - 1.2, -Math.PI / 2, [[0, 0.5], [D * 0.4, 1.0], [D, 2.7]]);
    wall(hw - 0.3, D * 0.45, D * 0.45, -Math.PI / 2, [[0, 0.4], [D * 0.5, 0.8]]);
    G.heap('gravel', hw * 0.25, D * 0.62, 1.2, 0.5);
    for (let i = 0; i < 22; i++) G.box(r.pick(['brick', 'roof_tile', 'tufa'] as const), r.range(-hw + 0.8, hw - 0.4), 0.05, r.range(0.6, D - 0.8), r.range(0.2, 0.45), r.range(0.06, 0.2), r.range(0.15, 0.35), r.range(0, 6));
    d.rod('wood_dark', G.p(-hw + 0.8, 1.9, D - 0.7), G.p(0.6, 0.1, D * 0.45), 0.09, 5);
    const weeds: { x: number; y: number; z: number; r: number; h: number }[] = [];
    for (let i = 0; i < 16; i++) { const e = r.chance(0.5); weeds.push({ x: e ? r.range(-hw + 0.7, hw - 0.6) : -hw + 0.75, y: 0.12, z: e ? D - 0.85 : r.range(1, D - 0.8), r: r.range(0.14, 0.3), h: r.range(0.15, 0.4) }); }
    G.leaves(weeds, 'oleander');
  },
  /** A cooper of clay: big jars to be mended and sold, some on their sides, straw, sherds. */
  dolia(G) {
    const { hw, depth: D, r } = G;
    rows(0.5, D - 0.2, 1.65).forEach((z, k) => rows(-hw + 0.3, hw - 0.3, 1.6).forEach((x) => {
      if (!r.chance(k ? 0.8 : 0.4)) return;
      const a = x + r.range(-0.15, 0.15), b = z + r.range(-0.15, 0.15);
      if (r.chance(0.2)) placeProp(G.d, 'dolium', a, G.g(a, b) + 0.55, b, r.range(0, 6), { rng: r, rx: Math.PI / 2 });
      else G.prop(r.chance(0.8) ? 'dolium' : 'amphora_stack', a, b, r.range(0, 6));
    }));
    for (let i = 0; i < 10; i++) G.box('terracotta', r.range(-hw, hw) * 0.9, 0.03, r.range(0.3, D), r.range(0.12, 0.3), 0.04, r.range(0.1, 0.25), r.range(0, 6));
  },
  /** Firewood and charcoal for the baths and the bakers: split logs in stacks under a straw roof, sacks, the block and the axe. */
  fuel(G) {
    const { hw, depth: D, r, d } = G;
    G.shed(0, D - 1.2, Math.min(G.w - 0.6, 4), 2, Math.PI, 'boards');
    const stack = (x0: number, x1: number, z: number, h: number) => {
      const y = Math.min(G.g(x0, z), G.g(x1, z));
      // (ends of split logs: a wall of them drawn as courses of short boxes)
      for (let v = 0; v * 0.17 < h; v++) for (let x = x0 + (v % 2) * 0.09; x < x1 - 0.1; x += 0.19) if (v * 0.17 < h - 0.2 || r.chance(0.7)) d.box(r.chance(0.35) ? 'bark' : 'wood', x + 0.09, y + 0.1 + v * 0.17, z + r.range(-0.04, 0.04), 0.17, 0.155, 0.62, { rz: r.range(-0.3, 0.3) });
      d.solid(x0, y - 0.2, z - 0.32, x1, y + h, z + 0.32);
    };
    const w = Math.min(G.w - 0.9, 3.7) / 2;
    stack(-w, w * 0.45, D - 0.95, 1.35);
    stack(-hw + 0.3, -hw + 0.3 + G.w * 0.42, 1.1, 0.75);
    G.prop('sack', w * 0.75, D - 0.9, 0.3);
    G.prop('sack', w * 0.8, D - 1.55, 1.2);
    G.prop('chopping_block', hw - 1, 1.2, 0.4);
    G.heap('mud', hw - 1, 2.1, 0.5, 0.12);
    for (let i = 0; i < 8; i++) G.box(r.chance(0.4) ? 'bark' : 'wood', hw - 1 + r.range(-0.8, 0.6), 0.06, 1.3 + r.range(-0.6, 0.9), 0.4, 0.1, 0.12, r.range(0, 6));
  },
  /** The neighbours' well, with a bench and a stone to beat the washing on; a tree if there is room for one. */
  well(G) {
    const { hw, depth: D, d } = G;
    const z = D * 0.45;
    G.prop('puteal', 0, z, 0.2);
    for (const s of [-1, 1]) d.rod('wood_dark', G.p(s * 0.85, -0.2, z), G.p(s * 0.85, 2.1, z), 0.07, 6);
    d.rod('wood', G.p(-1.05, 2.05, z), G.p(1.05, 2.05, z), 0.06, 6);
    d.rod('dry_grass', G.p(0, 2.05, z), G.p(0, 0.95, z), 0.015, 4);
    G.prop('bench_masonry', -hw * 0.2, D - 0.6, 0);
    G.block('travertine', hw - 0.8, 0.9, 0.9, 0.42, 0.6, 0.3);
    G.prop('basket', hw - 0.9, 1.7, 0.4);
    G.prop('amphora_globular', -1.2, z - 0.6, 0.4);
  },
};

/** A piece of cloth over a rail along x at z, from y0 above the ground down by `drop`, a little loose. */
function hang(G: Ground, mat: MaterialId, x0: number, x1: number, z: number, y0: number, drop: number) {
  const n = 4, pos: number[] = [];
  const pt = (i: number, k: number) => { const x = x0 + ((x1 - x0) * i) / n; return [x, G.g(x, z) + y0 - k * drop * (1 - 0.05 * Math.sin(i * 1.9)), z + 0.04 + k * 0.09 * Math.sin(i * 2.4 + x0 * 3)]; };
  for (let i = 0; i < n; i++) for (const [k0, k1] of [[0, 0.5], [0.5, 1]]) {
    const a = pt(i, k0), b = pt(i + 1, k0), c = pt(i + 1, k1), e = pt(i, k1);
    pos.push(...a, ...e, ...c, ...a, ...c, ...b, ...a, ...c, ...e, ...a, ...b, ...c);
  }
  G.d.tris(mat, pos);
}

export function drawPlot(b: MeshBuilder, plot: Plot, H: HeightFn) {
  const [cx, cz] = plotPoint(plot, 0, plot.d / 2);
  const d = new Draw(b).at(plot.x, H(cx, cz), plot.z, plot.rot);
  DRAW[plot.use](new Ground(d, H, plot.w, plot.d, new Rng(plot.seed)));
}

/** A yard's fence along the street. */
export function drawFence(b: MeshBuilder, f: Fence, H: HeightFn) {
  const o = f.line[Math.floor(f.line.length / 2)], d = new Draw(b).at(o[0], H(o[0], o[1]), o[1]);
  new Ground(d, H, 0, 0, new Rng(f.seed)).fence(f.line.map((p) => [p[0] - o[0], p[1] - o[1]] as const), f.kind, f.kind === 'stone' ? 1.05 : 1.15);
}

/** The trees of the plots that have any. */
export function plotTrees(plot: Plot): TreeSpot[] {
  const r = new Rng(plot.seed ^ 0x5a5a), out: TreeSpot[] = [];
  const put = (species: TreeSpot['species'], a: number, b: number, scale: number) => { const [x, z] = plotPoint(plot, a, b); out.push({ species, x, z, scale }); };
  if (plot.use === 'pomarium') {
    const kind = r.pick(['fig', 'olive', 'laurel'] as const);
    for (const z of rows(1.2, plot.d - 0.8, 3.2)) for (const x of rows(-plot.w / 2 + 0.8, plot.w / 2 - 0.8, 3.4)) if (r.chance(0.85)) put(kind, x + r.range(-0.3, 0.3), z + r.range(-0.3, 0.3), r.range(0.5, 0.68));
  } else if (plot.use === 'well' && plot.w > 5.5 && plot.d > 5) put(r.pick(['fig', 'plane'] as const), plot.w / 2 - 1.2, plot.d - 1.2, 0.62);
  else if (plot.use === 'hortus' && plot.w > 9) put('fig', plot.w / 2 - 1.1, plot.d - 1.1, 0.5);
  return out;
}

/** A dry-stone wall along the slope: the ground behind it filled level, and what is planted there. */
export function drawTerrace(b: MeshBuilder, t: Terrace, H: HeightFn) {
  const r = new Rng(t.seed), o = t.line[Math.floor(t.line.length / 2)], d = new Draw(b).at(o[0], 0, o[1]);
  const n = t.line.length, side = (i: number) => {
    const a = t.line[Math.max(0, i - 1)], c = t.line[Math.min(n - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l] as const; // the fall
  };
  const pts = t.line.map((p, i) => {
    const s = side(i), up = [p[0] - s[0] * 1.35, p[1] - s[1] * 1.35] as const;
    return { x: p[0] - o[0], z: p[1] - o[1], s, foot: H(p[0] + s[0] * 0.3, p[1] + s[1] * 0.3), top: 0, ux: up[0] - o[0], uz: up[1] - o[1], uy: H(up[0], up[1]) };
  });
  // The top follows the ground behind, a little lower at both ends and where a stone has gone.
  pts.forEach((p, i) => (p.top = Math.max(p.foot + 0.25, Math.min(p.uy - 0.02, p.foot + 1.15) - (i === 0 || i === n - 1 ? 0.22 : r.chance(0.2) ? 0.15 : 0))));
  const leaf = new LeafBuilder();
  for (let i = 0; i + 1 < n; i++) {
    const a = pts[i], c = pts[i + 1], L = Math.hypot(c.x - a.x, c.z - a.z), rot = Math.atan2(-(c.z - a.z), c.x - a.x);
    const mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2, foot = Math.min(a.foot, c.foot) - 0.3, top = (a.top + c.top) / 2;
    const f = d.at(mx, 0, mz, rot), tilt = Math.atan2(c.top - a.top, L);
    f.box('tufa', 0, (foot + top) / 2, 0, L + 0.12, top - foot, 0.4, { collide: true });
    for (let q = 0; q < 3; q++) f.box('rock', -L / 2 + ((q + 0.5) * L) / 3, top + ((q - 1) * (c.top - a.top)) / 3 + 0.02, r.range(-0.04, 0.05), L / 3, r.range(0.12, 0.22), 0.44, { rz: tilt, ry: r.range(-0.12, 0.12) });
    // The step: earth from the wall's head back into the slope.
    d.tris('mud', [a.x, a.top, a.z, c.x, c.top, c.z, c.ux, Math.max(c.top, c.uy - 0.05), c.uz, a.x, a.top, a.z, c.ux, Math.max(c.top, c.uy - 0.05), c.uz, a.ux, Math.max(a.top, a.uy - 0.05), a.uz]);
    if (t.crop === 'none') continue;
    for (const q of [0.25, 0.75]) {
      const x = a.x + (c.x - a.x) * q + (a.ux - a.x) * 0.55, z = a.z + (c.z - a.z) * q + (a.uz - a.z) * 0.55, y = a.top + (c.top - a.top) * q + 0.03;
      if (r.chance(0.12)) continue;
      if (t.crop === 'vines') {
        d.rod('wood', V(x, y - 0.1, z), V(x + 0.03, y + 1.35, z), 0.022, 4);
        for (let k = 0; k < 4; k++) tuft(leaf, x + r.range(-0.16, 0.16), y + 0.2 + k * 0.26, z + r.range(-0.14, 0.14), 0.27 - k * 0.02, 0.36, k + i * 7, 'plane');
      } else for (const s of [-0.18, 0.18]) tuft(leaf, x + s, y - 0.03, z + r.range(-0.15, 0.15), r.range(0.15, 0.24), r.range(0.2, 0.32), i * 2 + (s > 0 ? 1 : 0), 'fig');
    }
  }
  emitLeaves(d, leaf);
}

const lump = new THREE.IcosahedronGeometry(1, 1);
/** A rock with its foot in the ground, split across its bed. */
export function drawRock(b: MeshBuilder, k: Rock, H: HeightFn) {
  const g = lump.clone(), p = g.getAttribute('position') as THREE.BufferAttribute, r = new Rng(Math.round(k.x * 97 + k.z * 31));
  // Corners by position, so that the facets still meet; flat beds, steeper on one side.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 7.1 + k.x) * Math.cos(z * 5.3 + k.z) * 0.22 + Math.sin(y * 9 + k.x) * 0.1;
    p.setXYZ(i, x * (1.25 + n), Math.max(-0.7, Math.min(0.62 + 0.12 * x, y * (0.95 + n))), z * (0.85 + n));
  }
  g.computeVertexNormals();
  const s = k.size, y = Math.min(H(k.x, k.z), H(k.x + s * 0.5, k.z), H(k.x - s * 0.5, k.z), H(k.x, k.z + s * 0.5), H(k.x, k.z - s * 0.5));
  const d = new Draw(b).at(k.x, y, k.z, k.rot);
  d.geo(g, 'rock', 0, 0.12 * s, 0, { sx: s, sy: s, sz: s });
  d.solid(-s * 0.95, -0.4 * s, -s * 0.6, s * 0.95, 0.6 * s, s * 0.6);
  if (r.chance(0.6)) d.geo(g, 'rock', s * 1.25, -0.02 * s, s * 0.35, { sx: s * 0.45, sy: s * 0.5, sz: s * 0.5, ry: 1.3 });
}
