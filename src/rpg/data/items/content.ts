/**
 * Items added by the content bible (docs/CONTENT.md §4, the 18 marked NEW) and the Ludus' lent
 * practice shields. Values in denarii (1 as = 1/16). The v0.1 needs: sica-lusoria, sica-muris,
 * lupini, cicer (Chreste), fabae (the Lemuria), the two keys; the rest are v0.2 or later and exist
 * so data resolves.
 */
import { DEFIXIO_TIBERINA, T6_DEFIXIO_VENETA } from '../../../content/texts';
import type { ItemDef } from '../../types';
import { armor, AS, cloth, food, hot, misc, weapon, ws } from './build';
import { SHIELDS } from './armor';
import { BASE_WEAPONS } from './weapons';

const base = (list: ItemDef[], id: string) => list.find((d) => d.id === id)!;

/** The Ludus' practice shields, tagged 'ludus-issued': stored by the armory whenever the player leaves the school. */
function lent(id: string, of: string, name: string, description: string): ItemDef {
  const b = base(SHIELDS, of);
  return { ...b, id, name, value: 0, description, tags: [...(b.tags ?? []), 'ludus-issued'] };
}

export const CONTENT_ITEMS: ItemDef[] = [
  // §4.1 — a practice sica for thraeces in lusiones (Auctus): never kills; hooks round shields.
  weapon('sica-lusoria', 'Practice Sica', 'sica lusoria', ws('blade', 'blades', 9, 'blunt', 1.15, 0.7, 10, { practice: true }), 0.5, 1, 'sica', 'A curved wooden sword, for practice. Nobody dies of it. It hooks round a shield like a real one, and ignores a quarter of the block. Not sold.', { tags: ['lusoria', 'training', 'hook'] }),
  // §4.3 uniques
  { ...base(BASE_WEAPONS, 'sica'), id: 'sica-muris', name: 'The Mouse’s Sica', latin: 'sica Muris', value: 25, description: 'The Mouse’s own sword. It’s notched, and it’s been oiled a lot. +5% bleed chance.', tags: ['dagger', 'hook', 'unique', 'bleed+5'] },
  { id: 'anulus-festi', name: 'Festus’s Signet', latin: 'anulus Festi', type: 'misc', slot: 'finger', weight: 0.01, value: 5, icon: '○', tags: ['unique', 'signet'], description: 'An iron ring, with a horseman on it, holding up a spear. It’s Festus’s seal. They’d know it at the Castra Peregrina.' },
  // §4.8 food
  food('fabae', 'Black Beans', 'fabae nigrae', 0.2, AS, [hot(3, 6)], 'Black beans, for the Lemuria. You throw them behind you for the dead, and don’t look round. You can eat them.', ['food', 'offering', 'lemuria']),
  food('lupini', 'Lupins', 'lupini', 0.2, AS, [hot(4, 6)], 'Hot salted lupin beans.'),
  food('cicer', 'Hot Chickpeas', 'cicer frictum', 0.3, AS, [hot(6, 8)], 'Roasted chickpeas. They’re too hot to hold, and you hold them.'),
  // §4.9 ingredient
  { id: 'nardus', name: 'Indian Nard', latin: 'nardus', type: 'ingredient', weight: 0.1, value: 12, stackable: true, icon: '✿', tags: ['ingredient', 'perfume', 'valuable'], description: 'Perfume from India, in a very small flask. It’s often grass.' },
  // §4.10 tools (vig-01)
  { id: 'hama', name: 'Fire Bucket', latin: 'hama', type: 'tool', weight: 1.5, value: 1, stackable: true, icon: '◒', tags: ['vigiles', 'water'], description: 'A bucket made of rope and pitch. Full, it puts out one small fire.' },
  armor('cento', 'Wet Rag Blanket', 'cento', 'cloak', cloth(), 2, 1, {}, 'A blanket made of rags, soaked. Put it over your head, and for 30 s you can walk through one fire.', { tags: ['vigiles', 'fire-blanket'], equipModifiers: { 'fire.resist': 0.5 } }),
  // §4.11 documents, tokens and keepsakes
  { id: 'defixio-veneta', name: 'Curse Tablet against the Blues', latin: 'defixio', type: 'book', weight: 0.2, value: 2 * AS, icon: '✠', tags: ['curse', 'tablet'], description: 'A sheet of lead, rolled up, with a nail through it. It’s a curse on the Blues’ horses. It only works if they find out.', text: T6_DEFIXIO_VENETA },
  { id: 'defixio-tiberina', name: 'Curse Strip from the Bridge', latin: 'defixio', type: 'book', weight: 0.05, value: 0, icon: '✠', tags: ['curse', 'note'], description: 'A very small roll of lead. It was nailed up under the Pons Sublicius.', text: DEFIXIO_TIBERINA },
  misc('tessera-lavernae', 'Token of Laverna', 'tessera Lavernae', 0.02, 0, 'A bronze token, with a woman in a hood on it, and a lamp. It gets you into the Society of Laverna.', { tags: ['token'], stackable: false }),
  // mq-04 reward from Pudens (docs/design/mq-04-columna.md §2.1): the couriers' mark.
  misc('anulus-peregrinorum', 'Courier’s Ring', 'anulus', 0, 0, 'A plain iron ring, with a horseman and a spear. All the couriers have one. Pudens gave it to me.', { tags: ['token'], stackable: false }),
  misc('margarita', 'Small Pearl', 'margarita', 0.01, 15, 'A small pink pearl. It’s nearly round.', { tags: ['valuable'] }),
  misc('armilla-dacica', 'Dacian Silver Bracelet', 'armilla Dacica', 0.1, 20, 'A silver bracelet, in a spiral, with a snake’s head at each end. It’s Dacian work.', { tags: ['valuable', 'keepsake', 'dacian'], stackable: false }),
  misc('penna-corvi', 'Raven Feather', 'penna corvi', 0.01, 0, 'A black feather. You get one when you join Mithras, at the bottom.', { tags: ['keepsake', 'mithraic'], stackable: false }),
  // §4.13 keys
  { id: 'clavis-cellae-muris', name: 'Key to the Mouse’s Strongbox', latin: 'clavis', type: 'key', weight: 0.05, value: 0, icon: '⚿', tags: ['key'], description: 'A small iron key on a greasy string. It opens the strongbox in the burned shop.' },
  { id: 'clavis-cloacae', name: 'Ianuarius’s Grate Key', latin: 'clavis cloacae', type: 'key', weight: 0.1, value: 0, icon: '⚿', tags: ['key'], description: 'A heavy bronze key. It opens the grate under Venus Cloacina, and the gate below it.' },
  { id: 'clavis-arcae-euhodi', name: 'Euhodus’s Strongbox Key', latin: 'clavis arcae', type: 'key', weight: 0.05, value: 0, icon: '⚿', tags: ['key'], description: 'The key to Euhodus’s strongbox. He wears it round his neck, and he sleeps in it.' },
  { id: 'clavis-loculi', name: 'Strongroom Key', latin: 'clavis loculi', type: 'key', weight: 0.05, value: 0, icon: '⚿', tags: ['key'], description: 'A key to the deposit boxes at Castor. Chrysippus never lets it out of his sight.' },
  // The Ludus' practice shields (lud-01; GDD §9.2: returned when you leave the Ludus)
  lent('scutum-ludi', 'scutum', 'Ludus Scutum', 'A curved shield, with LVD·MAG on the rim. It belongs to the Ludus. Successus wants it back.'),
  lent('parmula-ludi', 'parmula', 'Ludus Parmula', 'A small square shield, from the Ludus. Most of the paint’s come off. Successus wants it back.'),
];
