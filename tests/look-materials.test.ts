import { EARTH_MATS } from '../src/arch/fabric/streets';
import { describe, expect, it } from 'vitest';
import { MATERIAL_RECIPES } from '../src/gfx/textures/catalog';
import { LEVEL_HYSTERESIS } from '../src/world/city/streamer';
import { SINGLE_BIAS } from '../src/world/sky/shadows';
import { SHADOW_TWIN_FROM } from '../src/world/landmarks/landmarkLod';

const tile = (id: keyof typeof MATERIAL_RECIPES) => {
  const t = MATERIAL_RECIPES[id].tile ?? 1;
  return typeof t === 'number' ? t : t[0];
};

describe('LOOK: one look per material (phase 4b)', () => {
  it('lays basalt in blocks of 45 to 90 cm and cobbles of 15 to 20 cm, whatever the repeat', () => {
    // paving_basalt: 66 blocks on its repeat (tools/ground-textures.py); cobbles: about 13 across.
    const block = tile('paving_basalt') / Math.sqrt(66), cobble = tile('cobbles') / 13;
    expect(block).toBeGreaterThan(0.45);
    expect(block).toBeLessThan(0.9);
    expect(cobble).toBeGreaterThan(0.15);
    expect(cobble).toBeLessThan(0.2);
  });

  it('paves travertine from one set at 7.5 m, for the meshes and the terrain layer alike', () => {
    expect(MATERIAL_RECIPES.paving_travertine.set).toBe('paving_travertine');
    expect(MATERIAL_RECIPES.paving_travertine.proc).toBeUndefined();
    expect(tile('paving_travertine')).toBe(7.5);
  });

  it('lets earth creep over the edges of the street pavings, and only theirs', () => {
    const edged = Object.entries(MATERIAL_RECIPES).filter(([, r]) => r.edge).map(([id]) => id).sort();
    expect(edged).toEqual(['cobbles', 'dirt', 'gravel', 'paving_basalt']);
    // The street builder writes the earth into the normals of exactly these (any other would read it as shelter).
    expect([...EARTH_MATS].sort()).toEqual(edged);
  });

  it('tones the street stains down', () => {
    expect(MATERIAL_RECIPES.paving_basalt.puddle).toBeLessThan(1);
    expect(MATERIAL_RECIPES.cobbles.puddle).toBeLessThan(1);
  });

  it('keeps 8 m of hysteresis on the block levels, a lifting shadow bias, and full-detail shadows under 30 m', () => {
    expect(LEVEL_HYSTERESIS).toBe(8);
    expect(SINGLE_BIAS).toBeGreaterThan(0);
    expect(SHADOW_TWIN_FROM).toBeGreaterThanOrEqual(30);
  });
});
