/**
 * Hair for the realistic heads, laid on the skin of the skull (scalp.ts) and skinned to the head bone (the nape
 * goes with the neck, a tail with neck and chest). Deterministic per appearance (seeded by the caller).
 *
 *   - short hair (cropped, receding, curly-short): a layer of combed hair on the scalp that thins out hair by hair
 *     to the hairline, then a few hundred small locks or curl clumps in two layers, spread evenly over the scalp
 *     and combed away from the crown;
 *   - long hair (the women's styles, the barbarians' tail): a sheet of combed hair from the parting or the
 *     hairline to the tie, with the waves in its shape, loose locks along it and fine hair at the brow; then
 *     plaits, knots and the court ladies' diadem of curls.
 *
 * Detail by LOD: 0 = full, 1 = the layer or sheet and a third of the cards, wider, 2 = a tenth of them.
 */
import * as THREE from 'three';
import type { HairStyle } from '../../../appearance';
import type { Rng } from '../../../../core/Rng';
import { B } from '../../rig';
import type { BodyArrays } from '../morph';
import { HairBuilder, sheetU, type WeightsFn } from './cards';
import type { HeadSurface } from './frame';
import { CURLS, LOCKS, PLAIT_TURNS, type Rect } from './hairTexture';
import { hairlineAt, hairlineOf, Scalp, slerp } from './scalp';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export interface HairInput {
  H: HeadSurface;
  style: HairStyle;
  color: THREE.Color;
  rng: Rng;
  lod: 0 | 1 | 2;
  /** Under an open helmet only a short cap shows below the rim. */
  helmet: boolean;
  /** Under a felt cap (pileus) the hair lies flat and shows below its rim. */
  hat?: boolean;
  age: 'child' | 'young' | 'adult' | 'middle' | 'old';
  /** The body on its rig, to lay the hair on its skin (without it: on the head's table). Asked once per head. */
  body?: () => BodyArrays;
}

/** Repeats of the plait texture for a plait `width` wide: a bundle comes round every 1.7 widths. */
const plaitRepeat = (length: number, width: number) => Math.max(1, Math.round((length / (width * 1.7)) * 3)) / (3 * PLAIT_TURNS);
/** The sheet region covers this many metres along the hair. */
const SHEET_L = 0.085;
const DEG = Math.PI / 180;
const X = new THREE.Vector3(1, 0, 0);

export function buildHair(inp: HairInput): { geometry: THREE.BufferGeometry; triangles: number } | null {
  const { H, style, rng, lod, helmet } = inp;
  if (style === 'bald') return null;
  const hs = H.hs;
  const mm = 0.001 * hs;
  const female = H.measure.sex === 'female';
  // A man with his toga over his head (a sacrifice) wears his own short hair under it.
  const covered = style === 'veiled' && !female;
  const effStyle: HairStyle = helmet || covered ? 'cropped' : style;
  const S = new Scalp(H, hairlineOf(effStyle, female, (H.earTop - H.chin) / H.H), inp.body);
  const b = new HairBuilder();
  // Even black hair is a dark brown in the sun.
  const base = inp.color.clone().multiplyScalar(1.3).addScalar(0.006);
  // The palette's reds are cloth-bright once lit: hair keeps less of its colour.
  const grey = (base.r + base.g + base.b) / 3;
  base.lerp(new THREE.Color(grey, grey, grey), 0.18);
  const jitter = (k = 0.14, m = 1) => base.clone().multiplyScalar(m * (1 + (rng.next() * 2 - 1) * k));
  const count = (n: number) => Math.round(n * (lod === 0 ? 1 : lod === 1 ? 0.36 : 0.11));
  /** Fewer cards further away, each wider. */
  const wide = lod === 0 ? 1 : lod === 1 ? 1.45 : 2.2;
  const M = lod === 0 ? 4 : 3;
  /** Metres over the scalp to radians about the middle of the head. */
  const rad = 1 / (0.1 * hs);
  // The far bodies' skulls are coarse and stand out of the measured skin here and there: hair clears them.
  const clear = (lod === 0 ? 0 : lod === 1 ? 1.5 : 4.5) * mm;
  // Hair thins with age: bare scalp shows between the hairs of the crown.
  const thin = inp.age === 'old' ? 0.35 : 0;

  /** Whether hair at `d` can be seen past the headgear: below a helmet's brim or a cap's rim (build/armor.ts), `over` further up. */
  const shows = (d: THREE.Vector3, over = 0) => {
    if (!helmet && !inp.hat && !covered) return true;
    const { yf, deg } = S.place(d);
    // A toga drawn over the head hides everything but the front.
    if (covered) return deg < 95;
    return yf < over + (helmet ? 0.7 : lerp(0.73, 0.61, smooth(0.3, 1, Math.sin((deg * DEG) / 2))));
  };
  const flat = helmet || inp.hat || covered ? 0.35 : 1;

  // ---------------------------------------------------------------- short hair: combed from the crown
  /** The crown, a little to one side: short hair lies away from it, forward over the top and down the sides and back. */
  const W = new THREE.Vector3(0.1, 0.84, -0.53).normalize();
  const e1 = new THREE.Vector3().crossVectors(W, new THREE.Vector3(1, 0, 0)).normalize();
  const e2 = new THREE.Vector3().crossVectors(W, e1).normalize();
  const fromCrown = (psi: number, rho: number, out = new THREE.Vector3()) =>
    out.copy(W).multiplyScalar(Math.cos(rho)).addScaledVector(e1, Math.sin(rho) * Math.cos(psi)).addScaledVector(e2, Math.sin(rho) * Math.sin(psi)).normalize();
  /** The combing direction at `d` (tangent, away from the crown). */
  const combed = (d: THREE.Vector3, out = new THREE.Vector3()) => out.copy(d).multiplyScalar(W.dot(d)).sub(W).normalize();
  /** How bare the scalp is at `d` besides the hairline: the crown of a balding or an old head. */
  const bareness = (d: THREE.Vector3) => {
    const { yf, deg } = S.place(d);
    // Lower at the temples, so the ring of hair comes forward in a curve (paintShader.ts paints the same).
    const low = 0.13 * smooth(100, 60, deg);
    return Math.max(S.line.bald * smooth(0.79 - low, 0.92 - low, yf), thin * smooth(0.75, 0.95, yf));
  };

  /** The layer on the scalp: combed hair that thins out hair by hair over the last 15 mm to the hairline. */
  const cap = (thick: number, shade: number) => {
    const NC = lod === 0 ? 42 : lod === 1 ? 30 : 18;
    const band = lod === 0 ? [-3, 2, 7, 14, 24] : lod === 1 ? [-3, 4, 14] : [-2, 9];
    const inner = lod === 0 ? 5 : lod === 1 ? 4 : 3;
    const R = band.length + inner;
    const d = new THREE.Vector3();
    const reach = new Float32Array(NC);
    for (let i = 0; i < NC; i++) {
      const psi = (i / NC) * Math.PI * 2;
      let rho = 0.2;
      while (rho < 2.6 && S.inside(fromCrown(psi, rho, d)) > 0) rho += 0.12;
      let lo = Math.max(0.05, rho - 0.12);
      for (let k = 0; k < 5; k++) {
        const m = (lo + rho) / 2;
        if (S.inside(fromCrown(psi, m, d)) > 0) lo = m;
        else rho = m;
      }
      reach[i] = lo;
    }
    b.sheet(
      NC,
      R,
      (i, j) => {
        const k = R - 1 - j; // rows from the hairline
        const edge = reach[i] - (band[band.length - 1] * mm) * rad;
        const rho = k < band.length ? Math.max(0.02 + 0.01 * j, reach[i] - band[k] * mm * rad) : Math.max(0.01, edge) * Math.pow(j / inner, 0.9);
        fromCrown((i / NC) * Math.PI * 2, rho, d);
        const dist = S.inside(d);
        const n = S.normal(d);
        const f = Math.max(1 - smooth(-3 * mm, 14 * mm + 1.6 * taper(d) + 1.4 * thinEdge(d), dist), bareness(d));
        const c = base.clone().multiplyScalar(shade * (0.92 + 0.16 * Math.sin(i * 2.4 + j)));
        return { p: S.at(d, clear + 0.5 * mm + thick * smooth(0, 18 * mm, dist)), n, u: sheetU(i), v: (rho / rad) / SHEET_L, c, t: combed(d), w: S.weights(d), f };
      },
      true,
    );
  };

  /** About `n` directions spread evenly over the head where `ok` says so. */
  const spread = (n: number, ok: (d: THREE.Vector3) => number, use: (d: THREE.Vector3, i: number) => void) => {
    const turn = rng.range(0, 6.3);
    const at = (i: number, of: number, out: THREE.Vector3, jit: number) => {
      const y = 1 - 1.72 * ((i + 0.5) / of);
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = turn + i * 2.399963;
      return out.set(r * Math.cos(a) + rng.range(-jit, jit), y + rng.range(-jit, jit), r * Math.sin(a) + rng.range(-jit, jit)).normalize();
    };
    const d = new THREE.Vector3();
    let hit = 0;
    for (let i = 0; i < 160; i++) hit += ok(at(i, 160, d, 0));
    const total = Math.round((n * 160) / Math.max(4, hit));
    const jit = 0.6 / Math.sqrt(total);
    for (let i = 0; i < total; i++) if (rng.next() < ok(at(i, total, d, jit))) use(d, i);
  };

  /** Clippers' work: at the nape the locks stop short of the line and the scalp layer alone runs out. */
  const taper = (d: THREE.Vector3) => (d.z < 0 && d.y < 0 ? 7 * mm : 0);
  /** At the temples of a balding man the hair has no line: it thins out over this much more. */
  const thinEdge = (d: THREE.Vector3) => {
    if (!S.line.bald) return 0;
    const { yf, deg } = S.place(d);
    return 15 * mm * smooth(92, 72, deg) * smooth(0.5, 0.6, yf);
  };
  /** The fringe falls from further back: a lock rooted on the hairline itself shows its root on the brow. */
  const brow = (d: THREE.Vector3) => (d.z > 0.5 && d.y > 0 ? 9 * mm : 0);

  /** How far hair may hang over the line: a fringe on the brow, hardly anything over the ear. */
  const overhang = (deg: number, fringe: number) => (deg < 45 ? fringe : deg < 60 ? lerp(fringe, 3 * mm, (deg - 45) / 15) : deg < 84 ? 3 * mm : deg < 115 ? 0.5 * mm : 2 * mm);

  const whim = rng.range(0, 6.3);
  /** A lock's share of the texture: a whole lock, or its left or right half, so tufts differ in breadth and points. */
  const cut = (): { rect: Rect; k: number } => {
    const l = LOCKS[rng.pick([0, 0, 1, 1, 3])];
    if (rng.chance(0.5)) return { rect: l, k: 1 };
    const left = rng.chance(0.5);
    const m = lerp(l[0], l[1], left ? 0.62 : 0.38);
    return { rect: left ? [l[0], m, l[2], l[3]] : [m, l[1], l[2], l[3]], k: 0.7 };
  };
  /** A lock from the root at `d`, combed away from the crown and curving to one side. */
  const lock = (d: THREE.Vector3, o: { len: number; width: number; low: number; high: number; fringe: number; shade: number; stray?: number; bend?: number; rect?: Rect }) => {
    const from = S.inside(d);
    if (from < 0) return;
    const g = combed(d);
    const side = new THREE.Vector3().crossVectors(d, g);
    // Neighbours lean together, one way here and another there; each a little on its own.
    const drift = Math.sin(d.x * 17 + d.z * 11 + whim) + Math.sin(d.y * 23 - d.x * 9 + whim * 2.3);
    g.addScaledVector(side, 0.2 * drift * smooth(1, 0.8, W.dot(d)) + rng.range(-1, 1) * (o.stray ?? 0.22)).normalize();
    side.crossVectors(d, g);
    const bend = (o.bend ?? 0.25) * rng.range(-1, 1);
    const along = (a: number, out: THREE.Vector3) => out.copy(d).multiplyScalar(Math.cos(a)).addScaledVector(g, Math.sin(a)).addScaledVector(side, bend * a * a * 2).normalize();
    let len = o.len * rng.range(0.7, 1.35) * rad;
    const e = along(len, new THREE.Vector3());
    const to = S.inside(e);
    const over = overhang(S.place(e).deg, o.fringe * rng.range(0.5, 1.15));
    if (to < -over) {
      const k = (from + over) / (from - to);
      if (k < 0.45) return;
      len *= k;
    }
    const path: THREE.Vector3[] = [];
    const nrm: THREE.Vector3[] = [];
    // Flat at the hairline and at the crown, where the locks part ways.
    const lift = lerp(o.low, o.high, rng.next()) * smooth(-2 * mm, 16 * mm, from - thinEdge(d)) * (0.65 + 0.35 * smooth(0.97, 0.75, W.dot(d)));
    for (let i = 0; i < M; i++) {
      const t = i / (M - 1);
      along(len * t, e);
      path.push(S.at(e, clear + 0.8 * mm + lift * (0.4 + 0.8 * Math.sin(Math.PI * (0.12 + 0.74 * t)))));
      nrm.push(S.normal(e).addScaledVector(g, 0.05 + 0.15 * t).normalize());
    }
    // Near a thinning edge single hairs, no tufts.
    const pick = o.rect || from < thinEdge(d) ? { rect: o.rect ?? LOCKS[2], k: 1 } : cut();
    const w = o.width * wide * pick.k * rng.range(0.75, 1.3);
    b.card(path, (t) => w * (1 - 0.2 * t), nrm, jitter(0.13, o.shade), pick.rect, { shade: (t) => 0.8 + 0.22 * t, w: S.weights(d), flip: rng.chance(0.5), rnd: rng.next(), v1: 0.98 });
  };

  /** Loose hairs across the hairline, so it has no edge. */
  const wisps = (n: number, len: number) => {
    if (lod === 2) return;
    spread(count(n), (d) => (Math.abs(S.inside(d) - 11 * mm) < 6 * mm && (d.z > 0.35 || d.z < -0.55) ? 1 : 0), (d) => lock(d, { len, width: 11 * mm, low: 0.5 * mm, high: 3 * mm, fringe: 8 * mm, shade: 0.95, stray: 0.4, rect: LOCKS[2] }));
  };

  /** A clump of curls lying on the hair at `d`. */
  const curl = (d: THREE.Vector3, size: number, off: number, shade: number, rect: Rect, lean0 = 0.22) => {
    const n = S.normal(d);
    const a = tangentAt(n, rng.next() * Math.PI * 2);
    const w = size * rng.range(0.85, 1.25) * Math.sqrt(wide);
    const mid = S.at(d, off + clear);
    const sink = w * w * 0.25 * rad * 0.62;
    // One side lifted a little: clumps lie over each other like leaves, not like scales.
    const tip = rng.range(-1, 1) * lean0 * w;
    const path = [mid.clone().addScaledVector(a, -w / 2).addScaledVector(n, -sink - tip), mid, mid.clone().addScaledVector(a, w / 2).addScaledVector(n, -sink + tip)];
    const lean = tangentAt(n, rng.next() * Math.PI * 2);
    const nn = n.clone().addScaledVector(lean, 0.28).normalize();
    const nrm = [nn.clone().addScaledVector(a, -0.35).normalize(), nn, nn.clone().addScaledVector(a, 0.35).normalize()];
    b.card(path, () => w, nrm, jitter(0.1, shade), rect, { shade: () => 1, round: 0.25, w: S.weights(d), flip: rng.chance(0.5), rnd: rng.next() });
  };
  const curls = (n: number, size: number, off: number, shade: number, ok: (d: THREE.Vector3) => number) =>
    spread(count(n), ok, (d) => curl(d, size, off * smooth(-4 * mm, 14 * mm, S.inside(d)) * rng.range(0.75, 1.15) + 1.2 * mm, shade * rng.range(0.85, 1.1), CURLS[rng.int(0, 1)]));

  // ---------------------------------------------------------------- long hair: a combed sheet to a tie
  /** A direction on the sheet: f across it (0 its lower front edge ... 1 the middle of the head), t from root to tie. */
  type Flow = (f: number, t: number) => THREE.Vector3;
  interface Long {
    flow: Flow;
    /** Height over the scalp. */
    off: (f: number, t: number) => number;
    fade: (f: number, t: number) => number;
    shade: (f: number, t: number) => number;
  }
  const longSheet = (o: Long, nf: number, nt: number, length: number, ease = 1.7) => {
    const p = new THREE.Vector3();
    for (const sd of [1, -1]) {
      const pos: THREE.Vector3[] = [];
      const dirs: THREE.Vector3[] = [];
      const F = (i: number) => Math.pow(i / (nf - 1), ease);
      for (let j = 0; j < nt; j++)
        for (let i = 0; i < nf; i++) {
          const d = o.flow(F(i), j / (nt - 1));
          d.x *= sd;
          dirs.push(d);
          pos.push(S.at(d, clear + o.off(F(i), j / (nt - 1))));
        }
      const P = (i: number, j: number) => pos[Math.min(nt - 1, Math.max(0, j)) * nf + Math.min(nf - 1, Math.max(0, i))];
      b.sheet(nf, nt, (i, j) => {
        const f = F(i);
        const t = j / (nt - 1);
        const d = dirs[j * nf + i];
        const along = P(i, j + 1).clone().sub(P(i, j - 1));
        const n = new THREE.Vector3().crossVectors(along, p.copy(P(i + 1, j)).sub(P(i - 1, j)));
        if (n.lengthSq() < 1e-14) n.copy(d);
        n.normalize();
        if (n.dot(d) < 0) n.negate();
        // The head's own normal where the sheet pinches together (the tie, the parting).
        n.lerp(d, 0.25 + 0.6 * smooth(0.75, 1, t)).normalize();
        return { p: P(i, j), n, u: sheetU(i), v: (t * length) / SHEET_L, c: base.clone().multiplyScalar(o.shade(f, t)), t: along.normalize(), w: S.weights(d), f: o.fade(f, t) };
      });
    }
  };
  /** Locks lying along a sheet, a little above it. */
  const overlay = (o: Long, n: number, width: number, span: [number, number], up: number, rect: () => Rect = () => LOCKS[3], m = M) => {
    for (let k = 0; k < count(n); k++) {
      const sd = k % 2 ? 1 : -1;
      const f = Math.pow(rng.next(), 1.3) * 0.96 + 0.02;
      const len = rng.range(span[0], span[1]);
      const t0 = rng.range(0.02, 0.96 - len);
      const df = rng.range(-0.06, 0.06);
      const path: THREE.Vector3[] = [];
      const nrm: THREE.Vector3[] = [];
      const h = up * rng.range(0.5, 1.3);
      for (let i = 0; i < m; i++) {
        const t = t0 + (len * i) / (m - 1);
        const ff = clamp01(f + (df * i) / (m - 1));
        const d = o.flow(ff, t);
        d.x *= sd;
        path.push(S.at(d, clear + o.off(ff, t) + h * Math.sin((Math.PI * (i + 0.6)) / (m + 0.2))));
        nrm.push(S.normal(d));
      }
      b.card(path, () => width * wide * rng.range(0.9, 1.1), nrm, jitter(0.14, o.shade(f, t0 + len / 2)), rect(), { shade: (t) => 0.85 + 0.2 * Math.sin(t * Math.PI), w: S.weights(S.at(o.flow(f, t0)).sub(S.c).normalize()), flip: rng.chance(0.5), rnd: rng.next() });
    }
  };
  const mirrorless = (yf: number, deg: number) => S.dirOf(yf, deg * DEG);
  /** Points between keyed directions, passing through every key. */
  const keyed = (keys: { t: number; d: THREE.Vector3 }[]) => (t: number) => {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    return slerp(keys[i].d, keys[i + 1].d, clamp01((t - keys[i].t) / (keys[i + 1].t - keys[i].t)));
  };

  /** Parted in the middle, waved down over the temples and above the ears to a tie at the back. */
  const parted = (tie: number, vol: number, wave: number): Long => {
    const l = S.line;
    const lowKeys: [number, number, number][] = [
      [0, l.front, 1],
      [0.09, l.front - 0.004, 13],
      [0.18, l.front - 0.03, 28],
      [0.29, 0.715, 48],
      [0.42, 0.6, 72],
      [0.57, l.side - 0.045, 98],
      [0.8, lerp(l.side, tie, 0.55), 142],
      [1, tie, 180],
    ];
    const low = keyed(lowKeys.map(([t, yf, deg]) => ({ t, d: mirrorless(yf, deg) })));
    const crown = new THREE.Vector3(0, Math.cos(0.42), -Math.sin(0.42));
    const end = mirrorless(tie, 180);
    return {
      flow: (f, t) => slerp(low(t), slerp(crown, end, t), f),
      off: (f, t) => {
        const env = smooth(0, 0.22, t) * (1 - 0.7 * smooth(0.72, 1, t)) * smooth(-0.02, 0.4, f);
        return 0.7 * mm + env * (vol + wave * Math.sin((t * 5.2 + f * 0.8) * Math.PI * 2) * (1 - 0.6 * f));
      },
      fade: (f, t) => Math.max(0.97 * (1 - smooth(-0.01, 0.12, f)), 0.5 * (1 - smooth(0, 0.05, t)), thin * 0.6 * smooth(0.5, 0, t)),
      shade: (f, t) => (0.62 + 0.38 * smooth(0, 0.16, t)) * (0.9 + 0.1 * smooth(0, 0.2, f)) * (wave ? 1 + 0.16 * Math.sin((t * 5.2 + f * 0.8) * Math.PI * 2) : 1),
    };
  };
  /** Combed straight back from the hairline to a tie. */
  const swept = (tie: number, vol: number): Long => {
    const starts = Array.from({ length: 9 }, (_, i) => mirrorless(hairlineAt(S.line, 90 - i * 11.25) - 0.012, Math.max(0.5, 90 - i * 11.25)));
    const start = (f: number) => {
      const k = Math.min(7.999, f * 8);
      const i = Math.floor(k);
      return slerp(starts[i], starts[i + 1], k - i);
    };
    const ear = mirrorless(S.line.side + 0.01, 122);
    const top = new THREE.Vector3(0, 1, -0.12).normalize();
    const end = mirrorless(tie, 180);
    return {
      flow: (f, t) => {
        const c = slerp(ear, top, Math.pow(f, 0.8));
        return slerp(slerp(start(f), c, t), slerp(c, end, t), t);
      },
      off: (f, t) => 0.6 * mm + vol * smooth(0, 0.2, t) * (1 - 0.6 * smooth(0.7, 1, t)) * smooth(-0.1, 0.15, f),
      fade: (f, t) => Math.max(1 - smooth(-0.01, 0.1, t), 0.85 * (1 - smooth(0, 0.05, f)), thin * smooth(0.3, 0.6, f) * smooth(0.8, 0.4, t)),
      shade: (f, t) => 0.72 + 0.3 * smooth(0, 0.2, t) - 0.05 * f,
    };
  };
  /** The hair of the nape, drawn up to the tie. */
  const nape = (tie: number, vol: number, from = 113) => {
    const end = mirrorless(tie, 180);
    const o: Long = {
      flow: (f, t) => {
        const deg = lerp(from, 179.5, f);
        return slerp(mirrorless(hairlineAt(S.line, deg) - 0.01, deg), end, t);
      },
      off: (_f, t) => 0.6 * mm + vol * 0.5 * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.5),
      // Thin over its first 25 mm or so, however high the tie.
      fade: (f, t) => Math.max(1 - smooth(-0.02, Math.min(0.42, 0.063 / (tie - S.line.nape)), t), 0.8 * (1 - smooth(0, from < 100 ? 0.1 : 0.3, f))),
      shade: (_f, t) => 0.72 + 0.12 * t,
    };
    longSheet(o, lod === 0 ? 7 : 4, lod === 0 ? 6 : 3, 0.06 * hs, 1);
    // Loose hairs at the back of the neck.
    overlay(o, 26, 11 * mm, [0.4, 0.8], 1 * mm, () => LOCKS[2]);
  };
  const long = (o: Long, waves = false) => longSheet(o, lod === 0 ? 10 : lod === 1 ? 7 : 5, lod === 0 ? (waves ? 22 : 12) : lod === 1 ? 10 : 6, 0.26 * hs);
  /** Fine hair at the brow and temples, combed the way the sheet goes: `edge` gives a hair's f and t at its root. */
  const browWisps = (o: Long, n: number, edge: () => [number, number], df = 0.03) => {
    if (lod === 2) return;
    for (let k = 0; k < count(n); k++) {
      const [f0, t0] = edge();
      const sd = k % 2 ? 1 : -1;
      const path: THREE.Vector3[] = [];
      const nrm: THREE.Vector3[] = [];
      for (let i = 0; i < 4; i++) {
        const f = f0 + df * i;
        const t = Math.min(1, t0 + 0.075 * i);
        const d = o.flow(f, t);
        d.x *= sd;
        path.push(S.at(d, o.off(Math.max(0, f), Math.max(0, t)) + (0.4 + 0.5 * i) * mm));
        nrm.push(S.normal(d));
      }
      b.card(path, () => 15 * mm * wide * rng.range(0.8, 1.2), nrm, jitter(0.1, 0.92), LOCKS[rng.chance(0.6) ? 2 : 3], { flip: rng.chance(0.5), rnd: rng.next() });
    }
  };
  /** Rooted inside the sheet, the tips slipping out below its edge (a root outside it is a blunt end on bare skin). */
  const alongEdge = (): [number, number] => [rng.range(0.03, 0.08), rng.range(0.02, 0.62)];
  /** The fine locks a woman's hair leaves hanging before the ear. */
  const earlocks = () => {
    if (lod) return;
    for (const sd of [1, -1])
      for (let k = 0; k < 3; k++) {
        const deg = rng.range(76, 86);
        const drop = rng.range(0.1, 0.17);
        const path: THREE.Vector3[] = [];
        const nrm: THREE.Vector3[] = [];
        for (let i = 0; i < 4; i++) {
          const t = i / 3;
          const d = mirrorless(S.line.side + 0.03 - drop * t, deg - 5 * Math.sin(t * 2.6) + 2 * k * t);
          d.x *= sd;
          path.push(S.at(d, (1.5 + 1.5 * Math.sin(t * Math.PI)) * mm));
          nrm.push(S.normal(d));
        }
        b.card(path, (t) => (k ? 8 : 11) * mm * (1 - 0.3 * t), nrm, jitter(0.1, 0.95), LOCKS[k ? 2 : 1], { flip: rng.chance(0.5), rnd: rng.next(), w: S.weights(nrm[0]) });
      }
  };
  const alongLine = (): [number, number] => [Math.pow(rng.next(), 0.8), rng.range(-0.035, 0.03)];

  // ---------------------------------------------------------------- the styles
  switch (effStyle) {
    case 'cropped': {
      // Trajan's own: short locks combed forward from the crown to an even fringe on the brow.
      cap(3.5 * mm * flat, 0.72);
      const ok = (d: THREE.Vector3) => (S.inside(d) > 2 * mm + taper(d) + brow(d) && shows(d, 0.04) ? 1 - bareness(d) : 0);
      const n = helmet ? 110 : covered ? 100 : inp.hat ? 180 : 310;
      spread(count(n * 0.45), ok, (d) => lock(d, { len: 26 * mm, width: 17 * mm, low: 3 * mm * flat, high: 6 * mm * flat, fringe: 12 * mm, shade: 0.84 }));
      spread(count(n * 0.55), ok, (d) => lock(d, { len: 27 * mm, width: 14 * mm, low: 4.5 * mm * flat, high: 8.5 * mm * flat, fringe: 14 * mm, shade: 1.02, stray: 0.32 }));
      wisps(helmet || covered ? 20 : 44, 17 * mm);
      break;
    }
    case 'receding': {
      // The ring of hair of a balding man, thinning up into the bare crown (loose hairs left on top looked like a floating patch).
      cap(3 * mm, 0.78);
      const ok = (d: THREE.Vector3) => (S.inside(d) > 2 * mm + taper(d) && shows(d, 0.03) ? Math.pow(1 - bareness(d), 1.4) * (0.35 + 0.65 * smooth(0, 1.3, S.inside(d) / Math.max(1e-4, thinEdge(d) + 2 * mm))) : 0);
      spread(count(inp.hat ? 130 : 210), ok, (d) => lock(d, { len: 24 * mm, width: 15 * mm, low: 2.5 * mm * flat, high: 7 * mm * flat, fringe: 3 * mm, shade: 0.95, stray: 0.3 }));
      wisps(36, 18 * mm);
      break;
    }
    case 'curly-short': {
      // Clumps of curls in two layers over a dark bed, smaller and flatter toward the hairline.
      // Dark in the depth, lighter and looser outward, so the locks stand apart.
      cap(inp.hat ? 2.5 * mm : 4 * mm, 0.42);
      const ok = (edge: number) => (d: THREE.Vector3) => (S.inside(d) > edge && shows(d, -0.05) ? 1 - bareness(d) : 0);
      curls(inp.hat ? 90 : 165, inp.hat ? 26 * mm : 32 * mm, 4 * mm * flat, 0.55, ok(0));
      curls(inp.hat ? 110 : 175, inp.hat ? 25 * mm : 29 * mm, 8.5 * mm * (inp.hat ? 0.6 : 1), 0.95, ok(4 * mm));
      if (!inp.hat && lod < 2) {
        // Loose ones on top and hanging over the line.
        spread(count(46), ok(5 * mm), (d) => curl(d, 25 * mm, 10.5 * mm * smooth(0, 16 * mm, S.inside(d)) * rng.range(0.85, 1.1) + 1 * mm, rng.range(1, 1.18), CURLS[2], 0.24));
        spread(count(34), (d) => (Math.abs(S.inside(d) - 2 * mm) < 5 * mm ? 1 : 0), (d) => curl(d, 20 * mm, 3.2 * mm, 0.85, CURLS[2], 0));
      }
      break;
    }
    case 'long-tied': {
      // Provincials and barbarians: long hair combed back, shaggy, and tied at the nape.
      const tieY = 0.36;
      const o = swept(tieY, 6 * mm * flat);
      long(o);
      nape(tieY, 5 * mm, 98);
      overlay(o, 90, 16 * mm, [0.25, 0.5], 2.5 * mm * flat, () => LOCKS[rng.pick([0, 1, 3, 3])]);
      browWisps(o, 40, alongLine);
      tail(tieY);
      break;
    }
    case 'bun': {
      // Working women: parted, waved back over the ears and pinned in a knot low on the neck.
      const tieY = 0.42;
      const o = parted(tieY, 9 * mm, 2.6 * mm);
      long(o, true);
      nape(tieY, 5 * mm);
      overlay(o, 77, 9 * mm, [0.2, 0.42], 2.4 * mm, undefined, lod === 0 ? 7 : M);
      earlocks();
      browWisps(o, 34, alongEdge, -0.026);
      const d = mirrorless(tieY, 180);
      knot(b, S.at(d, 4 * mm), new THREE.Vector3(0, 0.1, -1).normalize(), new THREE.Vector3(0, 1, 0), 33 * mm, 17 * mm, base.clone().multiplyScalar(0.95), lod, rng);
      break;
    }
    case 'braided-crown': {
      // Matrons: parted and waved, the length plaited and wound round the head in a double coronet.
      const tieY = 0.46;
      const o = parted(tieY, 8 * mm, 2.4 * mm);
      long(o, true);
      nape(tieY, 5 * mm);
      overlay(o, 67, 9 * mm, [0.2, 0.42], 2.2 * mm, undefined, lod === 0 ? 7 : M);
      earlocks();
      browWisps(o, 30, alongEdge, -0.026);
      for (let ring = 0; ring < 2; ring++) {
        const np = lod === 0 ? 36 : lod === 1 ? 24 : 16;
        const width = (ring ? 19 : 23) * mm;
        const path: THREE.Vector3[] = [];
        const nrm: THREE.Vector3[] = [];
        for (let k = 0; k <= np; k++) {
          const th = (k / np) * Math.PI * 2 + Math.PI;
          // Leaning back: on the top of the head in front, low behind.
          const polar = (ring ? 0.44 : 0.68) - 0.02 * Math.cos(th);
          const d = new THREE.Vector3(Math.sin(polar) * Math.sin(th), Math.cos(polar), Math.sin(polar) * Math.cos(th));
          d.applyAxisAngle(X, -0.42).normalize();
          path.push(S.at(d, 6.5 * mm));
          nrm.push(S.normal(d));
        }
        let L = 0;
        for (let k = 1; k < path.length; k++) L += path[k].distanceTo(path[k - 1]);
        b.braid(path, nrm, () => width, (ring ? 9 : 10) * mm, plaitRepeat(L, width), jitter(0.05, ring ? 0.94 : 1.04), { across: lod === 0 ? 5 : 3 });
      }
      break;
    }
    case 'trajanic-tower': {
      // Ladies of the court (Plotina, Marciana, Matidia): a diadem of curls built up over the brow from ear to
      // ear, the length behind it combed back, plaited and coiled into a nest on the back of the head.
      const tieY = 0.66;
      const o = swept(tieY, 5 * mm);
      long(o);
      nape(tieY, 5 * mm, 84);
      overlay(o, 34, 11 * mm, [0.25, 0.5], 2.2 * mm);
      const d = mirrorless(tieY, 180);
      knot(b, S.at(d, 2 * mm), S.normal(d).add(new THREE.Vector3(0, 0.15, 0)).normalize(), new THREE.Vector3(0, 1, 0), 48 * mm, 18 * mm, base.clone().multiplyScalar(0.97), lod, rng, 3);
      diadem();
      earlocks();
      break;
    }
    case 'veiled':
    case 'vestal': {
      // Flat under the cloth (it lies about 11 mm off the scalp and sags between its rows); the brow shows.
      const o = parted(0.44, 3 * mm, 0.6 * mm);
      long(o);
      overlay(o, 24, 13 * mm, [0.15, 0.3], 0.8 * mm);
      browWisps(o, 30, alongEdge, -0.026);
      break;
    }
    default:
      break;
  }

  /** The tail of tied hair: long locks about a core, following the neck and the back. */
  function tail(tieY: number) {
    const top = S.at(mirrorless(tieY, 180), 4 * mm);
    const len = 0.27 * hs;
    const weights: WeightsFn = (t) => {
      const s = smooth(0.12, 0.85, t);
      return [B.head, 1 - s, B.neck, s * 0.6, B.chest, s * 0.4, 0, 0];
    };
    const n = lod === 0 ? 20 : lod === 1 ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const a = ((i + rng.next() * 0.5) / n) * Math.PI * 2;
      const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const L = len * rng.range(0.55, 1.05);
      const path: THREE.Vector3[] = [];
      const m = lod === 0 ? 6 : 4;
      for (let k = 0; k < m; k++) {
        const t = k / (m - 1);
        const r = (5 + 9 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.62) - 5 * t) * mm;
        path.push(new THREE.Vector3(top.x + out.x * r * 1.4 + Math.sin(t * 7 + i * 1.7) * 3 * mm * t, top.y + 8 * mm - t * L, top.z - 1 * mm + out.z * r - t * 14 * mm - Math.sin(t * Math.PI) * 10 * mm));
      }
      const nrm = path.map(() => out.clone().add(new THREE.Vector3(0, 0, -0.4)).normalize());
      b.card(path, (t) => 24 * mm * Math.sqrt(wide) * (1 - 0.25 * t), nrm, jitter(0.16, 0.95), LOCKS[rng.int(0, 1)], { weights, rnd: rng.next(), flip: rng.chance(0.5), shade: (t) => 0.75 + 0.3 * t });
    }
    const band: THREE.Vector3[] = [];
    const face: THREE.Vector3[] = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2;
      band.push(new THREE.Vector3(top.x + Math.cos(a) * 9 * mm, top.y - 3 * mm, top.z - 2 * mm + Math.sin(a) * 8 * mm));
      face.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    b.braid(band, face, () => 9 * mm, 3.5 * mm, 0.6, new THREE.Color(0x4a3020), { across: 3 });
  }

  /**
   * The curls built up over the brow: a crescent, highest over the middle of the forehead and run out to nothing over the
   * ears, standing on a plaited band along the hairline; its face a mass of drilled curls of all sizes, in no rows.
   */
  function diadem() {
    const A = 86;
    const height = (deg: number) => 66 * mm * Math.pow(Math.max(0, Math.cos((deg / A) * Math.PI * 0.5)), 1.9) + 3 * mm;
    const foot = (deg: number, back = 0) => {
      const a = Math.abs(deg);
      const yf = a < 48 ? lerp(S.line.front, S.line.temple - 0.02, smooth(0, 48, a)) + 0.012 : lerp(S.line.temple - 0.008, S.line.side + 0.015, smooth(44, A, a));
      const d = S.dirOf(yf, deg * DEG);
      // The back of the ridge comes down on the hair behind it.
      return back ? slerp(d, new THREE.Vector3(0, 0.8, -0.6), back) : d;
    };
    /** A point on the ridge: s 0 the brow, 0.6 the crest, 1 the foot behind; its outward normal. */
    const ridge = (deg: number, s: number) => {
      const d0 = foot(deg);
      const n = S.normal(d0);
      const up = new THREE.Vector3(n.x * 0.3, 1, -0.34).normalize();
      const front = S.at(d0, 1.5 * mm);
      const h = height(deg);
      const crest = front.clone().addScaledVector(up, h);
      if (s <= 0.6) {
        const k = s / 0.6;
        return { p: front.lerp(crest, k).addScaledVector(n, Math.min(9 * mm, h * 0.3) * Math.sin(k * Math.PI * 0.85)), n: n.clone().setY(n.y * 0.4).addScaledVector(up, k * k * 0.5).normalize(), up };
      }
      const k = (s - 0.6) / 0.4;
      const back = S.at(foot(deg, 0.36), 4 * mm);
      return { p: crest.lerp(back, k).addScaledVector(up, 4 * mm * Math.sin(k * Math.PI)), n: up.clone().addScaledVector(n, -1.2 * k).normalize(), up };
    };
    const nu = lod === 0 ? 19 : lod === 1 ? 13 : 9;
    const rows = lod === 2 ? [0, 0.6, 1] : [0, 0.22, 0.45, 0.6, 0.78, 1];
    // Behind the curls the ridge is only depth: hair on end, which catches no light.
    b.sheet(nu, rows.length, (i, j) => {
      const r = ridge(lerp(-A, A, i / (nu - 1)), rows[j]);
      return { p: r.p, n: r.n, u: sheetU(i), v: rows[j] * 0.9, c: base.clone().multiplyScalar(lod === 2 ? 0.8 : j < 4 ? 0.34 : 0.8), t: j < 4 && lod < 2 ? r.n : r.up, f: 0 };
    });
    // The band.
    const np = lod === 0 ? 26 : lod === 1 ? 14 : 8;
    const band: THREE.Vector3[] = [];
    const face: THREE.Vector3[] = [];
    let L = 0;
    for (let i = 0; i <= np; i++) {
      const q = ridge(lerp(-A, A, i / np), 0);
      band.push(q.p.clone().addScaledVector(q.n, 1 * mm + clear));
      face.push(q.n);
      if (i) L += band[i].distanceTo(band[i - 1]);
    }
    const bw = 10 * mm;
    b.braid(band, face, (t) => bw * (0.55 + 0.45 * Math.sin(Math.PI * t)), 4.5 * mm, plaitRepeat(L, bw), jitter(0.03, 1.12), { across: 3 });
    if (lod === 2) return;
    // Clumps for the mass, ringlets on them.
    const many = (n: number) => (lod === 0 ? n : Math.round(n * 0.23));
    const put = (n: number, size: number, off: number, shade: number, rect: () => Rect, across: 2 | 3) => {
      const p0 = rng.next();
      const q0 = rng.next();
      for (let i = 0; i < n; i++) {
        // Evenly strewn, thinner toward the ears where there is less to cover.
        const x = (((p0 + i * 0.7548777) % 1) * 2 - 1) * 0.97;
        const deg = A * Math.sign(x) * Math.pow(Math.abs(x), 1.3);
        const low = Math.min(1, height(deg) / (24 * mm));
        const s = 0.1 + 0.53 * ((q0 + i * 0.5698403) % 1);
        const q = ridge(deg, s);
        const nn = q.n.clone().addScaledVector(q.up, s > 0.4 ? -0.35 : 0).addScaledVector(tangentAt(q.n, rng.range(0, 6.3)), 0.16).normalize();
        const w = size * rng.range(0.7, 1.3) * (0.45 + 0.55 * low) * wide;
        const a = tangentAt(nn, rng.range(0, 6.3));
        const mid = q.p.clone().addScaledVector(q.n, off * rng.range(0.6, 1.3) * low);
        const path = [-1, 0, 1].map((k) => mid.clone().addScaledVector(a, (k * w) / 2).addScaledVector(nn, -Math.abs(k) * 0.16 * w));
        const nrm = [-1, 0, 1].map((k) => nn.clone().addScaledVector(a, 0.5 * k).normalize());
        b.card(path, () => w * rng.range(0.85, 1), nrm, jitter(0.14, shade * (0.8 + 0.25 * (s / 0.6))), rect(), { across, lift: 0.3, round: 0.5, shade: () => 1, rnd: rng.next(), flip: rng.chance(0.5) });
      }
    };
    put(many(80), 27 * mm, 4 * mm, 0.85, () => CURLS[rng.int(0, 1)], 2);
    put(many(24), 19 * mm, 6.5 * mm, 0.95, () => CURLS[2], 2);
    put(many(46), 13.5 * mm, 7 * mm, 1.02, () => CURLS[3], lod === 0 ? 3 : 2);
  }

  const geometry = b.build();
  geometry.name = `real:hair:${effStyle}:${lod}`;
  return { geometry, triangles: b.triangleCount };
}

/** A unit vector square to `n`, turned by `a` about it. */
function tangentAt(n: THREE.Vector3, a: number): THREE.Vector3 {
  const x = new THREE.Vector3(1, 0, 0);
  if (Math.abs(n.x) > 0.8) x.set(0, 1, 0);
  x.addScaledVector(n, -x.dot(n)).normalize();
  const y = new THREE.Vector3().crossVectors(n, x);
  return x.multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
}

/**
 * A knot of plaited hair (a bun, a court lady's nest): `rings` coils of plait around `axis`, each lying a little
 * proud of the one outside it, and a small dome closing the middle. `up` orients the coils' seam.
 */
function knot(b: HairBuilder, centre: THREE.Vector3, axis: THREE.Vector3, up: THREE.Vector3, R: number, width: number, color: THREE.Color, lod: number, rng: Rng, rings = 2) {
  const side = new THREE.Vector3().crossVectors(up, axis).normalize();
  const upN = new THREE.Vector3().crossVectors(axis, side).normalize();
  const step = R / (rings + 0.35);
  for (let k = 0; k < rings; k++) {
    const r = R - width * 0.4 - step * k;
    const np = Math.max(8, Math.round((lod === 0 ? 26 : lod === 1 ? 16 : 10) * (0.35 + (0.65 * r) / R)));
    const phase = rng.next() * 6.28;
    const path: THREE.Vector3[] = [];
    const nrm: THREE.Vector3[] = [];
    // The outer coils face outward, the inner ones toward the eye.
    const face = 0.45 + 0.75 * (k / Math.max(1, rings - 1));
    for (let i = 0; i <= np; i++) {
      const a = phase + (i / np) * Math.PI * 2;
      const out = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(upN, Math.sin(a));
      path.push(centre.clone().addScaledVector(out, r).addScaledVector(axis, width * (0.3 + 0.38 * k)));
      nrm.push(out.multiplyScalar(1 - 0.75 * (k / rings)).addScaledVector(axis, face).normalize());
    }
    const w = width * (1.25 - 0.1 * k);
    b.braid(path, nrm, () => w, width * 0.5, plaitRepeat(Math.PI * 2 * r, w), color.clone().multiplyScalar(rng.range(0.94, 1.06)), { across: lod === 0 ? 5 : 3 });
  }
  // The middle: the plait's end tucked in.
  const h = width * (0.3 + 0.38 * rings);
  const path: THREE.Vector3[] = [];
  const nrm: THREE.Vector3[] = [];
  for (let i = 0; i < 4; i++) {
    const s = (i / 3) * 2 - 1;
    path.push(centre.clone().addScaledVector(side, s * step * 0.75).addScaledVector(axis, h * (1 - 0.35 * s * s)));
    nrm.push(axis.clone().addScaledVector(side, s * 0.5).normalize());
  }
  b.braid(path, nrm, (t) => width * 1.5 * Math.sin(Math.PI * (0.15 + 0.7 * t)), width * 0.3, 0.2, color.clone().multiplyScalar(0.8), { across: 3 });
}
