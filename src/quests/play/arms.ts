/**
 * Hands on something heavy: a person's fists are held at points in their own space (metres from
 * between their feet; x to their left, y up, z ahead) while the legs do what they like. A beam on a shoulder,
 * the pole of a bier. Uses the pose hook of the animation controller; nothing happens on a body without one.
 */
import type { HumanoidAvatar } from '../../actors/avatar/HumanoidAvatar';
import { ARM_LEFT, ARM_RIGHT, fistTo } from '../../actors/avatar/anim/armIK';
import { stageTicker } from '../../content/sequence';
import type { Game } from '../../core/Game';

type V3 = readonly [number, number, number];

export interface FistSpec {
  at: V3;
  /** The way the thing in the fist runs. */
  along: V3;
}

export interface ArmsSpec {
  L?: FistSpec;
  R?: FistSpec;
}

const POLE_L: V3 = [0.6, -1, 0.1];
const POLE_R: V3 = [-0.6, -1, 0.1];
type Anim = HumanoidAvatar['anim'];

/** Hold it as `spec` says (asked every frame; null: arms down again) until the returned undo is called. */
export function holdUp(game: Game, avatar: () => unknown, spec: () => ArmsSpec | null): () => void {
  let on: Anim | null = null;
  let hook: Anim['poseHook'] = null;
  let w = 0;
  let last: ArmsSpec | null = null;
  const off = () => {
    if (on && on.poseHook === hook) on.poseHook = null;
    on = null;
  };
  const undo = stageTicker(game).add({
    update() {
      const a = avatar() as HumanoidAvatar | null | undefined;
      const anim = a?.anim ?? null;
      if (on && on !== anim) off();
      // (somebody else's hook stays: a gun in the hands)
      if (on || !anim || !a?.rig || anim.poseHook) return;
      const rig = a.rig;
      hook = (p, dt, legs) => {
        const want = spec();
        if (want) last = want;
        w += ((want ? 1 : 0) - w) * (1 - Math.exp(-9 * dt));
        if (!last || w < 0.01) return;
        const { L, R } = last;
        if (L) fistTo(p, rig, legs, ARM_LEFT, ...L.at, ...L.along, POLE_L, w, 70);
        if (R) fistTo(p, rig, legs, ARM_RIGHT, ...R.at, ...R.along, POLE_R, w, 70);
      };
      anim.poseHook = hook;
      on = anim;
    },
  });
  return () => {
    undo();
    off();
  };
}

/** Empty hands for a job that needs both of them: a drawn weapon is put away. */
export function handsFree(game: Game) {
  const c = (game as unknown as { combat?: { playerC?: { drawn?: boolean }; core?: { setDrawn?(c: unknown, on: boolean): void } } }).combat;
  if (c?.playerC?.drawn) c.core?.setDrawn?.(c.playerC, false);
}
