import { describe, expect, it } from 'vitest';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { opaque } from '../src/gfx/post/PostFX';

describe('the last pass to the screen', () => {
  it('writes alpha 1, after the picture (FXAA leaves the luma there)', () => {
    const f = opaque(FXAAShader.fragmentShader);
    const main = f.slice(f.lastIndexOf('void main()'));
    expect(main.indexOf('gl_FragColor.a = 1.0;')).toBeGreaterThan(main.indexOf('ApplyFXAA('));
    expect(main.trim().endsWith('}')).toBe(true);
    expect((f.match(/{/g) ?? []).length).toBe((f.match(/}/g) ?? []).length);
  });
});
