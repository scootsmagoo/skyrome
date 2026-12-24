/**
 * Clothing, formal dress and status items — docs/GDD.md §8.2. Formal dress is a toga (men) or a
 * stola with a palla (women): its status effects apply once, not per piece. Only citizens and
 * freed citizens may wear it (usurpatio, §14.1); a woman in a toga takes a social stain (§3.7).
 */
import type { ItemDef } from '../../types';
import { armor, cloth } from './build';

export const CLOTHING: ItemDef[] = [
  armor('tunica', 'Tunic', 'tunica', 'under', cloth(), 0.5, 4, { garment: { kind: 'tunica', color: '#e2d6bc' } }, 'A plain wool tunic. Everybody’s got one of these on.'),
  armor('tunica-crassa', 'Thick Tunic', 'tunica crassa', 'under', cloth(2), 0.9, 6, { garment: { kind: 'tunica', color: '#b8a27c' } }, 'A tunic of heavy wool. It keeps the cold out, and sometimes a small knife.'),
  armor('toga', 'Toga', 'toga', 'cloak', cloth(), 3.5, 25, { garment: { kind: 'toga', color: '#efe8d8' } }, 'What a male citizen or freedman wears when it matters. Anybody else in one is breaking the law, and on a woman it means something else. +10 persuasion with elites and officials, −5 with the Subura. Sprinting costs 50% more and attacks are 20% slower. You need one at a salutatio and in court.', { tags: ['citizen-only', 'toga'], equipFlags: ['dress.toga'], equipModifiers: { 'stamina.sprintCost': -0.5, 'attack.speed': -0.2 } }),
  armor('toga-fina', 'Fine Toga', 'toga pura', 'cloak', cloth(), 3.5, 80, { garment: { kind: 'toga', color: '#f5f1e6' } }, 'A toga of very good wool, and very white. It does everything the plain one does, including fall off.', { tags: ['citizen-only', 'toga'], equipFlags: ['dress.toga'], equipModifiers: { 'stamina.sprintCost': -0.5, 'attack.speed': -0.2 } }),
  armor('stola', 'Stola', 'stola', 'body', cloth(), 1.2, 20, { garment: { kind: 'stola', color: '#7d5a7a' } }, 'A long dress on shoulder straps, for married citizens and freedwomen only. With a palla it’s formal dress, and works like a toga. Sprinting costs 15% more.', { tags: ['citizen-only', 'stola'], equipFlags: ['dress.stola'], equipModifiers: { 'stamina.sprintCost': -0.15 } }),
  armor('stola-fina', 'Fine Stola', 'stola', 'body', cloth(), 1.2, 60, { garment: { kind: 'stola', color: '#8a3f5e' } }, 'A stola of good dyed wool, with a border. It works like the plain one.', { tags: ['citizen-only', 'stola'], equipFlags: ['dress.stola'], equipModifiers: { 'stamina.sprintCost': -0.15 } }),
  armor('palla', 'Palla', 'palla', 'cloak', cloth(), 1.5, 8, { garment: { kind: 'palla', color: '#5e6f4a' } }, 'A woman’s wrap, for out of doors. With a stola it’s formal dress. Sprinting costs 25% more and attacks are 10% slower.', { tags: ['palla'], equipFlags: ['dress.palla'], equipModifiers: { 'stamina.sprintCost': -0.25, 'attack.speed': -0.1 } }),
  armor('palla-fina', 'Fine Palla', 'palla', 'cloak', cloth(), 1.5, 30, { garment: { kind: 'palla', color: '#3e5878' } }, 'A palla of good dyed wool. It works like the plain one.', { tags: ['palla'], equipFlags: ['dress.palla'], equipModifiers: { 'stamina.sprintCost': -0.25, 'attack.speed': -0.1 } }),
  armor('paenula', 'Paenula', 'paenula', 'cloak', cloth(), 1.5, 8, { garment: { kind: 'paenula', color: '#6b5236' } }, 'A travelling cloak with a hood. It keeps the rain off. At night, with the hood up, only half the witnesses will know you.', { equipFlags: ['hooded'] }),
  armor('sagum', 'Sagum', 'sagum', 'cloak', cloth(1), 1.8, 6, { garment: { kind: 'sagum', color: '#8a2f22' } }, 'A square of thick wool, and a pin. It’s a soldier’s cloak, and his blanket.'),
  armor('lacerna', 'Lacerna', 'lacerna', 'cloak', cloth(), 0.8, 10, { garment: { kind: 'lacerna', color: '#3f5a7a' } }, 'A light cloak, for being seen in. +3 persuasion at the games.', { equipFlags: ['dress.lacerna'] }),
  armor('bracae', 'Bracae', 'bracae', 'legs', cloth(1), 0.6, 3, {}, 'Trousers, from Gaul. They’re warm. People will look.'),
  armor('fasciae', 'Leg Wrappings', 'fasciae', 'legs', cloth(1), 0.2, 1, {}, 'Strips of wool to wind round your shins.'),
  armor('caligae', 'Caligae', 'caligae', 'feet', cloth(1), 1, 5, {}, 'Army boots, with nails in the soles. Footsteps are 20% louder on stone.', { equipFlags: ['hobnails'] }),
  armor('calcei', 'Calcei', 'calcei', 'feet', cloth(), 0.6, 4, {}, 'Proper leather shoes. These go with a toga.'),
  armor('soleae', 'Soleae', 'soleae', 'feet', cloth(), 0.3, 1, {}, 'Indoor sandals. If you wear them in the street, −5 persuasion with elites.', { equipFlags: ['dress.soleae'] }),
  armor('carbatinae', 'Carbatinae', 'carbatinae', 'feet', cloth(), 0.5, 1, {}, 'Country shoes, cut out of one piece of leather.'),
  armor('cucullus', 'Hood', 'cucullus', 'head', cloth(), 0.2, 1, {}, 'A loose hood, instead of a helmet. At night, only half the witnesses will know you.', { equipFlags: ['hooded'] }),
  armor('petasus', 'Petasus', 'petasus', 'head', cloth(1), 0.2, 1, {}, 'A hat with a wide brim, for the road.'),
  // extras
  armor('tunica-linea', 'Linen Tunic', 'tunica linea', 'under', cloth(), 0.4, 12, { garment: { kind: 'tunica', color: '#ece3cf' } }, 'A tunic of Egyptian linen. It’s cool, and it creases.'),
  armor('tunica-longa', 'Long Tunic', 'tunica talaris', 'under', cloth(), 0.7, 5, { garment: { kind: 'tunica-long', color: '#b98f5e' } }, 'A tunic down to the ankles, as they wear them in the East.'),
  armor('pallium', 'Pallium', 'pallium', 'cloak', cloth(), 1.2, 10, { garment: { kind: 'lacerna', color: '#a5916c' } }, 'A Greek cloak. Philosophers wear them, and doctors.'),
  armor('pileus', 'Pileus', 'pileus', 'head', cloth(), 0.2, 1, { armor: { helmet: { kind: 'pileus' } } }, 'A felt cap, like half an egg. You get one the day you’re freed.'),
];

export const JEWELLERY: ItemDef[] = [
  { id: 'fascinum', name: 'Fascinum', latin: 'fascinum', type: 'misc', slot: 'neck', weight: 0.05, value: 2, icon: '◎', equipFlags: ['amulet'], description: 'A small bronze charm, and it’s what you think it is. It stops curse tablets, and halves the chance of a bad omen.' },
  { id: 'bulla', name: 'Golden Bulla', latin: 'bulla aurea', type: 'misc', slot: 'neck', weight: 0.05, value: 25, icon: '◎', equipFlags: ['amulet'], description: 'A gold locket. A freeborn boy wears it until he gets his toga. It stops curse tablets.' },
  { id: 'lunula', name: 'Lunula', latin: 'lunula', type: 'misc', slot: 'neck', weight: 0.05, value: 10, icon: '◎', equipFlags: ['amulet'], description: 'A small moon on a string. Girls and women wear it against the evil eye.' },
  { id: 'anulus-aureus', name: 'Gold Ring', latin: 'anulus aureus', type: 'misc', slot: 'finger', weight: 0.01, value: 50, icon: '○', equipFlags: ['dress.anulus-aureus'], description: 'A gold ring. A man who wears one is saying he’s a knight, and it’s a crime if he isn’t: +10 persuasion with elites. On a woman it’s a ring.' },
  { id: 'anulus-signatorius', name: 'Signet Ring', latin: 'anulus signatorius', type: 'misc', slot: 'finger', weight: 0.01, value: 5, icon: '○', description: 'An iron ring with a carved stone, for sealing letters. It can be copied (the Forger perk).' },
  // extras
  { id: 'nodus-isidis', name: 'Knot of Isis', latin: 'nodus Isiacus', type: 'misc', slot: 'neck', weight: 0.02, value: 15, icon: '◎', equipFlags: ['amulet'], description: 'A charm of blue glaze, from the temple of Isis.' },
  { id: 'torques', name: 'Gold Torc', latin: 'torques', type: 'misc', weight: 0.4, value: 120, icon: '◎', tags: ['valuable'], description: 'A twisted gold neck-ring. A Gaul or a Dacian had it on once.' },
];
