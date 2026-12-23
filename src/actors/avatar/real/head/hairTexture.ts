/**
 * The one procedural texture all hair shares, generated once from a seed (no canvas, so tests can run it).
 * 1024 x 1024 RGBA, four regions side by side (u ranges in HAIR_UV). Hairs are drawn one by one, back to front:
 *
 *   strand  (u 0 .. 0.25)     four locks (LOCKS, 128 x 512 each, root at v = 0): 0 and 1 are dense locks whose
 *                             hairs gather into a few points, 2 is a wisp of loose hairs, 3 a strand ragged at
 *                             both ends, to lie on combed hair. Hairs start at different heights, so a card has no root line;
 *   curl    (u 0.25 .. 0.5)   four clumps of curls (CURLS, 256 x 256 each): 0 and 1 of many locks that wind up
 *                             toward their tips, each a bundle of hairs, shadowed where one lies over another; 2 a few loose ones; 3 one ringlet;
 *   plait   (u 0.5 .. 0.75)   a braid of three bundles seen from its face (v along it, u across it, repeats);
 *   sheet   (u 0.75 .. 1)     combed hair, hair beside hair along v (repeats in v). Alpha is each hair's rank:
 *                             the material keeps the hairs ranked above the vertex's `fade`, so a hairline or a
 *                             bald crown thins out hair by hair.
 *
 * Channels: R tone (with the shadow between hairs and locks), G how open the spot is (1 on top, 0 deep: dims the
 * highlight), B a random number per hair (highlight shift, colour variation), A coverage (the sheet: rank).
 */
import * as THREE from 'three';
import { Rng } from '../../../../core/Rng';
import { releaseTextureAfterUpload } from '../../../../gfx/release';

export const HAIR_TEX = { w: 1024, h: 1024 } as const;
/** u ranges of the regions (inset a little so mip levels do not bleed across). */
export const HAIR_UV = {
  strand: [0.006, 0.244],
  curl: [0.256, 0.494],
  plait: [0.506, 0.744],
  fade: [0.756, 0.994],
} as const;

/** A card's rectangle in the texture: u0, u1, v0 (root), v1 (tip). */
export type Rect = readonly [number, number, number, number];
/** The four locks of the strand region: dense, dense and curved, wispy, ragged at both ends. */
export const LOCKS: readonly Rect[] = [
  [0.003, 0.122, 0.002, 0.494],
  [0.128, 0.247, 0.002, 0.494],
  [0.003, 0.122, 0.504, 0.996],
  [0.128, 0.247, 0.504, 0.996],
];
/** The four clumps of the curl region. */
export const CURLS: readonly Rect[] = [0, 1, 2, 3].map((k) => [0.252, 0.498, k * 0.25 + 0.003, k * 0.25 + 0.247] as const);

/** Full turns of a bundle in one repeat of the plait region. */
export const PLAIT_TURNS = 6;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A patch of the texture being painted: hairs over hairs, with their heights kept for the shadow pass. */
class Patch {
  readonly tone: Float32Array;
  readonly alpha: Float32Array;
  readonly height: Float32Array;
  readonly id: Float32Array;
  constructor(readonly w: number, readonly h: number, private readonly wrapY = false) {
    const n = w * h;
    this.tone = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.height = new Float32Array(n);
    this.id = new Float32Array(n);
  }
  /** A dab of hair of coverage `a` over what is there. */
  put(x: number, y: number, tone: number, a: number, height: number, id: number, whole = false) {
    if (x < 0 || x >= this.w) return;
    if (y < 0 || y >= this.h) {
      if (!this.wrapY) return;
      y = (y + this.h) % this.h;
    }
    const o = y * this.w + x;
    const A = this.alpha[o];
    const out = A + a * (1 - A);
    const k = out > 0 ? a / out : 0;
    this.tone[o] += (tone - this.tone[o]) * k;
    this.height[o] += (height - this.height[o]) * k;
    // A direction is not mixed with another (the mean of two is a third): the upper hair's stands.
    if (!whole) this.id[o] += (id - this.id[o]) * k;
    else if (k > 0.4) this.id[o] = id;
    this.alpha[o] = out;
  }
  /**
   * A hair along (x(t), y(t)) in `steps` straight pieces, `half(t)` its half width in texels.
   * A hair thinner than a texel is drawn a texel wide and fainter.
   */
  hair(steps: number, at: (t: number, out: Float64Array) => void, half: (t: number) => number, tone: (t: number) => number, height: (t: number) => number, id: number | 'angle') {
    const p = new Float64Array(2);
    const q = new Float64Array(2);
    at(0, p);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      at(t, q);
      const hw = half(t);
      if (hw > 0.04) {
        const dx = q[0] - p[0];
        const dy = q[1] - p[1];
        const tn = tone(t);
        const hg = height(t);
        // Curls keep the direction of the hair (0 ... 1 for half a turn) where other hair keeps its number.
        const turn = Math.atan2(dy, dx) / Math.PI;
        const mark = id === 'angle' ? turn - Math.floor(turn) : id;
        const faint = Math.min(1, hw * 2);
        const r = Math.max(0.5, hw);
        // Dabs across the hair, along the axis it crosses more steeply (one dab per texel crossed).
        const steep = Math.abs(dy) >= Math.abs(dx);
        const other = Math.floor(steep ? q[1] : q[0]);
        const last = Math.floor(steep ? p[1] : p[0]);
        const dir = other >= last ? 1 : -1;
        const stretch = Math.hypot(dx, dy) / Math.max(1e-6, steep ? Math.abs(dy) : Math.abs(dx));
        const rr = r * Math.min(1.5, stretch);
        for (let line = i === 1 ? last : last + dir; dir > 0 ? line <= other : line >= other; line += dir) {
          const f = other === last ? 1 : (line - last) / (other - last);
          const c = steep ? p[0] + dx * f : p[1] + dy * f;
          for (let k = Math.floor(c - rr - 0.5); k <= Math.ceil(c + rr + 0.5); k++) {
            const a = clamp01(rr + 0.5 - Math.abs(k + 0.5 - c)) * faint;
            if (a <= 0) continue;
            if (steep) this.put(k, line, tn, a, hg, mark, id === 'angle');
            else this.put(line, k, tn, a, hg, mark, id === 'angle');
          }
        }
      }
      p[0] = q[0];
      p[1] = q[1];
    }
  }
  /** Shadow where the neighbourhood stands higher (radius r texels): darkens the tone, returns the openness. */
  shadow(r: number, strength: number): Float32Array {
    const { w, h, height, alpha } = this;
    const src = new Float32Array(w * h);
    for (let i = 0; i < src.length; i++) src[i] = height[i] * alpha[i];
    const wide = blur(blur(src, w, h, r, this.wrapY), w, h, r, this.wrapY);
    const open = new Float32Array(w * h);
    for (let i = 0; i < open.length; i++) {
      open[i] = clamp01(1 - Math.max(0, wide[i] - height[i]) * strength);
      this.tone[i] *= 0.35 + 0.65 * open[i];
    }
    return open;
  }
}

/** Box blur (both ways). */
function blur(src: Float32Array, w: number, h: number, r: number, wrapY: boolean): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / n;
      s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  const Y = (y: number) => (wrapY ? (y + h) % h : Math.min(h - 1, Math.max(0, y)));
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Y(y) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      s += tmp[Y(y + r + 1) * w + x] - tmp[Y(y - r) * w + x];
    }
  }
  return out;
}

/** A lock of straight hair: `n` hairs gathered into `clumps` points, ending between `end` (fractions of v). */
function drawLock(p: Patch, rng: Rng, o: { n: number; clumps: number; end: [number, number]; gather: number; bend: number; wave: number; loose: number; start: number }) {
  const { w, h } = p;
  const tips = Array.from({ length: o.clumps }, (_, c) => ({
    x0: (c + 0.5) / o.clumps,
    x: 0.5 + ((c + 0.5) / o.clumps - 0.5) * (1 - 0.35 * o.gather) + rng.range(-0.05, 0.05),
    end: rng.range(o.end[0], o.end[1]),
    z: rng.range(0, 0.5),
    bend: o.bend * rng.range(0.6, 1.2),
    ph: rng.range(0, 6.3),
  }));
  const hairs = Array.from({ length: o.n }, () => {
    const c = tips[Math.floor(rng.next() * o.clumps)];
    const off = rng.range(-1, 1); // across the clump
    const loose = rng.chance(o.loose);
    return { c, off, loose, z: c.z + 0.5 * (1 - off * off) + rng.range(0, 0.25), tone: rng.range(0.62, 1), w: rng.range(0.55, 0.95), end: Math.min(0.985, c.end * (loose ? rng.range(0.6, 1.1) : rng.range(0.84, 1.03))), ph: rng.range(0, 6.3), stray: loose ? rng.range(-0.12, 0.12) : 0, id: rng.next(), start: o.start * Math.pow(rng.next(), 1.5) };
  });
  hairs.sort((a, b) => a.z - b.z);
  for (const s of hairs) {
    const width = 0.62 / o.clumps;
    p.hair(
      Math.ceil(h * s.end * 1.15),
      (t, out) => {
        const v = t * s.end;
        const g = Math.pow(v / s.c.end, 1.6) * o.gather;
        const x = s.c.x0 + s.off * width * (1 - 0.93 * Math.min(1, g)) + (s.c.x - s.c.x0) * g + s.stray * v * v + s.c.bend * v * v + o.wave * Math.sin(v * 9 + s.c.ph) * v + 0.006 * Math.sin(v * 23 + s.ph);
        // Kept inside the patch, or the lock is cut off along a straight edge.
        out[0] = (0.06 + 0.88 * clamp01(x)) * w;
        out[1] = v * h;
      },
      (t) => s.w * smooth(s.start, s.start + 0.06, t) * (1 - 0.75 * smooth(0.6, 1, t)),
      (t) => s.tone * (0.86 + 0.14 * smooth(0, 0.35, t)) * (0.78 + 0.22 * (1 - s.off * s.off)),
      () => s.z,
      s.id,
    );
  }
}

/** A clump of curls: locks that wind up toward the tip, each a bundle of hairs. */
function drawCurls(p: Patch, rng: Rng, o: { locks: number; size: [number, number]; turn: [number, number]; wide?: number; spread?: number }) {
  const { w, h } = p;
  for (let l = 0; l < o.locks; l++) {
    const z = l / o.locks;
    const hand = rng.chance(0.5) ? 1 : -1;
    const R = rng.range(o.size[0], o.size[1]) * w;
    const turns = rng.range(o.turn[0], o.turn[1]) * Math.PI * 2;
    // The eye of the curl, spread over the clump (the first ones, underneath, reach further out).
    const a = rng.range(0, 6.3);
    const d = Math.sqrt(rng.next()) * (0.5 * w - R - 0.075 * w - 3) * (o.spread ?? 1);
    const cx = w / 2 + Math.cos(a) * d;
    const cy = h / 2 + Math.sin(a) * d;
    const th0 = rng.range(0, 6.3);
    const wide = (o.wide ?? rng.range(0.03, 0.055)) * w;
    const n = o.wide ? 26 : 15;
    const base = rng.range(0.66, 1);
    const hairs = Array.from({ length: n }, (_, i) => {
      // A few hairs leave the bundle: without them a lock reads as a worm.
      const loose = rng.chance(0.22);
      return { off: (((i + 0.5) / n) * 2 - 1) * (loose ? 1.4 : 1) + rng.range(-0.08, 0.08), loose, tone: base * rng.range(0.66, 1.08), end: rng.range(0.7, 1), ph: rng.range(0, 6.3) };
    }).sort((x, y) => Math.abs(y.off) - Math.abs(x.off));
    for (const s of hairs) {
      const cyl = Math.sqrt(Math.max(0, 1 - s.off * s.off * 0.9));
      p.hair(
        Math.ceil(R * turns * 1.1 * s.end),
        (t, out) => {
          const v = t * s.end;
          const r = R * (1 - (o.wide ? 0.93 : 0.7) * Math.pow(v, 0.9)) + s.off * wide * (0.55 + 0.45 * Math.sin(Math.min(1, v * 1.5) * Math.PI)) + 0.012 * w * Math.sin(v * 7 + s.ph) * (s.loose ? 1.6 : 0.5);
          const th = th0 + hand * turns * v;
          out[0] = cx + Math.cos(th) * r;
          out[1] = cy + Math.sin(th) * r;
        },
        (t) => (s.loose ? 0.55 : 0.95) * smooth(0, 0.12, t) * (1 - 0.7 * smooth(0.7, 1, t)),
        () => s.tone * (0.5 + 0.5 * cyl),
        (t) => 1.6 * z + 0.4 * cyl + 0.25 * t,
        'angle',
      );
    }
  }
}

/** Pixel data (pure function of the seed). */
export function hairPixels(seed = 7): Uint8Array {
  const { w, h } = HAIR_TEX;
  const data = new Uint8Array(w * h * 4);
  const rng = new Rng(seed);
  const rw = w / 4;
  /** Write a finished patch at (x0, y0); empty texels take the patch's mean tone (no dark fringe in the mips). */
  const write = (p: Patch, x0: number, y0: number, open: Float32Array, rank?: Float32Array) => {
    let s = 0;
    let c = 0;
    for (let i = 0; i < p.alpha.length; i++) {
      s += p.tone[i] * p.alpha[i];
      c += p.alpha[i];
    }
    const mean = c > 0 ? s / c : 0.7;
    for (let y = 0; y < p.h; y++)
      for (let x = 0; x < p.w; x++) {
        const i = y * p.w + x;
        const o = ((y0 + y) * w + x0 + x) * 4;
        const has = p.alpha[i] > 0.004;
        data[o] = clamp01(has ? p.tone[i] : mean) * 255;
        data[o + 1] = (has ? open[i] : 0.7) * 255;
        data[o + 2] = (has ? p.id[i] : 0.5) * 255;
        data[o + 3] = clamp01(rank ? rank[i] : p.alpha[i]) * 255;
      }
  };

  // --- locks
  const locks: Parameters<typeof drawLock>[2][] = [
    { n: 230, clumps: 4, end: [0.8, 0.96], gather: 0.95, bend: 0.05, wave: 0.02, loose: 0.08, start: 0.1 },
    { n: 210, clumps: 3, end: [0.78, 0.95], gather: 1, bend: 0.16, wave: 0.03, loose: 0.08, start: 0.1 },
    { n: 34, clumps: 6, end: [0.55, 0.96], gather: 0.4, bend: 0.06, wave: 0.03, loose: 0.7, start: 0.3 },
    { n: 210, clumps: 6, end: [0.6, 0.98], gather: 0.55, bend: 0.0, wave: 0.03, loose: 0.2, start: 0.45 },
  ];
  locks.forEach((o, k) => {
    const p = new Patch(rw / 2, h / 2);
    drawLock(p, rng.fork(`lock${k}`), o);
    write(p, (k % 2) * (rw / 2), Math.floor(k / 2) * (h / 2), p.shadow(4, 1.5));
  });

  // --- curls
  const curls: Parameters<typeof drawCurls>[2][] = [
    { locks: 34, size: [0.09, 0.15], turn: [0.7, 1.3] },
    { locks: 30, size: [0.1, 0.18], turn: [0.55, 1.1] },
    { locks: 13, size: [0.11, 0.19], turn: [0.7, 1.3] },
    { locks: 4, size: [0.27, 0.36], turn: [1.3, 1.9], wide: 0.075, spread: 0.3 },
  ];
  curls.forEach((o, k) => {
    const p = new Patch(rw, h / 4);
    drawCurls(p, rng.fork(`curl${k}`), o);
    write(p, rw, k * (h / 4), p.shadow(9, 1.5));
  });

  // --- plait: three bundles braided; the one nearest the eye shows, and the plait's sides bulge with them.
  {
    const p = new Patch(rw, h, true);
    const n = PLAIT_TURNS;
    const r = rng.fork('plait');
    const fine = Array.from({ length: 96 }, () => r.next());
    for (let y = 0; y < h; y++) {
      const ph = (y / h) * n * Math.PI * 2;
      for (let x = 0; x < rw; x++) {
        const u = (x + 0.5) / rw;
        let best = -2;
        let tone = 0.3;
        let id = 0.5;
        for (let b = 0; b < 3; b++) {
          const pb = ph + (b * Math.PI * 2) / 3;
          const d = (u - 0.5 - 0.34 * Math.sin(pb)) / 0.25;
          if (Math.abs(d) >= 1) continue;
          const depth = Math.cos(pb); // toward the eye when positive
          if (depth <= best) continue;
          best = depth;
          // The bundle's own hairs, side by side across it.
          const f = (d * 0.5 + 0.5) * 26 + b * 31;
          const i = Math.floor(f);
          const e = Math.abs(f - i - 0.5) * 2;
          id = fine[i % 96];
          tone = (0.35 + 0.65 * Math.pow(1 - d * d, 0.35)) * (0.78 + 0.22 * id) * (1 - 0.3 * e * e) * (0.6 + 0.4 * (depth * 0.5 + 0.5));
        }
        if (best > -1.5) p.put(x, y, tone, 1, 0.5 + 0.5 * best, id);
      }
    }
    write(p, rw * 2, 0, p.shadow(6, 0.6));
  }

  // --- sheet: hair beside hair, wandering a little, each with its rank.
  {
    const r = rng.fork('sheet');
    const p = new Patch(rw, h, true);
    const rank = new Float32Array(rw * h);
    const N = 520;
    const hairs = Array.from({ length: N }, (_, i) => ({ x: r.next(), z: r.next(), tone: r.range(0.6, 1), id: r.next(), w: r.range(0.6, 1.15), rank: (i + 0.5) / N, ph: r.range(0, 6.3), a: r.range(0.002, 0.009), k: r.int(1, 2), ph2: r.range(0, 6.3) }));
    // Locks: neighbouring hairs share a slow wander and a height, so the sheet has strands within strands.
    const lock = Array.from({ length: 15 }, () => ({ z: r.range(0, 0.7), ph: r.range(0, 6.3), a: r.range(0.004, 0.014) }));
    hairs.sort((a, b) => a.z + lock[Math.floor(a.x * 15)].z - b.z - lock[Math.floor(b.x * 15)].z);
    for (const s of hairs) {
      const L = lock[Math.floor(s.x * 15)];
      const inLock = (s.x * 15) % 1;
      for (let y = 0; y < h; y++) {
        const a = (y / h) * Math.PI * 2;
        const x = (s.x + L.a * Math.sin(a + L.ph) + s.a * Math.sin(a * s.k * 2 + s.ph)) * rw;
        const tone = s.tone * (0.8 + 0.2 * Math.sin(inLock * Math.PI)) * (0.94 + 0.06 * Math.sin(a * 3 + s.ph2));
        // A hair ends where its rank falls below the density: the rank drifts along it, so ends are scattered.
        const rk = clamp01(s.rank + 0.16 * Math.sin(a * 2 + s.ph2));
        for (let k = Math.floor(x - s.w - 0.5); k <= Math.ceil(x + s.w + 0.5); k++) {
          const c = clamp01(s.w + 0.5 - Math.abs(k + 0.5 - x));
          if (c <= 0) continue;
          const kx = (k + rw) % rw;
          p.put(kx, y, tone, c, L.z + 0.4 * s.z, s.id);
          rank[y * rw + kx] += (rk - rank[y * rw + kx]) * c;
        }
      }
    }
    write(p, rw * 3, 0, p.shadow(5, 1.0), rank);
  }
  return data;
}

let tex: THREE.DataTexture | null = null;

/** The shared hair texture (built on first use). */
export function hairTexture(): THREE.DataTexture {
  if (tex) return tex;
  const t = new THREE.DataTexture(hairPixels(), HAIR_TEX.w, HAIR_TEX.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  // Tubes and sheets run their v along the hair unwrapped (a modulo per vertex smeared the texture backwards
  // across one segment per repeat).
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  t.name = 'hair-strands';
  // One texture shared by every hair material, never edited: the pixels go once uploaded (gfx/release).
  tex = releaseTextureAfterUpload(t);
  return t;
}
