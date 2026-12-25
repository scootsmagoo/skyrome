/**
 * Insula: the multi-storey brick-faced or plastered apartment block of imperial Rome.
 *
 * Ground floor: a row of tabernae (wide lintelled or arched openings, plank shutters or open shops
 * with goods), stair doors up to the apartments, mezzanine windows over the shops. Upper floors:
 * regular small windows (some shuttered), wooden balconies (maeniana) on joists, string courses, a
 * cornice and a low tile roof. Options: an internal light-well courtyard, and a Neronian street
 * portico (arcade with a terrace on top, as required after the fire of AD 64).
 *
 * Local frame: footprint `width` (x) × `depth` (z) centred on the origin, street front facing −z,
 * floor level y = 0 (the filler puts it at the highest sidewalk point along the front).
 */
import { Rng } from '../../core/Rng';
import { MeshBuilder } from '../../gfx/MeshBuilder';
import type { MaterialId } from '../../gfx/materialIds';
import { placeProp, stripedAwning } from '../props';
import { Draw } from './draw';
import { wallNotice } from './notices';
import { roof } from './roof';
import { terraceTop, timberTop, type InsulaTop } from './tops';
import { aedicula } from './shrines';
import { weatherWall } from './stains';
import { pickShopKind, shopFrontage, shopInterior, type ShopKind } from './shops';
import { bayFloor, foundationLevel, MAX_THRESHOLD_STEP } from './foundation';
import { flatGround, type BuildingOutput, type Detail, type DoorSlot, type LocalGround, type Spot, type SpotKind } from './types';
import { archBand, band, doorFrame, doorLeaves, plankShutters, socleAndDado, wall, windowDetails, type Opening } from './wall';
import * as THREE from 'three';

/** Trajan's height limit for private buildings: 60 Roman feet ≈ 17.7 m. */
export const MAX_BUILDING_HEIGHT = 17.7;

export type BayKind = ShopKind | 'closed' | 'stair' | 'entrance';

export interface InsulaSpec {
  width: number;
  depth: number;
  /** 3–6 (clamped to the height limit). */
  storeys?: number;
  seed?: number;
  /** 0 poor … 1 rich: finishes, shop mix, balconies. */
  wealth?: number;
  finish?: 'brick' | 'plaster';
  plaster?: MaterialId;
  courtyard?: boolean;
  balcony?: 'none' | 'partial' | 'full';
  /** Neronian arcade along the street front. */
  portico?: boolean;
  roof?: 'hip' | 'gable';
  /** Above the last masonry floor: a tiled roof (default), a roof terrace, or a timber top storey (tops.ts). */
  top?: InsulaTop;
  /** A shop that has to be of one kind: asked with the middle of its front (local x, z). */
  shopAt?: (lx: number, lz: number) => ShopKind | undefined;
  /** Explicit ground-floor bays (left → right seen from the street); otherwise generated. */
  bays?: BayKind[];
  /** Probability that a shop is open (default 0.6). */
  openShopChance?: number;
  /** Terrain relative to the floor level (local coords). */
  groundAt?: LocalGround;
  /** The bare terrain (no sidewalk raise): foundations and the dado's foot follow it. Defaults to groundAt. */
  terrainAt?: LocalGround;
  /** The street's own surface in front (no sidewalk where there is none): street props stand on it. Defaults to groundAt. */
  streetAt?: LocalGround;
  /** Sides with windows (false = party wall against a neighbour). Default true. */
  sides?: { left?: boolean; right?: boolean; back?: boolean };
  /** Sides that look into a court or a light well: bare windows, no shutters, sills or stains (nobody walks there). */
  court?: { left?: boolean; right?: boolean; back?: boolean };
  maxHeight?: number;
  /** Shop awnings, street props (default true). */
  streetDressing?: boolean;
  /** Level of detail (see `Detail`); every level has the same massing. */
  detail?: Detail;
  /** Sides on a street: a corner house's shops and shutters along it, the shuttered back of a house between two streets. */
  sideShops?: { left?: boolean; right?: boolean; back?: boolean };
}

interface Bay {
  x0: number;
  x1: number;
  kind: BayKind;
  /** Floor level of this bay (at the highest of its jambs' pavement and its room's ground). */
  yb: number;
  open: boolean;
  o: Opening | null;
  /** Lowest pavement across the opening (the step down to the street is yb − low). */
  low: number;
}

const T = 0.6; // wall thickness

export function insula(spec: InsulaSpec): BuildingOutput {
  const rng = new Rng(spec.seed ?? 1);
  // Purely decorative choices draw from a fork, so the low-detail variant (which skips them)
  // keeps exactly the same structure as the full one; 'mid' makes every decorative draw that
  // 'full' makes, so the two match exactly wherever both draw something.
  const drng = rng.fork('detail');
  const low = spec.detail === 'low';
  const full = (spec.detail ?? 'full') === 'full';
  const b = new MeshBuilder();
  const d = low ? new Draw(b).flatWalls() : new Draw(b);
  const spots: Spot[] = [];
  const doors: DoorSlot[] = [];
  const W = spec.width, D = spec.depth;
  const wealth = spec.wealth ?? 0.4;
  const ground = spec.groundAt ?? flatGround;
  const terrain: LocalGround = spec.terrainAt ?? ground;
  const sides = { left: spec.sides?.left ?? true, right: spec.sides?.right ?? true, back: spec.sides?.back ?? true };
  const streetDressing = (spec.streetDressing ?? true) && !low;
  const dress = streetDressing && full;

  // ---- heights (respecting the 60-foot limit)
  const G = rng.range(4.1, 4.5);
  const storeyH = (k: number) => 3.05 - 0.08 * Math.max(0, k - 2);
  let n = spec.storeys ?? rng.weighted([[3, 0.5 + wealth * 2], [4, 2], [5, 2.2 - wealth * 1.5], [6, Math.max(0.1, 1.2 - wealth * 1.2)]]);
  n = Math.max(2, Math.min(6, Math.round(n)));
  const floorY = (k: number) => { let y = G; for (let j = 1; j < k; j++) y += storeyH(j); return y; }; // k ≥ 1: floor of upper storey k
  const maxH = spec.maxHeight ?? MAX_BUILDING_HEIGHT;
  while (n > 2 && floorY(n) + 0.3 > maxH) n--;
  const eave = floorY(n);

  // ---- materials
  const finish = spec.finish ?? (rng.chance(0.6 - 0.25 * wealth) ? 'brick' : 'plaster');
  const wallMat: MaterialId = finish === 'brick' ? 'brick' : spec.plaster ?? rng.weighted<MaterialId>([['plaster_cream', 3], ['plaster_ochre', 2], ['plaster_white', 1.5 + wealth], ['plaster_red', 0.4]]);
  const trim: MaterialId = finish === 'brick' ? 'travertine' : wallMat === 'plaster_white' ? 'plaster_ochre' : 'plaster_white';
  const courseMat: MaterialId = finish === 'brick' ? (rng.chance(0.5) ? 'brick' : 'travertine') : trim;
  // Pompeian red or yellow-ochre dado (never the wall's own colour).
  const dadoMat: MaterialId = wallMat === 'plaster_red' ? 'plaster_ochre' : rng.chance(0.6) || wallMat === 'plaster_ochre' ? 'plaster_red' : 'plaster_ochre';
  // Masonry podium over foundations exposed by the slope (brick fronts simply continue down).
  const socleMat: MaterialId | null = finish === 'brick' ? null : wealth > 0.55 ? 'travertine' : 'tufa';
  const arched = rng.chance(finish === 'brick' ? 0.45 : 0.2);
  const shutterMat: MaterialId = rng.chance(0.6) ? 'wood_painted' : 'wood';

  // ---- footprint split: optional portico in front
  const portico = spec.portico ?? false;
  const pd = portico ? 3.2 : 0;
  const Db = D - pd; // body depth
  const zf = -D / 2 + pd; // body front plane
  const zb = D / 2;

  // Foundation level: the lowest ground along the whole outline (sampled every metre, on the line
  // and just outside it) minus a margin, so no wall foot hangs over a dip between the corners.
  const yMin = foundationLevel(terrain, W, D);

  // ---- ground-floor bays
  const nb = Math.max(2, Math.round(W / rng.range(3.7, 4.5)));
  const bw = W / nb;
  const kinds: BayKind[] = spec.bays?.slice(0, nb) ?? [];
  if (!spec.bays) {
    for (let i = 0; i < nb; i++) kinds.push(pickShopKind(rng, wealth));
    const stair = nb >= 3 ? (rng.chance(0.5) ? 1 : nb - 2) : 0;
    kinds[stair] = 'stair';
    if (nb >= 6) kinds[stair === 1 ? nb - 2 : 1] = 'stair';
    if (spec.courtyard && nb >= 3) kinds[Math.floor(nb / 2)] = 'entrance';
  }
  while (kinds.length < nb) kinds.push('closed');
  const openChance = spec.openShopChance ?? 0.6;
  const oh = rng.range(2.85, 3.05);
  const sd = Math.max(2.4, Math.min(5.0, (spec.courtyard ? Math.min(7, Db * 0.32) : Db) - T - 1.6)); // shop depth (inner)
  // The floor of every bay stands at the highest of the pavement at its jambs and the ground under
  // its room (foundation.ts `bayFloor`), between the foundation and the mezzanine. A shop whose
  // room is on the hill, or whose pavement falls away along the opening by more than a step, keeps
  // its shutters closed instead.
  const bays: Bay[] = kinds.map((kind, i) => {
    const x0 = -W / 2 + i * bw, x1 = x0 + bw, cx = (x0 + x1) / 2;
    const isShop = kind !== 'stair' && kind !== 'entrance' && kind !== 'closed';
    const wantOpen = isShop && rng.chance(openChance);
    const ow = kind === 'stair' ? 1.16 : kind === 'entrance' ? 2.1 : Math.max(2.1, Math.min(3.5, bw - rng.range(0.85, 1.1)));
    const room = kind === 'stair' ? T + 0.6 : kind === 'entrance' ? T : wantOpen ? T + sd : T * 0.3;
    // (behind a portico the opening onto the street is the portico's arch, pd in front of the body)
    const zs = zf - pd, rd = room + pd;
    let bf = bayFloor(ground, cx - ow / 2, cx + ow / 2, zs, rd, yMin + 0.4, G - 3.6);
    const open = wantOpen && bf.open;
    if (wantOpen && !open) bf = bayFloor(ground, cx - ow / 2, cx + ow / 2, zs, T * 0.3 + pd, yMin + 0.4, G - 3.6);
    const yb = bf.y;
    let o: Opening;
    if (kind === 'stair') o = { x0: cx - 0.58, x1: cx + 0.58, y0: yb, y1: yb + 2.45 };
    else if (kind === 'entrance') o = { x0: cx - 1.05, x1: cx + 1.05, y0: yb, y1: yb + 3.3, arch: 1.05 };
    else o = { x0: cx - ow / 2, x1: cx + ow / 2, y0: yb, y1: yb + oh, arch: arched ? ow * 0.17 : 0 };
    // Far LOD (flat walls): shuttered shops and doors are painted wood, open ones dark.
    if ((isShop && !open) || kind === 'entrance') o.fill = kind === 'entrance' ? 'wood_dark' : 'wood';
    return { x0, x1, kind, yb, open, o, low: bf.low };
  });

  const spot = (kind: SpotKind, x: number, y: number, z: number, facing: number, tag?: string) =>
    spots.push({ id: `${kind}${spots.length}`, kind, position: new THREE.Vector3(x, y, z), facing, tag });

  // ---- front facade (body)
  const F = d.at(0, 0, zf);
  const frontOpen: Opening[] = [];
  const balcony = portico ? 'none' : spec.balcony ?? rng.weighted<'none' | 'partial' | 'full'>([['none', 1.4], ['partial', 1 + wealth], ['full', 0.6 + wealth]]);
  let bal0 = 0, bal1 = -1;
  if (balcony === 'full') { bal0 = 0; bal1 = nb - 1; }
  else if (balcony === 'partial') { const len = rng.int(1, Math.max(1, Math.min(3, nb - 1))); bal0 = rng.int(0, nb - len); bal1 = bal0 + len - 1; }
  const twoWin = bw > 4.3 && rng.chance(0.5);

  for (const bay of bays) {
    if (bay.o) frontOpen.push(bay.o);
    // Mezzanine window above shop lintels.
    if (bay.kind !== 'stair' && bay.kind !== 'entrance' && bay.o) {
      const cx = (bay.x0 + bay.x1) / 2;
      const y0 = bay.o.y1 + 0.38;
      if (y0 + 0.55 < G - 0.25) frontOpen.push({ x0: cx - 0.36, x1: cx + 0.36, y0, y1: y0 + 0.55 });
    }
  }
  const upperWins: { o: Opening; k: number; door: boolean }[] = [];
  for (let k = 1; k < n; k++) {
    const fy = floorY(k);
    const top = k === n - 1;
    bays.forEach((bay, i) => {
      const cx = (bay.x0 + bay.x1) / 2;
      const door = k === 1 && i >= bal0 && i <= bal1;
      const ww = (top ? 0.85 : 1.0) * (door ? 1.0 : rng.range(0.95, 1.08));
      const wh = door ? 2.2 : top ? 1.15 : 1.4;
      const y0 = door ? fy + 0.08 : fy + 0.9;
      const xs = twoWin && !door ? [cx - bw * 0.22, cx + bw * 0.22] : [cx];
      for (const x of xs) {
        const o: Opening = { x0: x - ww / 2, x1: x + ww / 2, y0, y1: y0 + wh, arch: finish === 'brick' && !door && rng.chance(0.15) ? 0.12 : 0 };
        frontOpen.push(o);
        upperWins.push({ o, k, door });
      }
    });
  }
  const cut = wall(F, wallMat, -W / 2, W / 2, yMin, eave, T, frontOpen);
  const isCut = (o: Opening) => cut.includes(o);

  // Facade details: string courses, cornice, dado on plastered ground floor.
  for (let k = 1; k < n; k++) band(F, courseMat, -W / 2 - 0.02, W / 2 + 0.02, floorY(k) - 0.07, 0.12, 0.07);
  cornice(F, trim, -W / 2, W / 2, eave);
  // Painted dado on the piers between the shop openings, following the sidewalk.
  if (finish === 'plaster') socleAndDado(F, -W / 2, W / 2, yMin, terrain, { dado: dadoMat, skip: cut });
  // Painted notices on the wall beside some stair doors (near detail only; own rng stream; not
  // behind a portico, whose raised walk would hide them).
  if (full && !portico) {
    const nrng = rng.fork('notices');
    for (const bay of bays) {
      const o = bay.o;
      if (bay.kind !== 'stair' || !o || !isCut(o) || !nrng.chance(0.55)) continue;
      const left = nrng.chance(0.5);
      const a = left ? bay.x0 + 0.2 : o.x1 + 0.3;
      const b = left ? o.x0 - 0.3 : bay.x1 - 0.2;
      // Eye height above the pavement actually in front of the wall (it can stand above the bay's base on a slope).
      const street = Math.max(bay.yb, ground((a + b) / 2, zf - 0.6));
      wallNotice(F, nrng, a, b, street + nrng.range(1.55, 1.85));
    }
  }

  // Shops / doors.
  for (const bay of bays) {
    const o = bay.o;
    if (!o || !isCut(o)) continue;
    const cx = (o.x0 + o.x1) / 2, ow = o.x1 - o.x0;
    const S = F.at(cx, bay.yb, 0);
    const lo: Opening = { ...o, x0: -ow / 2, x1: ow / 2, y0: 0, y1: o.y1 - bay.yb };
    const gS = S.ground(ground);
    // A door whose pavement falls more than a step below its threshold gets a step in front of it
    // (only over the low part of the opening, so the step's tread never sinks into the pavement).
    if ((bay.kind === 'stair' || bay.kind === 'entrance') && bay.yb - bay.low > MAX_THRESHOLD_STEP) thresholdStep(S, gS, ow, bay.yb - bay.low);
    if (bay.kind === 'stair') {
      doorFrame(S, lo, trim === 'plaster_white' ? 'travertine' : trim);
      if (!full) {
        // Shut leaves in front of the dark (the door system hangs real ones at full detail).
        if (!low) doorLeaves(S, { ...lo, y1: lo.y1 - 0.01 }, T * 0.7, 0, 'wood_dark', false);
        S.span('black', -ow / 2, 0, T * 0.5, ow / 2, lo.y1, T * 0.5 + 0.02, { shadow: false });
      } else {
        stairwell(S.noShadow(), ow, T, Math.min(sd, 3.2));
        doors.push({ id: `stair${doors.length}`, kind: 'stair', matrix: S.m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, T * 0.35)), width: ow - 0.02, height: lo.y1 - 0.02, leaves: 1, studs: false, wealth });
      }
      spot('houseDoor', cx, bay.yb, zf - 0.5, Math.PI, 'stair');
      continue;
    }
    if (bay.kind === 'entrance') {
      doorFrame(S, lo, 'travertine', { cornice: true });
      doorLeaves(S, lo, T, 0, 'wood_dark', true);
      S.span('black', -ow / 2, 0, T * 0.5 + 0.05, ow / 2, lo.y1, T * 0.5 + 0.1, { shadow: false });
      spot('houseDoor', cx, bay.yb, zf - 0.5, Math.PI, 'courtyard');
      continue;
    }
    // Lintel / archivolt and relieving arch.
    if (o.arch) archBand(S, finish === 'brick' ? 'brick' : trim, 0, lo.y1 - o.arch, ow / 2, o.arch, 0.24, 0.035);
    else S.span(finish === 'brick' ? 'travertine' : 'wood_dark', -ow / 2 - 0.18, lo.y1, -0.035, ow / 2 + 0.18, lo.y1 + 0.24, 0.05, { shadow: false });
    if (finish === 'brick' && !o.arch) archBand(S, 'brick', 0, lo.y1 + 0.24, ow / 2 + 0.05, Math.min(0.32, ow * 0.11), 0.22, 0.03);
    S.span('travertine', -ow / 2 - 0.02, -0.08, -0.14, ow / 2 + 0.02, 0.02, T * 0.6); // threshold with shutter groove
    const kind = spec.shopAt?.(cx, zf) ?? (bay.kind as ShopKind);
    const ceiling = lo.y1 + 0.12 - (o.arch ?? 0) * 0;
    // Mezzanine (dark) above the shop ceiling, behind the small window.
    S.span('black', -ow / 2, ceiling + 0.11, T + 0.01, ow / 2, Math.max(ceiling + 0.3, G - bay.yb - 0.2), T + 1.2, { shadow: false });
    if (bay.open) {
      if (full) {
        // Enterable shop: the room shell and fittings sit in the building's own shadow.
        shopInterior(S.noShadow(), kind, { w: ow, depth: T + sd, h: ceiling, t: T, wealth }, rng.fork(`shop${cx}`));
        S.solid(-ow / 2 - 0.3, -0.4, T * 0.2, ow / 2 + 0.3, 0, T + sd); // shop floor
      } else {
        // Mid / far stand-in: a dark shop mouth.
        S.span('interior', -ow / 2, 0, T * 0.6, ow / 2, lo.y1, T * 0.6 + 0.02, { shadow: false });
      }
      if (streetDressing) {
        // The same decorative draws at 'full' and 'mid'; 'mid' keeps only the awning.
        if (full) shopFrontage(S, kind, ow, rng.fork(`front${cx}`), S.ground(spec.streetAt ?? ground), [-W / 2 - cx, W / 2 - cx]);
        if (!portico && drng.chance(0.45)) {
          const mats: [MaterialId, MaterialId] = drng.pick([['fabric_white', 'fabric_red'], ['fabric_ochre', 'fabric_white'], ['fabric_white', 'fabric_blue']] as [MaterialId, MaterialId][]);
          const ay = Math.min(lo.y1 + 0.55, G - bay.yb - 0.4);
          stripedAwning(S, -ow / 2 - 0.25, ow / 2 + 0.25, -1.35, -0.02, ay - 0.55, ay, mats);
          // The poles stand in the street: solid, as `velum`'s (awnings.ts) are.
          for (const s of [-1, 1]) S.cyl('wood', s * (ow / 2 + 0.2), (ay - 0.6) / 2, -1.35, 0.035, ay - 0.6, 5, { collide: true });
          S.rod('iron', { x: 0, y: ay, z: -0.02 }, { x: 0, y: ay + 0.25, z: 0 }, 0.01, 3, { shadow: false });
        }
        if (drng.chance(0.25)) {
          const variant = drng.int(0, 2);
          if (full) placeProp(S, 'signboard', ow / 2 + 0.45, Math.min(lo.y1 + 0.4, G - bay.yb - 0.6), 0, 0, { variant, collide: false });
        }
        if (drng.chance(0.15) && full) placeProp(S, 'torch_bracket', -ow / 2 - 0.45, Math.min(lo.y1 - 0.3, 2.4), 0, 0, { collide: false });
      }
      spot('shopDoor', cx, bay.yb, zf - 0.6, Math.PI, kind);
      spot('workshop', cx, bay.yb, zf + T + 1.3, Math.PI, kind);
    } else {
      if (!low) plankShutters(S, lo, T, drng);
      S.span('black', -ow / 2, 0, T * 0.3 + 0.08, ow / 2, lo.y1, T * 0.3 + 0.1, { shadow: false });
    }
  }
  // Upper windows: sills, lintels, shutters (balcony doors get leaves).
  for (const { o, door } of upperWins) {
    if (!isCut(o)) continue;
    if (door) {
      F.span(shutterMat, o.x0 + 0.02, o.y0, T * 0.45, o.x1 - 0.02, o.y1 - 0.02, T * 0.45 + 0.05);
      continue;
    }
    if (low) continue;
    const sh = drng.weighted<'open' | 'half' | 'closed' | null>([['open', 3], ['half', 1.5], ['closed', 2], [null, 2.5]]);
    windowDetails(F, o, {
      t: T,
      sill: 'travertine',
      lintel: finish === 'brick' ? null : drng.chance(0.4) ? 'travertine' : null,
      relieving: finish === 'brick' ? 'brick' : null,
      shutters: sh,
      shutterMat,
      fine: full,
    });
  }

  // ---- timber-framed top storey (front)
  const top: InsulaTop = spec.courtyard ? 'roof' : spec.top ?? 'roof';
  const timber = top === 'timber' && n >= 3 && !low;
  const timberPlaster: MaterialId = wallMat === 'plaster_cream' ? 'plaster_white' : 'plaster_cream';
  if (timber) timberTop(F, -W / 2, W / 2, floorY(n - 1), eave - 0.3, upperWins.filter((w) => w.k === n - 1 && isCut(w.o)).map((w) => w.o), timberPlaster);

  // ---- weathering, wall by wall (stains.ts): corners are numbered round from the front left
  const wseed = (spec.seed ?? 1) >>> 0;
  const plaster = finish === 'plaster';
  const bodyTop = timber ? floorY(n - 1) : eave;
  const undersides = [...Array.from({ length: n - 1 }, (_, i) => floorY(i + 1) - 0.075), ...(timber ? [] : [eave - 0.58])];
  const corner = (i: number, a: boolean, b: boolean) => (a && b ? wseed + i * 101 : null);
  if (!low && !portico) weatherWall(F, {
    x0: -W / 2, x1: W / 2, top: bodyTop, openings: cut, sills: upperWins.filter((w) => !w.door && w.o.y1 < bodyTop && isCut(w.o)).map((w) => w.o), courses: undersides,
    ground: terrain, plaster, corners: [corner(0, true, sides.left), corner(1, true, sides.right)], seed: wseed + 11, wealth,
  });

  // ---- balcony (maenianum)
  const balDepth = rng.range(0.95, 1.2);
  if (bal1 >= bal0) balconyAt(F, bays[bal0].x0 + 0.15, bays[bal1].x1 - 0.15, floorY(1), balDepth, drng, shutterMat, low);

  // ---- other walls
  const sideWins = (len: number, open: boolean, groundWins = !spec.courtyard): Opening[] => {
    if (!open) return [];
    const out: Opening[] = [];
    const m = Math.max(1, Math.round((len - 1.5) / 3.6));
    for (let k = 1; k < n; k++) {
      const fy = floorY(k);
      const top = k === n - 1;
      for (let i = 0; i < m; i++) {
        const x = -len / 2 + (len * (i + 0.5)) / m;
        const ww = top ? 0.8 : 0.95;
        out.push({ x0: x - ww / 2, x1: x + ww / 2, y0: fy + 0.9, y1: fy + 0.9 + (top ? 1.1 : 1.35) });
      }
    }
    // A couple of small barred windows on the ground floor.
    for (let i = 0; i < m && groundWins; i++) if (rng.chance(0.4)) { const x = -len / 2 + (len * (i + 0.5)) / m; out.push({ x0: x - 0.4, x1: x + 0.4, y0: 2.3, y1: 2.9 }); }
    return out;
  };
  const sideLen = Db - 2 * T;
  const zc = (zf + zb) / 2;
  const L = d.at(-W / 2, 0, zc, Math.PI / 2);
  const R = d.at(W / 2, 0, zc, -Math.PI / 2);
  const Bk = d.at(0, 0, zb, Math.PI);
  const sideShopDepth = T + 1.7;
  const sideNotches: { side: -1 | 1; z: number; y0: number; y1: number; depth: number }[] = [];
  for (const [frame, len, open, side] of [[L, sideLen, sides.left, -1], [R, sideLen, sides.right, 1], [Bk, W, sides.back, 0]] as const) {
    // A side on a street has openings all along it: shallow shops behind the front shop rooms, and shutters
    // that stay closed where a front shop's room (or, at the back, an apartment's) lies behind.
    const shops: { o: Opening; yb: number; lx: number; z: number; open: boolean }[] = [];
    const withShops = open && (side < 0 ? spec.sideShops?.left : side > 0 ? spec.sideShops?.right : spec.sideShops?.back);
    const niche = withShops && side !== 0 && rng.fork(`niche${side}`).chance(0.3);
    const court = !!(side < 0 ? spec.court?.left : side > 0 ? spec.court?.right : spec.court?.back);
    const gW = frame.ground(ground);
    if (withShops) {
      const rooms = side === 0 ? Infinity : zf + T + sd + 0.8;
      const z0 = side === 0 ? -W / 2 + 0.6 : zf + T + (niche ? 2.6 : 0.4), z1 = side === 0 ? W / 2 - 0.6 : zb - T - 0.5;
      const nS = Math.floor((z1 - z0) / 3.8);
      for (let i = 0; i < nS; i++) {
        const z = z0 + (z1 - z0) * ((i + 0.5) / nS);
        const lx = side < 0 ? zc - z : side > 0 ? z - zc : z; // L: local +x points to the front; R: to the back
        // Floor at the highest of the side street at both jambs and the ground under the room;
        // where that leaves more than a step, or the hill is in the room, the shutters stay closed.
        const bf = bayFloor(gW, lx - 1.3, lx + 1.3, 0, sideShopDepth, yMin + 0.4, G - 3.6);
        const deep = bf.open && z - 1.3 >= rooms;
        const yb = deep ? bf.y : bayFloor(gW, lx - 1.3, lx + 1.3, 0, T * 0.3, yMin + 0.4, G - 3.6).y;
        const oh2 = Math.min(2.9, G - yb - 0.7);
        if (oh2 < 2.2) continue;
        shops.push({ o: { x0: lx - 1.3, x1: lx + 1.3, y0: yb, y1: yb + oh2, fill: low ? 'wood' : undefined }, yb, lx, z, open: deep });
      }
    }
    const wins = [...sideWins(len, open, !spec.courtyard && !withShops), ...shops.map((s) => s.o)];
    const cutS = wall(frame, wallMat, -len / 2, len / 2, yMin, eave, T, wins);
    // Socle and dado along free sides (the side span includes the front and back wall ends).
    if (open) socleAndDado(frame, side === 0 ? -W / 2 - 0.03 : -Db / 2, side === 0 ? W / 2 + 0.03 : Db / 2, yMin, terrain, { dado: finish === 'plaster' ? dadoMat : null, socle: socleMat, skip: cutS });
    if (open) {
      if (!low) for (const o of cutS) if (!shops.some((s) => s.o === o)) {
        const shutters = drng.weighted<'open' | 'closed' | null>([['open', 2], ['closed', 1.5], [null, 2]]);
        if (!court) windowDetails(frame, o, { t: T, sill: 'travertine', relieving: finish === 'brick' ? 'brick' : null, shutters, shutterMat, grille: o.y0 < G && o.y0 > 2, fine: full });
      }
      for (let k = 1; k < n; k++) band(frame, courseMat, -len / 2 - (len === W ? 0.02 : T + 0.02), len / 2 + (len === W ? 0.02 : T + 0.02), floorY(k) - 0.07, 0.12, 0.07);
      cornice(frame, trim, -len / 2 - (len === W ? 0 : T), len / 2 + (len === W ? 0 : T), eave);
      if (timber) timberTop(frame, -len / 2 - (len === W ? 0 : T), len / 2 + (len === W ? 0 : T), floorY(n - 1), eave - 0.3, cutS, timberPlaster);
    }
    if (open && !low && !court) {
      const half = side === 0 ? W / 2 : Db / 2;
      weatherWall(frame, {
        x0: -half, x1: half, top: bodyTop, openings: cutS, sills: cutS.filter((o) => o.y1 < bodyTop && !shops.some((s) => s.o === o)), courses: undersides, ground: terrain, plaster, socle: !!socleMat,
        corners: side < 0 ? [corner(3, sides.back, true), corner(0, !portico, true)] : side > 0 ? [corner(1, !portico, true), corner(2, sides.back, true)] : [corner(2, sides.right, true), corner(3, sides.left, true)],
        seed: wseed + 23 + side, wealth,
      });
    }
    // A blind party wall: what a neighbour that stood (or still stands, lower) left on it.
    if (!open && !low) partyWall(frame, -len / 2 - (len === W ? 0 : T), len / 2 + (len === W ? 0 : T), yMin, eave, n, floorY, finish === 'brick', drng.fork(`party${side}`));
    // A street-corner aedicula (shrine niche) on the side wall near the front corner.
    if (niche && !low) {
      const lx = side < 0 ? len / 2 - 1.3 : -len / 2 + 1.3;
      const z = side < 0 ? zc - lx : zc + lx;
      // (on the lowest ground under its whole footprint, so neither side of the plinth hangs)
      let gmin = Infinity;
      for (let a = -0.95; a <= 0.951; a += 0.475) for (const o of [0, 0.4, 0.8]) gmin = Math.min(gmin, ground(side * (W / 2 + o), z + (side < 0 ? -a : a)));
      const yb = Math.max(yMin + 0.4, gmin - 0.02);
      aedicula(frame.at(lx, yb, 0), drng, 1.7);
      spots.push({ id: `shrine${spots.length}`, kind: 'shrine', position: frame.point(lx, yb, -0.9), facing: side < 0 ? -Math.PI / 2 : Math.PI / 2, tag: 'aedicula' });
    }
    for (const s of shops) {
      if (!cutS.includes(s.o)) continue;
      const S = frame.at(s.lx, s.yb, 0);
      const h = s.o.y1 - s.yb;
      const lo: Opening = { x0: -1.3, x1: 1.3, y0: 0, y1: h };
      S.span(finish === 'brick' ? 'travertine' : 'wood_dark', -1.48, h, -0.035, 1.48, h + 0.22, 0.05);
      S.span('travertine', -1.32, -0.08, -0.14, 1.32, 0.02, T * 0.6);
      // Its collider as drawn, down to the foundation (the strip under the side shop stops 12 cm under its floor); shutters
      // that never open lie within the wall's own.
      if (s.open) S.solid(-1.3, yMin - s.yb, -0.12, 1.3, 0.02, T * 0.6);
      // (the same draws at every level, so the levels agree; a shop the ground closes stays shut)
      const openShop = drng.chance(0.4) && s.open;
      if (low) {
        // Painted flat on the far wall (see the opening's fill).
      } else if (openShop) {
        const kind = drng.pick(['general', 'pottery', 'cobbler'] as const);
        if (full) {
          shopInterior(S.noShadow(), kind, { w: 2.6, depth: sideShopDepth, h: h + 0.12, t: T, wealth }, drng.fork(`side${s.lx}`));
          S.span('black', -1.3, h + 0.23, T + 0.01, 1.3, Math.max(h + 0.4, G - s.yb - 0.2), sideShopDepth, { shadow: false });
          S.solid(-1.6, -0.4, T * 0.2, 1.6, 0, sideShopDepth); // shop floor
        } else S.span('interior', -1.3, 0, T * 0.6, 1.3, h, T * 0.6 + 0.02, { shadow: false });
        const p = S.point(0, 0, -0.6);
        spots.push({ id: `shopDoor${spots.length}`, kind: 'shopDoor', position: p, facing: side < 0 ? -Math.PI / 2 : Math.PI / 2, tag: kind }); // (never at the back)
      } else {
        plankShutters(S, lo, T, drng);
        S.span('black', -1.3, 0, T * 0.3 + 0.08, 1.3, h, T * 0.3 + 0.1, { shadow: false });
      }
      // How deep the lot's collider is notched here (a walkable shop, or just the shutters' reveal).
      if (side !== 0 && s.open) sideNotches.push({ side: side as -1 | 1, z: s.z, y0: s.yb, y1: s.o.y1, depth: openShop && full ? sideShopDepth : T * 0.3 - 0.01 });
    }
  }

  // ---- interior darkness behind windows
  // (under a roof terrace it ends inside the deck: level with the deck's top it showed through as a black floor)
  const darkTop = top === 'terrace' ? eave - 0.15 : eave;
  const ix = W / 2 - T - 0.01, iz0 = zf + T + 0.01, iz1 = zb - T - 0.01;
  let cw = 0, cdp = 0;
  if (spec.courtyard) {
    cw = Math.max(4, W - 2 * Math.min(7, W * 0.32));
    cdp = Math.max(4, Db - 2 * Math.min(7, Db * 0.32));
    const ccz = (zf + zb) / 2;
    const cx0 = -cw / 2 - T - 0.01, cx1 = cw / 2 + T + 0.01;
    const cz0 = ccz - cdp / 2 - T - 0.01, cz1 = ccz + cdp / 2 + T + 0.01;
    const y0 = G - 0.25;
    d.span('interior', -ix, y0, iz0, ix, darkTop, cz0, { shadow: false });
    d.span('interior', -ix, y0, cz1, ix, darkTop, iz1, { shadow: false });
    d.span('interior', -ix, y0, cz0, cx0, darkTop, cz1, { shadow: false });
    d.span('interior', cx1, y0, cz0, ix, darkTop, cz1, { shadow: false });
    courtyardWalls(d, cw, cdp, ccz, n, floorY, G, eave, wallMat, courseMat, drng, shutterMat, low, full);
  } else {
    d.span('interior', -ix, G - 0.25, iz0, ix, darkTop, iz1, { shadow: false });
  }
  // Ground floor behind side/back barred windows.
  if (!spec.courtyard) {
    const bx0 = spec.sideShops?.left && sides.left ? -W / 2 + sideShopDepth + 0.3 : -ix;
    const bx1 = spec.sideShops?.right && sides.right ? W / 2 - sideShopDepth - 0.3 : ix;
    d.span('black', bx0, 2.0, iz0 + sd + 0.2, bx1, G - 0.26, iz1, { shadow: false });
  }

  // ---- portico
  if (portico) porticoFront(d, W, D, pd, bays, G, yMin, wallMat, trim, sides, drng, full);

  // ---- roof
  const roofKind = spec.courtyard ? 'ring' : spec.roof ?? (rng.chance(0.7) ? 'hip' : 'gable');
  const rz = (zf + zb) / 2;
  if (top === 'terrace') terraceTop(d, W, zf, zb, eave, wallMat, trim === 'plaster_white' || trim === 'plaster_ochre' ? 'travertine' : trim, drng.fork('terrace'), low);
  else roof(d.at(0, 0, rz), {
    kind: roofKind,
    w: W,
    d: Db,
    y: eave,
    overhang: rng.range(0.45, 0.65),
    inner: spec.courtyard ? { w: cw, d: cdp } : undefined,
    wallMat,
    wallT: T,
    pitch: (rng.range(19, 23) * Math.PI) / 180,
    ridges: !low,
    rafters: full, // (10 cm rafter ends, nothing at the distance of mid)
  });

  // ---- colliders: upper mass, back of the ground floor, front piers per bay
  // Every drawn opening is notched out of the lot's boxes as deep as what is drawn behind it (a
  // shop room, a stairwell's first tread, a closed door's leaves, a shop's shutters), down to its
  // floor: the player is stopped by what they see, never by an invisible wall in a doorway.
  d.solid(-W / 2, G - 0.3, zf, W / 2, eave, zb);
  const backZ = zf + T + sd + 0.1;
  {
    // The ground floor behind the shop rooms, in three strips so the corner lots' side shops can be cut out.
    const strip = sideShopDepth + 0.35;
    const lx0 = sideNotches.some((n) => n.side < 0) ? -W / 2 + strip : -W / 2;
    const lx1 = sideNotches.some((n) => n.side > 0) ? W / 2 - strip : W / 2;
    d.solid(lx0, yMin, backZ, lx1, G - 0.3, zb);
    for (const side of [-1, 1] as const) {
      const ns = sideNotches.filter((n) => n.side === side).sort((a, c) => a.z - c.z);
      if (!ns.length) continue;
      const sx0 = side < 0 ? -W / 2 : W / 2 - strip, sx1 = side < 0 ? -W / 2 + strip : W / 2;
      const face = side < 0 ? -W / 2 : W / 2; // the outer face; the notch runs inward from it
      let pz = backZ;
      for (const n of ns) {
        const z0 = n.z - 1.3, z1 = n.z + 1.3;
        d.solid(sx0, yMin, pz, sx1, G - 0.3, z0);
        d.solid(sx0, yMin, z0, sx1, n.y0 - 0.12, z1); // under the floor
        d.solid(sx0, n.y1, z0, sx1, G - 0.3, z1); // over the lintel
        const inner = face - side * n.depth; // the back of the notch
        d.solid(Math.min(inner, side < 0 ? sx1 : sx0), n.y0 - 0.12, z0, Math.max(inner, side < 0 ? sx1 : sx0), n.y1, z1);
        pz = z1;
      }
      d.solid(sx0, yMin, pz, sx1, G - 0.3, zb);
    }
  }
  let px = -W / 2;
  for (const bay of bays) {
    const o = bay.o;
    if (!o || !isCut(o)) continue;
    const depth = bay.kind === 'stair' ? T + 0.25 : bay.kind === 'entrance' ? T * 0.5 - 0.04 : bay.open && full ? backZ - zf : T * 0.3 - 0.01;
    d.solid(px, yMin, zf, o.x0, G - 0.3, backZ);
    d.solid(o.x0, o.y1, zf, o.x1, G - 0.3, backZ);
    // The wall under the opening, topped by its threshold slab as drawn (shop: 0.14 m out to T·0.6 in;
    // door: 0.12 m out to 0.5 m in; 2 cm over the floor). Topped 12 cm under the floor and only as deep
    // as the wall's skin, it gave a walker two steps into a shop over the one drawn: since the floors
    // stand at the highest pavement of their jambs (bayFloor), the lips the collision lens counts.
    d.solid(o.x0, yMin, zf - 0.12, o.x1, o.y0 + 0.02, zf + (bay.kind === 'stair' || bay.kind === 'entrance' ? 0.5 : T * 0.6));
    // (a closed mouth's plug runs down to the lowest pavement in front of it: the wall under the sill is drawn there)
    if (depth < backZ - zf) {
      // (and below the lowest ground under the plug itself: on a falling street the ground behind the
      // wall lies below the pavement, and a plug left hanging there is a block in a walker's way)
      let gmin = bay.low;
      for (let i = 0; i <= 2; i++) for (let k = 0; k <= 2; k++) gmin = Math.min(gmin, ground(o.x0 + ((o.x1 - o.x0) * i) / 2, zf + depth + ((backZ - zf - depth) * k) / 2));
      d.solid(o.x0, Math.max(yMin, Math.min(o.y0 - 0.12, gmin - 0.1)), zf + depth, o.x1, o.y1, backZ);
    }
    px = o.x1;
  }
  d.solid(px, yMin, zf, W / 2, G - 0.3, backZ);
  return { builder: b, spots, doors, height: eave };
}

/**
 * A travertine step in front of a door whose pavement lies more than a step below the threshold:
 * one riser, only across the part of the opening where the pavement is low enough for it (so its
 * tread never ends up under the pavement), half way down.
 */
function thresholdStep(S: Draw, g: LocalGround, ow: number, fall: number) {
  const top = -Math.min(0.17, fall / 2);
  let a = Infinity, c = -Infinity, bottom = Infinity;
  const n = Math.max(2, Math.ceil(ow / 0.25));
  for (let i = 0; i <= n; i++) {
    const x = -ow / 2 + (ow * i) / n;
    const gx = g(x, -0.4);
    if (gx > top - 0.06) continue;
    a = Math.min(a, x);
    c = Math.max(c, x);
    bottom = Math.min(bottom, gx);
  }
  if (c - a < 0.4) return;
  S.span('travertine', a, bottom - 0.35, -0.46, c, top, -0.12);
  S.solid(a, bottom - 0.35, -0.46, c, top, -0.12);
}

/**
 * Two-step projecting cornice just under the eaves (wall plate at `y`). It is tucked below the
 * roof slab — whose underside, 0.24 m out from the wall, is about 0.23 m below the plate — so it
 * never pokes through the tiles.
 */
function cornice(F: Draw, mat: MaterialId, x0: number, x1: number, y: number) {
  const top = y - 0.26;
  F.span(mat, x0 - 0.05, top - 0.32, -0.12, x1 + 0.05, top - 0.16, 0.03);
  F.span(mat, x0 - 0.1, top - 0.16, -0.24, x1 + 0.1, top, 0.03);
}

/** Steps rising into the dark from a stair door. */
function stairwell(S: Draw, w: number, t: number, depth: number) {
  S.span('plaster_cream', -w / 2 - 0.12, 0, t, -w / 2, 3.2, t + depth);
  S.span('plaster_cream', w / 2, 0, t, w / 2 + 0.12, 3.2, t + depth);
  const n = Math.floor(depth / 0.3);
  for (let i = 0; i < n; i++) S.span('travertine', -w / 2, 0, t + 0.25 + i * 0.3, w / 2, 0.18 * (i + 1), t + 0.25 + (i + 1) * 0.3);
  S.span('black', -w / 2, 0.18 * n, t + 0.25 + n * 0.3 - 0.02, w / 2, 3.2, t + 0.25 + n * 0.3);
  S.span('plaster_cream', -w / 2 - 0.12, 2.55, t, w / 2 + 0.12, 2.7, t + 1.2, { shadow: false });
  S.span('black', -w / 2, 2.45, t + 1.2, w / 2, 3.2, t + depth, { shadow: false });
}

/** Wooden balcony on projecting joists with an X-lattice railing. */
function balconyAt(F: Draw, x0: number, x1: number, y: number, depth: number, rng: Rng, mat: MaterialId, low = false) {
  const len = x1 - x0;
  const nj = Math.max(2, Math.round(len / 0.95) + 1);
  for (let i = 0; i < nj; i++) {
    const x = x0 + (len * i) / (nj - 1);
    F.span('wood_dark', x - 0.07, y - 0.24, -depth - 0.08, x + 0.07, y - 0.06, 0.05);
  }
  F.span('wood', x0, y - 0.07, -depth, x1, y + 0.02, -0.005);
  const railH = 1.0;
  const posts = nj;
  const z = -depth + 0.05;
  for (let i = 0; i < posts; i++) F.span(mat, x0 + (len * i) / (posts - 1) - 0.045, y, z - 0.045, x0 + (len * i) / (posts - 1) + 0.045, y + railH + 0.05, z + 0.045);
  F.span(mat, x0 - 0.03, y + railH, z - 0.06, x1 + 0.03, y + railH + 0.07, z + 0.06);
  F.span(mat, x0, y + 0.06, z - 0.035, x1, y + 0.13, z + 0.035, { shadow: false });
  for (let i = 0; i < posts - 1 && !low; i++) {
    const a = x0 + (len * i) / (posts - 1), c = x0 + (len * (i + 1)) / (posts - 1);
    const cx = (a + c) / 2, span = c - a, h = railH - 0.13;
    const ang = Math.atan2(h, span);
    const dl = Math.hypot(span, h) - 0.05;
    for (const s of [-1, 1]) F.box(mat, cx, y + 0.13 + h / 2, z, dl, 0.045, 0.03, { rz: s * ang, shadow: false });
  }
  // Side rails.
  for (const x of [x0, x1]) {
    F.span(mat, x - 0.03, y + railH, -depth, x + 0.03, y + railH + 0.06, 0);
    F.span(mat, x - 0.02, y, -depth + 0.4, x + 0.02, y + railH, -depth + 0.46, { shadow: false });
  }
  // Pots and laundry on some balconies.
  if (low) return;
  if (rng.chance(0.5)) F.cyl('terracotta', x0 + 0.3, y + 0.15, -0.3, 0.14, 0.28, 8, { rTop: 0.18 });
  if (rng.chance(0.4)) F.span(rng.pick(['fabric_white', 'fabric_red', 'fabric_blue'] as MaterialId[]), x0 + len * 0.4, y + 0.4, z - 0.06, x0 + len * 0.4 + 0.7, y + railH, z - 0.05, { shadow: false });
}

/** Inner facades of a light-well courtyard. */
function courtyardWalls(d: Draw, cw: number, cd: number, cz: number, n: number, floorY: (k: number) => number, G: number, eave: number, wallMat: MaterialId, course: MaterialId, rng: Rng, shutterMat: MaterialId, low: boolean, full: boolean) {
  const walls: [Draw, number][] = [
    [d.at(0, 0, cz - cd / 2, Math.PI), cw + 2 * T],
    [d.at(0, 0, cz + cd / 2, 0), cw + 2 * T],
    [d.at(-cw / 2, 0, cz, -Math.PI / 2), cd],
    [d.at(cw / 2, 0, cz, Math.PI / 2), cd],
  ];
  for (const [frame, len] of walls) {
    const ops: Opening[] = [];
    const m = Math.max(1, Math.round((len - 1) / 3.2));
    for (let i = 0; i < m; i++) {
      const x = -len / 2 + (len * (i + 0.5)) / m;
      ops.push({ x0: x - 0.6, x1: x + 0.6, y0: 0, y1: 2.6, arch: 0.6 });
      for (let k = 1; k < n; k++) ops.push({ x0: x - 0.45, x1: x + 0.45, y0: floorY(k) + 0.9, y1: floorY(k) + 2.2 });
    }
    // Each frame's outer face looks into the courtyard; the wall extends back into the wing.
    const inner = frame;
    const cutI = wall(inner, wallMat, -len / 2, len / 2, -0.3, eave, T, ops);
    for (const o of cutI) {
      if (o.y0 < 0.5) inner.span('black', o.x0, 0, T * 0.5, o.x1, o.y1, T * 0.5 + 0.02, { shadow: false });
      else if (!low) windowDetails(inner, o, { t: T, sill: 'travertine', shutters: rng.weighted([['open', 1], ['closed', 1], [null, 1]]), shutterMat });
    }
    for (let k = 1; k < n; k++) band(inner, course, -len / 2, len / 2, floorY(k) - 0.07, 0.12, 0.06);
  }
  // Courtyard floor and a cistern head.
  d.span('cobbles', -cw / 2, -0.3, cz - cd / 2, cw / 2, 0.0, cz + cd / 2);
  if (full) placeProp(d, 'puteal', 0, 0, cz, 0, { variant: 0 });
  void G;
}

/** Neronian street portico: an arcade carrying a terrace, in front of the shops. */
function porticoFront(d: Draw, W: number, D: number, pd: number, bays: Bay[], G: number, yMin: number, wallMat: MaterialId, trim: MaterialId, sides: { left: boolean; right: boolean }, rng: Rng, full: boolean) {
  const F = d.at(0, 0, -D / 2);
  const pt = 0.7;
  const arches: Opening[] = bays.map((bay) => {
    const cx = (bay.x0 + bay.x1) / 2, ow = bay.x1 - bay.x0 - 0.8;
    return { x0: cx - ow / 2, x1: cx + ow / 2, y0: bay.yb, y1: Math.min(bay.yb + 3.5, G - 0.5), arch: Math.min(ow / 2, 1.2) };
  });
  const top = G + 0.05;
  const cut = wall(F, wallMat, -W / 2, W / 2, yMin, top, pt, arches);
  for (const o of cut) archBand(F, wallMat === 'brick' ? 'brick' : trim, (o.x0 + o.x1) / 2, o.y1 - (o.arch ?? 0), (o.x1 - o.x0) / 2, o.arch ?? 0.5, 0.25, 0.04);
  band(F, trim, -W / 2 - 0.05, W / 2 + 0.05, top - 0.25, 0.25, 0.1);
  // Terrace slab, ceiling, parapet.
  d.span(trim === 'travertine' ? 'travertine' : 'concrete', -W / 2, G - 0.35, -D / 2 + pt, W / 2, top, -D / 2 + pd);
  d.span(wallMat, -W / 2, top, -D / 2, W / 2, top + 0.95, -D / 2 + 0.3);
  d.span(trim, -W / 2 - 0.03, top + 0.95, -D / 2 - 0.03, W / 2 + 0.03, top + 1.05, -D / 2 + 0.33);
  // Floors per bay (paved walkway following the slope) and piers' colliders.
  bays.forEach((bay, i) => {
    d.span('paving_travertine', bay.x0, bay.yb - 0.3, -D / 2 + 0.02, bay.x1, bay.yb + 0.01, -D / 2 + pd + 0.02);
    d.solid(bay.x0, bay.yb - 0.5, -D / 2, bay.x1, bay.yb, -D / 2 + pd);
    const a = cut[i];
    if (a) {
      d.solid(i === 0 ? -W / 2 : bay.x0, yMin, -D / 2, a.x0, top, -D / 2 + pt);
      d.solid(a.x0, a.y1 - (a.arch ?? 0) * 0.3, -D / 2, a.x1, top, -D / 2 + pt);
    } else d.solid(bay.x0, yMin, -D / 2, bay.x1, top, -D / 2 + pt);
  });
  d.solid(cut.length ? cut[cut.length - 1].x1 : -W / 2, yMin, -D / 2, W / 2, top, -D / 2 + pt);
  // Ends: open arch if the side is free, else a solid wall.
  for (const [s, open] of [[-1, sides.left], [1, sides.right]] as const) {
    const E = d.at(s * W / 2, 0, -D / 2 + pd / 2, s < 0 ? Math.PI / 2 : -Math.PI / 2);
    const yb = s < 0 ? bays[0].yb : bays[bays.length - 1].yb;
    const ops: Opening[] = open ? [{ x0: -pd / 2 + 0.8, x1: pd / 2 - 0.8, y0: yb, y1: Math.min(yb + 3.2, G - 0.5), arch: (pd - 1.6) / 2 }] : [];
    wall(E, wallMat, -pd / 2, pd / 2, yMin, top, 0.45, ops);
    if (!open) E.solid(-pd / 2, yMin, 0, pd / 2, top, 0.45);
    else {
      E.solid(-pd / 2, yMin, 0, -pd / 2 + 0.8, top, 0.45);
      E.solid(pd / 2 - 0.8, yMin, 0, pd / 2, top, 0.45);
    }
  }
  if (full && rng.chance(0.5)) placeProp(d, 'bench_masonry', bays[0].x1 - 0.2, bays[0].yb, -D / 2 + pd - 0.3, Math.PI, { variant: 0 });
}

/**
 * A party wall left bare (its neighbour gone or lower): rows of square putlog holes where the
 * builders' scaffold poles went (brick walls; plaster covers them), and, often, the ghost of the
 * house that stood against it: the plaster of its rooms with their red dado, its floor lines with
 * the joist sockets, and the slope of its roof. Drawn on the outer face (frame z = 0, out is −z).
 */
function partyWall(F: Draw, x0: number, x1: number, yMin: number, eave: number, n: number, floorY: (k: number) => number, brick: boolean, rng: Rng) {
  const z = -0.004;
  const hole = (x: number, y: number, s = 0.14) =>
    F.poly('black', [{ x: x - s / 2, y: y - s / 2, z }, { x: x - s / 2, y: y + s / 2, z }, { x: x + s / 2, y: y + s / 2, z }, { x: x + s / 2, y: y - s / 2, z }], { shadow: false });
  if (brick) {
    let row = 0;
    for (let y = Math.max(yMin + 1.4, 1.4); y < eave - 0.6; y += 1.5, row++) {
      for (let x = x0 + 0.7 + (row % 2) * 0.9; x < x1 - 0.5; x += 1.8) if (rng.chance(0.6)) hole(x, y, 0.12);
    }
  }
  if (!rng.chance(0.75) || n < 3) return;
  // The ghost: a house of one or two storeys, across part of the wall, with a pitched roof.
  const storeys = rng.int(1, Math.min(2, n - 2));
  const top = floorY(storeys + 1) - 0.2;
  const w = (x1 - x0) * rng.range(0.55, 0.9);
  const a = rng.chance(0.5) ? x0 + 0.2 : x1 - 0.2 - w;
  const b = a + w;
  const g = z - 0.002;
  const plaster: MaterialId = brick ? (rng.chance(0.5) ? 'plaster_cream' : 'plaster_white') : 'plaster_white';
  const ridge = top + Math.min(2.2, w * 0.18);
  F.poly(plaster, [{ x: a, y: Math.max(yMin, 0), z: g }, { x: a, y: top, z: g }, { x: (a + b) / 2, y: ridge, z: g }, { x: b, y: top, z: g }, { x: b, y: Math.max(yMin, 0), z: g }], { shadow: false });
  // Its rooms: a red dado band on each floor, the floor line and its joist sockets.
  for (let k = 0; k < storeys; k++) {
    const fy = k === 0 ? Math.max(yMin, 0) : floorY(k) - 0.1;
    F.poly('plaster_red', [{ x: a + 0.05, y: fy, z: g - 0.002 }, { x: a + 0.05, y: fy + 0.95, z: g - 0.002 }, { x: b - 0.05, y: fy + 0.95, z: g - 0.002 }, { x: b - 0.05, y: fy, z: g - 0.002 }], { shadow: false });
    if (k > 0) {
      F.poly('wood_dark', [{ x: a, y: fy - 0.12, z: g - 0.003 }, { x: a, y: fy, z: g - 0.003 }, { x: b, y: fy, z: g - 0.003 }, { x: b, y: fy - 0.12, z: g - 0.003 }], { shadow: false });
      for (let x = a + 0.4; x < b - 0.2; x += 0.6) hole(x, fy - 0.25, 0.16);
    }
  }
  // The roof's slope, scarred into the wall.
  const scar = (p: number, q: number, r: number, t: number) => F.poly('wood_dark', [{ x: p, y: q - 0.06, z: g - 0.003 }, { x: p, y: q + 0.06, z: g - 0.003 }, { x: r, y: t + 0.06, z: g - 0.003 }, { x: r, y: t - 0.06, z: g - 0.003 }], { shadow: false });
  scar(a, top, (a + b) / 2, ridge);
  scar((a + b) / 2, ridge, b, top);
}

