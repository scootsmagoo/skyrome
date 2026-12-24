/**
 * Armor and shields — docs/GDD.md §8.3–8.4. The outermost torso piece's family (body, else
 * padding) sets the damage-type matrix; the body piece's class decides heavy-armor penalties and
 * which armor skill trains. Helmets, manicae and greaves only add AR and weight.
 */
import type { ItemDef } from '../../types';
import { armor, heavy, light } from './build';

export const SHIELDS: ItemDef[] = [
  { id: 'scutum', name: 'Scutum', latin: 'scutum', type: 'shield', slot: 'offHand', weight: 7.5, value: 45, shield: { rating: 30, blockMitigation: 0.85, missiles: 1 }, visual: { shield: 'scutum' }, description: 'The big curved shield that legionaries carry, and murmillones. It stops anything thrown at it.', icon: '▮' },
  { id: 'scutum-ovale', name: 'Oval Shield', latin: 'clipeus', type: 'shield', slot: 'offHand', weight: 6, value: 35, shield: { rating: 26, blockMitigation: 0.78, missiles: 0.9 }, visual: { shield: 'scutum-oval' }, description: 'A flat oval shield. The auxiliaries have them, and the Guard.', icon: '⬮' },
  { id: 'parma', name: 'Parma', latin: 'parma', type: 'shield', slot: 'offHand', weight: 3, value: 25, shield: { rating: 20, blockMitigation: 0.65, missiles: 0.7 }, visual: { shield: 'parma' }, description: 'A round shield, for cavalry and hoplomachi.', icon: '●' },
  { id: 'parmula', name: 'Parmula', latin: 'parmula', type: 'shield', slot: 'offHand', weight: 2.5, value: 20, shield: { rating: 18, blockMitigation: 0.58, missiles: 0.6 }, visual: { shield: 'parmula' }, description: 'A small square shield, for a thraex. You have to put it where the sword is.', icon: '▪' },
  { id: 'galerus', name: 'Galerus', latin: 'galerus', type: 'shield', slot: 'offHand', weight: 1.2, value: 25, shield: { rating: 0, blockMitigation: 0.35, missiles: 0.2 }, visual: { shield: 'none' }, description: 'A net-man’s metal shoulder guard. It only covers the left side.', icon: '◣', tags: ['retiarius'] },
];

export const ARMOR: ItemDef[] = [
  armor('subarmalis', 'Subarmalis', 'subarmalis', 'padding', light(10, 'padded'), 3, 20, { armor: { body: { kind: 'padded' } } }, 'A padded linen jacket. It goes under mail, or you can wear it by itself.'),
  armor('thorax-coriaceus', 'Leather Cuirass', 'thorax coriaceus', 'body', light(14, 'padded'), 5, 35, { armor: { body: { kind: 'leather' } } }, 'Hard oxhide, shaped to a chest. Not yours, but near enough.'),
  armor('cardiophylax', 'Cardiophylax', 'cardiophylax', 'body', light(10, 'padded'), 2, 30, { armor: { body: { kind: 'padded' } } }, 'A small plate over the heart, on a padded harness.'),
  armor('lorica-hamata', 'Mail Shirt', 'lorica hamata', 'body', heavy(30, 'mail'), 9, 190, { armor: { body: { kind: 'lorica-hamata', metal: 'iron' } } }, 'A shirt of iron rings. It’s heavy, and most of the weight is on your shoulders.'),
  armor('lorica-squamata', 'Scale Shirt', 'lorica squamata', 'body', heavy(32, 'mail'), 10, 220, { armor: { body: { kind: 'lorica-squamata', metal: 'bronze' } } }, 'Bronze scales, wired on to linen.'),
  armor('lorica-segmentata', 'Lorica Segmentata', 'lorica segmentata', 'body', heavy(38, 'plate'), 8.5, 260, { armor: { body: { kind: 'lorica-segmentata', metal: 'iron' } } }, 'Iron plates, in strips, like the soldiers on the Column. It’s army issue, and 390 denarii if you ask the wrong people.', { tags: ['military'] }),
  armor('thorax-musculus', 'Muscle Cuirass', 'thorax', 'body', heavy(34, 'plate'), 9, 320, { armor: { body: { kind: 'lorica-segmentata', metal: 'bronze' } } }, 'A bronze breastplate for officers. The muscles are on the outside.'),
  armor('galea-gallica', 'Imperial Gallic Helmet', 'galea', 'head', heavy(12), 1.8, 60, { armor: { helmet: { kind: 'imperial-gallic', metal: 'iron' } } }, 'An iron helmet, with a deep guard for the neck.'),
  armor('galea-italica', 'Imperial Italic Helmet', 'galea', 'head', heavy(11), 1.9, 55, { armor: { helmet: { kind: 'imperial-italic', metal: 'bronze' } } }, 'A bronze helmet, made in Italy.'),
  armor('galea-cruciata', 'Cross-braced Gallic Helmet', 'galea', 'head', heavy(14), 2.1, 80, { armor: { helmet: { kind: 'imperial-gallic', metal: 'iron' } } }, 'An iron helmet with two bars across the top. They started putting those on in Dacia.'),
  armor('galea-attica', 'Praetorian Helmet', 'galea Attica', 'head', heavy(12), 2, 150, { armor: { helmet: { kind: 'praetorian-attic', crest: '#9b1c1c', metal: 'gilded' } } }, 'The Guard’s helmet, with a red crest.'),
  armor('galea-murmillonis', 'Murmillo Helmet', 'galea murmillonis', 'head', heavy(14), 3.5, 90, { armor: { helmet: { kind: 'murmillo', metal: 'bronze' } } }, 'A murmillo’s helmet, with a wide brim and a grille. You can’t see much at the sides.', { equipFlags: ['visor.medium'] }),
  armor('galea-thraecis', 'Thraex Helmet', 'galea thraecis', 'head', heavy(13), 3.3, 90, { armor: { helmet: { kind: 'thraex', metal: 'bronze' } } }, 'A thraex’s helmet, with a griffin on top and a grille. It’s narrow to see out of.', { equipFlags: ['visor.medium'] }),
  armor('galea-secutoris', 'Secutor Helmet', 'galea secutoris', 'head', heavy(16), 3.8, 90, { armor: { helmet: { kind: 'secutor', metal: 'bronze' } } }, 'A smooth bronze helmet with two small eyeholes. A net slides off it. You can hardly see.', { equipFlags: ['visor.strong', 'net.proof'] }),
  armor('galea-hoplomachi', 'Hoplomachus Helmet', 'galea hoplomachi', 'head', heavy(13), 3.3, 85, { armor: { helmet: { kind: 'hoplomachus', metal: 'bronze' } } }, 'A gladiator’s helmet in the Greek style, with feathers. The grille gets in the way.', { equipFlags: ['visor.medium'] }),
  armor('galea-provocatoris', 'Provocator Helmet', 'galea provocatoris', 'head', heavy(13), 3.2, 80, { armor: { helmet: { kind: 'provocator', metal: 'bronze' } } }, 'A gladiator’s helmet with a visor and a neck guard, like a soldier’s.', { equipFlags: ['visor.medium'] }),
  armor('galea-equitis', 'Eques Helmet', 'galea equitis', 'head', heavy(12), 2.8, 80, { armor: { helmet: { kind: 'imperial-italic', metal: 'bronze' } } }, 'A helmet with a brim and a visor, for a gladiator on a horse.', { equipFlags: ['visor.medium'] }),
  armor('manica-linea', 'Linen Manica', 'manica linea', 'arm', light(4), 1, 15, { armor: { manica: 'right' } }, 'A sleeve of thick quilted linen.', { tags: ['manica'] }),
  armor('manica-ferrea', 'Iron Manica', 'manica ferrea', 'arm', heavy(7), 2, 60, { armor: { manica: 'right' } }, 'An iron sleeve. The army took them up after they’d met the falx.', { tags: ['manica'] }),
  armor('manica-thraecis-aurata', 'Gilded Thraex Manica', 'manica aurata', 'arm', light(9), 1.2, 160, { armor: { manica: 'right' } }, 'A gilded sleeve. It belonged to a thraex people had heard of.', { tags: ['manica', 'unique'] }),
  armor('ocrea', 'Greave', 'ocrea', 'shins', light(3), 0.8, 18, { armor: { greaves: 'left' } }, 'A bronze shin guard. There’s only the one.'),
  armor('ocreae', 'High Greaves', 'ocreae', 'shins', light(6), 1.8, 40, { armor: { greaves: 'both' } }, 'Two bronze shin guards, up to the knee.'),
];
