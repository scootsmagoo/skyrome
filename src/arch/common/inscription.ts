/**
 * Inscriptions and painted signs: Latin text rendered to a canvas and turned into a textured
 * panel. Three looks:
 *  - 'carved'  V-cut letters in stone, picked out in red paint (rubrication) — honorific arches,
 *              tombs, temple friezes.
 *  - 'bronze'  raised gilded-bronze letters (litterae aureae) on marble.
 *  - 'painted' dipinti: red/black letters brushed on whitewashed plaster (shop signs, election
 *              notices, graffiti boards).
 *
 * Letters use Cinzel (SIL OFL, after Roman inscriptional capitals), self-hosted under
 * public/textures/fonts. Panels drawn before the font has loaded are redrawn once it arrives.
 * Text goes through `latinize()`: capitals, U→V, J→I, word gaps → interpuncts.
 */
import * as THREE from 'three';
import type { MeshBuilder } from '../../gfx/MeshBuilder';
import { releaseTextureAfterUpload } from '../../gfx/release';
import { lite } from '../../gfx/mobileLite';
import type { MaterialId } from '../../gfx/materialIds';
import { heightToNormal } from '../../gfx/textures/noise';

export type InscriptionStyle = 'carved' | 'bronze' | 'painted';

export interface InscriptionSpec {
  lines: string[];
  /** Panel size in metres (sets the texture aspect). */
  width: number;
  height: number;
  style?: InscriptionStyle;
  /** Ground colour (CSS). Defaults: marble for carved/bronze, whitewash for painted. */
  ground?: string;
  /** Letter colour (CSS). Defaults: rubrication red, gold, or dipinto red. */
  ink?: string;
  /** Replace word gaps with interpuncts (·). Default true except for painted signs. */
  interpunct?: boolean;
  /** Relative letter heights per line (default: first line 1, the rest 0.82). */
  sizes?: number[];
  /** Horizontal squeeze of letters (rustic capitals on signs ≈ 0.8). */
  condense?: number;
  /** Texture resolution (px per metre, default 220, max side 2048). */
  pxPerMeter?: number;
  /** Draw a thin moulded border inside the panel edge. */
  border?: boolean;
  /**
   * Monumental inscriptions (arch attics, the column's pedestal) get their own full-resolution
   * material. Everything else — labels, shop signs, notices — is packed into shared atlas pages
   * per style: one material (one draw call per building) however many signs there are.
   */
  monumental?: boolean;
}

/** Roman orthography: upper case, U→V, J→I, optional interpuncts between words. */
export function latinize(text: string, interpunct = true): string {
  let s = text.toUpperCase().replace(/U/g, 'V').replace(/J/g, 'I');
  if (interpunct) s = s.trim().replace(/\s+/g, ' · ');
  return s;
}

export interface LineLayout {
  /** Letter height in panel fractions (of the panel height). */
  size: number;
  /** Baseline position from the top, in panel fractions. */
  baseline: number;
}

/**
 * Vertical layout: letter heights proportional to `sizes`, line gap 0.45 × letter height,
 * the block centred with margins. Pure (tested).
 */
export function layoutLines(n: number, sizes?: number[], margin = 0.12): LineLayout[] {
  const rel = Array.from({ length: n }, (_, i) => sizes?.[i] ?? (i === 0 ? 1 : 0.82));
  const gap = 0.45;
  const totalRel = rel.reduce((a, r) => a + r, 0) + gap * rel.slice(1).reduce((a, r) => a + r, 0);
  const scale = (1 - 2 * margin) / totalRel;
  const out: LineLayout[] = [];
  let y = margin;
  rel.forEach((r, i) => {
    if (i > 0) y += gap * r * scale;
    y += r * scale;
    out.push({ size: r * scale, baseline: y });
  });
  return out;
}

// ---------------------------------------------------------------- font loading

const FONT = 'Cinzel';
let fontState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
let fontPromise: Promise<void> | null = null;
const redraw = new Set<() => void>();

function fontUrl() {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return `${base}textures/fonts/Cinzel-latin.woff2`;
}

/** Start loading the inscription font (idempotent). Resolves when ready (or failed). */
export function loadInscriptionFont(): Promise<void> {
  if (fontPromise) return fontPromise;
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') {
    fontState = 'failed';
    return (fontPromise = Promise.resolve());
  }
  fontState = 'loading';
  const face = new FontFace(FONT, `url(${fontUrl()})`, { weight: '400 900' });
  fontPromise = face
    .load()
    .then((f) => {
      (document.fonts as unknown as { add(f: FontFace): void }).add(f);
      fontState = 'ready';
      for (const fn of redraw) fn();
      redraw.clear();
      sealPages();
    })
    .catch((err) => {
      fontState = 'failed';
      sealPages();
      console.warn('[inscription] font failed to load; using a fallback serif', err);
    });
  return fontPromise;
}

function fontFamily() {
  return fontState === 'ready' ? `${FONT}, 'Times New Roman', serif` : `'Times New Roman', Times, serif`;
}

// ---------------------------------------------------------------- rendering

interface Rendered {
  w: number;
  h: number;
  /** Rows run up the texture (row 0 = v 0), as a DataTexture's do. */
  color: Uint8ClampedArray;
  /** Relief and AO / roughness / metalness; absent when the caller has no use for them (painted atlas panels). */
  normal?: Uint8ClampedArray;
  arm?: Uint8ClampedArray;
}

/**
 * A panel's pixels from its letters: `soft` (the bevel; carved and bronze only) and `sharp` (the ink), canvas RGBA with
 * row 0 at the top, white on black. `G` and `I`: ground and ink, sRGB 0..255. Pure, and written for speed: the city's
 * inscriptions are some four million pixels, drawn while the player waits.
 */
export function shadePanel(style: InscriptionStyle, G: readonly number[], I: readonly number[], soft: Uint8ClampedArray | null, sharp: Uint8ClampedArray, w: number, h: number, opts: { border?: boolean; relief?: boolean } = {}): Rendered {
  const relief = opts.relief !== false;
  const color = new Uint8ClampedArray(w * h * 4);
  const arm = relief ? new Uint8ClampedArray(w * h * 4) : undefined;
  const height = relief ? new Float32Array(w * h) : null;
  const [g0, g1, g2] = G;
  const d0 = I[0] - g0, d1 = I[1] - g1, d2 = I[2] - g2;
  const carved = style === 'carved', bronze = style === 'bronze';
  // The minimal standard generator (× 16807 mod 2³¹ − 1), the modulo folded: a float % is several times dearer.
  let seed = 1234567;
  for (let y = 0; y < h; y++) {
    // Canvas rows run top-down, a texture's up.
    let o = (h - 1 - y) * w;
    for (let i = y * w, end = i + w; i < end; i++, o++) {
      const m = soft ? soft[i * 4] / 255 : 0;
      const sm = sharp[i * 4] / 255;
      let p = seed * 16807, hi = Math.floor(p / 2147483648);
      seed = p - hi * 2147483648 + hi;
      if (seed >= 2147483647) seed -= 2147483647;
      const n = (seed / 2147483647 - 0.5) * 0.05;
      const j = o * 4;
      let t: number, k: number, rough: number, metal = 0, z: number;
      if (carved) {
        // Recessed letters: darker in the groove, rubricated.
        t = sm * 0.85;
        k = 1 - 0.12 * m + n;
        rough = 0.5 + 0.25 * sm;
        z = -m;
      } else if (bronze) {
        t = metal = sm;
        k = 1 + n;
        rough = 0.5 - 0.22 * sm;
        z = m;
      } else {
        p = seed * 16807;
        hi = Math.floor(p / 2147483648);
        seed = p - hi * 2147483648 + hi;
        if (seed >= 2147483647) seed -= 2147483647;
        t = sm * (0.85 + (seed / 2147483647) * 0.15);
        k = 1 + n * 1.6;
        rough = 0.85;
        z = n * 0.5;
      }
      color[j] = (g0 + d0 * t) * k;
      color[j + 1] = (g1 + d1 * t) * k;
      color[j + 2] = (g2 + d2 * t) * k;
      color[j + 3] = 255;
      if (arm) {
        arm[j] = carved ? 255 * (1 - 0.35 * m) : 255;
        arm[j + 1] = rough * 255;
        arm[j + 2] = metal * 255;
        arm[j + 3] = 255;
        height![o] = z;
      }
    }
  }
  if (opts.border) {
    // Thin incised border (a simple frame line) 6% in from the edge.
    const bx = Math.round(w * 0.04);
    const by = Math.round(h * 0.07);
    const lw = Math.max(2, Math.round(h / 120));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const onX = (Math.abs(x - bx) < lw || Math.abs(x - (w - 1 - bx)) < lw) && y >= by && y <= h - 1 - by;
        const onY = (Math.abs(y - by) < lw || Math.abs(y - (h - 1 - by)) < lw) && x >= bx && x <= w - 1 - bx;
        if (onX || onY) {
          const i = y * w + x;
          if (height) height[i] = Math.min(height[i], -0.8);
          color[i * 4] *= 0.8;
          color[i * 4 + 1] *= 0.8;
          color[i * 4 + 2] *= 0.8;
        }
      }
  }
  return { w, h, color, arm, normal: height ? heightToNormal(height, w, h, style === 'painted' ? 0.5 : 2.2) : undefined };
}

function drawText(ctx: CanvasRenderingContext2D, spec: InscriptionSpec, w: number, h: number, fill: string, blur = 0) {
  const style = spec.style ?? 'carved';
  const interp = spec.interpunct ?? style !== 'painted';
  const layout = layoutLines(spec.lines.length, spec.sizes, spec.border ? 0.16 : 0.12);
  const condense = spec.condense ?? (style === 'painted' ? 0.82 : 1);
  ctx.fillStyle = fill;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (blur) ctx.filter = `blur(${blur}px)`;
  spec.lines.forEach((line, i) => {
    const text = latinize(line, interp);
    const L = layout[i];
    let px = L.size * h * 1.38; // cap height ≈ 0.72 em
    ctx.font = `${style === 'bronze' ? 700 : 600} ${px}px ${fontFamily()}`;
    const spacing = px * 0.06;
    (ctx as unknown as { letterSpacing?: string }).letterSpacing = `${spacing}px`;
    const maxW = w * (spec.border ? 0.86 : 0.92);
    let tw = ctx.measureText(text).width * condense;
    if (tw > maxW) {
      px *= maxW / tw;
      ctx.font = `${style === 'bronze' ? 700 : 600} ${px}px ${fontFamily()}`;
      (ctx as unknown as { letterSpacing?: string }).letterSpacing = `${px * 0.06}px`;
      tw = maxW;
    }
    ctx.save();
    ctx.translate(w / 2, L.baseline * h);
    ctx.scale(condense, 1);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  });
  ctx.filter = 'none';
}

/** Texture size for a panel at `ppm` pixels per metre, capped at `max` px on the longer side. */
export function panelPixels(spec: InscriptionSpec, ppm: number, max: number): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(spec.width * ppm, spec.height * ppm));
  return { w: Math.max(16, Math.round(spec.width * ppm * scale)), h: Math.max(16, Math.round(spec.height * ppm * scale)) };
}

let sharedCanvas: HTMLCanvasElement | null = null;

function render(spec: InscriptionSpec, size = panelPixels(spec, spec.pxPerMeter ?? 220, 2048), relief = true): Rendered {
  const { w, h } = size;
  const style = spec.style ?? 'carved';
  const canvas = (sharedCanvas ??= document.createElement('canvas'));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const letters = (blur: number) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    drawText(ctx, spec, w, h, '#fff', blur);
    return ctx.getImageData(0, 0, w, h).data;
  };
  // Letter mask (white on black), softened for V-cut bevels (paint has none); and sharp, for the ink.
  const soft = style === 'painted' ? null : letters(style === 'carved' ? Math.max(0.6, h / 300) : 0.4);
  const sharp = letters(0);
  const ground = new THREE.Color(spec.ground ?? (style === 'painted' ? '#e8e0cc' : '#ebe6db'));
  const ink = new THREE.Color(spec.ink ?? (style === 'carved' ? '#8c2a1c' : style === 'bronze' ? '#e8b85a' : '#a32418'));
  // THREE.Color stores linear; convert back to sRGB bytes.
  const toSrgb = (c: THREE.Color) => {
    const s = c.clone().convertLinearToSRGB();
    return [s.r * 255, s.g * 255, s.b * 255];
  };
  return shadePanel(style, toSrgb(ground), toSrgb(ink), soft, sharp, w, h, { border: spec.border, relief });
}

function dataTex(data: Uint8ClampedArray, w: number, h: number, srgb: boolean) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();

/** A unique full-resolution material for one (monumental) inscription. Cached by spec. */
export function inscriptionMaterial(spec: InscriptionSpec): THREE.MeshStandardMaterial {
  const key = JSON.stringify(spec);
  let mat = materials.get(key);
  if (mat) return mat;
  const style = spec.style ?? 'carved';
  mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: style === 'bronze' ? 1 : 0 });
  mat.name = `inscription:${spec.lines[0]?.slice(0, 24) ?? ''}`;
  if (typeof document === 'undefined') {
    materials.set(key, mat);
    return mat;
  }
  const apply = () => {
    const r = render(spec);
    const old = [mat!.map, mat!.normalMap, mat!.roughnessMap];
    // Each (re)draw makes fresh textures, so their pixels can go once uploaded (gfx/release).
    mat!.map = releaseTextureAfterUpload(dataTex(r.color, r.w, r.h, true));
    mat!.normalMap = releaseTextureAfterUpload(dataTex(r.normal!, r.w, r.h, false));
    const arm = releaseTextureAfterUpload(dataTex(r.arm!, r.w, r.h, false));
    mat!.roughnessMap = arm;
    mat!.aoMap = arm;
    if (style === 'bronze') mat!.metalnessMap = arm;
    mat!.needsUpdate = true;
    for (const t of old) t?.dispose();
  };
  apply();
  if (fontState !== 'ready') {
    redraw.add(apply);
    loadInscriptionFont();
  }
  materials.set(key, mat);
  return mat;
}

// ---------------------------------------------------------------- shared atlas pages

/** Atlas page size (px). 1024² holds ~20 shop signs at the default densities. */
export const ATLAS_PAGE = lite.atlas ? 512 : 1024;
/** Pixel densities scale with the page, so a page holds the same signs (phones: half the pixels per metre). */
const ATLAS_K = ATLAS_PAGE / 1024;
const PAD = 4;
/** Pixel density per style in the atlas (signs are read at a few metres, not inches). */
const ATLAS_PPM: Record<InscriptionStyle, number> = { carved: 200, bronze: 200, painted: 150 };

/** Shelf packer state for one page. Pure. */
export interface Shelves {
  size: number;
  x: number;
  y: number;
  rowH: number;
}

/** Place a w × h rectangle (padding included by the caller) on a page, or null when it is full. Pure. */
export function shelfPack(st: Shelves, w: number, h: number): { x: number; y: number } | null {
  if (w > st.size || h > st.size) return null;
  if (st.x + w > st.size) {
    st.y += st.rowH;
    st.x = 0;
    st.rowH = 0;
  }
  if (st.y + h > st.size) return null;
  const at = { x: st.x, y: st.y };
  st.x += w;
  st.rowH = Math.max(st.rowH, h);
  return at;
}

interface AtlasEntry {
  spec: InscriptionSpec;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface AtlasPage {
  style: InscriptionStyle;
  shelves: Shelves;
  entries: AtlasEntry[];
  material: THREE.MeshStandardMaterial;
  color?: Uint8ClampedArray;
  normal?: Uint8ClampedArray;
  arm?: Uint8ClampedArray;
  textures: THREE.DataTexture[];
  /** No more panels go on this page: its pixels are dropped once the GPU has them. */
  sealed?: boolean;
  /** The page lives on the GPU only: panels are copied into its textures (`gpuBlit`), no pixels are kept. */
  gpu?: { color: THREE.DataTexture; normal?: THREE.DataTexture; arm?: THREE.DataTexture };
}

const pages: AtlasPage[] = [];
const atlasCache = new Map<string, { page: AtlasPage; entry: AtlasEntry }>();

/**
 * The game's renderer, once there is one (main.ts). With it the atlas pages keep no pixels at all:
 * each panel is rendered on its own and copied into the page's textures on the GPU, and the GPU
 * rebuilds the mip chain. Without it (tests, tools) a page keeps its pixels until it is sealed. The
 * open pages were 28 MB of the Forum's heap (memory audit, phase 3), and every new panel used to
 * re-upload its whole page (3 × 4 MB).
 */
let gpuRenderer: THREE.WebGLRenderer | null = null;

export function setInscriptionRenderer(renderer: THREE.WebGLRenderer | null) {
  gpuRenderer = renderer;
}

function newPage(style: InscriptionStyle): AtlasPage {
  const S = ATLAS_PAGE;
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: style === 'painted' ? 0.85 : 1, metalness: style === 'bronze' ? 1 : 0 });
  material.name = `inscriptions:${style}#${pages.filter((p) => p.style === style).length}`;
  const page: AtlasPage = { style, shelves: { size: S, x: 0, y: 0, rowH: 0 }, entries: [], material, textures: [] };
  if (typeof document !== 'undefined' && gpuRenderer) {
    // GPU-resident: storage only (no data to upload: `dataReady` false), panels arrive by copies.
    // Carved stone has no metal: its AO/roughness map needs two channels only (RG8, half the bytes;
    // the material reads AO from .r and roughness from .g either way).
    const tex = (srgb: boolean, rg = false) => {
      const t = new THREE.DataTexture(null, S, S, rg ? THREE.RGFormat : THREE.RGBAFormat, THREE.UnsignedByteType);
      if (rg) t.unpackAlignment = 2;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 8;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.source.dataReady = false;
      t.needsUpdate = true;
      page.textures.push(t);
      return t;
    };
    page.gpu = { color: tex(true) };
    material.map = page.gpu.color;
    if (style !== 'painted') {
      page.gpu.normal = tex(false);
      page.gpu.arm = tex(false, style === 'carved');
      material.normalMap = page.gpu.normal;
      material.roughnessMap = page.gpu.arm;
      material.aoMap = page.gpu.arm;
      if (style === 'bronze') material.metalnessMap = page.gpu.arm;
    }
  } else if (typeof document !== 'undefined') {
    // Painted dipinti are flat and evenly matte: colour only. Carved and bronze need relief and
    // a roughness/metal map.
    page.color = new Uint8ClampedArray(S * S * 4);
    const tex = (d: Uint8ClampedArray, srgb: boolean) => {
      const t = dataTex(d, S, S, srgb);
      page.textures.push(t);
      return t;
    };
    material.map = tex(page.color, true);
    if (style !== 'painted') {
      page.normal = new Uint8ClampedArray(S * S * 4);
      page.arm = new Uint8ClampedArray(S * S * 4);
      material.normalMap = tex(page.normal, false);
      const arm = tex(page.arm, false);
      material.roughnessMap = arm;
      material.aoMap = arm;
      if (style === 'bronze') material.metalnessMap = arm;
    }
  }
  pages.push(page);
  return page;
}

/**
 * Seal every atlas page but the newest of each style, and drop sealed pages' pixels once the GPU
 * has them (≈ 4–12 MB a page). Only once the font is settled: its arrival redraws every page.
 * A full page rarely takes another panel anyway; new ones go on the newest page.
 */
function sealPages() {
  if (fontState !== 'ready' && fontState !== 'failed') return;
  const newest = new Map<string, AtlasPage>();
  for (const p of pages) newest.set(p.style, p);
  for (const p of pages) {
    if (p.sealed || newest.get(p.style) === p) continue;
    p.sealed = true;
    if (p.gpu) continue; // no pixels to drop
    const drop = () => {
      p.color = p.normal = p.arm = undefined;
    };
    for (const t of p.textures) {
      releaseTextureAfterUpload(t, drop);
      // One more upload (it may already be on the GPU) is what triggers the release.
      t.needsUpdate = true;
    }
  }
}

/** Copy a rendered panel into its page region, smearing its edge pixels into the padding. */
function blit(page: AtlasPage, e: AtlasEntry, r: Rendered) {
  if (page.gpu) {
    gpuBlit(page.gpu, e, r);
    return;
  }
  const S = ATLAS_PAGE;
  const copy = (dst: Uint8ClampedArray | undefined, src: Uint8ClampedArray | undefined) => {
    if (!dst || !src) return;
    for (let y = -PAD; y < r.h + PAD; y++) {
      const sy = Math.min(r.h - 1, Math.max(0, y));
      const ty = e.y + PAD + y;
      if (ty < 0 || ty >= S) continue;
      for (let x = -PAD; x < r.w + PAD; x++) {
        const sx = Math.min(r.w - 1, Math.max(0, x));
        const tx = e.x + PAD + x;
        if (tx < 0 || tx >= S) continue;
        const si = (sy * r.w + sx) * 4;
        const ti = (ty * S + tx) * 4;
        dst[ti] = src[si];
        dst[ti + 1] = src[si + 1];
        dst[ti + 2] = src[si + 2];
        dst[ti + 3] = src[si + 3];
      }
    }
  };
  copy(page.color, r.color);
  copy(page.normal, r.normal);
  copy(page.arm, r.arm);
  for (const t of page.textures) t.needsUpdate = true;
}

/**
 * The same copy as `blit` (edge pixels smeared into the padding), into a panel-sized array that is
 * written straight into the page's GPU textures (the renderer then regenerates their mipmaps).
 */
function gpuBlit(gpu: NonNullable<AtlasPage['gpu']>, e: AtlasEntry, r: Rendered) {
  const W = r.w + 2 * PAD;
  const H = r.h + 2 * PAD;
  const at = new THREE.Vector2(e.x, e.y);
  const send = (dst: THREE.DataTexture | undefined, src: Uint8ClampedArray | undefined) => {
    if (!dst || !src || !gpuRenderer) return;
    // Whole pixels at a time; RG pages take the first two channels of each (its low half: every platform is little-endian).
    const rg = dst.format === THREE.RGFormat;
    const from = new Uint32Array(src.buffer, src.byteOffset, r.w * r.h);
    const to = rg ? new Uint16Array(W * H) : new Uint32Array(W * H);
    for (let y = 0; y < H; y++) {
      const row = Math.min(r.h - 1, Math.max(0, y - PAD)) * r.w;
      const o = y * W + PAD;
      for (let x = -PAD; x < 0; x++) to[o + x] = from[row];
      for (let x = 0; x < r.w; x++) to[o + x] = from[row + x];
      for (let x = r.w; x < r.w + PAD; x++) to[o + x] = from[row + r.w - 1];
    }
    const out = new Uint8ClampedArray(to.buffer);
    const tmp = new THREE.DataTexture(out, W, H, rg ? THREE.RGFormat : THREE.RGBAFormat, THREE.UnsignedByteType);
    gpuRenderer.copyTextureToTexture(tmp, dst, null, at);
    tmp.dispose();
  };
  send(gpu.color, r.color);
  send(gpu.normal, r.normal);
  send(gpu.arm, r.arm);
}

let atlasRedrawQueued = false;

/** The shared material and UV rectangle [u0, v0, u1, v1] for a (non-monumental) panel. */
export function atlasEntry(spec: InscriptionSpec): { material: THREE.MeshStandardMaterial; uv: [number, number, number, number] } {
  const style = spec.style ?? 'carved';
  const key = JSON.stringify(spec);
  let hit = atlasCache.get(key);
  if (!hit) {
    const { w, h } = panelPixels(spec, (spec.pxPerMeter ?? ATLAS_PPM[style]) * ATLAS_K, ATLAS_PAGE - 2 * PAD);
    let page = pages.find((p) => p.style === style && !p.sealed && p.shelves.size > 0 && shelfFits(p.shelves, w + 2 * PAD, h + 2 * PAD));
    if (!page) {
      page = newPage(style);
      sealPages();
    }
    const at = shelfPack(page.shelves, w + 2 * PAD, h + 2 * PAD)!;
    const entry: AtlasEntry = { spec, x: at.x, y: at.y, w, h };
    page.entries.push(entry);
    hit = { page, entry };
    atlasCache.set(key, hit);
    if (typeof document !== 'undefined') {
      blit(page, entry, render(spec, { w, h }, style !== 'painted'));
      if (fontState !== 'ready' && !atlasRedrawQueued) {
        // Redraw every atlas entry once the font arrives.
        atlasRedrawQueued = true;
        redraw.add(() => {
          for (const p of pages) for (const e of p.entries) blit(p, e, render(e.spec, { w: e.w, h: e.h }, p.style !== 'painted'));
          atlasRedrawQueued = false;
        });
        loadInscriptionFont();
      }
    }
  }
  const { entry } = hit;
  const S = ATLAS_PAGE;
  return { material: hit.page.material, uv: [(entry.x + PAD) / S, (entry.y + PAD) / S, (entry.x + PAD + entry.w) / S, (entry.y + PAD + entry.h) / S] };
}

function shelfFits(st: Shelves, w: number, h: number): boolean {
  return shelfPack({ ...st }, w, h) !== null;
}

/** Split a box into its −z face (front) and the other five faces. */
function boxFaces(w: number, h: number, d: number) {
  const box = new THREE.BoxGeometry(w, h, d);
  const groups = box.groups;
  const idx = box.index!;
  const pick = (want: (g: number) => boolean) => {
    const indices: number[] = [];
    groups.forEach((g, gi) => {
      if (!want(gi)) return;
      for (let i = g.start; i < g.start + g.count; i++) indices.push(idx.getX(i));
    });
    const geo = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) geo.setAttribute(name, box.getAttribute(name));
    geo.setIndex(indices);
    return geo.toNonIndexed();
  };
  return { front: pick((g) => g === 5), rest: pick((g) => g !== 5) };
}

/**
 * A stone (or plaster) panel carrying an inscription. Local frame: centred on the origin, front
 * face in the plane z = 0 facing −z, body extending to z = +depth.
 */
export function inscriptionPanel(b: MeshBuilder, spec: InscriptionSpec, at?: THREE.Matrix4, opts: { depth?: number; bodyMaterial?: MaterialId } = {}) {
  const depth = opts.depth ?? 0.12;
  const { front, rest } = boxFaces(spec.width, spec.height, depth);
  front.translate(0, 0, depth / 2);
  rest.translate(0, 0, depth / 2);
  if (spec.monumental) b.add(front, inscriptionMaterial(spec), at, { uv: 'keep' });
  else {
    // Remap the face's 0..1 UVs into the panel's rectangle on its atlas page.
    const { material, uv: [u0, v0, u1, v1] } = atlasEntry(spec);
    const uv = front.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
    b.add(front, material, at, { uv: 'keep' });
  }
  b.add(rest, opts.bodyMaterial ?? ((spec.style ?? 'carved') === 'painted' ? 'plaster_white' : 'marble'), at);
}

/** A painted shop sign / notice (dipinto) on a thin whitewashed board. Shares atlas pages. */
export function paintedSign(b: MeshBuilder, lines: string[], width: number, height: number, at?: THREE.Matrix4, opts: { ink?: string; ground?: string } = {}) {
  inscriptionPanel(b, { lines, width, height, style: 'painted', ink: opts.ink, ground: opts.ground, interpunct: false, sizes: lines.map((_, i) => (i === 0 ? 1 : 0.7)) }, at, { depth: 0.04 });
}

/** Atlas pages in use (for stats and tests): panels, the share of the page they cover, and the shelves' fill height. */
export function inscriptionAtlasPages(): readonly { style: InscriptionStyle; entries: number; material: THREE.Material; covered: number; filled: number; sealed: boolean }[] {
  const S = ATLAS_PAGE;
  return pages.map((p) => ({
    style: p.style,
    entries: p.entries.length,
    material: p.material,
    covered: p.entries.reduce((s, e) => s + (e.w + 2 * PAD) * (e.h + 2 * PAD), 0) / (S * S),
    filled: (p.shelves.y + p.shelves.rowH) / S,
    sealed: !!p.sealed,
  }));
}
