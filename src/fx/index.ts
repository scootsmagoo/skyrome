/** Dust, splashes, sparks and the traces of blades (docs/modules/fx.md). */
import type { CombatCore } from '../combat/CombatCore';
import type { Game } from '../core/Game';
import { ActionFx } from './ActionFx';

/** Install once per game, before whoever asks for `game.fx` (the gore module does). Needs a page to draw on. */
export function installFx(game: Game, core: () => CombatCore | null): ActionFx | undefined {
  if (typeof document === 'undefined') return undefined;
  return (game.fx ??= game.addSystem(new ActionFx(game, core)));
}

export { ActionFx, type PuffOptions } from './ActionFx';
