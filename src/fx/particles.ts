/**
 * The one particle draw: dust, sparks, drops, splash rings and splinters as instanced quads whose whole flight is worked
 * out in the vertex shader from what was written at birth (pool.ts). Lit when born (light.ts), so there is no light, no
 * shadow and no texture read here: a puff is dark at night and warm at sunset because the ground it came off was.
 *
 * - The puffs fade toward the ground's height (each knows it) instead of being cut by it: a soft edge without reading
 *   the depth buffer. Nothing is drawn right at the eye.
 * - Premultiplied colour: sparks add, everything else covers, in the same draw.
 * - The target's alpha is left as it is (AO_MARK in gfx/post/ao.ts): a puff in front of a person must not turn the
 *   person's "no screen-space AO" mark off, nor write one on the street.
 */
import * as THREE from 'three';
import { ParticlePool, STRIDE } from './pool';

const VERT = /* glsl */ `
attribute vec4 aBorn;   // position, time of birth
attribute vec4 aVel;    // velocity (a ring: unused), life
attribute vec4 aColor;
attribute vec4 aShape;  // width at birth, at the end, gravity, drag
attribute vec4 aMisc;   // kind, seed, ground height, streak (s)
uniform float uTime;
uniform float uPixel;   // metres per pixel at 1 m
varying vec4 vColor;
varying vec4 vShape;    // uv, kind, seed
varying vec2 vSoft;     // height above the ground (in widths), age 0..1
void main() {
  float age = uTime - aBorn.w;
  float u = age / aVel.w;
  float kind = aMisc.x;
  float seed = aMisc.y;
  vColor = aColor;
  vShape = vec4(position.xy, kind, seed);
  vSoft = vec2(1.0, clamp(u, 0.0, 1.0));
  if (u < 0.0 || u >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float k = aShape.w;
  float g = aShape.z;
  float e = (1.0 - exp(-k * age)) / k;
  vec3 p = aBorn.xyz + aVel.xyz * e;
  p.y -= g * (age - e) / k;
  vec3 v = aVel.xyz * exp(-k * age);
  v.y -= g * e;
  float size = mix(aShape.x, aShape.y, 1.0 - (1.0 - u) * (1.0 - u));
  float ground = aMisc.z;
  float a = 1.0;
  vec3 toCam = cameraPosition - p;
  float d = max(length(toCam), 1e-3);
  toCam /= d;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w;
  if (kind < 0.5) {
    // Dust: a slowly turning puff.
    float t = seed * 6.2832 + (seed - 0.5) * 1.6 * age;
    vec2 q = mat2(cos(t), sin(t), -sin(t), cos(t)) * position.xy * size;
    w = p + right * q.x + up * q.y;
    vSoft.x = (w.y - ground) / max(size, 0.05);
    a = smoothstep(0.0, 0.08, u) * (1.0 - u * u) * (1.0 - u * 0.5);
    w += toCam * min(size * 0.5, d * 0.3);
    a *= smoothstep(0.5, 1.6, d);
  } else if (kind > 2.5 && kind < 3.5) {
    w = p + vec3(position.x, 0.0, position.y) * size + toCam * 0.03;
    a = (1.0 - u) * smoothstep(0.4, 1.2, d);
  } else {
    if (p.y < ground) {
      // Down: a splinter lies there, a drop is gone.
      if (kind > 3.5) { p.y = ground + 0.012; v = vec3(0.0); }
      else a = 0.0;
    }
    float wide = max(size, uPixel * d * 1.3);
    a *= size / wide;
    vec3 along;
    float len;
    if (kind > 3.5) {
      float t = seed * 40.0 + age * (9.0 + 14.0 * seed) * step(ground + 0.02, p.y);
      along = normalize(right * cos(t) + up * sin(t));
      len = size * (1.5 + 2.0 * seed);
      a *= (1.0 - smoothstep(0.8, 1.0, u));
    } else {
      float s = length(v);
      along = s > 1e-3 ? v / s : up;
      len = max(size, s * aMisc.w);
      a *= (1.0 - smoothstep(kind < 1.5 ? 0.35 : 0.7, 1.0, u));
    }
    vec3 side = cross(along, toCam);
    float sl = length(side);
    // Coming straight at the eye a streak is a dot.
    side = sl > 1e-3 ? side / sl : right;
    len = max(len * sl, wide);
    vec3 lie = cross(toCam, side);
    w = p + side * position.x * wide - lie * (0.5 - position.y) * len;
    a *= smoothstep(0.45, 1.1, d);
  }
  vColor.a *= a;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const FRAG = /* glsl */ `
varying vec4 vColor;
varying vec4 vShape;
varying vec2 vSoft;
float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec2 q = vShape.xy * 2.0;
  float kind = vShape.z;
  float a = vColor.a;
  vec3 col = vColor.rgb;
  float add = 0.0;
  if (kind < 0.5) {
    float r = length(q);
    float n = vnoise(q * 1.7 + vShape.w * 37.0) * 0.65 + vnoise(q * 4.1 + vShape.w * 91.0) * 0.35;
    // The older the puff the more holes in it.
    a *= (1.0 - smoothstep(0.15, 1.0, r + (n - 0.5) * 0.7)) * mix(1.0, smoothstep(0.15, 0.7, n), 0.25 + 0.6 * vSoft.y);
    a *= smoothstep(-0.02, 0.25, vSoft.x);
    col *= 0.88 + 0.24 * n;
  } else if (kind > 2.5 && kind < 3.5) {
    float r = length(q);
    float w = 0.16 + 0.1 * vSoft.y;
    a *= 1.0 - smoothstep(0.0, w, abs(r - 0.8)) + 0.45 * (1.0 - smoothstep(0.0, w, abs(r - 0.38))) * (1.0 - vSoft.y);
  } else if (kind > 3.5) {
    a *= 1.0 - smoothstep(0.7, 1.0, abs(q.x));
  } else {
    // A streak: full at the head, thinning behind it.
    a *= (1.0 - q.x * q.x) * smoothstep(-1.0, 0.2, q.y) * (1.0 - smoothstep(0.75, 1.0, q.y));
    if (kind < 1.5) add = 1.0;
  }
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, 1.0);
  // No-ops into the post chain's linear target; tone map and encode when drawing straight to the canvas.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
}
`;

/** Premultiplied colour, and the target's alpha (the AO mark) left alone. */
export function overPicture(m: THREE.Material) {
  m.transparent = true;
  m.depthWrite = false;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
}

export class Particles {
  readonly pool: ParticlePool;
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly uniforms = { uTime: { value: 0 }, uPixel: { value: 0.0015 } };

  constructor(capacity = 1024) {
    this.pool = new ParticlePool(capacity);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.pool.data, STRIDE, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    for (const [i, name] of ['aBorn', 'aVel', 'aColor', 'aShape', 'aMisc'].entries()) geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4));
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({ name: 'fx:particles', uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, fog: false });
    overPicture(mat);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'fx:particles';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  /** `dt` seconds on; `pixel`: metres per pixel at 1 m from the eye. */
  update(dt: number, pixel: number) {
    const pool = this.pool;
    pool.advance(dt);
    const on = pool.alive;
    this.mesh.visible = on;
    this.mesh.geometry.instanceCount = pool.used;
    if (!on) return;
    this.uniforms.uTime.value = pool.now;
    this.uniforms.uPixel.value = pixel;
    pool.flush(this.upload);
  }

  private readonly upload = (first: number, count: number) => {
    this.buffer.addUpdateRange(first * STRIDE, count * STRIDE);
    this.buffer.needsUpdate = true;
  };

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
