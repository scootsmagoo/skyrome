import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ATLAS_PAGE, atlasEntry, inscriptionPanel, latinize, layoutLines, paintedSign, shadePanel, shelfPack } from '../src/arch/common/inscription';
import { MeshBuilder } from '../src/gfx/MeshBuilder';
import { HeightField, friezeBand, grainField, hieroglyphFace } from '../src/arch/common/relief';

describe('inscriptions', () => {
  it('writes Latin in Roman capitals with interpuncts', () => {
    expect(latinize('Senatus Populusque Romanus')).toBe('SENATVS · POPVLVSQVE · ROMANVS');
    expect(latinize('Julius  Augustus', true)).toBe('IVLIVS · AVGVSTVS');
    expect(latinize('taberna vinaria', false)).toBe('TABERNA VINARIA');
  });

  it('lays out lines top to bottom inside the margins, first line largest', () => {
    const L = layoutLines(4);
    expect(L.length).toBe(4);
    expect(L[0].size).toBeGreaterThan(L[1].size);
    for (let i = 1; i < L.length; i++) expect(L[i].baseline).toBeGreaterThan(L[i - 1].baseline);
    expect(L[0].baseline - L[0].size).toBeGreaterThanOrEqual(0.12 - 1e-9);
    expect(L[3].baseline).toBeLessThanOrEqual(1 - 0.12 + 1e-9);
    const one = layoutLines(1, [1], 0.1);
    expect(one[0].size).toBeCloseTo(0.8, 6);
  });
});

describe('shadePanel', () => {
  /** The panel as it was first written, a pixel at a time (canvas rows top-down). */
  const slow = (style: string, G: number[], I: number[], mask: Uint8ClampedArray, sharp: Uint8ClampedArray, w: number, h: number) => {
    const color = new Uint8ClampedArray(w * h * 4), arm = new Uint8ClampedArray(w * h * 4);
    let seed = 1234567;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < w * h; i++) {
      const m = mask[i * 4] / 255, sm = sharp[i * 4] / 255, n = (rnd() - 0.5) * 0.05;
      const t = style === 'carved' ? sm * 0.85 : style === 'bronze' ? sm : sm * (0.85 + rnd() * 0.15);
      const k = style === 'carved' ? 1 - 0.12 * m + n : style === 'bronze' ? 1 + n : 1 + n * 1.6;
      const j = ((h - 1 - Math.floor(i / w)) * w + (i % w)) * 4;
      for (let c = 0; c < 3; c++) color[j + c] = (G[c] + (I[c] - G[c]) * t) * k;
      color[j + 3] = arm[j + 3] = 255;
      arm[j] = 255 * (style === 'carved' ? 1 - 0.35 * m : 1);
      arm[j + 1] = 255 * (style === 'carved' ? 0.5 + 0.25 * sm : style === 'bronze' ? 0.5 - 0.22 * sm : 0.85);
      arm[j + 2] = style === 'bronze' ? sm * 255 : 0;
    }
    return { color, arm };
  };

  it('draws the same pixels as the plain loop, and no relief for a caller without use for it', () => {
    const w = 61, h = 23, G = [235, 230, 219], I = [140, 42, 28];
    const mask = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i * 37) % 256), sharp = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => ((i >> 4) % 3) * 127);
    for (const style of ['carved', 'bronze', 'painted'] as const) {
      const got = shadePanel(style, G, I, mask, sharp, w, h), want = slow(style, G, I, mask, sharp, w, h);
      expect(got.color).toEqual(want.color);
      expect(got.arm).toEqual(want.arm);
      expect(got.normal).toHaveLength(w * h * 4);
      const flat = shadePanel(style, G, I, mask, sharp, w, h, { relief: false });
      expect(flat.color).toEqual(want.color);
      expect(flat.arm ?? flat.normal).toBeUndefined();
    }
  });
});

describe('inscription atlas', () => {
  it('packs rectangles in shelves without overlap and reports a full page', () => {
    const st = { size: 100, x: 0, y: 0, rowH: 0 };
    const placed: [number, number, number, number][] = [];
    for (let i = 0; i < 20; i++) {
      const w = 20 + (i % 3) * 7;
      const h = 10 + (i % 4) * 5;
      const at = shelfPack(st, w, h);
      if (!at) break;
      placed.push([at.x, at.y, w, h]);
    }
    expect(placed.length).toBeGreaterThan(8);
    for (const [x, y, w, h] of placed) expect(x + w <= 100 && y + h <= 100).toBe(true);
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) {
        const [ax, ay, aw, ah] = placed[i];
        const [bx, by, bw, bh] = placed[j];
        expect(ax + aw <= bx || bx + bw <= ax || ay + ah <= by || by + bh <= ay).toBe(true);
      }
    expect(shelfPack({ size: 100, x: 0, y: 95, rowH: 0 }, 50, 10)).toBeNull();
  });

  it('shop signs share one material per style and page, each with its own UV rectangle', () => {
    const b = new MeshBuilder();
    const names = ['Taberna', 'Pistor', 'Fullonica', 'Thermopolium', 'Lanarius', 'Unguentarius'];
    for (const [i, n] of names.entries()) paintedSign(b, [n, 'Venalis'], 2.4, 0.8, new THREE.Matrix4().makeTranslation(i * 3, 2, 0));
    inscriptionPanel(b, { lines: ['Imp Caesari'], width: 3, height: 0.9, style: 'bronze' });
    inscriptionPanel(b, { lines: ['Senatus Populusque Romanus'], width: 6, height: 1.6, style: 'carved', monumental: true });
    const g = b.build('signs');
    const mats = new Set<THREE.Material>();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) mats.add(m.material as THREE.Material);
    });
    const names2 = [...mats].map((m) => m.name);
    // six painted signs → one shared painted page; one bronze page; one unique monumental panel
    expect(names2.filter((n) => n.startsWith('inscriptions:painted')).length).toBe(1);
    expect(names2.filter((n) => n.startsWith('inscriptions:bronze')).length).toBe(1);
    expect(names2.filter((n) => n.startsWith('inscription:')).length).toBe(1);
    const rects = names.map((n) => atlasEntry({ lines: [n, 'Venalis'], width: 2.4, height: 0.8, style: 'painted', interpunct: false, sizes: [1, 0.7] }).uv);
    for (const [u0, v0, u1, v1] of rects) {
      expect(u0).toBeGreaterThanOrEqual(0);
      expect(v1).toBeLessThanOrEqual(1);
      expect((u1 - u0) * ATLAS_PAGE).toBeCloseTo(2.4 * 150, -1);
    }
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const c = rects[j];
        expect(a[2] <= c[0] || c[2] <= a[0] || a[3] <= c[1] || c[3] <= a[1]).toBe(true);
      }
  });
});

describe('relief height fields', () => {
  it('rasterises primitives and wraps friezes seamlessly', () => {
    const f = new HeightField(32, 16, true);
    f.ellipse(31, 8, 3, 3, 1);
    // wrapped onto the left edge
    expect(f.data[8 * 32 + 1]).toBeGreaterThan(0);
    const band = friezeBand(256, 32, 1);
    expect(Math.max(...band.data)).toBeGreaterThan(0.3);
    // the spiral divider fillet runs along the bottom rows
    expect(band.data[1 * 256 + 100]).toBeGreaterThan(0.2);
  });

  it('carves hieroglyphs (negative heights)', () => {
    const g = hieroglyphFace(64, 256, 3);
    expect(Math.min(...g.data)).toBeLessThan(-0.3);
    expect(Math.max(...g.data)).toBeLessThanOrEqual(0);
  });
});

describe('granite grains', () => {
  it('a crystal mosaic in the palette, close to the weights, deterministic', () => {
    const g = { palette: [[200, 120, 100], [130, 120, 120], [40, 36, 36]] as [number, number, number][], weights: [0.6, 0.3, 0.1], cell: 3, mix: 1 };
    const f = grainField(96, 96, g);
    expect(grainField(96, 96, g)).toEqual(f);
    const counts = [0, 0, 0];
    let specks = 0;
    for (let i = 0; i < 96 * 96; i++) {
      const k = g.palette.findIndex((p) => p[0] === f[i * 3] && p[1] === f[i * 3 + 1]);
      if (k >= 0) counts[k]++;
      else specks++;
    }
    const total = 96 * 96;
    expect(specks / total).toBeLessThan(0.06);
    expect(counts[0] / total).toBeGreaterThan(0.4);
    expect(counts[2] / total).toBeLessThan(0.25);
    // crystals are several pixels across: most neighbours share a colour
    let same = 0;
    for (let y = 0; y < 96; y++) for (let x = 0; x < 95; x++) if (f[(y * 96 + x) * 3] === f[(y * 96 + x + 1) * 3]) same++;
    expect(same / (96 * 95)).toBeGreaterThan(0.55);
  });
});
