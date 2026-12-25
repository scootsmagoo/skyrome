/**
 * Tryphon's bookshop on the Vicus Tuscus: a real shop room of the city (NAMED_SHOPS in world/city/data.ts,
 * 'bookseller' in arch/fabric/shops.ts). This puts the board over its door, light in the lamp on the table,
 * and Gemellus on the stool behind it for as long as he hides there (mq-03, mq-07).
 *
 * Phones plan a smaller city (gfx/mobileLite `area`), and its houses are dealt out differently: where the shop should
 * be there may be somebody's yard. Then there is no board and no stool, and he sits on the pavement before it,
 * with his back to whatever stands there.
 */
import * as THREE from 'three';
import { BOOKSELLER_TABLE } from '../arch/fabric/shops';
import type { Game } from '../core/Game';
import { wrapAngle } from '../core/math';
import { NAMED_SHOPS } from '../world/city/data';
import { layoutBlock } from '../world/city/massing';
import type { CityPlan } from '../world/city/plan';
import { signedDistPoly } from '../world/city/raster';

const SHOP = NAMED_SHOPS.find((s) => s.id === 'taberna-tryphonis')!;
const WHO = 'npc-gemellus';
/** The seat is this far in from the wall's inner face; the wall is this thick. */
const WALL = 0.6;

/** A point of the shop in the world: `right` of somebody who looks out from the seat, and so far `out` from it. */
function fromSeat(right: number, up: number, out: number) {
  const { x, y, z, heading } = SHOP.sit;
  const s = Math.sin(heading);
  const c = Math.cos(heading);
  return new THREE.Vector3(x + s * out - c * right, y + up, z + c * out + s * right);
}

/** Is there a house with its front where the shop's front should be, in the city as it was planned on this device? */
export function shopStands(plan: Pick<CityPlan, 'blocks'>, H: (x: number, z: number) => number): boolean {
  const { x, z, heading } = SHOP.sit;
  const s = Math.sin(heading);
  const c = Math.cos(heading);
  return plan.blocks.some(
    (b) =>
      b.kind === 'built' &&
      b.outline.some((p) => Math.hypot(p[0] - x, p[1] - z) < 60) &&
      layoutBlock(b, H).lots.some((l) => {
        const dx = x - l.obb.c[0];
        const dz = z - l.obb.c[1];
        const in_ = l.depth / 2 - (dx * s + dz * c); // from the front wall's face to the seat
        return Math.abs(wrapAngle(l.rotationY + Math.PI - heading)) < 0.05 && Math.abs(dx * c - dz * s) < l.width / 2 && Math.abs(in_ - WALL - BOOKSELLER_TABLE.seat) < 0.5;
      }),
  );
}

/** Out from where the seat would be to the first ground a step clear of every house and yard. */
export function pavementBefore(plan: Pick<CityPlan, 'blocks'>): { x: number; z: number; heading: number } {
  const { x, z, heading } = SHOP.sit;
  const near = plan.blocks.filter((b) => (b.kind === 'built' || b.walled) && b.outline.some((p) => Math.hypot(p[0] - x, p[1] - z) < 60));
  for (let out = 1; out < 12; out += 0.25) {
    const px = x + Math.sin(heading) * out;
    const pz = z + Math.cos(heading) * out;
    if (near.every((b) => signedDistPoly(px, pz, b.outline) > 0.7)) return { x: px, z: pz, heading };
  }
  return { x: SHOP.x, z: SHOP.z, heading };
}

const known = new WeakMap<object, boolean>();
function stands(game: Game): boolean {
  const plan = game.city?.plan;
  if (!plan || !game.heightmap) return true;
  let yes = known.get(plan);
  if (yes === undefined) known.set(plan, (yes = shopStands(plan, (x, z) => game.heightmap!.heightAt(x, z))));
  return yes;
}

function board(): THREE.Object3D | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 96;
  const x = cv.getContext('2d');
  if (!x) return null;
  x.fillStyle = '#e6dcc4';
  x.fillRect(0, 0, 512, 96);
  x.strokeStyle = '#7d1f1a';
  x.lineWidth = 5;
  x.strokeRect(6, 6, 500, 84);
  x.fillStyle = '#7d1f1a';
  x.font = '700 44px "Times New Roman", Georgia, serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('TRYPHO · LIBRARIVS', 256, 51, 470);
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  const wood = new THREE.MeshStandardMaterial({ color: '#4a3520', roughness: 0.95 });
  const front = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.36, 0.05), [wood, wood, wood, wood, front, wood]);
  m.name = 'tryphon-board';
  m.castShadow = m.receiveShadow = true;
  return m;
}

export function installTryphon(game: Game): () => void {
  if (!stands(game)) return () => {};
  const sign = typeof game.scene?.add === 'function' ? board() : null;
  if (sign) {
    sign.position.copy(fromSeat(0, 2.95, BOOKSELLER_TABLE.seat + WALL + 0.05));
    sign.rotation.y = SHOP.sit.heading;
    game.scene.add(sign);
  }
  const lamp = game.lights?.request?.({
    position: fromSeat(BOOKSELLER_TABLE.x + 0.44, BOOKSELLER_TABLE.top + 0.11, BOOKSELLER_TABLE.seat - BOOKSELLER_TABLE.z),
    color: 0xffb060, intensity: 3.2, distance: 5.5, flicker: 0.12, night: true, glow: 0.12, priority: 2,
  });
  return () => {
    sign?.removeFromParent();
    lamp?.remove();
  };
}

interface Stager {
  stage?(id: string, x: number, z: number, heading: number, loop: string, y?: number): boolean;
  unstage?(id: string): void;
}
const seated = new WeakSet<Game>();

/** On his stool while he hides there. Only what was done here is undone: his brother's funeral stages him as well. */
export function seatGemellus(game: Game, hiding: boolean) {
  const pop = (game as unknown as { population?: Stager }).population;
  if (!pop?.stage) return;
  const { x, y, z, heading } = SHOP.sit;
  if (hiding) {
    // Kept, and tried again by the population when he cannot be put there yet; said again after a load.
    if (stands(game)) pop.stage(WHO, x, z, heading, 'sit', y);
    else {
      const p = pavementBefore(game.city!.plan);
      pop.stage(WHO, p.x, p.z, p.heading, 'sitGround');
    }
    seated.add(game);
  } else if (seated.has(game)) {
    pop.unstage?.(WHO);
    seated.delete(game);
  }
}
