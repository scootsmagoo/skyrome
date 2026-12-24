/** Tools, trade goods, documents and coins — docs/GDD.md §8.5–8.6. Coins become denarii when picked up (§7.1). */
import type { ItemDef } from '../../types';
import { AS, misc } from './build';

export const TOOLS: ItemDef[] = [
  { id: 'hamulus', name: 'Lockpick', latin: 'hamulus', type: 'tool', weight: 0.02, value: 1, stackable: true, icon: '⌐', tags: ['lockpick'], description: 'A bent piece of bronze. It isn’t a crime to have one. It’s only hard to explain at night.' },
  { id: 'instrumentum-fabri', name: 'Repair Kit', latin: 'instrumentum fabri', type: 'tool', weight: 1.5, value: 8, stackable: true, icon: '⚒', tags: ['repair-kit'], description: 'Rivets, wire, leather, and a whetstone. +25% condition, wherever you are (needs the Armorer of the Legion perk).' },
  { id: 'lucerna', name: 'Clay Lamp', latin: 'lucerna', type: 'tool', weight: 0.3, value: AS, stackable: true, icon: '🪔', tags: ['light'], description: 'A small clay lamp.' },
  { id: 'tabula-cerata', name: 'Wax Tablet', latin: 'tabula cerata', type: 'misc', weight: 0.3, value: 3 * AS, stackable: true, icon: '▭', description: 'Two wax boards that shut together, and a stylus. For notes, letters, and other people’s handwriting.' },
  misc('stilus', 'Stylus', 'stilus', 0.02, AS, 'A bronze stylus. You write with one end, and change your mind with the other.'),
  misc('cera-signatoria', 'Sealing Wax', 'cera signatoria', 0.05, 2 * AS, 'Red wax, for shutting a letter again (Locks & Seals).'),
  misc('defixio', 'Curse Tablet', 'defixio', 0.2, 2 * AS, 'A sheet of lead with nothing on it. Write a curse, put a nail through it, and leave it at a grave, a well, or a spring. It only works if they find out.', { tags: ['curse'] }),
  misc('clavus', 'Nail', 'clavus', 0.02, AS, 'An iron nail, for putting through a curse.', { tags: ['curse'] }),
  misc('tabella-votiva', 'Votive Tablet', 'tabella votiva', 0.2, 0, 'A small bronze plate for a temple wall. It says V·S·L·M: you promised, and you paid, and you were glad to. You get it for paying a vow.'),
  misc('tessera-frumentaria', 'Grain Token', 'tessera frumentaria', 0.01, 25, 'A lead token. It gets you a month’s grain at the Porticus Minucia, or 25 denarii from somebody in an alley.'),
  misc('tessera-theatralis', 'Theatre Token', 'tessera theatralis', 0.01, AS, 'A bone token, for a seat at the theatre. The seat’s behind a pillar.'),
  misc('tali', 'Knucklebones', 'tali', 0.05, 4 * AS, 'Four knucklebones, from a sheep. Playing for money’s against the law, except at the Saturnalia.'),
  misc('fritillus', 'Dice Cup', 'fritillus', 0.1, 4 * AS, 'A wooden cup, for shaking dice.'),
  misc('piper', 'Black Pepper', 'piper nigrum', 0.33, 4, 'A pound of black pepper, from India.', { tags: ['valuable', 'spice'] }),
  misc('piper-album', 'White Pepper', 'piper album', 0.33, 7, 'A pound of white pepper.', { tags: ['valuable', 'spice'] }),
  misc('piper-longum', 'Long Pepper', 'piper longum', 0.33, 15, 'A pound of long pepper. It’s the dearest one.', { tags: ['valuable', 'spice'] }),
  misc('argentum', 'Silver Plate', 'argentum', 0.6, 40, 'A silver dish, with olive branches round it.', { tags: ['valuable'] }),
  misc('vasa-arretina', 'Arretine Ware', 'vasa Arretina', 0.6, 2, 'Shiny red bowls. The potter’s name is on the bottom.', { tags: ['valuable'] }),
  misc('vitrum', 'Glass Beaker', 'vitrum', 0.3, 3, 'A glass cup. You can see through it.', { tags: ['valuable'] }),
  misc('purpura', 'Tyrian Purple', 'purpura', 0.1, 100, 'A very small bottle of purple dye. It took ten thousand snails.', { tags: ['valuable', 'luxury'] }),
  misc('diploma', 'Discharge Diploma', 'diploma militare', 0.1, 0, 'Two bronze plates, wired shut, with seven witnesses. It makes an old soldier a citizen, and lets him get married. Generally he has been, for years.', { tags: ['keepsake', 'document'] }),
  misc('gemma', 'Carnelian Gem', 'gemma', 0.01, 30, 'A red stone, with a very small Fortuna cut in it.', { tags: ['valuable'] }),
  misc('tessera-collegii', 'Collegium Token', 'tessera collegii', 0.02, 4 * AS, 'A bronze token from a trade club. It gets you into the back room.', { tags: ['token'] }),
  misc('tabula-stipendii', 'Pay Tablet', 'tabula stipendii', 0.1, 2, 'What a soldier was paid, and what they took off it: hay, boots, the burial club, the Saturnalia.', { tags: ['document'] }),
  misc('epistula-signata', 'Sealed Letter', 'epistula signata', 0.05, 0, 'A sealed letter, out of a dead man’s purse. Somebody will want it.', { tags: ['document', 'quest-lead'] }),
  misc('nugae', 'Stolen Trinket', 'nugae', 0.05, 3, 'A hairpin, or a mirror, or a ring. It was somebody’s.', { tags: ['valuable'] }),
  misc('corium', 'Hide', 'corium', 1.5, 2, 'A tanned hide.'),
  misc('ferrum', 'Iron Bar', 'ferrum', 2, 2, 'A bar of iron, for a smith.', { tags: ['metal'] }),
  // Coins convert to denarii when picked up (§7.1).
  misc('aureus', 'Aureus', 'aureus', 0.007, 25, 'A gold piece, with Trajan on it. It’s worth 25 denarii.', { tags: ['coin'] }),
  misc('denarius-columnae', 'New Denarius', 'denarius', 0.003, 1, 'A new denarius, with the Column on it.', { tags: ['coin'] }),
  misc('dupondius-domitiani', 'Worn Dupondius', 'dupondius', 0.013, 2 * AS, 'An old coin with Domitian on it. Somebody’s scratched his face.', { tags: ['coin'] }),
];
