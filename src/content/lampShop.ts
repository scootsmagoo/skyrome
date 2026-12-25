/**
 * What is played indoors at the lamp shop (world/interiors/named/lucernaria.ts): the landlord's count (mq-06),
 * Mardonius's supper, the sixth lamp and the supper he doesn't come to (mq-07). The quest says which scene is
 * waiting; near the shop somebody calls the player in, and once they are through the door the conversation opens by
 * itself. Leaving before it has begun puts it off to the next time.
 *
 * Helpis and Fuscus are in the room whenever the player is (interiors/named/cast.ts); a scene brings one guest.
 */
import type { IdleLoop } from '../actors/Actor';
import type { GarmentKind } from '../actors/appearance';
import type { Game } from '../core/Game';
import type { QuestContext } from '../quests/types';
import { LAMP_SHOP, LAMP_SHOP_SPOT } from '../world/interiors/named/lucernaria';
import { say, stage, unstage } from './director';
import { Sequence } from './sequence';

/** The marker for an objective played in there: the door from outside, the table inside. */
export const LAMP_SHOP_TARGET = { kind: 'location', id: `interior:${LAMP_SHOP}:helpis` } as const;

export interface ShopScene {
  /** Kept in `q.vars.homeScene` while it is open. */
  key: string;
  dialogueId: string;
  /** Whose conversation it is. */
  npc: string;
  /** Somebody who is not of the house, the place of the cell they have, and what they have hung up (`off`). */
  guest?: { npc: string; place: string; loop: IdleLoop; off?: GarmentKind };
  /** Said in the street, once a visit, to somebody who has only come near. */
  call: [speaker: string, line: string];
}

const NEAR = 14;
/** The scenes called out for on this visit to the street. */
const called = new WeakMap<Game, Set<string>>();

const inside = (g: Game) => g.interiors?.current?.() === LAMP_SHOP;

/** Put a guest away again, if the shop is where they still are. */
function sendHome(g: Game, npc: string) {
  unstage(g, npc);
  const n = g.population?.get?.(npc);
  if (n && g.interiors?.cellAt?.(n.position) === LAMP_SHOP) g.population?.despawn?.(n);
}

/** `spawn` somebody without one of their garments. Only this body: the next one is made as they were written. */
function without<T>(g: Game, npc: string, kind: GarmentKind | undefined, spawn: () => T): T {
  const def = kind && g.npcs?.get(npc);
  if (!def) return spawn();
  const own = def.appearance;
  def.appearance = { ...own, garments: own.garments?.filter((x) => x.kind !== kind) };
  try {
    return spawn();
  } finally {
    def.appearance = own;
  }
}

/** Is the player in the street before the shop? */
export function nearLampShop(g: Game): boolean {
  const shop = g.locations?.get(LAMP_SHOP_SPOT)?.position;
  const p = g.player?.position;
  return !!shop && !!p && !g.interiors?.current?.() && Math.hypot(p.x - shop.x, p.z - shop.z) < NEAR;
}

/** Polled by the quest with the scene that is waiting (or null): calls the player in, or begins it. */
export function lampShop(q: QuestContext, scene: ShopScene | null) {
  const g = q.game;
  if (!inside(g)) {
    if (q.vars.shopGuest) sceneOver(q, true);
    const near = nearLampShop(g);
    if (!near && !g.interiors?.current?.()) called.delete(g);
    if (near && scene && !g.dialogue?.active && !called.get(g)?.has(scene.key)) {
      called.set(g, (called.get(g) ?? new Set()).add(scene.key));
      say(g, scene.call[0], scene.call[1], 5);
    }
    return;
  }
  if (!scene || q.vars.homeScene) return;
  q.vars.homeScene = scene.key;
  const spot = scene.guest && g.interiors?.spot(LAMP_SHOP, scene.guest.place);
  if (scene.guest && spot && without(g, scene.guest.npc, scene.guest.off, () => stage(g, scene.guest!.npc, spot.position, spot.heading, scene.guest!.loop))) q.vars.shopGuest = scene.guest.npc;
  const open = () => {
    if (q.vars.homeScene !== scene.key) return;
    if (!inside(g)) return sceneOver(q, true);
    if (g.dialogue?.active || g.paused) return wait(1);
    if (!g.dialogue?.start(scene.npc, { dialogueId: scene.dialogueId })) sceneOver(q, true);
  };
  const wait = (s: number) => new Sequence(g).at(s, () => q.running && open()).start();
  // Long enough to have come in and seen who is there.
  wait(2);
}

/** The scene has been played, or walked out of. The guest goes now, or (`goes` false) stays till the player leaves. */
export function sceneOver(q: QuestContext, goes: boolean) {
  q.vars.homeScene = '';
  const guest = q.vars.shopGuest;
  if (!goes || typeof guest !== 'string' || !guest) return;
  q.vars.shopGuest = '';
  sendHome(q.game, guest);
}
