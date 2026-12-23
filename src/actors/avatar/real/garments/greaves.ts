/**
 * Greaves as a shell: a curved plate over the shin and the sides of the calf, open behind, with straight rolled edges,
 * over linen padding painted on the leg (paint.ts). Painted on the leg's own coarse triangles the metal's edge was a
 * saw. Measured on the person's leg; the whole plate goes with the shin.
 */
import { B } from '../../rig';
import { SURF, type Weights } from '../../SkinBuilder';
import { shade, srgb, type Ctx } from '../../build/common';
import type { Levels } from '../../build/body';
import type { BodyArrays } from '../morph';

const BRONZE = srgb('#a8823f');
const IRON = srgb('#8a9098');

/** The legs that wear one, and its bottom and top (the thraex's and the hoplomachus' rise over the knee). */
export function greaveSpan(ctx: Ctx, L: Levels) {
  const { greaves, helmet } = ctx.outfit.armor;
  const tall = helmet?.kind === 'thraex' || helmet?.kind === 'hoplomachus';
  return { L: greaves === 'both' || greaves === 'left', R: greaves === 'both' || greaves === 'right', bottom: L.ankle + 0.035 * L.s, top: L.knee + (tall ? 0.085 : 0.03) * L.s };
}

export function buildGreaves(ctx: Ctx, L: Levels, body: BodyArrays, index: ArrayLike<number> | null, lod: number) {
  const span = greaveSpan(ctx, L);
  const s = L.s;
  const J = ctx.rig.joints;
  const metal = ctx.outfit.subligaculum && !ctx.outfit.armor.body ? BRONZE : IRON;
  const surf = metal === BRONZE ? SURF.bronze : SURF.iron;
  const lod0 = lod === 0;
  const gap = 0.008 + 0.002 * lod;
  const rows = lod0 ? 12 : 8;
  const cols = lod0 ? 13 : 11;
  for (const side of ['L', 'R'] as const) {
    if (!span[side]) continue;
    const [shin, foot, thigh] = side === 'L' ? [B.shinL, B.footL, B.thighL] : [B.shinR, B.footR, B.thighR];
    const sign = side === 'L' ? 1 : -1;
    // The leg's axis: hip to knee to ankle.
    const axis = (y: number): [number, number] => {
      const [a, b] = y > J[shin * 3 + 1] ? [thigh, shin] : [shin, foot];
      const t = (J[a * 3 + 1] - y) / (J[a * 3 + 1] - J[b * 3 + 1] || 1);
      return [J[a * 3] + (J[b * 3] - J[a * 3]) * t, J[a * 3 + 2] + (J[b * 3 + 2] - J[a * 3 + 2]) * t];
    };
    // How far out the leg reaches round a point of the plate.
    const pts: number[] = [];
    const add = (px: number, y: number, pz: number) => {
      if (px * sign < 0 || y < span.bottom - 0.04 * s || y > span.top + 0.04 * s) return;
      const [ax, az] = axis(y);
      pts.push(y, Math.atan2(pz - az, px - ax), Math.hypot(px - ax, pz - az));
    };
    const P = body.position;
    for (let v = 0; v < P.length; v += 3) add(P[v], P[v + 1], P[v + 2]);
    // The far bodies' vertices are too few to tell: points across their triangles too.
    if (!lod0 && index)
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
        if (P[a] * sign < 0 || Math.max(P[a + 1], P[b + 1], P[c + 1]) < span.bottom || Math.min(P[a + 1], P[b + 1], P[c + 1]) > span.top) continue;
        for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5 - i; j++) {
          const [u, w, q] = [i / 5, j / 5, (5 - i - j) / 5];
          add(P[a] * u + P[b] * w + P[c] * q, P[a + 1] * u + P[b + 1] * w + P[c + 1] * q, P[a + 2] * u + P[b + 2] * w + P[c + 2] * q);
        }
      }
    const reach = (y: number, th: number) => {
      let r = 0.03 * s;
      for (let k = 0; k < pts.length; k += 3) {
        if (Math.abs(pts[k] - y) > 0.028 * s) continue;
        const c = Math.cos(pts[k + 1] - th);
        if (c > 0.9) r = Math.max(r, pts[k + 2] * c);
      }
      return r;
    };
    const w: Weights = [shin, 1];
    ctx.b.grid(
      cols,
      rows,
      false,
      (i, j, v) => {
        // Two rows close together at each end make the rolled edge.
        const edge = j === 0 || j === rows - 1;
        const t = edge ? (j === 0 ? 0 : 1) : 0.03 + (0.94 * (j - 1)) / (rows - 3);
        const y = span.bottom + (span.top - span.bottom) * t;
        const u = (i / (cols - 1)) * 2 - 1;
        const th = Math.PI / 2 + u * 1.95;
        const [ax, az] = axis(y);
        const knee = Math.exp(-(((y - L.knee - 0.012 * s) / (0.032 * s)) ** 2)) * Math.max(0, 1 - Math.abs(u) * 2.2);
        const ridge = Math.max(0, 1 - Math.abs(u) * 7);
        const r = reach(y, th) + (gap + (edge || Math.abs(u) === 1 ? 0.004 : 0) + 0.008 * knee + 0.004 * ridge) * s;
        v.x = ax + Math.cos(th) * r;
        v.y = y;
        v.z = az + Math.sin(th) * r;
        const c = shade(metal, edge ? 0.72 : 1 + 0.12 * knee);
        v.r = c.r;
        v.g = c.g;
        v.b = c.b;
        v.s = surf;
        v.w = w;
      },
      'auto',
      (j) => {
        const y = span.bottom + ((span.top - span.bottom) * j) / (rows - 1);
        const [ax, az] = axis(y);
        return [ax, y, az];
      },
    );
  }
}
