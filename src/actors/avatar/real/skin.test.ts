import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AO_MARK } from '../../../gfx/post/ao';
import { setHairAlphaToCoverage } from './head/hairConfig';
import { eyeMaterial, skinMaterial, type SkinPaint } from './skin';

const v4 = () => new THREE.Vector4();
const paint = { key: 'test', headJ: new THREE.Vector3(), headK: 1, eye: new THREE.Vector3(), face: v4(), head: v4(), ear: v4(), brow: new THREE.Color(), lip: new THREE.Color(), stub: v4(), hairline: v4(), hairRoots: new THREE.Color(), misc: v4(), look: v4(), lids: v4(), lidH: new THREE.Vector2() } as SkinPaint;
const maps = { normal: new THREE.Texture(), ao: new THREE.Texture() };

function compiled(m: THREE.Material) {
  const lib = THREE.ShaderLib.physical;
  const s = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  m.onBeforeCompile(s as never, null as never);
  return s;
}

describe('skin and eye materials', () => {
  it('leave their pixels out of the screen-space AO: they carry their own (it blackened the ears)', () => {
    for (const m of [skinMaterial('t', '#b0825a', maps), skinMaterial('t', '#b0825a', maps, paint), eyeMaterial('#3b2412')]) {
      const s = compiled(m);
      expect(s.uniforms.avMark).toBe(AO_MARK);
      expect(s.fragmentShader).toMatch(/gl_FragColor\.a \*= 1\.0 - avMark/);
    }
  });

  it('every patch still finds its place in three\'s shader', () => {
    const s = compiled(skinMaterial('t', '#b0825a', maps, paint));
    // The occlusion that cannot go black, the sun shadow looked up off the skin, the creases, the marks.
    for (const bit of ['reflectedLight.indirectDiffuse *= max', 'reflectedLight.directDiffuse *= mix', 'float wrap =', 'vMark']) expect(s.fragmentShader).toContain(bit);
    expect(s.fragmentShader).not.toContain('#include <aomap_fragment>');
    for (const bit of ['directionalShadowMatrix[ i ]', 'vFaceQ = aFace.w > 0.5']) expect(s.vertexShader).toContain(bit);
  });

  it('pores and mottle are left out on the Low tier, also when the setting changes later', () => {
    const m = skinMaterial('t', '#b0825a', maps, paint);
    expect(m.defines).toHaveProperty('SK_FINE');
    setHairAlphaToCoverage(false);
    expect(m.defines).not.toHaveProperty('SK_FINE');
    setHairAlphaToCoverage(true);
    expect(m.defines).toHaveProperty('SK_FINE');
    expect(m.defines).toHaveProperty('STANDARD');
  });
});
