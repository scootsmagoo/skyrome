/**
 * `taberna-mariorum`: the lamp shop of the Marii, behind Fuscus's bench in the street (docs/STORY.md, "The lamp
 * shop"). One room where they make the lamps, sell them, and eat: the kiln in the back corner with a stool by it,
 * the shelves of lamps down the left wall and the ones Fuscus isn't happy with on the floor, two tall lampstands,
 * the table, a potter's bench under the pegs, the household's chest and shrine, and the foot of the stairs. Of the
 * three pegs by the door one has nothing on it.
 *
 * Suppers, the landlord's count and what comes after them (mq-06, mq-07: content/lampShop.ts) are played here.
 * Helpis and Fuscus come in with the player (cast.ts).
 *
 * Local frame: the door's threshold at the origin, the room runs +z, floor y = 0, world axes.
 */
import { Draw } from '../../../arch/fabric/draw';
import { placeProp } from '../../../arch/props';
import type { Game } from '../../../core/Game';
import type { MeshBuilder } from '../../../gfx/MeshBuilder';
import type { KitBuilt, KitLamp } from '../generic';
import { room, wallRun } from '../kits/parts';
import type { Vec3 } from '../types';
import { drawChests, locationOf, placeSpots, type NamedCell } from './common';
import { streetExit, type FrontSpec } from './front';

export const LAMP_SHOP = 'taberna-mariorum';
export const LAMP_SHOP_SPOT = 'insula-mariorum';
export const LAMP_SHOP_FRONT = 'front:taberna-mariorum';

export const HX = 3.0; // half width
export const D = 7.2; // depth
export const H = 2.9;

const ENTRY: Vec3 = { x: 0, y: 0.05, z: 1.2 };

/** The kiln's middle, and the table's. */
export const KILN = { x: 1.95, z: 6.15, r: 0.85 };
export const TABLE = { x: 0.15, z: 4.1 };

const toward = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

/** The cell's named places (local). */
export const PLACES: NonNullable<NamedCell['places']> = {
  entry: { position: { x: 0, y: 0, z: 1.2 }, heading: 0 },
  // Helpis behind the table, where the pan is; Fuscus at the end of it, by his shelves.
  helpis: { position: { x: 0.1, y: 0, z: 5.05 }, heading: Math.PI },
  fuscus: { position: { x: -1.25, y: 0, z: 4.0 }, heading: toward(-1.25, 4.0, 0, 2.4) },
  // The stool by the kiln, far enough out that whoever talks to him over the table is not filmed from behind.
  kiln: { position: { x: 1.5, y: 0, z: 4.15 }, heading: toward(1.5, 4.15, 0.2, 2.6) },
  // Before the shelves, with a sheet to fill in.
  count: { position: { x: -1.3, y: 0, z: 2.45 }, heading: toward(-1.3, 2.45, 0.1, 1.7) },
};

function build(ctx: { game: Game; builder(): MeshBuilder }): KitBuilt {
  const b = ctx.builder();
  const d = new Draw(b);
  const lamps: KitLamp[] = [];
  const wall = 'plaster_cream' as const;
  const dado = 'plaster_red' as const;

  // ---- the room, the door's gap in the front wall, the foot of the stairs in the back left corner
  room(d, -HX, HX, 0, D, 0, H, wall, dado, 'concrete');
  wallRun(d, -HX, 0, HX, 0, 0, H, wall, dado, [-0.65, 0.65], 2.2);
  wallRun(d, -HX, 0, -HX, D, 0, H, wall, dado);
  wallRun(d, HX, 0, HX, D, 0, H, wall, dado);
  wallRun(d, -HX, D, HX, D, 0, H, wall, dado);
  d.span('wood_dark', -0.65, 0, -0.05, 0.65, 2.2, 0.05);
  d.solid(-0.7, 0, -0.3, 0.7, 2.3, 0.06);
  // Five steps up to the left, and then it is dark. The second one is wet.
  const sx = -HX + 0.1;
  for (let i = 0; i < 5; i++) {
    const x = sx + 1.55 - i * 0.29;
    d.span('wood', sx, i * 0.19, D - 1.0, x, (i + 1) * 0.19, D - 0.1);
    d.solid(sx, i * 0.19, D - 1.0, x, (i + 1) * 0.19, D - 0.1);
  }
  d.span('black', sx, 0.95, D - 1.0, sx + 0.06, H, D - 0.1, { shadow: false });
  d.span(wall, sx, 0.95, D - 1.08, sx + 0.42, H, D - 1.0);
  d.solid(sx, 0.95, D - 1.08, sx + 0.42, H, D - 0.1);
  d.ellipsoid('water', sx + 1.12, 0.385, D - 0.55, 0.12, 0.008, 0.2, { seg: [10, 3], shadow: false });

  // ---- the kiln: a brick drum with a dome, the mouth toward the table, a flue into the ceiling
  const K = KILN;
  d.cyl('brick', K.x, 0.5, K.z, K.r, 1.0, 18);
  d.ellipsoid('brick', K.x, 1.0, K.z, K.r, 0.62, K.r, { seg: [18, 8] });
  d.cyl('brick', K.x, 2.2, K.z + 0.15, 0.17, 1.5, 10);
  d.solidCyl(K.x, 0.75, K.z, K.r, 1.5);
  const mouth = d.at(K.x, 0, K.z, Math.atan2(K.x - TABLE.x, K.z - TABLE.z));
  mouth.box('black', 0, 0.42, -K.r + 0.05, 0.46, 0.42, 0.16, { shadow: false });
  mouth.box('travertine', 0, 0.68, -K.r + 0.02, 0.66, 0.1, 0.2);
  mouth.box('glow_fire', 0, 0.26, -K.r - 0.032, 0.3, 0.05, 0.01, { shadow: false });
  placeProp(d, 'stool', PLACES.kiln.position.x, 0, PLACES.kiln.position.z, 0.3, { collide: false });
  // Wood for it.
  for (let i = 0; i < 7; i++) d.rod('wood', { x: 2.35, y: 0.07 + 0.12 * Math.floor(i / 3), z: 4.75 + 0.13 * (i % 3) }, { x: 2.92, y: 0.07 + 0.12 * Math.floor(i / 3), z: 4.8 + 0.13 * (i % 3) }, 0.055, 6);

  // ---- the shelves of lamps down the left wall, and forty he isn't happy with
  const lamp = (x: number, y: number, z: number, rot: number) => placeProp(d, 'oil_lamp', x, y, z, rot, { collide: false });
  for (const z of [0.7, 2.5, 4.3, 5.6]) d.span('wood_dark', -HX + 0.1, 0, z - 0.03, -HX + 0.46, 2.0, z + 0.03);
  for (const y of [0.55, 1.05, 1.55, 1.98]) {
    d.span('wood', -HX + 0.1, y, 0.67, -HX + 0.46, y + 0.035, 5.63);
    for (let i = 0; i < 15; i++) if ((i * 7 + Math.round(y * 10)) % 9) lamp(-HX + 0.29, y + 0.035, 0.9 + i * 0.32, Math.PI / 2 + ((i * 5) % 7) * 0.09);
  }
  d.solid(-HX, 0, 0.65, -HX + 0.48, 2.02, 5.65);
  for (let i = 0; i < 40; i++) lamp(0.75 + (i % 8) * 0.17, 0.0, 6.55 + Math.floor(i / 8) * 0.11 - 0.05 * (i % 2), (i * 1.7) % 6.28);
  // The two tall ones (a man could stand between them, if he kept still).
  placeProp(d, 'lampstand', -2.05, 0, 0.62, 0);
  placeProp(d, 'lampstand', -1.15, 0, 0.62, 0);

  // ---- the table: a pan of beans, the bowls, a loaf, a jug; stools round it
  placeProp(d, 'table', TABLE.x, 0, TABLE.z, 0, { variant: 0 });
  const ty = 0.76;
  d.cyl('bronze', TABLE.x + 0.05, ty + 0.05, TABLE.z + 0.08, 0.17, 0.1, 16, { rTop: 0.19 });
  d.cyl('wood_dark', TABLE.x + 0.05, ty + 0.085, TABLE.z + 0.08, 0.165, 0.02, 14, { shadow: false });
  d.rod('bronze', { x: TABLE.x + 0.22, y: ty + 0.09, z: TABLE.z + 0.08 }, { x: TABLE.x + 0.5, y: ty + 0.11, z: TABLE.z + 0.16 }, 0.012, 5);
  for (const [x, z] of [[-0.42, -0.12], [-0.28, 0.2], [0.36, -0.18]]) d.cyl('terracotta', TABLE.x + x, ty + 0.035, TABLE.z + z, 0.045, 0.07, 12, { rTop: 0.085 });
  d.ellipsoid('fabric_ochre', TABLE.x - 0.05, ty + 0.05, TABLE.z - 0.2, 0.12, 0.06, 0.12, { seg: [10, 6] });
  placeProp(d, 'stool', -0.45, 0, 3.35, 0.4, { collide: false });
  placeProp(d, 'stool', 0.75, 0, 3.4, 1.1, { collide: false });

  // ---- the potter's bench on the right: clay under a cloth, the moulds, a row drying; the pegs over it
  placeProp(d, 'table', HX - 0.55, 0, 2.5, Math.PI / 2, { variant: 2 });
  d.ellipsoid('terracotta', HX - 0.5, ty + 0.1, 2.15, 0.2, 0.14, 0.17, { seg: [12, 7] });
  for (let i = 0; i < 3; i++) d.box('plaster_white', HX - 0.62, ty + 0.03, 2.5 + i * 0.17, 0.2, 0.06, 0.13);
  for (let i = 0; i < 4; i++) lamp(HX - 0.35, ty, 2.5 + i * 0.13, -Math.PI / 2);
  placeProp(d, 'basket', HX - 0.5, 0, 3.6, 0, { variant: 1 });
  placeProp(d, 'amphora_tall', HX - 0.4, 0, 0.7, 0.4);
  for (let i = 0; i < 3; i++) {
    const z = 1.15 + i * 0.36;
    d.rod('wood_dark', { x: HX - 0.1, y: 1.75, z }, { x: HX - 0.24, y: 1.79, z }, 0.016, 5);
    // His, and hers. The middle one is Festus's.
    if (i !== 1) d.box(i ? 'fabric_ochre' : 'wood_dark', HX - 0.17, 1.3, z, 0.09, 0.9, 0.26, { shadow: false });
  }
  // A broom.
  d.rod('wood', { x: 1.15, y: 0.25, z: 0.2 }, { x: 1.0, y: 1.5, z: 0.12 }, 0.014, 5);
  d.cyl('fabric_ochre', 1.17, 0.14, 0.22, 0.1, 0.28, 8, { rTop: 0.03 });

  // ---- the shrine on the back wall: a red niche with a gable, a lamp in it
  const nx = -0.55, ny = 1.35, nz = D - 0.1;
  d.span('plaster_white', nx - 0.36, ny - 0.06, nz - 0.16, nx + 0.36, ny, nz);
  d.span('plaster_red', nx - 0.28, ny, nz - 0.03, nx + 0.28, ny + 0.55, nz, { shadow: false });
  for (const s of [-1, 1]) d.span('plaster_white', nx + s * 0.28, ny, nz - 0.12, nx + s * 0.35, ny + 0.55, nz);
  d.poly('plaster_white', [{ x: nx - 0.42, y: ny + 0.55, z: nz - 0.12 }, { x: nx + 0.42, y: ny + 0.55, z: nz - 0.12 }, { x: nx, y: ny + 0.8, z: nz - 0.12 }], { doubleSided: true });
  for (const x of [-0.13, 0.13]) d.cyl('bronze', nx + x, ny + 0.12, nz - 0.07, 0.035, 0.22, 8, { rTop: 0.02 });
  lamp(nx, ny, nz - 0.1, 0);

  lamps.push({ position: { x: nx, y: ny + 0.25, z: nz - 0.35 }, intensity: 2.5, distance: 4.5, flicker: 0.2 });
  lamps.push({ position: { x: TABLE.x - 0.3, y: 1.5, z: TABLE.z - 0.3 }, intensity: 6, distance: 8, flicker: 0.12 });
  lamps.push({ position: { x: -1.6, y: 1.75, z: 0.9 }, intensity: 4.5, distance: 7, flicker: 0.15 });
  lamps.push({ position: { x: K.x - 0.95, y: 0.6, z: K.z - 1.05 }, color: 0xff8a3c, intensity: 3.5, distance: 5, flicker: 0.3 });
  placeProp(d, 'oil_lamp', TABLE.x - 0.3, ty, TABLE.z - 0.28, 0.5, { collide: false });

  drawChests(d, LAMP_SHOP_SPOT, { 'ctn-cista-mariorum': Math.PI / 2 });

  const object = b.build(`interior:${LAMP_SHOP}`);
  return { object, colliders: [...b.colliders], spots: placeSpots({ places: PLACES }), lamps };
}

export const lampShopCell: NamedCell = {
  id: LAMP_SHOP,
  name: 'The lamp shop',
  latin: 'Taberna Mariorum',
  at: LAMP_SHOP_SPOT,
  slot: 9,
  anchor: (game) => locationOf(game, LAMP_SHOP_SPOT) ?? null,
  bounds: { min: { x: -HX - 0.4, y: -0.7, z: -0.3 }, max: { x: HX + 0.4, y: H + 0.8, z: D + 0.4 } },
  entry: { position: ENTRY, heading: 0 },
  route: [ENTRY, { x: 0.1, y: 0, z: 2.6 }, { x: 1.75, y: 0, z: 3.0 }, { x: 1.75, y: 0, z: 4.0 }],
  places: PLACES,
  build,
  exit: {
    at: { x: 0, y: 1.2, z: 0.6 },
    label: 'The street door',
    verb: 'Go out',
    to: (game) => streetExit(game, LAMP_SHOP_FRONT, LAMP_SHOP_SPOT),
  },
};

export const lampShopFront: FrontSpec = {
  id: LAMP_SHOP_FRONT,
  spot: LAMP_SHOP_SPOT,
  label: 'The lamp shop',
  width: 1.3,
  height: 2.2,
  style: 'plank',
  // No lock: there is always somebody in, and Festus said there was room.
  owner: { id: 'npc-marius-fuscus', name: 'Marius Fuscus' },
  cell: LAMP_SHOP,
  entry: { position: ENTRY, heading: 0 },
  sign: 1,
  // Between the street shrine and the shutters.
  shift: 0.85,
};
