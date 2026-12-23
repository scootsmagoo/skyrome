/**
 * What an item's effect does, in words, for the inventory's details ("Cures bleeding"). Effects
 * name conditions and modifiers by id ('injury:cruentus', 'stamina.regen'): no id reaches the
 * player. Pure.
 */
import { CONDITIONS } from '../rpg/data/conditions';
import type { ItemDef } from '../rpg/types';

type ItemEffect = NonNullable<ItemDef['effects']>[number];

const RESOURCES: Record<string, string> = { health: 'Health', stamina: 'Stamina', pietas: 'Pietas' };
/** Conditions are named for the sufferer ("Blinded"); a cure needs the ailment. */
const AILMENTS: Record<string, string> = { cruentus: 'bleeding', caecatus: 'blindness' };
const MODIFIERS: Record<string, string> = { 'stamina.regen': 'Stamina recovery', 'health.regen': 'Health recovery', 'potion.strength': 'Strength of remedies', 'poison.resist': 'Poison resistance' };

/** 'state:caecatus' or 'satur' → the condition's name; anything else in plain words. */
function conditionName(target: string): string {
  const id = target.slice(target.indexOf(':') + 1);
  return CONDITIONS.find((c) => c.id === id)?.name ?? words(id);
}

/** 'locks-seals', 'food.strength' → 'Locks seals', 'Food strength'. */
function words(id: string): string {
  const s = id.replace(/[.:_-]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function describeEffect(ef: ItemEffect): string {
  const target = RESOURCES[ef.target] ?? MODIFIERS[ef.target] ?? words(ef.target);
  const dur = ef.duration ? ` for ${ef.duration} s` : '';
  switch (ef.kind) {
    case 'restore': return `Restores ${ef.amount} ${target}`;
    case 'regen': return `+${ef.amount} ${target} per second${dur}`;
    case 'fortify': return `Fortifies ${target} by ${ef.amount}${dur}`;
    case 'damage': return `Harms ${target} by ${ef.amount}${dur}`;
    case 'cure': {
      const id = ef.target.slice(ef.target.indexOf(':') + 1);
      // A whole kind ('poison', 'disease') or one condition ('disease:febris').
      return `Cures ${AILMENTS[id] ?? (ef.target.includes(':') ? conditionName(ef.target) : ef.target)}`;
    }
    case 'condition': return `Leaves you ${conditionName(ef.target)}`;
    case 'modifier': return `${target} ${ef.amount > 0 ? '+' : ''}${Math.round(ef.amount * 100)}%${dur}`;
    case 'flag': return ef.target === 'poison.resist' ? `Halves poison${dur}` : `${target}${dur}`;
    default: return `${target} ${ef.amount}${dur}`;
  }
}
