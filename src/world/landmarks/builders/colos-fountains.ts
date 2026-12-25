/**
 * Fountains of the valley and the Esquiline:
 *
 * - meta-sudans (H): the Flavian "sweating turning-post" — a brick-and-concrete cone faced with
 *   marble, ≈ 17 m high, on a drum with niches, standing in a round basin 16 m across. Water oozes
 *   from the top and runs down the cone in a moving sheen (an animated, semi-transparent film),
 *   spills from the niches into the basin. Several regions meet here; the triumphal route turns
 *   onto the Sacra Via beside it.
 * - lacus-orphei: a street fountain with Orpheus charming the beasts, at the top of the Clivus
 *   Suburanus.
 */
import * as THREE from 'three';
import { MeshBuilder } from '../../../gfx/MeshBuilder';
import { Draw, lacus } from '../../../arch/fabric';
import { ProfileBuilder, lathe } from '../../../arch/common/geom';
import { inscriptionPanel } from '../../../arch/common/inscription';
import { seatedDeity } from '../../../arch/classical/statues';
import { placeProp } from '../../../arch/props';
import { Rng } from '../../../core/Rng';
import { toGame } from '../../coords';
import type { LandmarkBuild, LandmarkBuilder, LandmarkContext, Spot } from '../types';
import { type ReadableSpec, addReadables, instanceLod } from './colos-kit';

// ---------------------------------------------------------------- moving water material

let sheetMat: THREE.MeshStandardMaterial | null = null;
let sheetTex: THREE.DataTexture | null = null;

/** Streaky normal map for running water (pure: rows of vertical rivulets). */
export function rivuletNormals(w = 64, h = 128, seed = 7): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const phase = Array.from({ length: w }, () => rnd() * Math.PI * 2);
  const amp = Array.from({ length: w }, () => 0.4 + rnd() * 0.6);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = (y / h) * Math.PI * 2;
      // Horizontal slope from the rivulet ridges, vertical slope from travelling beads.
      const nx = Math.sin((x / w) * Math.PI * 2 * 9 + phase[x % 7] * 0.3) * 0.35;
      const ny = Math.sin(v * 6 + phase[x]) * 0.5 * amp[x];
      const i = (y * w + x) * 4;
      out[i] = Math.round((nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = 230;
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Shared material for water films (sheets running down stone), animated by `animateWater`. */
export function waterSheetMaterial(): THREE.MeshStandardMaterial {
  if (sheetMat) return sheetMat;
  const tex = new THREE.DataTexture(rivuletNormals(), 64, 128, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  sheetTex = tex;
  sheetMat = new THREE.MeshStandardMaterial({
    color: 0xb9d4d2,
    roughness: 0.06,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    normalMap: tex,
    normalScale: new THREE.Vector2(0.9, 0.9),
    depthWrite: false,
  });
  sheetMat.name = 'colos:water-sheet';
  return sheetMat;
}

/** Scroll the water film texture (called each frame by the module's LOD system). */
export function animateWater(dt: number) {
  if (sheetTex) sheetTex.offset.y = (sheetTex.offset.y + dt * 0.35) % 1;
}

let hooked = false;

// ---------------------------------------------------------------- Meta Sudans

function buildMetaSudans(ctx: LandmarkContext): LandmarkBuild {
  const b = new MeshBuilder();
  const d = new Draw(b);
  const high = ctx.detail === 'high';
  const S = ctx.S;
  const spots: Spot[] = [];
  const Rb = 8 * S; // basin radius (16 m across)
  const H = 17 * S; // total height
  const seg = high ? 48 : 20;
  // Paved round piazza with a travertine kerb (the crossroads of the regions).
  // The ground round the fountain is not level (it falls away east and rises west), so the disc has
  // a skirt down to the lowest ground under its rim and a collider: people stand on the paving they
  // see, not on the terrain 0.4 m below it.
  let plazaLow = 0;
  for (let k = 0; k < 16; k++) plazaLow = Math.min(plazaLow, ctx.groundAt(Math.sin((k * Math.PI) / 8) * (Rb + 4.5), Math.cos((k * Math.PI) / 8) * (Rb + 4.5)));
  const plaza = lathe(new ProfileBuilder(Rb + 4.5, plazaLow - 0.05).to(Rb + 4.5, 0.08).to(0.0, 0.08).build(), { segments: seg });
  b.add(plaza, 'paving_travertine', undefined, { castShadow: false });
  b.collider({ kind: 'cylinder', center: new THREE.Vector3(0, 0.04, 0), halfHeight: 0.04, radius: Rb + 4.5 });
  ctx.paving?.(Array.from({ length: seg }, (_, k) => [Math.sin((k / seg) * Math.PI * 2) * (Rb + 4.5), Math.cos((k / seg) * Math.PI * 2) * (Rb + 4.5)] as const));
  // Basin: low marble rim (seat height), water surface, a step inside.
  const rim = lathe(new ProfileBuilder(Rb + 0.1, 0.0).to(Rb + 0.1, 0.62).to(Rb + 0.05, 0.68).to(Rb - 0.4, 0.68).to(Rb - 0.45, 0.62).to(Rb - 0.45, 0.25).build(), { segments: seg });
  b.add(rim, 'marble');
  b.add(lathe(new ProfileBuilder(Rb + 0.35, 0.0).to(Rb + 0.35, 0.16).to(Rb + 0.1, 0.16).build(), { segments: seg }), 'travertine');
  const coping = revetment(ctx, b, Rb, seg);
  const water = new THREE.CircleGeometry(Rb - 0.44, seg);
  water.rotateX(-Math.PI / 2);
  water.translate(0, 0.42, 0);
  b.add(water, 'water', undefined, { castShadow: false });
  // Drum (with niches) and cone.
  const rd = 3.2 * S; // drum radius
  const hd = 4.2 * S; // drum height
  const drum = lathe(new ProfileBuilder(rd + 0.25, 0.0).to(rd + 0.25, 0.35).to(rd, 0.45).to(rd, hd - 0.4).to(rd + 0.18, hd - 0.28).to(rd + 0.18, hd).to(0.0, hd).build(), { segments: seg });
  b.add(drum, 'marble');
  const niches = 8;
  for (let i = 0; i < niches; i++) {
    const a = ((i + 0.5) / niches) * Math.PI * 2;
    const f = d.at(Math.sin(a) * (rd + 0.01), 0, Math.cos(a) * (rd + 0.01), a + Math.PI);
    // A shallow arched niche: dark recess, marble frame, a spout and its fall into the basin.
    f.span('black', -0.32, 0.9, -0.02, 0.32, 1.85, 0.04);
    f.cyl('black', 0, 1.85, 0.01, 0.32, 0.04, 8, { rx: Math.PI / 2 });
    f.span('marble_veined', -0.4, 0.8, -0.06, 0.4, 0.9, 0.02);
    if (high) {
      // Spout: a short bronze pipe and its fall (water film material), foam where it lands.
      f.cyl('bronze', 0, 1.05, -0.08, 0.03, 0.18, 6, { rx: Math.PI / 2 });
      const fall = new THREE.CylinderGeometry(0.035, 0.06, 0.8, 6, 1, true);
      fall.rotateX(0.75);
      fall.translate(0, 0.74, -0.35);
      b.add(fall, waterSheetMaterial(), f.m, { castShadow: false });
      f.cyl('fabric_white', 0, 0.43, -0.62, 0.16, 0.02, 8);
    }
  }
  // The cone: a slightly concave turning-post profile rising to an egg-shaped finial.
  const rc = 2.95 * S;
  const coneTop = H - 1.2;
  const coneProf = new ProfileBuilder(rc, hd);
  const n = high ? 12 : 6;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const r = rc * (1 - t) ** 1.12 + 0.18 * t;
    coneProf.to(r, hd + (coneTop - hd) * t);
  }
  coneProf.to(0.0, coneTop);
  b.add(lathe(coneProf.build(), { segments: seg }), 'marble');
  // Moulded ring at the cone's foot and a bronze finial (a closed bud).
  b.add(lathe(new ProfileBuilder(rc + 0.22, hd).to(rc + 0.22, hd + 0.15).to(rc + 0.05, hd + 0.3).to(rc, hd + 0.3).build(), { segments: seg }), 'marble_veined');
  b.add(lathe(new ProfileBuilder(0.25, coneTop - 0.05).to(0.34, coneTop + 0.25).to(0.3, coneTop + 0.7).to(0.12, coneTop + 1.05).to(0.0, H).build(), { segments: high ? 16 : 8 }), 'gilded_bronze');
  // The water film: a cone a few cm proud of the marble, from the finial down over the drum.
  const film = new ProfileBuilder(rc + 0.25, hd + 0.32);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const r = rc * (1 - t) ** 1.12 + 0.18 * t + 0.035;
    film.to(r, hd + (coneTop - hd) * t);
  }
  film.to(0.0, coneTop + 0.05);
  const filmGeo = lathe(film.build(), { segments: seg });
  // Its own mesh (transparent, animated): UV v runs up the profile, so scrolling v makes it run down.
  const filmMesh = new THREE.Mesh(filmGeo, waterSheetMaterial());
  filmMesh.name = 'meta-sudans:water';
  filmMesh.renderOrder = 2;
  const sys = instanceLod(ctx.game);
  if (sys && !hooked) {
    hooked = true;
    sys.hook((dt) => animateWater(dt));
  }
  // Colliders: basin rim ring (as a cylinder ring of boxes), drum + cone.
  const ringN = 24;
  for (let i = 0; i < ringN; i++) {
    const a = (i / ringN) * Math.PI * 2;
    const c = new THREE.Vector3(Math.sin(a) * (Rb - 0.18), 0.34, Math.cos(a) * (Rb - 0.18));
    b.collider({ kind: 'box', center: c, half: new THREE.Vector3(((Rb * Math.PI * 2) / ringN) * 0.55, 0.34, 0.3), rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a) });
  }
  b.collider({ kind: 'cylinder', center: new THREE.Vector3(0, hd / 2, 0), halfHeight: hd / 2, radius: rd + 0.25 });
  b.collider({ kind: 'cylinder', center: new THREE.Vector3(0, (hd + H) / 2, 0), halfHeight: (H - hd) / 2, radius: rc * 0.6 });
  // Water inside the basin is wading depth only; block it so nobody walks on water.
  b.collider({ kind: 'cylinder', center: new THREE.Vector3(0, 0.3, 0), halfHeight: 0.3, radius: Rb - 0.5 });
  // Seats on the rim (people rest and fill jugs here), a vista and a meeting spot.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    // Where the hill stands over the rim the seat is on the wall that holds it.
    const rx = Math.sin(a) * (Rb + 0.25), rz = Math.cos(a) * (Rb + 0.25);
    spots.push({ id: `meta-sudans-rim-${i + 1}`, kind: 'sit', position: new THREE.Vector3(rx, Math.max(0.7, coping(a) || ctx.groundAt(rx, rz) + 0.02), rz), heading: a });
  }
  spots.push({ id: 'meta-sudans-fountain', kind: 'shrine', position: new THREE.Vector3(0, 0.1, -(Rb + 1.2)), heading: 0 });
  spots.push({ id: 'meta-sudans-vista', kind: 'vista', position: new THREE.Vector3(Rb + 3.5, 0.1, Rb + 3.5), heading: -Math.PI * 0.75 });
  // Water-carriers' jugs and a pair of street altars at the crossroads (regions meet here).
  if (high) {
    const rng = new Rng('meta');
    placeProp(d, 'amphora_tall', Rb + 0.9, 0.08, 0.6, 0.3, { rng });
    placeProp(d, 'amphora_tall', Rb + 1.1, 0.08, 1.2, 1.2, { rng });
    placeProp(d, 'altar', -(Rb + 2.6), 0.08, -(Rb + 0.8), Math.PI / 3, { rng });
  }
  // The public basin by the Meta (lacus metae), north of the fountain by the road to the Esquiline.
  const readables: ReadableSpec[] = [];
  const floor = (x: number, z: number) => Math.max(0, ctx.groundAt(x, z));
  {
    const dir = new THREE.Vector2(4.8, -8.4).normalize();
    const R = Rb + 4.0;
    const x = dir.x * R;
    const z = dir.y * R;
    const f = d.at(x, floor(x, z), z, Math.atan2(dir.x, dir.y));
    const stand = lacus(f, new Rng('lacus-metae'), { stone: 'travertine', length: 2.6, width: 1.5 });
    spots.push({ id: 'lacus-metae', kind: 'shrine', position: f.point(stand[0].x, 0.05, stand[0].z), heading: Math.atan2(-dir.x, -dir.y) + Math.PI });
    spots.push({ id: 'lacus-metae-2', kind: 'npc', position: f.point(stand[1].x, 0.05, stand[1].z), heading: Math.atan2(-dir.x, -dir.y) - Math.PI / 2 });
  }
  // A plastered notice wall (album) facing the fountain from the WSW, with the playbill for the
  // games of 18 May painted on it (content T7), a masonry bench below. It stands in the bend of the
  // Via Sacra: at 260 degrees and Rb + 8.2 its north end stood 0.4 m into the road's edge and walkers
  // turning the corner ran into it; here it keeps about 2.7 m clear of the road on both arms.
  {
    const br = (248 * Math.PI) / 180;
    const dir = new THREE.Vector2(Math.sin(br), -Math.cos(br));
    const R = Rb + 9.4;
    const x = dir.x * R;
    const z = dir.y * R;
    let gmin = Infinity;
    let gmax = -Infinity;
    for (const s of [-3.8, 0, 3.8]) {
      const gx = x + dir.y * s;
      const gz = z - dir.x * s;
      gmin = Math.min(gmin, ctx.groundAt(gx, gz));
      gmax = Math.max(gmax, ctx.groundAt(gx, gz));
    }
    const y = Math.max(0, gmax);
    const f = d.at(x, y, z, Math.atan2(dir.x, dir.y));
    f.span('travertine', -3.75, gmin - y - 0.4, -0.06, 3.75, 0.28, 0.51);
    f.span('plaster_cream', -3.6, 0.28, 0, 3.6, 3.0, 0.45);
    f.span('plaster_red', -3.6, 0.28, -0.012, 3.6, 1.0, 0);
    f.span('roof_tile', -3.78, 3.0, -0.14, 3.78, 3.16, 0.59);
    f.span('roof_tile', -3.78, 3.16, 0.06, 3.78, 3.3, 0.39);
    f.solid(-3.75, gmin - y - 0.4, -0.06, 3.75, 3.3, 0.51);
    if (high) {
      // On the ground in front of the wall (the wall stands on the highest point of its base).
      const rot = Math.atan2(dir.x, dir.y);
      const bx = x - Math.sin(rot) * 0.65, bz = z - Math.cos(rot) * 0.65;
      placeProp(f, 'bench_masonry', 0, ctx.groundAt(bx, bz) - y, -0.65, 0, { rng: new Rng('album') });
    }
    if (high && typeof document !== 'undefined') {
      inscriptionPanel(
        b,
        { lines: ['Ob Dedicationem Columnae', 'Imp Caesaris Nervae Traiani Aug Germ Dacici', 'Venatio Et Paria Gladiatorum', 'In Amphitheatro A D XV K Iun Et Sequentibus Diebus', 'Vela Erunt Sparsiones Erunt', 'Feliciter'], width: 3.9, height: 1.55, style: 'painted', sizes: [1.1, 0.9, 1, 0.8, 0.9, 1.15] },
        f.m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 2.05, -0.02)),
        { depth: 0.004 },
      );
      inscriptionPanel(b, { lines: ['Nereus Ret Pugnabit'], width: 1.5, height: 0.22, style: 'painted' }, f.m.clone().multiply(new THREE.Matrix4().makeTranslation(1.2, 1.12, -0.02)), { depth: 0.004 });
    }
    // The reader stands on the ground in front of the wall (which may sit higher than the plinth foot).
    const pb = f.point(0, 0.05, -1.6);
    pb.y = ctx.groundAt(pb.x, pb.z) + 0.05;
    spots.push({ id: 'meta-sudans-playbill', kind: 'inscription', position: pb, heading: Math.atan2(dir.x, dir.y) + Math.PI });
    readables.push({
      id: 'meta-sudans-playbill',
      at: f.point(0, 2.0, -0.03),
      reach: 4.5,
      title: 'Playbill for the games',
      text: 'OB · DEDICATIONEM · COLVMNAE / IMP · CAESARIS · NERVAE · TRAIANI · AVG · GERM · DACICI / VENATIO · ET · PARIA · GLADIATORVM / IN · AMPHITHEATRO · A · D · XV · K · IVN · ET · SEQVENTIBVS · DIEBVS / VELA · ERVNT · SPARSIONES · ERVNT / FELICITER\n\nAdded below in red, in a smaller hand: NEREVS · RET · PVGNABIT\n\n*"For the dedication of the Column of the Emperor Caesar Nerva Trajan Augustus, conqueror of the Germans and the Dacians: a beast hunt and pairs of gladiators in the amphitheatre, on the 15th day before the Kalends of June (18 May) and the following days. There will be awnings. There will be sprinklings of perfume. Good luck to all!"* And below: *"Nereus the retiarius will fight."*',
    });
  }
  // Where the fan parties gather (murmillo fans and thraex fans, content misc-meta-sudans-rixa),
  // and a loose paving slab with a hollow under it (a street cache) on the plaza ring.
  spots.push({ id: 'meta-sudans-stand-1', kind: 'npc', position: new THREE.Vector3(Rb + 2.2, 0.1, -1.6), heading: -Math.PI / 2 });
  spots.push({ id: 'meta-sudans-stand-2', kind: 'npc', position: new THREE.Vector3(Rb + 2.0, 0.1, 2.4), heading: -Math.PI / 2 - 0.4 });
  {
    const a = (115 * Math.PI) / 180;
    const r = Rb + 3.3;
    const x = Math.sin(a) * r;
    const z = -Math.cos(a) * r;
    d.at(x, 0, z, a + 0.08).box('paving_travertine', 0, 0.1, 0, 0.9, 0.05, 0.6, { rx: 0.035 });
    spots.push({ id: 'meta-sudans-latebra', kind: 'container', position: new THREE.Vector3(x, 0.1, z), heading: a });
  }
  const object = b.build('meta-sudans');
  object.add(filmMesh);
  addReadables(ctx.game, object, readables);
  return { object, colliders: b.colliders, spots, cullDistance: 1600 };
}

/**
 * The Via Sacra climbs past the fountain on the west, and its bank stands up to 1.3 m over the water there: road, cobbles and earth lay
 * across the rim and into the basin. Where the ground is higher than the pavement a curved wall holds it back, its coping a hand over
 * the road; the city's surfaces end at the wall (`paving` solid) and the ground behind it is not drawn inside the basin. The ground
 * itself, and where people walk, is as it was; the wall and a block behind it keep them out of the basin.
 * Returns the height of its coping at an angle (0: no wall there).
 */
function revetment(ctx: LandmarkContext, b: MeshBuilder, Rb: number, seg: number): (a: number) => number {
  const r0 = Rb + 0.12, r1 = Rb + 0.42, at = (k: number, r: number): [number, number] => [Math.sin((k / seg) * Math.PI * 2) * r, Math.cos((k / seg) * Math.PI * 2) * r];
  const ground = Array.from({ length: seg }, (_, k) => Math.max(...[r1, r1 + 0.3, r1 + 0.6].map((r) => ctx.groundAt(...at(k, r)))));
  const foot = Array.from({ length: seg }, (_, k) => Math.min(...[r1, r1 + 0.6].map((r) => ctx.groundAt(...at(k, r)))));
  if (!ground.some((g) => g > 0.3)) return () => 0;
  const top = ground.map((g, k) => Math.max(g, (ground[(k + 1) % seg] + g * 2 + ground[(k + seg - 1) % seg]) / 4) + 0.27);
  const wall: number[] = [], coping: number[] = [];
  const quad = (o: number[], p: number[], q: number[], r: number[], s: number[]) => o.push(...p, ...q, ...r, ...p, ...r, ...s);
  const held = (k: number) => ground[((k % seg) + seg) % seg] > 0.12;
  for (let k = 0; k < seg; k++) {
    const n = (k + 1) % seg;
    if (!held(k) && !held(n)) continue;
    const P = (i: number, r: number, y: number) => { const [x, z] = at(i, r); return [x, y, z]; };
    const low = Math.min(foot[k], foot[n]) - 0.4;
    for (const [o, a, c, y0, y1, ya, yc] of [[wall, r0, r1, -0.05, low, top[k] - 0.14, top[n] - 0.14], [coping, r0 - 0.05, r1 + 0.05, top[k] - 0.14, top[k] - 0.14, top[k], top[n]]] as const) {
      const cope = o === coping, bk = cope ? top[k] - 0.14 : y0, bn = cope ? top[n] - 0.14 : y0, ok = cope ? bk : y1, on = cope ? bn : y1;
      quad(o, P(n, a, bn), P(k, a, bk), P(k, a, ya), P(n, a, yc)); // toward the water
      quad(o, P(k, c, ok), P(n, c, on), P(n, c, yc), P(k, c, ya)); // toward the road
      quad(o, P(k, a, ya), P(k, c, ya), P(n, c, yc), P(n, a, yc)); // on top
      for (const [i, no] of [[k, !held(k - 1) && !held(k)], [n, !held(n) && !held(n + 1)]] as const) if (no) quad(o, P(i, a, i === k ? bk : bn), P(i, c, i === k ? bk : bn), P(i, c, top[i] - (cope ? 0 : 0.14)), P(i, a, top[i] - (cope ? 0 : 0.14)));
    }
    const mid = ((k + 0.5) / seg) * Math.PI * 2, half = (Math.PI * r1) / seg + 0.03, y = Math.max(top[k], top[n]);
    const box = (ra: number, rb: number, h: number) => b.collider({ kind: 'box', center: new THREE.Vector3((Math.sin(mid) * (ra + rb)) / 2, (h - 0.3) / 2, (Math.cos(mid) * (ra + rb)) / 2), half: new THREE.Vector3(half, (h + 0.3) / 2, (rb - ra) / 2), rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), mid) });
    box(r0, r1, y);
    box(r0 - 1, r0, y + 1.2);
  }
  for (const [o, mat] of [[wall, 'tufa'], [coping, 'travertine']] as const) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o, 3));
    g.computeVertexNormals();
    b.add(g, mat);
  }
  const rim = r0 + 0.1;
  ctx.paving?.(Array.from({ length: seg }, (_, k) => at(k, rim)), true);
  const [x, z] = toGame(ctx.lm.center[0], ctx.lm.center[1]);
  ctx.game?.terrain?.sinkBasin(x, z, rim, (ctx.game.heightmap?.heightAt(x, z) ?? 0) - 0.1);
  return (a) => { const k = ((Math.round((a / (Math.PI * 2)) * seg) % seg) + seg) % seg; return held(k) ? top[k] : 0; };
}

// ---------------------------------------------------------------- Lacus Orphei

function buildLacusOrphei(ctx: LandmarkContext): LandmarkBuild {
  const b = new MeshBuilder();
  const S = ctx.S;
  const high = ctx.detail === 'high';
  // A street fountain: a wide rectangular basin before a niche wall with Orpheus seated, his lyre,
  // and beasts around (a lion, a deer and an eagle on a rock), water from masks into the basin.
  // The front faces the street (−z). Human scale, the whole ~5 × 3.6 m on a stepped base.
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, z] of [[-3, -2], [3, -2], [3, 2], [-3, 2], [0, 0]]) {
    const g = ctx.groundAt(x, z);
    lo = Math.min(lo, g);
    hi = Math.max(hi, g);
  }
  const y0 = Math.max(0, hi) + 0.02;
  const d = new Draw(b).at(0, y0, 0);
  const w = Math.max(5, 8 * S * 1.0);
  if (lo < y0 - 0.05) d.span('travertine', -w / 2 - 0.3, lo - y0 - 0.3, -1.9, w / 2 + 0.3, 0, 2.1, { collide: true });
  // Back wall with a pedimented niche.
  d.span('travertine', -w / 2, 0, 1.2, w / 2, 3.6, 1.9, { collide: true });
  d.span('marble', -1.3, 0.9, 1.15, 1.3, 3.0, 1.22);
  d.span('black', -1.0, 1.0, 1.1, 1.0, 2.8, 1.14);
  d.span('marble', -w / 2 - 0.1, 3.6, 1.1, w / 2 + 0.1, 3.85, 2.0);
  const ped = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-1.6, 0), new THREE.Vector2(1.6, 0), new THREE.Vector2(0, 0.7)]), { depth: 0.3, bevelEnabled: false });
  d.geo(ped, 'marble', 0, 3.0, 0.9);
  // Orpheus seated with the lyre on a pedestal before the niche, beasts at his feet.
  d.span('marble', -1.1, 0, 0.55, 1.1, 1.0, 1.2, { collide: true });
  const om = d.m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.0, 0.9));
  if (high) {
    seatedDeity(b, om, { material: 'marble', scale: 0.62, detail: 'low' });
    d.box('gilded_bronze', 0.32, 1.95, 0.6, 0.3, 0.45, 0.05, { rz: 0.2 });
    d.ellipsoid('marble_veined', -0.75, 1.15, 0.75, 0.3, 0.2, 0.16);
    d.ellipsoid('marble_veined', -0.95, 1.3, 0.62, 0.12, 0.12, 0.12);
    d.ellipsoid('marble_veined', 0.82, 1.15, 0.78, 0.25, 0.16, 0.14);
    d.box('bronze', 0.85, 2.6, 1.05, 0.5, 0.08, 0.18, { rz: 0.15 });
  } else {
    d.box('marble', 0, 1.6, 0.9, 0.7, 1.2, 0.4);
  }
  // Basin with lion-head spouts.
  d.span('travertine', -w / 2 + 0.2, 0, -1.2, w / 2 - 0.2, 0.75, 0.55, { collide: true });
  d.span('water', -w / 2 + 0.4, 0.6, -1.0, w / 2 - 0.4, 0.62, 0.5);
  for (const x of [-1.6, 1.6]) {
    d.ellipsoid('bronze', x, 1.35, 1.12, 0.14, 0.16, 0.08);
    if (high) d.rod('water', { x, y: 1.3, z: 1.05 }, { x, y: 0.62, z: 0.3 }, 0.025, 5);
  }
  d.cyl('travertine', 0, 0.08, -1.6, 0.42, 0.16, 10);
  const spots: Spot[] = [
    { id: 'lacus-orphei-basin', kind: 'container', position: d.point(0, 0.05, -1.7), heading: 0 },
    { id: 'lacus-orphei-statue', kind: 'shrine', position: d.point(0.8, 0.05, -2.2), heading: 0 },
  ];
  return { object: b.build('lacus-orphei'), colliders: b.colliders, spots, cullDistance: 400 };
}

export const builders: LandmarkBuilder[] = [
  { handles: ['meta-sudans'], build: buildMetaSudans },
  { handles: ['lacus-orphei'], build: buildLacusOrphei },
];
