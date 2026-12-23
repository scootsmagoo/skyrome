/**
 * Painted garments for the realistic bodies.
 *
 * The procedural avatar dresses its lofted body through paintTorso / paintArm / paintLeg /
 * paintFoot (build/garments.ts, build/armor.ts): for a point on the surface they return the
 * outermost layer's colour, material (surf) and thickness. This module evaluates the very same
 * rules at every vertex of a real body, in the coordinates those rules expect:
 *   - torso: x, y, z of the vertex, th = the loft's angle (0 = left, +pi/2 = front), from the
 *     torso's centre line at that height (measured from the body itself);
 *   - arms and legs: height y, th = angle around the limb axis (+x = outward), r = distance from it;
 *   - feet: x across the foot, y, z relative to the ankle.
 * Which rule applies is decided by the vertex's dominant bone. The result is per-vertex colour,
 * surf (avatarMaterial's contract: roughness, metalness, pattern id, emissive) and thickness
 * (baked as an offset along the normal when the geometry is assembled, see assemble.ts).
 *
 * Hems and garment borders are placed more finely than the mesh: where a vertex and a neighbour
 * disagree about being cloth, the rule is sampled a few centimetres around the vertex and the share
 * of cloth becomes the vertex's `cover`, a smooth field whose 0.5 contour follows the true border.
 */
import { B, type BoneName, type Rig } from '../../rig';
import { SURF, type Surf } from '../../SkinBuilder';
import { levels, type Levels } from '../../build/body';
import { makeCtx, srgb, type Ctx, type Paint } from '../../build/common';
import { paintArm, paintFoot, paintLeg, paintTorso } from '../../build/garments';
import { resolveOutfit } from '../../build/outfit';
import type { Appearance } from '../../../appearance';
import type { BodyArrays } from '../morph';
import { armRelief, inToga, torsoRelief, type Relief } from './detail';
import { bakedPlan } from './fit';
import { bodyIndex } from './baked';
import { wearsShoes } from './shoes';
import { greaveSpan } from './greaves';

export interface BodyPaint {
  /** Linear RGB per vertex. */
  color: Float32Array;
  /** roughness, metalness, pattern id / 255, emissive: four normalized bytes per vertex. */
  surf: Uint8Array;
  /** Thickness (m) of the layer over the skin; only meaningful where `cloth` is 1. */
  thick: Float32Array;
  /** 1 where the outermost layer is not bare skin. */
  cloth: Uint8Array;
  /** Smooth cloth coverage per vertex (0 skin ... 1 cloth); present when the triangle index was given. */
  cover?: Float32Array;
  /**
   * The clavi: vec4 per vertex (bind-pose x, stripe centre |x|, stripe half width, 2 where the tunic shows, else 0; a missing attribute reads 1). The
   * material draws the stripes per pixel from x, so they are crisp lines however big the triangles are (painted on
   * the vertices a 2 cm stripe came out ragged). Absent when the outfit has no clavi.
   */
  clavus?: Float32Array;
  /** The torso as measured on this body (garment lofts are fitted to it). */
  torso: TorsoMeasure;
}

/** Torso extents by height, measured from the torso-bone vertices of a morphed body. */
export interface TorsoMeasure {
  /** Height range with measurements. */
  y0: number;
  y1: number;
  /** Half-width, centre line z, depth in front of and behind the centre, at height y. */
  at(y: number): { a: number; zc: number; bf: number; bb: number };
}

type Region = 'torso' | 'armL' | 'armR' | 'legL' | 'legR' | 'footL' | 'footR' | 'skin';

const REGION: Region[] = [];
for (const [name, idx] of Object.entries(B) as [BoneName, number][]) {
  const side = name.endsWith('L') ? 'L' : name.endsWith('R') ? 'R' : '';
  let r: Region = 'skin';
  if (name === 'hips' || name === 'spine' || name === 'chest' || name === 'neck') r = 'torso';
  else if (/^(shoulder|upperArm|forearm)/.test(name)) r = `arm${side}` as Region;
  else if (/^(thigh|shin)/.test(name)) r = `leg${side}` as Region;
  else if (/^(foot|toe)/.test(name)) r = `foot${side}` as Region;
  REGION[idx] = r;
}

const BIN = 0.01;
const PADDING = srgb('#cdc2a8');

/** Piecewise-linear axis through a chain of joints, evaluated at height y (the limbs hang vertically). */
function axisAt(J: Float32Array, chain: number[], y: number, out: [number, number]) {
  let a = chain[0];
  for (let i = 1; i < chain.length; i++) {
    const b = chain[i];
    const ya = J[a * 3 + 1];
    const yb = J[b * 3 + 1];
    if (y >= yb || i === chain.length - 1) {
      const t = ya - yb > 1e-6 ? Math.min(1, Math.max(0, (ya - y) / (ya - yb))) : 0;
      out[0] = J[a * 3] + (J[b * 3] - J[a * 3]) * t;
      out[1] = J[a * 3 + 2] + (J[b * 3 + 2] - J[a * 3 + 2]) * t;
      return;
    }
    a = b;
  }
}

function measureTorso(body: BodyArrays, torso: Uint8Array, rig: Rig): TorsoMeasure {
  const nb = Math.ceil(rig.height / BIN) + 2;
  const zmin = new Float32Array(nb).fill(Infinity);
  const zmax = new Float32Array(nb).fill(-Infinity);
  const xmax = new Float32Array(nb).fill(-Infinity);
  const n = body.position.length / 3;
  for (let v = 0; v < n; v++) {
    if (!torso[v]) continue;
    const k = Math.max(0, Math.min(nb - 1, Math.round(body.position[v * 3 + 1] / BIN)));
    const x = Math.abs(body.position[v * 3]);
    const z = body.position[v * 3 + 2];
    if (z < zmin[k]) zmin[k] = z;
    if (z > zmax[k]) zmax[k] = z;
    if (x > xmax[k]) xmax[k] = x;
  }
  let y0 = -1;
  let y1 = -1;
  for (let k = 0; k < nb; k++) if (zmax[k] >= zmin[k]) {
    if (y0 < 0) y0 = k * BIN;
    y1 = k * BIN;
  }
  // Fill gaps from the nearest measured bin, then average over five bins (a single stray vertex must not show).
  const fillArr = (arr: Float32Array, bad: (x: number) => boolean) => {
    let last = NaN;
    for (let k = 0; k < nb; k++) if (bad(arr[k])) arr[k] = last; else last = arr[k];
    last = NaN;
    for (let k = nb - 1; k >= 0; k--) if (bad(arr[k]) || Number.isNaN(arr[k])) arr[k] = Number.isNaN(last) ? 0 : last; else last = arr[k];
    const src = arr.slice();
    for (let k = 0; k < nb; k++) {
      let s = 0;
      let c = 0;
      for (let d = -2; d <= 2; d++) {
        const j = k + d;
        if (j >= 0 && j < nb) {
          s += src[j];
          c++;
        }
      }
      arr[k] = s / c;
    }
  };
  fillArr(zmin, (x) => !Number.isFinite(x));
  fillArr(zmax, (x) => !Number.isFinite(x));
  fillArr(xmax, (x) => !Number.isFinite(x));
  return {
    y0,
    y1,
    at(y) {
      const k = Math.max(0, Math.min(nb - 1, Math.round(y / BIN)));
      const zc = (zmin[k] + zmax[k]) / 2;
      return { a: xmax[k], zc, bf: zmax[k] - zc, bb: zc - zmin[k] };
    },
  };
}

interface Adjacency {
  start: Uint32Array;
  list: Uint32Array;
}

function adjacency(n: number, index: ArrayLike<number>): Adjacency {
  const start = new Uint32Array(n + 1);
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) start[index[i + k] + 1] += 2;
  for (let v = 0; v < n; v++) start[v + 1] += start[v];
  const list = new Uint32Array(start[n]);
  const fill = start.slice(0, n);
  for (let i = 0; i < index.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = index[i + k];
      list[fill[a]++] = index[i + ((k + 1) % 3)];
      list[fill[a]++] = index[i + ((k + 2) % 3)];
    }
  }
  return { start, list };
}

export interface PaintOptions {
  app: Appearance;
  rig: Rig;
  /** The morphed body (positions and normals in the rig's bind pose). */
  body: BodyArrays;
  /** Triangle index of the body: with it the smooth `cover` field is computed. */
  index?: ArrayLike<number>;
  /** The body LOD: at LOD 0..2 garments baked as cloth shells (fit.ts) are not painted on the skin as well. */
  lod?: number;
}

/** Paint a body now (all of `paintBodySteps` in one go). */
export function paintBody(opts: PaintOptions): BodyPaint {
  const it = paintBodySteps(opts);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/** Vertices per step of `paintBodySteps` (a LOD 0 body is ~10 k: a few steps of 2–4 ms each). */
const PAINT_STEP = 2048;

/**
 * The paint as a sequence of steps (it yields every PAINT_STEP vertices of its two long loops), so
 * a LOD built ahead of need (RealBody `stepRealBuilds`) spreads it over frames: in one go it was
 * the longest piece of a LOD 0 build, 10–25 ms (perf audit, October 2026).
 */
export function* paintBodySteps({ app, rig, body, index, lod }: PaintOptions): Generator<void, BodyPaint, void> {
  let outfit = resolveOutfit(app);
  // What the torso and the arms are painted with (the rest is worn as cloth over them: fit.ts).
  let onSkin = outfit;
  if (lod !== undefined && lod <= 2) {
    const plan = bakedPlan({ app, rig, sex: app.sex, lod: lod as 0 | 1 | 2, body }, outfit);
    if (plan.toga || plan.stola) outfit = { ...outfit, toga: plan.toga ? null : outfit.toga, stola: plan.stola ? null : outfit.stola };
    onSkin = { ...outfit, cloak: plan.cloak ? null : outfit.cloak };
    // The tunic's cloth covers the shoulders and upper arms; only long sleeves are still painted, below its own.
    if (plan.top) onSkin.tunic = null;
  }
  // Greaves near by are plates of their own (greaves.ts), over linen padding.
  const padded = lod !== undefined && lod <= 2 && !!outfit.armor.greaves;
  // Shoes near by are pieces of their own (shoes.ts), over a bare foot.
  if (lod !== undefined && wearsShoes(outfit.footwear, lod) && bodyIndex(app.sex, lod)) outfit = { ...outfit, footwear: 'barefoot' };
  // The clavi are not painted on the vertices (see BodyPaint.clavus): paintTorso sees a tunic without them.
  const clavi = outfit.tunic?.clavi;
  const ctx: Ctx = makeCtx(rig, app, clavi ? { ...outfit, tunic: { ...outfit.tunic!, clavi: undefined } } : outfit, 'high');
  const longSleeve = outfit.tunic && (outfit.tunic.sleeve === 'elbow' || outfit.tunic.sleeve === 'long');
  // A palla is built as drapery shells (shells.ts, drape.ts): the torso and the arm are painted with what lies under it.
  const bodyCtx: Ctx = { ...ctx, outfit: { ...onSkin, tunic: onSkin.tunic && ctx.outfit.tunic, palla: outfit.toga ? outfit.palla : null } };
  const armCtx: Ctx = longSleeve ? { ...bodyCtx, outfit: { ...bodyCtx.outfit, tunic: ctx.outfit.tunic } } : bodyCtx;
  const L = levels(rig);
  // A stola's straps are thinner than the sculpt's vertex spacing (they paint as red spikes up the shoulders and the
  // back): over a tunic the stola simply ends at the armpit and the tunic shows above it.
  const strapless: Ctx = outfit.stola && outfit.tunic ? { ...bodyCtx, outfit: { ...bodyCtx.outfit, stola: null } } : bodyCtx;
  const stolaTop = L.armpit + 0.03 * rig.s;
  const J = rig.joints;
  const n = body.position.length / 3;
  const reg: Region[] = new Array(n);
  const isTorso = new Uint8Array(n);
  const torsoBone = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    let best = 0;
    let bw = -1;
    for (let k = 0; k < 4; k++) {
      const w = body.skinWeight[v * 4 + k];
      if (w > bw) {
        bw = w;
        best = body.skinIndex[v * 4 + k];
      }
    }
    let r = REGION[best];
    // Collar and deltoid vertices that the shoulder bone owns but that sit over the ribs belong to the torso.
    if ((best === B.shoulderL || best === B.shoulderR) && Math.abs(body.position[v * 3]) < L.armX * 0.55) r = 'torso';
    // The shoulder blade and the chest beside the arm: shoulder / upper-arm vertices well off the arm's axis are torso
    // (the arm rules would leave them bare below a short sleeve, a hole in the back).
    const sideL = best === B.shoulderL || best === B.upperArmL;
    const sideR = best === B.shoulderR || best === B.upperArmR;
    if ((sideL || sideR) && body.position[v * 3 + 1] > L.armpit - 0.03 * rig.s) {
      const jb = sideL ? B.upperArmL : B.upperArmR;
      if (Math.hypot(body.position[v * 3] - J[jb * 3], body.position[v * 3 + 2] - J[jb * 3 + 2]) > 0.085 * rig.s) r = 'torso';
    }
    // The armpit's front and back folds and the inside of the arm beside the ribs: the arm rules end at the sleeve's
    // hem there and left a notch of skin between the sleeve and the tunic's side. A tunic is cut wide under the arm.
    if ((sideL || sideR) && r !== 'torso') {
      const y = body.position[v * 3 + 1];
      const jb = sideL ? B.upperArmL : B.upperArmR;
      if (y > L.armpit - 0.11 * rig.s && y < L.armpit + 0.03 * rig.s && Math.abs(body.position[v * 3]) < Math.abs(J[jb * 3]) - 0.012 * rig.s) r = 'torso';
    }
    // The trapezius slope up to the neck too: the arm rules have no neckline, so cloth would run up the neck in spikes.
    if ((best === B.shoulderL || best === B.shoulderR) && body.position[v * 3 + 1] > L.shTop - 0.012 * rig.s && Math.abs(body.position[v * 3]) < L.armX * 0.85) r = 'torso';
    // The neck and the jaw (head bone) below the chin line take the torso rules too: the garments' necklines are
    // heights, and the dominant bone changes raggedly across the neck.
    if (best === B.head && body.position[v * 3 + 1] < L.chin) r = 'torso';
    reg[v] = r;
    if (r === 'torso') torsoBone[v] = 1;
    if (r === 'torso' && best !== B.neck) isTorso[v] = 1;
  }
  const torso = measureTorso(body, torsoBone, rig);
  const axis: [number, number] = [0, 0];
  const chains: Record<string, number[]> = {
    armL: [B.upperArmL, B.forearmL, B.handL],
    armR: [B.upperArmR, B.forearmR, B.handR],
    legL: [B.thighL, B.shinL, B.footL],
    legR: [B.thighR, B.shinR, B.footR],
  };
  // The garment rule for a point of region r: x across, y up, z forward (limbs: lateral and forward offsets are
  // taken from the limb axis at height y).
  // Painted tunics end in the same boat-shaped slit as the cloth ones: at the root of the neck, lower in front.
  const slit = (y: number, zc: number, z: number) => y > L.trap - (z > zc ? 0.045 : 0.012) * rig.s;
  const bare: Ctx = { ...bodyCtx, outfit: { ...bodyCtx.outfit, tunic: null } };
  const ruleAt = (r: Region, x: number, y: number, z: number): Paint | null => {
    if (r === 'torso') {
      const zc = torso.at(y).zc;
      if (slit(y, zc, z) && bodyCtx.outfit.tunic) return paintTorso(bare, L, x, y, z, Math.atan2((z - zc) * 1.6, x));
      const th = Math.atan2((z - zc) * 1.6, x);
      if (strapless === bodyCtx || y < stolaTop - 0.02 * rig.s) return paintTorso(bodyCtx, L, x, y, z, th);
      if (y >= stolaTop + 0.02 * rig.s) return paintTorso(strapless, L, x, y, z, th);
      // The stola's top edge: a soft band of a few centimetres (a sharp colour step between vertices would saw-tooth).
      const lo = paintTorso(bodyCtx, L, x, y, z, th);
      const hi = paintTorso(strapless, L, x, y, z, th);
      if (!lo || !hi) return lo ?? hi;
      const k = Math.min(1, Math.max(0, (y - (stolaTop - 0.02 * rig.s)) / (0.04 * rig.s)));
      return { ...lo, color: lo.color.clone().lerp(hi.color, k * k * (3 - 2 * k)) };
    }
    if (r === 'armL' || r === 'armR' || r === 'legL' || r === 'legR') {
      const sign = r.endsWith('L') ? 1 : -1;
      const side = sign > 0 ? 'L' : 'R';
      axisAt(J, chains[r], y, axis);
      const lat = (x - axis[0]) * sign;
      const fz = z - axis[1];
      const th = Math.atan2(fz, lat);
      if (greave && (r === 'legL' || r === 'legR') && greave[side] && y > greave.bottom - 0.014 * rig.s && y < greave.top + 0.014 * rig.s) return { color: PADDING, surf: SURF.linen, t: 0.004 * rig.s };
      return r.startsWith('arm') ? paintArm(armCtx, L, side, y, th, Math.hypot(lat, fz), false) : paintLeg(ctx, L, side, y, th, false);
    }
    if (r === 'footL' || r === 'footR') {
      const sign = r.endsWith('L') ? 1 : -1;
      const fb = sign > 0 ? B.footL : B.footR;
      return paintFoot(ctx, (x - J[fb * 3]) * sign, y, z - J[fb * 3 + 2], 0, false);
    }
    return null;
  };
  const greave = padded ? greaveSpan(ctx, L) : null;
  const isCloth = (p: Paint | null) => !!p && p.surf !== SURF.skin && p.t >= 0;

  const seed = ctx.rng.next() * 10;
  const out: BodyPaint = { color: new Float32Array(n * 3), surf: new Uint8Array(n * 4), thick: new Float32Array(n), cloth: new Uint8Array(n), torso };
  yield; // the regions and the torso measure: a step of their own
  for (let v = 0; v < n; v++) {
    if (v % PAINT_STEP === PAINT_STEP - 1) yield;
    const paint = ruleAt(reg[v], body.position[v * 3], body.position[v * 3 + 1], body.position[v * 3 + 2]);
    const cloth = isCloth(paint);
    const color = paint ? paint.color : ctx.skin;
    const surf: Surf = paint ? paint.surf : SURF.skin;
    let shade = 1;
    let thick = cloth ? paint!.t : 0;
    if (cloth) {
      // Draped cloth gets coherent folds (detail.ts): extra thickness and a matching shade.
      let rel: Relief | null = null;
      const px = body.position[v * 3];
      const py = body.position[v * 3 + 1];
      const pz = body.position[v * 3 + 2];
      if (reg[v] === 'torso') rel = torsoRelief(outfit, L, px, py, pz, seed);
      else if (reg[v] === 'armL') {
        axisAt(J, chains.armL, py, axis);
        rel = armRelief(outfit, L, 'L', py, Math.atan2(pz - axis[1], px - axis[0]), seed);
      }
      if (rel) {
        shade = rel.shade;
        thick = Math.max(0.002, thick + rel.thick);
      }
    }
    out.color[v * 3] = color.r * shade;
    out.color[v * 3 + 1] = color.g * shade;
    out.color[v * 3 + 2] = color.b * shade;
    out.surf[v * 4] = Math.round(surf.rough * 255);
    out.surf[v * 4 + 1] = Math.round(surf.metal * 255);
    out.surf[v * 4 + 2] = surf.pattern;
    out.surf[v * 4 + 3] = Math.round(surf.emissive * 255);
    out.thick[v] = thick;
    out.cloth[v] = cloth ? 1 : 0;
  }
  if (clavi && !outfit.armor.body) {
    const clv = new Float32Array(n * 4);
    const w = (clavi === 'wide' ? 0.05 : 0.026) * rig.s;
    for (let v = 0; v < n; v++) {
      if (reg[v] !== 'torso' || !out.cloth[v]) continue;
      const x = body.position[v * 3];
      const y = body.position[v * 3 + 1];
      // Not where the toga is painted over the tunic.
      if (y <= L.crotch || y >= L.neckBase || (outfit.toga && inToga(L, x, y, body.position[v * 3 + 2]))) continue;
      clv[v * 4] = x;
      clv[v * 4 + 1] = 0.07 * rig.s;
      clv[v * 4 + 2] = w / 2;
      clv[v * 4 + 3] = 2;
    }
    out.clavus = clv;
  }
  if (!index) return out;

  // Cover: a signed-distance field to the true garment border. Each vertex within a few mesh rings of a
  // cloth/skin change finds its distance to the border by probing the rule around it (the nearest probe that
  // flips the answer, refined by bisection); cover = 0.5 + d / (2 RAMP), so the 0.5 contour the material cuts at
  // lies on the border itself (a straight line across the triangles, not a saw-tooth of vertices).
  const adj = adjacency(n, index);
  const cover = new Float32Array(n);
  const s = rig.s;
  const RAMP = 0.025 * s;
  // The probes reach far: the posed sculpt has large triangles (the armpit web), and the cover interpolated across
  // one is only right when its corners carry the true signed distance, not a value saturated at the ramp's edge.
  const radii = [0.003, 0.007, 0.012, 0.018, 0.026, 0.04, 0.06, 0.09].map((r) => r * s);
  const FAR = radii[radii.length - 1];
  const DIRS = 8;
  const near = new Uint8Array(n);
  let frontier: number[] = [];
  for (let v = 0; v < n; v++) {
    for (let j = adj.start[v]; j < adj.start[v + 1]; j++) {
      if (out.cloth[adj.list[j]] !== out.cloth[v]) {
        near[v] = 1;
        frontier.push(v);
        break;
      }
    }
  }
  for (let ring = 0; ring < 5; ring++) {
    const next: number[] = [];
    for (const v of frontier)
      for (let j = adj.start[v]; j < adj.start[v + 1]; j++) {
        const w = adj.list[j];
        if (!near[w]) {
          near[w] = 1;
          next.push(w);
        }
      }
    frontier = next;
  }
  for (let v = 0; v < n; v++) {
    // Vertices near a border probe the rules dozens of times each: smaller steps here.
    if (v % (PAINT_STEP >> 2) === (PAINT_STEP >> 2) - 1) yield;
    const state = out.cloth[v];
    if (!near[v]) {
      cover[v] = state ? 0.5 + (0.5 * FAR) / RAMP : 0.5 - (0.5 * FAR) / RAMP;
      continue;
    }
    // The region whose rule applies here: a skin-region vertex beside cloth borrows its cloth neighbour's.
    let rg = reg[v];
    if (rg === 'skin') {
      for (let j = adj.start[v]; j < adj.start[v + 1]; j++) {
        if (reg[adj.list[j]] !== 'skin') {
          rg = reg[adj.list[j]];
          break;
        }
      }
      if (rg === 'skin') {
        cover[v] = state ? 0.5 + (0.5 * FAR) / RAMP : 0.5 - (0.5 * FAR) / RAMP;
        continue;
      }
    }
    const x = body.position[v * 3];
    const y = body.position[v * 3 + 1];
    const z = body.position[v * 3 + 2];
    const probe = (dx: number, dy: number) => (isCloth(ruleAt(rg, x + dx, y + dy, z)) ? 1 : 0);
    let dist = FAR;
    for (let k = 0; k < radii.length; k++) {
      let best = Infinity;
      for (let d = 0; d < DIRS; d++) {
        const ax = Math.cos((d / DIRS) * Math.PI * 2);
        const ay = Math.sin((d / DIRS) * Math.PI * 2);
        if (probe(ax * radii[k], ay * radii[k]) === state) continue;
        let lo = k > 0 ? radii[k - 1] : 0;
        let hi = radii[k];
        for (let it = 0; it < 4; it++) {
          const mid = (lo + hi) / 2;
          if (probe(ax * mid, ay * mid) === state) lo = mid;
          else hi = mid;
        }
        best = Math.min(best, (lo + hi) / 2);
      }
      if (best < Infinity) {
        dist = best;
        break;
      }
    }
    // Unclamped: a corner far inside or outside still pulls the contour of a big triangle to the right place.
    cover[v] = 0.5 + (0.5 * (state ? dist : -dist)) / RAMP;
  }
  // A painted cloth vertex stays just inside the cut: thin straps and sleeve ends must not erode away.
  for (let v = 0; v < n; v++) if (out.cloth[v] && cover[v] < 0.52) cover[v] = 0.52;
  out.cover = cover;
  void isTorso;
  return out;
}
