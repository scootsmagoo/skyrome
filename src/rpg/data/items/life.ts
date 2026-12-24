/**
 * Items phase 2 adds for the life of the city (docs/design/world-life.md §5.1, the CITY VOICE crew):
 * calda, linteum, oleum, amphora-olei, clavis-pergulae and the bread-round basket. lucerna and
 * tabula-cerata already sit in misc.ts, and epistula-signata in the loot tables, so they are not
 * repeated here. Quest items that belong to one quest are exported by that quest module instead.
 */
import type { ItemDef } from '../../types';
import { AS, misc } from './build';

export const LIFE_ITEMS: ItemDef[] = [
  misc('calda', 'Flask of Hot Water', 'calda', 0.6, AS, 'A bronze flask of hot water, from the baths. It’ll be cold in a quarter of an hour.', { icon: '🫗', tags: ['bath'] }),
  misc('linteum', 'Linen Cloth', 'linteum', 0.15, 2 * AS, 'A square of linen, for drying, wiping, or tying things up.', { tags: ['cloth'] }),
  misc('oleum', 'Flask of Oil', 'oleum', 0.5, 3 * AS, 'A small glass flask of olive oil. It’s for the lamp, or your skin, or the pan.', { icon: '🫙', tags: ['oil', 'ingredient'] }),
  misc('amphora-olei', 'Amphora of Oil', 'amphora olei', 22, 6, 'A big jar of Spanish oil, for the storehouse. It’s heavy, and it moves about.', { questItem: true, icon: '🏺', stackable: false, tags: ['job'] }),
  misc('clavis-pergulae', 'Shutter Key', 'clavis pergulae', 0.1, 2 * AS, 'The key to somebody’s shutters. It opens the strongbox as well.', { questItem: true, icon: '🗝', tags: ['key', 'job'] }),
  misc('corbis-panis', 'Bread Basket', 'corbis panis', 1.2, 0, 'A basket of bread, with a cloth over it. It’s to be there before the third hour. You’re not to eat any.', { questItem: true, stackable: false, icon: '🧺', tags: ['job'] }),
];
