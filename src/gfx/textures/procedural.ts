/**
 * Procedural texture generators for materials that have no photo set: fabrics, black-and-white
 * floor mosaic, Pompeian painted stucco, gilded and plain bronze, iron/lead, porphyry, opus
 * reticulatum, opus testaceum, travertine ashlar and foliage. Pure functions: they return raw RGBA arrays (row 0 = v 0, i.e. the
 * layout `DataTexture` uploads), so they run in tests and need no canvas. All are seamless.
 */
import type { ProceduralId } from './catalog';
import { fbm2D, hash2, heightToNormal, hexRgb, mixRgb, prng, srgbToLinear } from './noise';

export interface ProcImage {
  size: number;
  /** sRGB albedo, RGBA. */
  color: Uint8ClampedArray;
  /** Tangent-space normals, RGBA. */
  normal?: Uint8ClampedArray;
  /** R = ambient occlusion, G = roughness, B = metalness. */
  arm?: Uint8ClampedArray;
  /** Average linear albedo of `color` (for tint normalisation). */
  albedo: [number, number, number];
  /** Mean of arm.G in 0..1. */
  roughness: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const fract = (x: number) => x - Math.floor(x);

/** Collects the per-pixel outputs of a generator and computes the averages. */
class Img {
  readonly color: Uint8ClampedArray;
  readonly arm: Uint8ClampedArray;
  readonly height: Float32Array;
  constructor(readonly size: number) {
    this.color = new Uint8ClampedArray(size * size * 4);
    this.arm = new Uint8ClampedArray(size * size * 4);
    this.height = new Float32Array(size * size);
  }
  set(x: number, y: number, rgb: readonly number[], h: number, rough: number, ao = 1, metal = 0) {
    const i = y * this.size + x;
    const j = i * 4;
    this.color[j] = rgb[0];
    this.color[j + 1] = rgb[1];
    this.color[j + 2] = rgb[2];
    this.color[j + 3] = 255;
    this.arm[j] = ao * 255;
    this.arm[j + 1] = rough * 255;
    this.arm[j + 2] = metal * 255;
    this.arm[j + 3] = 255;
    this.height[i] = h;
  }
  finish(normalStrength: number): ProcImage {
    let r = 0;
    let g = 0;
    let b = 0;
    let ro = 0;
    // Average on a sparse grid: plenty accurate and keeps generation cheap.
    const step = Math.max(1, Math.floor(this.size / 64));
    let count = 0;
    for (let y = 0; y < this.size; y += step)
      for (let x = 0; x < this.size; x += step) {
        const j = (y * this.size + x) * 4;
        r += srgbToLinear(this.color[j] / 255);
        g += srgbToLinear(this.color[j + 1] / 255);
        b += srgbToLinear(this.color[j + 2] / 255);
        ro += this.arm[j + 1] / 255;
        count++;
      }
    return {
      size: this.size,
      color: this.color,
      arm: this.arm,
      normal: normalStrength > 0 ? heightToNormal(this.height, this.size, this.size, normalStrength) : undefined,
      albedo: [r / count, g / count, b / count],
      roughness: ro / count,
    };
  }
}

/** Plain-weave wool/linen with soft drapery wrinkles; near-white so the material tint colours it. */
function fabric(seed: number): ProcImage {
  const S = 256;
  const img = new Img(S);
  const wrinkles = fbm2D(seed, 3, 4, 0.55, 1);
  const mottle = fbm2D(seed + 5, 8, 3);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const over = ((x >> 1) + (y >> 1)) & 1;
      const weave = over ? Math.sin(Math.PI * ((x % 2) + 0.5) * 0.5) : Math.sin(Math.PI * ((y % 2) + 0.5) * 0.5);
      const w = wrinkles(u, v);
      const h = weave * 0.35 + w * 6;
      const shade = 0.86 + 0.08 * weave + 0.12 * (w - 0.5) + 0.06 * (mottle(u, v) - 0.5);
      const c = 236 * shade;
      img.set(x, y, [c, c * 0.985, c * 0.955], h, 0.95, 0.85 + 0.15 * w);
    }
  return img.finish(1.6);
}

/**
 * Black-and-white geometric floor mosaic (2nd-century Ostia style): a field of intersecting
 * circles framed by a double black band at the tile edges, ~1.5 cm tesserae with grout.
 */
function mosaic(seed: number): ProcImage {
  const S = 1024;
  const CELL = 8; // px per tessera → 128 tesserae per tile
  const N = S / CELL;
  const img = new Img(S);
  const white = hexRgb(0xe8e1d0);
  const black = hexRgb(0x2a2724);
  const red = hexRgb(0x9a3b2a);
  const grout = hexRgb(0x8f8574);
  const dirt = fbm2D(seed, 4, 4);
  // Design value per tessera: 0 white, 1 black, 2 red accent.
  const design = new Uint8Array(N * N);
  const P = 32; // pattern repeat in tesserae (= 4 repeats per tile)
  const R = P / 2;
  for (let cy = 0; cy < N; cy++)
    for (let cx = 0; cx < N; cx++) {
      const edge = Math.min(cx, cy, N - 1 - cx, N - 1 - cy);
      let d = 0;
      if (edge < 2 || (edge >= 3 && edge < 4)) d = 1;
      else if (edge >= 6) {
        const px = (cx + 0.5) % P;
        const py = (cy + 0.5) % P;
        // Circles centred on the pattern corners and its middle.
        const centres = [
          [0, 0],
          [P, 0],
          [0, P],
          [P, P],
          [R, R],
          [R, -R],
          [R, P + R],
          [-R, R],
          [P + R, R],
        ];
        for (const [ox, oy] of centres) {
          const dist = Math.hypot(px - ox, py - oy);
          if (Math.abs(dist - R) < 0.85) d = 1;
        }
        // Small red lozenge in the centre of each quatrefoil.
        if (Math.abs(px - R) + Math.abs(py - R) < 1.6 || Math.abs(px) + Math.abs(py) < 1.6) d = 2;
      } else if (edge === 5 && ((cx + cy) & 1) === 0) d = 1; // dotted inner frame line
      design[cy * N + cx] = d;
    }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const cx = (x / CELL) | 0;
      const cy = (y / CELL) | 0;
      const lx = x % CELL;
      const ly = y % CELL;
      const isGrout = lx === 0 || ly === 0;
      const r = hash2(cx, cy, seed);
      const d = design[cy * N + cx];
      const base = d === 1 ? black : d === 2 ? red : white;
      const dd = dirt(x / S, y / S);
      let rgb: number[];
      let h: number;
      let rough: number;
      if (isGrout) {
        rgb = mixRgb(grout, black, 0.25 * dd);
        h = 0;
        rough = 0.95;
      } else {
        const j = 0.9 + 0.18 * r;
        rgb = [base[0] * j, base[1] * j, base[2] * j];
        rgb = mixRgb(rgb, [120, 108, 90], 0.12 * dd);
        const e = Math.min(lx, ly, CELL - lx, CELL - ly);
        h = Math.min(1, e / 1.5) * (0.8 + 0.2 * r);
        rough = 0.55 + 0.15 * r;
      }
      img.set(x, y, rgb, h, rough, isGrout ? 0.7 : 1);
    }
  return img.finish(1.2);
}

/**
 * Pompeian "fourth style" wall painting over 3.2 m of height: black socle, red panels split by
 * black candelabra strips, a black frieze with an ochre scroll, and a cream upper zone.
 * v = 0 is the floor (box-projected UVs put v at world height).
 */
function stucco(seed: number): ProcImage {
  const S = 1024;
  const img = new Img(S);
  const mott = fbm2D(seed, 6, 5);
  const fine = fbm2D(seed + 3, 48, 2);
  const cRed = hexRgb(0x9c3022);
  const cBlack = hexRgb(0x221e1b);
  const cOchre = hexRgb(0xc8953f);
  const cWhite = hexRgb(0xe9dfc8);
  const cGreen = hexRgb(0x4f6a45);
  const panels = 3;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const pu = fract(u * panels); // position within a panel bay
      let rgb: readonly number[] = cWhite;
      if (v < 0.27) {
        rgb = cBlack;
        // Socle: thin green plant stems in each bay.
        const stem = Math.abs(pu - 0.5) < 0.003 && v > 0.05 && v < 0.22;
        const leaf = Math.abs(Math.abs(pu - 0.5) - (0.03 * Math.sin(v * 80) + 0.03)) < 0.004 && v > 0.08 && v < 0.2;
        if (stem || leaf) rgb = cGreen;
      } else if (v < 0.278) rgb = cWhite;
      else if (v < 0.8) {
        const strip = pu < 0.085 || pu > 0.915;
        if (strip) {
          rgb = cBlack;
          // Candelabrum: an ochre line with knobs.
          const cu = pu < 0.5 ? pu : pu - 1;
          if (Math.abs(cu) < 0.004 || (Math.abs(cu) < 0.016 && fract(v * 14) < 0.05)) rgb = cOchre;
        } else {
          rgb = cRed;
          // Inner ochre border.
          const iu = Math.min(pu - 0.085, 0.915 - pu);
          const iv = Math.min(v - 0.278, 0.8 - v);
          const inset = Math.min(iu * 3.2, iv); // in tile units (u spans 3.2 m, v 3.2 m)
          if (Math.abs(inset - 0.022) < 0.0025) rgb = cOchre;
          // Central vignette: a small floating figure-ish oval.
          const du = (pu - 0.5) * 3.2 / panels;
          const dv = v - 0.55;
          const e = (du / 0.045) ** 2 + (dv / 0.07) ** 2;
          if (e < 1) rgb = mixRgb(cOchre, cGreen, smooth(0.2, 1, e) * 0.6 + 0.2 * (dv > 0 ? 1 : 0));
        }
      } else if (v < 0.808) rgb = cWhite;
      else if (v < 0.895) {
        rgb = cBlack;
        // Ochre running scroll.
        const sv = 0.851 + 0.025 * Math.sin(u * Math.PI * 2 * 24);
        if (Math.abs(v - sv) < 0.003) rgb = cOchre;
        const spiral = Math.hypot(fract(u * 24) - 0.5, (v - 0.851) * 24 * 0.7) ;
        if (Math.abs(spiral - 0.22) < 0.03 && fract(u * 24) > 0.5) rgb = cGreen;
      } else {
        rgb = cWhite;
        if (Math.abs(v - 0.965) < 0.0025) rgb = cRed;
      }
      const m = mott(u, v);
      const f = fine(u, v);
      const k = 0.9 + 0.14 * m + 0.05 * (f - 0.5);
      img.set(x, y, [rgb[0] * k, rgb[1] * k, rgb[2] * k], m * 2 + f * 0.6, 0.62 + 0.15 * m);
    }
  return img.finish(0.8);
}

/** Gold leaf over bronze: faint leaf squares, polish variation and a little wear. */
function gilded(seed: number): ProcImage {
  const S = 512;
  const img = new Img(S);
  const LEAF = 32;
  const wear = fbm2D(seed, 5, 5);
  const ripple = fbm2D(seed + 9, 24, 3);
  const gold = [246, 196, 98];
  const bronze = [140, 92, 48];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const lx = (x + ((y / LEAF) | 0) * 13) % LEAF;
      const ly = y % LEAF;
      const leafId = hash2(((x + ((y / LEAF) | 0) * 13) / LEAF) | 0, (y / LEAF) | 0, seed);
      const seam = lx < 1 || ly < 1 ? 1 : 0;
      const w = smooth(0.74, 0.82, wear(u, v)) * 0.6;
      const r = ripple(u, v);
      const k = 0.94 + 0.06 * leafId - 0.03 * seam;
      let rgb = [gold[0] * k, gold[1] * k, gold[2] * k];
      rgb = mixRgb(rgb, bronze, w * 0.85);
      img.set(x, y, rgb, r * 1.2 + seam * -0.12 - w * 0.3, 0.22 + 0.1 * r + 0.06 * leafId + 0.25 * w, 1, 1);
    }
  return img.finish(0.9);
}

/**
 * Statuary bronze, kept oiled and rubbed as Roman bronzes were: golden-brown metal, polished in broad
 * soft patches, browner and duller between them, with a few thin freckles of green where the oil missed.
 */
function bronze(seed: number): ProcImage {
  const S = 256;
  const img = new Img(S);
  const tarnish = fbm2D(seed, 3, 5, 0.5);
  const grain = fbm2D(seed + 4, 48, 2);
  const spots = fbm2D(seed + 7, 7, 4, 0.6);
  const warm = [212, 160, 98];
  const dark = [190, 138, 84];
  const green = [92, 122, 98];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const p = tarnish(u, v);
      const g = grain(u, v);
      const t = smooth(0.35, 0.72, p);
      const s = smooth(0.62, 0.86, spots(u, v)) * 0.35;
      const k = 0.95 + 0.1 * (g - 0.5);
      const rgb = mixRgb(mixRgb(warm, dark, t), green, s);
      img.set(x, y, [rgb[0] * k, rgb[1] * k, rgb[2] * k], p * 0.8 + g * 0.3 + s * 0.4, 0.28 + 0.12 * t + 0.06 * g + 0.35 * s, 1, 1 - 0.7 * s);
    }
  return img.finish(0.5);
}

/** Wrought iron / cast lead: neutral grey, mottled; the material tint sets the hue. */
function metal(seed: number): ProcImage {
  const S = 256;
  const img = new Img(S);
  const n = fbm2D(seed, 5, 5);
  const g = fbm2D(seed + 2, 40, 2);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const a = n(x / S, y / S);
      const b = g(x / S, y / S);
      const c = 150 + 60 * (a - 0.5) + 14 * (b - 0.5);
      img.set(x, y, [c, c, c * 1.02], a * 2 + b * 0.5, 0.45 + 0.25 * a, 1, 1);
    }
  return img.finish(0.7);
}

/** Imperial porphyry: deep purple-red groundmass with pale feldspar crystals. */
function porphyry(seed: number): ProcImage {
  const S = 512;
  const img = new Img(S);
  const ground = fbm2D(seed, 8, 4);
  const grains = fbm2D(seed + 1, 96, 2);
  const base = [112, 40, 50];
  // Crystal specks: rasterise a few thousand small discs into a mask (wrapping).
  const mask = new Float32Array(S * S);
  const rnd = prng(seed + 77);
  for (let i = 0; i < 2600; i++) {
    const cx = rnd() * S;
    const cy = rnd() * S;
    const rad = 0.6 + rnd() ** 3 * 2.6;
    const strength = 0.55 + rnd() * 0.45;
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const d = Math.hypot(dx + 0.5 - fract(cx), dy + 0.5 - fract(cy));
        if (d > rad) continue;
        const px = (((cx | 0) + dx) % S + S) % S;
        const py = (((cy | 0) + dy) % S + S) % S;
        mask[py * S + px] = Math.max(mask[py * S + px], strength * smooth(rad, rad * 0.4, d));
      }
  }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const gm = ground(u, v);
      const gr = grains(u, v);
      const k = 0.82 + 0.3 * gm - 0.18 * smooth(0.55, 0.8, gr);
      let rgb = [base[0] * k, base[1] * k, base[2] * k];
      const m = mask[y * S + x];
      rgb = mixRgb(rgb, [226, 196, 190], m);
      img.set(x, y, rgb, gm * 0.3 + m * 0.15, 0.3 + 0.08 * gm);
    }
  return img.finish(0.5);
}

/**
 * Opus reticulatum: small square tufa blocks (cubilia) set diagonally in a net pattern with
 * light mortar joints. 7 diamonds across one repeat (≈ 8.5 cm blocks at 0.85 m per repeat).
 */
function reticulatum(seed: number): ProcImage {
  const S = 512;
  const N = 7;
  const img = new Img(S);
  const stone = fbm2D(seed, 16, 4);
  const grit = fbm2D(seed + 3, 64, 2);
  const palette = [hexRgb(0xa48a63), hexRgb(0x8f7a5c), hexRgb(0xb0956a), hexRgb(0x857565), hexRgb(0x9b8460)];
  const mortar = hexRgb(0xbdb3a0);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const a = (u + v) * N;
      const b = (u - v) * N;
      const A = Math.floor(a);
      const B = Math.floor(b);
      // Canonical cell id so the diamond lattice tiles seamlessly.
      const A0 = ((A % N) + N) % N;
      const s = (A - A0) / N;
      const B0 = (((B - s * N) % (2 * N)) + 2 * N) % (2 * N);
      const r = hash2(A0, B0, seed);
      const fa = a - A;
      const fb = b - B;
      const e = Math.min(fa, 1 - fa, fb, 1 - fb);
      const st = stone(u, v);
      const gr = grit(u, v);
      const joint = 0.075 + 0.02 * (st - 0.5);
      const block = smooth(joint, joint + 0.08, e);
      const pc = palette[Math.floor(r * palette.length)];
      const k = 0.85 + 0.25 * st + 0.08 * (gr - 0.5);
      const stoneRgb = [pc[0] * k, pc[1] * k, pc[2] * k];
      const mortRgb = mixRgb(mortar, [150, 140, 125], gr * 0.5);
      const rgb = mixRgb(mortRgb, stoneRgb, block);
      const h = block * (1 + 0.35 * st + 0.25 * r) + gr * 0.15;
      img.set(x, y, rgb, h * 4, 0.85 + 0.1 * gr, 0.65 + 0.35 * block);
    }
  return img.finish(2.2);
}

/**
 * Takes out of a sheet's colour what is broader than about two cells of a `n` × `n` grid (bricks of one
 * colour that happen to lie together), channel by channel: the eye counts those as the sheet repeats.
 */
function flattenColor(px: Uint8ClampedArray, S: number, n: number) {
  const c = S / n, sum = new Float32Array(n * n * 3), mean = [0, 0, 0];
  for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) {
    const g = (Math.floor(y / c) * n + Math.floor(x / c)) * 3, j = (y * S + x) * 4;
    for (let k = 0; k < 3; k++) sum[g + k] += px[j + k];
  }
  const per = (c / 2) * (c / 2);
  for (let g = 0; g < sum.length; g++) mean[g % 3] += (sum[g] /= per) / (n * n);
  for (let y = 0; y < S; y++) {
    const fy = (y + 0.5) / c - 0.5 + n, y0 = Math.floor(fy), ty = fy - y0, a = (y0 % n) * n, b = ((y0 + 1) % n) * n;
    for (let x = 0; x < S; x++) {
      const fx = (x + 0.5) / c - 0.5 + n, x0 = Math.floor(fx), tx = fx - x0, p = x0 % n, q = (x0 + 1) % n, j = (y * S + x) * 4;
      for (let k = 0; k < 3; k++) {
        const top = sum[(a + p) * 3 + k] * (1 - tx) + sum[(a + q) * 3 + k] * tx, low = sum[(b + p) * 3 + k] * (1 - tx) + sum[(b + q) * 3 + k] * tx;
        px[j + k] *= mean[k] / (top + (low - top) * ty);
      }
    }
  }
}

/**
 * Opus testaceum as faced in Trajan's Rome: long, thin bricks (about 4 cm tall, 20–42 cm long, cut
 * from bessales and sesquipedales) in courses of 6 cm, so the grey-beige pozzolana mortar is a third
 * of the face, with one bonding course of whole two-foot bricks (bipedales) per repeat. Firing varies
 * a little from brick to brick (pinkish red to buff, few overfired); no brick stands out enough to be
 * counted as the texture repeats, and nothing in the sheet is wider than a brick or two: clouds of
 * colour in it came back every 2.4 m across a big wall. Slow changes are the shader's, in the world. The mortar is flush in places and washed out in others. Designed for a 2.4 × 2.4 m repeat:
 * 40 courses. No ARM map: the joints' shade is in the colour and the roughness is even.
 */
function testaceum(seed: number): ProcImage {
  const S = 1024;
  const C = 40;
  const M = 2.4;
  const BOND = 23; // the bonding course
  const img = new Img(S);
  const rnd = prng(seed + 7);
  // Head joints per course: bricks of random length laid until the course wraps exactly.
  const heads: number[][] = [];
  for (let c = 0; c < C; c++) {
    const lens: number[] = [];
    let sum = 0;
    while (sum < 0.96) {
      const l = (c === BOND ? 0.58 + rnd() * 0.04 : 0.2 + rnd() * 0.22) / M;
      lens.push(l);
      sum += l;
    }
    const k = 1 / sum;
    let at = rnd();
    const row: number[] = [];
    for (const l of lens) {
      row.push(fract(at));
      at += l * k;
    }
    heads.push(row.sort((a, b) => a - b));
  }
  const mortarN = fbm2D(seed + 1, 40, 3);
  const face = fbm2D(seed + 2, 24, 4);
  const wash = fbm2D(seed + 8, 26, 2); // where the pointing is washed out
  const grit = fbm2D(seed + 3, 200, 2);
  const chip = fbm2D(seed + 4, 70, 3);
  const wavy = fbm2D(seed + 5, 10, 2);
  const red = hexRgb(0xa3634b);
  const orange = hexRgb(0xb07656);
  const buff = hexRgb(0xb48e6c);
  const dark = hexRgb(0x7f5243);
  const mortar = hexRgb(0xb7a68e);
  const mortarLow = hexRgb(0x827160);
  const courseH = 1 / C;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      // Courses are laid by eye: they wander by a few millimetres.
      const v = fract(y / S + (wavy(u, y / S) - 0.5) * 0.0045);
      const c = Math.min(C - 1, Math.floor(v / courseH));
      const fv = (v - c * courseH) / courseH;
      const row = heads[c];
      // The brick this pixel is in: the last head joint at or before u (wrapping).
      let bi = row.length - 1;
      for (let i = 0; i < row.length; i++) if (row[i] <= u) bi = i;
      const h0 = row[bi];
      const h1 = bi + 1 < row.length ? row[bi + 1] : row[0] + 1;
      const uu = u < h0 ? u + 1 : u;
      const r = hash2(c, bi, seed);
      const r2 = hash2(c * 7 + 3, bi * 13 + 1, seed + 5);
      const r3 = hash2(c * 5 + 1, bi * 11 + 7, seed + 9);
      // Distances to the brick's edges in pixels (the bed joint is ~2 cm, the head joint ~1 cm);
      // the arrises are worn, so the edge wanders by a few millimetres.
      const ch = chip(u, v);
      const bedIn = 0.3 + 0.1 * (r3 - 0.5);
      const dBed = Math.min(fv - bedIn * 0.5, 1 - bedIn * 0.5 - fv) * courseH * S;
      const dHead = Math.min(uu - h0, h1 - uu) * S - 2.2;
      const e = Math.min(dBed, dHead) - 2.4 * (ch - 0.5) * 2;
      const brick = smooth(-0.6, 1.4, e);
      const fire = clamp01(0.5 + (r - 0.5) * 0.9);
      let pc = fire < 0.55 ? mixRgb(red, orange, fire / 0.55) : mixRgb(orange, buff, (fire - 0.55) / 0.45);
      if (r2 > 0.955) pc = mixRgb(pc, dark, 0.4);
      if (c === BOND) pc = mixRgb(pc, buff, 0.2);
      const f = face(u, v);
      const g = grit(u, v);
      const tone = 0.93 + 0.14 * hash2(c + 17, bi * 3 + 5, seed + 11);
      const k = tone * (0.86 + 0.26 * f + 0.14 * (g - 0.5)) * (1 - 0.1 * smooth(3, 0, e));
      const pit = smooth(0.64, 0.74, g) * 0.3;
      const brickRgb = [pc[0] * k * (1 - 0.35 * pit), pc[1] * k * (1 - 0.4 * pit), pc[2] * k * (1 - 0.45 * pit)];
      const mn = mortarN(u, v);
      const ws = smooth(0.42, 0.68, wash(u, v));
      // Washed-out joints are deep and dark, flush ones pale and gritty, smeared over the arris.
      let mortRgb = mixRgb(mortar, mortarLow, clamp01(0.15 + 0.4 * (mn - 0.3) + 0.55 * ws));
      mortRgb = mixRgb(mortRgb, [205, 198, 182], smooth(0.68, 0.78, grit(u * 2 + 0.31, v * 2 + 0.57)) * 0.4);
      const smear = (1 - ws) * smooth(3.5, 0, e) * smooth(0.5, 0.7, mn) * 0.55;
      const rgb = mixRgb(mortRgb, mixRgb(brickRgb, mortRgb, smear), brick);
      const joint = 0.55 - 0.55 * ws + 0.25 * mn;
      const h = brick * (1 + 0.2 * f + 0.18 * (r3 - 0.5) - pit * 0.6) + (1 - brick) * joint + g * 0.1;
      img.set(x, y, rgb, h * 3, 0.9);
    }
  }
  flattenColor(img.color, S, 16);
  return { ...img.finish(1.5), arm: undefined };
}

/**
 * Lapis Tiburtinus (fresh in AD 113, honed, never pockmarked): warm cream laid down in wavy beds, some
 * tight and pale, some honey-coloured and porous, with strings of small ragged voids drawn out along
 * them. No joints: the shader cuts it into blocks (stonePatch.ts), each from its own place in this
 * sheet. Designed for a 2.4 × 1.2 m repeat, so features are drawn half as wide as they appear.
 */
function travertine(seed: number): ProcImage {
  const S = 1024;
  const img = new Img(S);
  const warp = fbm2D(seed, 3, 3, 0.5, 2);
  const bed = fbm2D(seed + 1, 1, 3, 0.6, 9);
  const lam = fbm2D(seed + 6, 1, 3, 0.6, 40);
  const lamFine = fbm2D(seed + 2, 3, 2, 0.5, 170);
  const mott = fbm2D(seed + 3, 5, 4, 0.5, 5);
  const grain = fbm2D(seed + 4, 110, 2, 0.6, 220);
  const rag = fbm2D(seed + 5, 60, 3, 0.6, 150);
  const where = fbm2D(seed + 8, 9, 3, 0.6, 14);
  const cream = hexRgb(0xe4dac4);
  const light = hexRgb(0xece4d3);
  const honey = hexRgb(0xd3bd94);
  const grey = hexRgb(0xc9c1b0);
  const pore = hexRgb(0x7d6d53);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const lv = v + (warp(u, v) - 0.5) * 0.06;
      const B = bed(u, lv);
      const L = lam(u, lv);
      const lf = lamFine(u, lv);
      const m = mott(u, v);
      const g = grain(u, v);
      let rgb = mixRgb(cream, light, smooth(0.48, 0.72, B));
      rgb = mixRgb(rgb, honey, smooth(0.5, 0.28, B) * 0.36 * (0.45 + L));
      rgb = mixRgb(rgb, grey, smooth(0.5, 0.8, m) * 0.3);
      const k = 1 + 0.07 * (L - 0.5) + 0.05 * (lf - 0.5) + 0.05 * (g - 0.5);
      rgb = [rgb[0] * k, rgb[1] * k, rgb[2] * k];
      // Voids: the ragged noise, squeezed along the bedding, breaks through where a bed is porous.
      const porous = smooth(0.62, 0.3, B) * 0.075 + smooth(0.55, 0.8, L) * 0.05 + (where(u, lv) - 0.5) * 0.16;
      const vd = smooth(0.75 - porous, 0.805 - porous, rag(u, lv));
      rgb = mixRgb(rgb, pore, vd * 0.55);
      const h = (B - 0.5) * 0.3 + (L - 0.5) * 0.35 + (lf - 0.5) * 0.12 + g * 0.12 - vd * 1.5;
      img.set(x, y, rgb, h, 0.8 + 0.1 * g + 0.08 * vd, 1 - 0.45 * vd);
    }
  return img.finish(2.0);
}

/**
 * Two courses of blocks darkened into a stone sheet (in place), for the Low tier, whose shader does not cut
 * the joints: bed joints at v = 0 and 0.5, two head joints a course.
 */
export function bakeCourses(img: ProcImage) {
  const S = img.size;
  const heads = [0.31, 0.83];
  const w = Math.max(1, Math.round(S / 512));
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const row = y < S / 2 ? 0 : 1;
      if (y % (S / 2) >= w && Math.abs(x - Math.round(heads[row] * S)) >= w) continue;
      const i = (y * S + x) * 4;
      for (let c = 0; c < 3; c++) img.color[i + c] *= 0.72;
    }
}

/** Leaf clusters for foliage cards/blobs: dark interiors, lit leaf edges. */
function foliage(seed: number): ProcImage {
  const S = 256;
  const img = new Img(S);
  const big = fbm2D(seed, 6, 4, 0.6);
  const small = fbm2D(seed + 1, 32, 3);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const b = big(u, v);
      const s = small(u, v);
      const h = b * 0.7 + s * 0.6;
      const k = 0.55 + 0.75 * smooth(0.3, 0.8, h);
      img.set(x, y, [120 * k, 150 * k, 90 * k], h * 6, 0.85, 0.5 + 0.5 * smooth(0.25, 0.7, h));
    }
  return img.finish(1.5);
}

const GENERATORS: Record<ProceduralId, (seed: number) => ProcImage> = {
  fabric,
  mosaic,
  stucco,
  gilded,
  bronze,
  metal,
  porphyry,
  reticulatum,
  testaceum,
  foliage,
  travertine,
};

const cache = new Map<string, ProcImage>();

/**
 * Half-size sets (phones, gfx/mobileLite.ts): the generators run at their own size and the result is
 * box-filtered 2x, so the look is the same, the texel density halves, and a set is a quarter of the memory.
 * Set before the first set is asked for (`enableCompressedTextures`); the worker gets it with its ids.
 */
let half = false;
export function setProceduralHalf(on: boolean) {
  half = on;
}
export function proceduralHalf(): boolean {
  return half;
}

/** Box-filter a square RGBA byte image to half its size. `normals` averages the vectors and renormalises. */
function halve(src: Uint8ClampedArray, size: number, normals: boolean): Uint8ClampedArray {
  const n = size >> 1;
  const out = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = ((2 * y) * size + 2 * x) * 4;
      const b = a + 4;
      const c = a + size * 4;
      const d = c + 4;
      const o = (y * n + x) * 4;
      if (normals) {
        let nx = 0, ny = 0, nz = 0;
        for (const q of [a, b, c, d]) {
          nx += src[q] / 127.5 - 1;
          ny += src[q + 1] / 127.5 - 1;
          nz += src[q + 2] / 127.5 - 1;
        }
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        out[o] = (nx / l + 1) * 127.5;
        out[o + 1] = (ny / l + 1) * 127.5;
        out[o + 2] = (nz / l + 1) * 127.5;
        out[o + 3] = 255;
      } else {
        for (let k = 0; k < 4; k++) out[o + k] = (src[a + k] + src[b + k] + src[c + k] + src[d + k]) / 4;
      }
    }
  return out;
}

function halveImage(img: ProcImage): ProcImage {
  if (img.size < 1024) return img;
  return {
    ...img,
    size: img.size >> 1,
    color: halve(img.color, img.size, false),
    normal: img.normal ? halve(img.normal, img.size, true) : undefined,
    arm: img.arm ? halve(img.arm, img.size, false) : undefined,
  };
}

/** Prefetch counters (debug, scripts/perf-boot.mjs): sets that arrived from the worker in time, and late ones. */
export const procPrefetch = { requested: 0, arrived: 0, late: 0 };

/**
 * Generate these sets in a worker now, so the materials find them ready instead of computing them
 * on the main thread during the boot (seed 1, the materials' seed). A set asked for before its
 * pixels arrive is generated here as before and the worker's copy is dropped. No-op without
 * workers (tests).
 */
export function prefetchProcedural(ids: readonly ProceduralId[]) {
  if (typeof Worker === 'undefined' || !ids.length) return;
  let worker: Worker;
  try {
    worker = new Worker(new URL('./proc.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return;
  }
  let left = ids.length;
  procPrefetch.requested += ids.length;
  worker.onmessage = (e: MessageEvent<{ id: ProceduralId; img?: ProcImage }>) => {
    const key = `${e.data.id}:1`;
    if (e.data.img && !cache.has(key)) {
      cache.set(key, e.data.img);
      procPrefetch.arrived++;
    } else procPrefetch.late++;
    if (--left === 0) worker.terminate();
  };
  worker.onerror = () => worker.terminate();
  worker.postMessage({ ids, half });
}

/** Generate (or fetch from cache) a procedural texture set. */
export function generateProcedural(id: ProceduralId, seed = 1): ProcImage {
  const key = `${id}:${seed}`;
  let img = cache.get(key);
  if (!img) {
    img = half ? halveImage(GENERATORS[id](seed)) : GENERATORS[id](seed);
    cache.set(key, img);
  }
  return img;
}
