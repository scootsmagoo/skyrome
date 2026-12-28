/**
 * What wet ground mirrors: the buildings, the people and the sky, taken from the picture itself. Runs only
 * while the ground is wet, only on the High tier and only through the post chain; nothing is allocated or
 * compiled before the first rain, and no material knows about it: they write how much of a mirror they are
 * into the scene's alpha (wet.ts) and this puts the reflection there.
 *
 *   1. half resolution: a ray from every wet pixel off LEVEL water (the world's up, not a normal made from
 *      depth, so it stands still in motion) through the depth buffer: 28 growing steps, then halved in. A ray that
 *      goes behind something or past the end takes the colour where it points; one that leaves the screen fades
 *      out, and the environment map's sky that is there already stays. The thin film between the puddles smears
 *      its reflection down the ray, as wet stone does.
 *   2. full resolution: the picture with the reflections laid in by the full-size mask, so edges stay sharp.
 *
 * PostFX makes one call to `apply` and goes on with the texture it gets.
 */
import * as THREE from 'three';
import type { Game, System } from '../../core/Game';
import { tierOf } from '../../core/graphics';
import { RIPPLES, skyRainUniform, skyWetUniform } from './wet';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }
`;

const TRACE = /* glsl */ `
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uUp;       // the world's up, in view space
uniform vec4 uRain;     // time, rain falling
uniform float uReversed;
uniform float uAspect;
varying vec2 vUv;
${RIPPLES}
float rawDepth( vec2 uv ) { return texture2D( tDepth, uv ).x; }
bool isSky( float d ) { return uReversed > 0.5 ? d <= 0.00001 : d >= 0.99999; }
vec3 viewPos( vec2 uv, float d ) {
  vec4 p = uInvProj * vec4( uv * 2.0 - 1.0, uReversed > 0.5 ? d : d * 2.0 - 1.0, 1.0 );
  return p.xyz / p.w;
}
vec2 toUv( vec3 q ) { vec4 c = uProj * vec4( q, 1.0 ); return c.xy / c.w * 0.5 + 0.5; }
void main() {
  gl_FragColor = vec4( 0.0 );
  float m = texture2D( tColor, vUv ).a - 1.0;
  if ( m < 0.012 ) return;
  float d0 = rawDepth( vUv );
  if ( isSky( d0 ) ) return;
  vec3 P = viewPos( vUv, d0 );
  float dist = length( P );
  float far = 1.0 - smoothstep( 70.0, 130.0, dist );
  if ( far <= 0.0 ) return;
  vec3 V = P / dist;
  float c0 = clamp( - dot( V, uUp ), 0.0, 1.0 );
  // How much of it is standing water (1) and how much only a film (0): wet.ts's own sum turned round.
  float pool = clamp( ( m / ( 0.05 + 0.95 * pow( 1.0 - c0, 4.0 ) ) - 0.45 ) / 0.55, 0.0, 1.0 );
  vec3 N = uUp;
  if ( uRain.y * pool > 0.01 && dist < 16.0 ) {
    vec2 r = skyRipples( ( uCamWorld * vec4( P, 1.0 ) ).xz, uRain.x ) * 0.07 * uRain.y * pool * smoothstep( 16.0, 5.0, dist );
    N = normalize( N + ( vec4( r.x, 0.0, r.y, 0.0 ) * uCamWorld ).xyz );
  }
  vec3 R = reflect( V, N );
  vec3 O = P + uUp * ( 0.02 + 0.003 * dist );
  const int STEPS = 28;
  const float REACH = 90.0;
  float t0 = 0.0, t1 = 0.0, hit = 0.0;
  vec2 uv = vUv;
  for ( int i = 1; i <= STEPS; i ++ ) {
    t1 = REACH * pow( float( i ) / float( STEPS ), 2.4 );
    vec3 Q = O + R * t1;
    if ( Q.z > -0.15 ) break;
    vec2 u = toUv( Q );
    if ( u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0 ) break;
    uv = u;
    float d = rawDepth( u );
    if ( ! isSky( d ) ) {
      float over = viewPos( u, d ).z - Q.z; // > 0: the ray has gone behind what is seen there
      if ( over > 0.0 && over < 0.4 + 1.6 * ( t1 - t0 ) ) { hit = 1.0; break; }
    }
    t0 = t1;
  }
  if ( hit > 0.5 ) {
    float a = t0, b = t1;
    for ( int i = 0; i < 5; i ++ ) {
      float h = 0.5 * ( a + b );
      vec3 Q = O + R * h;
      vec2 u = toUv( Q );
      float d = rawDepth( u );
      if ( ! isSky( d ) && viewPos( u, d ).z > Q.z ) { b = h; uv = u; } else a = h;
    }
    t1 = b;
  } else {
    // Nothing met: what the ray points at far off (sky, mostly).
    vec3 Q = O + R * REACH;
    uv = Q.z < -0.15 ? toUv( Q ) : vec2( -1.0 );
  }
  vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.08, 0.12 ), min( uv, 1.0 - uv ) + vec2( 0.0, uv.y < 0.5 ? 1.0 : 0.0 ) );
  float conf = e.x * e.y * far * ( hit > 0.5 ? 1.0 : 0.85 );
  if ( conf <= 0.003 ) return;
  // Water shows one point; a film smears it along the ray, more the farther the thing stands from it.
  float s = ( 1.0 - pool ) * 0.055 * t1 / ( t1 + dist ) + 0.0008;
  vec2 along = normalize( ( uv - vUv ) * vec2( uAspect, 1.0 ) + vec2( 0.0, 1e-4 ) ) * vec2( 1.0 / uAspect, 1.0 );
  vec3 sum = vec3( 0.0 );
  float w = 0.0;
  for ( int i = -3; i <= 3; i ++ ) {
    vec2 q = clamp( uv + along * s * float( i ) + vec2( along.y, 0.0 ) * s * 0.25 * float( ( i & 1 ) * 2 - 1 ), vec2( 0.002 ), vec2( 0.998 ) );
    vec3 c = texture2D( tColor, q ).rgb;
    // The rain's own streaks are in the picture: whatever is bright and thinner than this is left out.
    if ( uRain.y > 0.05 ) c = min( c, max( texture2D( tColor, q + vec2( 0.007, 0.0 ) ).rgb, texture2D( tColor, q - vec2( 0.007, 0.0 ) ).rgb ) );
    float k = exp( - float( i * i ) * 0.22 ) / ( 1.0 + max( c.r, max( c.g, c.b ) ) );
    sum += c * k;
    w += k;
  }
  gl_FragColor = vec4( sum / w * conf, conf );
}
`;

const LAY = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tRefl;
varying vec2 vUv;
void main() {
  vec4 c = texture2D( tColor, vUv );
  float m = clamp( c.a - 1.0, 0.0, 1.0 );
  if ( m > 0.004 ) {
    vec4 r = texture2D( tRefl, vUv );
    if ( r.a > 0.004 ) {
      vec3 q = r.rgb / r.a;
      float k = min( m * 1.3, 0.95 ) * r.a;
      // A lamp's or the sun's own glint on the water stays on top of it.
      c.rgb = mix( c.rgb, q, k ) + max( c.rgb - 3.0 * q, 0.0 ) * k;
    }
  }
  gl_FragColor = vec4( c.rgb, min( c.a, 1.0 ) );
}
`;

export class WetReflections implements System {
  readonly name = 'wet-reflections';
  readonly priority = 1990;
  /** A/B shots and probes: `game.getSystem('wet-reflections').enabled = false`. */
  enabled = true;
  private refl: THREE.WebGLRenderTarget | null = null;
  private lit: THREE.WebGLRenderTarget | null = null;
  private trace: THREE.ShaderMaterial | null = null;
  private lay: THREE.ShaderMaterial | null = null;
  private readonly up = new THREE.Vector3();

  constructor(private readonly game: Game) {}

  /** Arms the materials for the frame about to be drawn. */
  lateUpdate() {
    const u = skyRainUniform.value, sky = this.game.sky;
    u.x = this.game.elapsed % 3600;
    u.y = sky ? Math.min(1, sky.weatherParams.rain) * (1 - Math.min(1, Math.max(0, sky.indoor ?? 0))) : 0;
    const wet = skyWetUniform.value.x * skyWetUniform.value.y;
    u.z = this.enabled && wet > 0.05 && this.game.post?.enabled && (tierOf(this.game.settings.data) ?? 'high') === 'high' ? 1 : 0;
  }

  /** The picture with its reflections, or `hdr`'s own texture when there is nothing to mirror. */
  apply(hdr: THREE.WebGLRenderTarget, camera: THREE.PerspectiveCamera, reversed: number, pass: (m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget) => void): THREE.Texture {
    if (skyRainUniform.value.z < 0.5) return hdr.texture;
    this.build(hdr.width, hdr.height);
    const u = this.trace!.uniforms;
    u.tColor.value = this.lay!.uniforms.tColor.value = hdr.texture;
    u.tDepth.value = hdr.depthTexture;
    u.uProj.value.copy(camera.projectionMatrix);
    u.uInvProj.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uUp.value.copy(this.up.set(0, 1, 0).transformDirection(camera.matrixWorldInverse));
    u.uReversed.value = reversed;
    u.uAspect.value = hdr.width / Math.max(1, hdr.height);
    pass(this.trace!, this.refl!);
    pass(this.lay!, this.lit!);
    return this.lit!.texture;
  }

  private build(w: number, h: number) {
    if (!this.refl || !this.lit) {
      const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.LinearSRGBColorSpace } as const;
      this.refl = new THREE.WebGLRenderTarget(1, 1, o);
      this.lit = new THREE.WebGLRenderTarget(1, 1, o);
      const common = { depthTest: false, depthWrite: false, vertexShader: VERT, toneMapped: false };
      this.trace = new THREE.ShaderMaterial({
        ...common,
        name: 'WetTrace',
        fragmentShader: TRACE,
        uniforms: {
          tColor: { value: null }, tDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
          uUp: { value: new THREE.Vector3(0, 1, 0) }, uRain: skyRainUniform, uReversed: { value: 0 }, uAspect: { value: 1 },
        },
      });
      this.lay = new THREE.ShaderMaterial({ ...common, name: 'WetLay', fragmentShader: LAY, uniforms: { tColor: { value: null }, tRefl: { value: this.refl.texture } } });
    }
    if (this.lit.width === w && this.lit.height === h) return;
    this.lit.setSize(w, h);
    this.refl.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
  }

  dispose() {
    this.refl?.dispose();
    this.lit?.dispose();
    this.trace?.dispose();
    this.lay?.dispose();
    skyRainUniform.value.z = 0;
  }
}
