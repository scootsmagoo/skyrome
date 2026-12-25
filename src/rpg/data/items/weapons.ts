/**
 * Weapons and ammunition — docs/GDD.md §8.1 (absolute damage: iron gladius 13, stagger 12) and
 * the attack-type table of §6.2 (`attackTypes`: the gladius thrusts, cuts, thrusts). Quality tiers
 * are generated: Noric steel ×1.15 damage / ×2.5 value, Bilbilis steel (blades only) ×1.3 / ×6,
 * officer's silvered ×1.0 / ×4 and +5 persuasion with soldiers (`<base>-noric`, `-bilbilis`, `-silvered`).
 */
import type { ItemDef } from '../../types';
import { AS, weapon, ws } from './build';

export const BASE_WEAPONS: ItemDef[] = [
  weapon('caestus', 'Caestus', 'caestus', ws('unarmed', 'brawling', 7, 'blunt', 1.4, 0.5, 12), 0.6, 8, 'none', 'Oxhide straps for your fists, with metal in them. They knock a man out, and never kill him.', { tags: ['knockout'] }),
  weapon('pugio', 'Pugio', 'pugio', ws('blade', 'blades', 8, 'thrust', 1.3, 0.55, 6), 0.4, 6, 'pugio', 'The dagger that soldiers carry. Sneak attacks ×4, and it does for the off hand.', { tags: ['dagger'] }),
  weapon('sica', 'Sica', 'sica', ws('blade', 'blades', 11, 'cut', 1.15, 0.7, 10), 0.6, 18, 'sica', 'A short curved sword from Thrace. It hooks round a shield, and ignores a quarter of the block.', { tags: ['dagger', 'hook'] }),
  weapon('gladius', 'Gladius', 'gladius', ws('blade', 'blades', 13, 'thrust', 1, 0.75, 12, { alt: { damageType: 'cut', damage: 11 }, attackTypes: { light: ['thrust', 'cut', 'thrust'], overhead: 'cut', forward: 'thrust', side: 'cut' } }), 1.2, 22, 'gladius', 'The army’s short sword. It cuts and it stabs, and it’s good at both.'),
  weapon('spatha', 'Spatha', 'spatha', ws('blade', 'blades', 14, 'cut', 0.9, 0.95, 14, { alt: { damageType: 'thrust', damage: 12 }, attackTypes: { light: ['cut', 'cut', 'thrust'], overhead: 'cut', forward: 'thrust', side: 'cut' } }), 1.4, 35, 'spatha', 'A long sword, made for hitting people from a horse.'),
  weapon('dolabra', 'Dolabra', 'dolabra', ws('blade', 'blades', 15, 'cut', 0.85, 0.8, 22), 2, 10, 'axe', 'A soldier’s pickaxe. It digs ditches, and it opens doors.', { tags: ['tool', 'breaks-doors'] }),
  weapon('falx', 'Falx', 'falx Dacica', ws('blade', 'blades', 24, 'cut', 0.7, 1.2, 30, { twoHanded: true }), 2.8, 60, 'spatha', 'A long hooked blade from Dacia, for two hands. It ignores half of any block, and nobody can block the big swing.', { tags: ['falx', 'dacian', 'hook'] }),
  weapon('hasta', 'Hasta', 'hasta', ws('spear', 'spear', 14, 'thrust', 0.9, 1.8, 14), 2, 12, 'hasta', 'A spear for stabbing. It’s light enough to use behind a shield.'),
  weapon('lancea', 'Lancea', 'lancea', ws('spear', 'spear', 11, 'thrust', 1, 1.5, 10, { thrownDamage: 18, projectileSpeed: 28 }), 1.2, 8, 'hasta', 'A light spear, to stab with or throw.', { stackable: true }),
  weapon('venabulum', 'Venabulum', 'venabulum', ws('spear', 'spear', 16, 'thrust', 0.85, 1.9, 18), 2.4, 20, 'hasta', 'A spear for boar, with a bar across so that the boar stops there. +25% against beasts. Brace it against a charge.', { tags: ['venatio'] }),
  weapon('tridens', 'Tridens', 'tridens', ws('spear', 'spear', 13, 'thrust', 0.9, 1.8, 12), 2.2, 25, 'trident', 'A net-man’s trident. It was for tunny, once.', { tags: ['retiarius'] }),
  weapon('pilum', 'Pilum', 'pilum', ws('thrown', 'spear', 10, 'thrust', 0.8, 1.6, 20, { thrownDamage: 30, projectileSpeed: 25 }), 2, 10, 'pilum', 'The army’s heavy javelin. It sticks in a shield and hangs there, and halves the block until he drops it.', { tags: ['sticks-in-shields'] }),
  weapon('iaculum', 'Iaculum', 'iaculum', ws('thrown', 'spear', 6, 'thrust', 1, 1, 12, { thrownDamage: 18, projectileSpeed: 28 }), 0.8, 4, 'pilum', 'A light javelin. You can carry five.'),
  weapon('rete', 'Rete', 'rete', ws('thrown', 'spear', 0, 'blunt', 1, 6, 0, { projectileSpeed: 14 }), 2, 15, 'net', 'A net with weights round it. It holds a man for 3 s (bosses 1.5 s). If you’re the one in it, mash E or F.', { tags: ['net', 'retiarius'], stackable: false }),
  weapon('fustis', 'Fustis', 'fustis', ws('blunt', 'brawling', 10, 'blunt', 1.05, 0.8, 20), 1, 1, 'fustis', 'A thick stick. It knocks people out, up to a soldier, and doesn’t kill them.', { tags: ['knockout-miles'] }),
  weapon('clava', 'Clava', 'clava', ws('blunt', 'brawling', 13, 'blunt', 0.9, 0.8, 26), 1.8, 3, 'fustis', 'A thick stick with a knot in it. It knocks people out, up to a soldier, and doesn’t kill them.', { tags: ['knockout-miles'] }),
  weapon('vitis', 'Vitis', 'vitis', ws('blunt', 'brawling', 9, 'blunt', 1.1, 0.85, 18), 0.6, 0, 'fustis', 'A centurion’s vine stick. He hits soldiers with it: +50% stagger against them. Not sold.', { tags: ['knockout-miles', 'vitis'] }),
  weapon('arcus', 'Arcus', 'arcus', ws('bow', 'archery', 16, 'thrust', 1, 0.5, 10, { twoHanded: true, projectileSpeed: 55, ammo: 'sagitta' }), 1, 45, 'bow', 'A bow of horn, wood, and sinew. A full draw takes 0.9 s. From 0.4 s you get half the damage.'),
  weapon('funda', 'Funda', 'funda', ws('sling', 'archery', 0, 'blunt', 1, 0.5, 25, { projectileSpeed: 60, ammo: 'glans-plumbea' }), 0.1, 1, 'sling', 'A wool sling. It’s loud: everybody within 15 m hears it.'),
  // arma lusoria (§6.10): practice arms never kill — 0 health is a knockout
  weapon('rudis', 'Rudis', 'rudis', ws('blade', 'blades', 11, 'blunt', 1, 0.75, 14, { practice: true }), 1, 1, 'gladius', 'A wooden sword, for practice, from the armory of the Ludus. Nobody dies of it: at 0 health they’re only knocked out. It trains Blades, not Brawling. When a gladiator’s freed, they give him one of these to keep.', { tags: ['lusoria', 'training'] }),
  weapon('tridens-lusorius', 'Practice Trident', 'tridens lusorius', ws('spear', 'spear', 8, 'blunt', 0.9, 1.8, 12, { practice: true }), 2, 0, 'trident', 'A trident with blunt ends, for practice. Nobody dies of it. Not sold.', { tags: ['lusoria', 'training', 'retiarius'] }),
  // extras
  weapon('malleus', 'Malleus', 'malleus', ws('blunt', 'brawling', 16, 'blunt', 0.65, 0.9, 32, { twoHanded: true }), 5, 6, 'hammer', 'A mason’s sledgehammer. It’s from Trajan’s Forum, where there were a lot of them.', { tags: ['tool'] }),
  weapon('fax', 'Torch', 'fax', ws('blunt', 'brawling', 3, 'blunt', 1, 0.6, 4), 0.8, 2 * AS, 'torch', 'Pine and pitch. It lights 8 m for 2 game hours, frightens rats, and sets fire to pitch. You’re also 50% easier to see.', { slot: 'offHand', type: 'tool', stackable: true, tags: ['light'], equipFlags: ['torch.lit'] }),
];

export const AMMO: ItemDef[] = [
  { id: 'sagitta', name: 'Arrow', latin: 'sagitta', type: 'ammo', slot: 'ammo', weight: 0.05, value: 0.2, stackable: true, weapon: ws('bow', 'archery', 0, 'thrust', 1, 0, 0), description: 'An arrow, reed and iron. You can get about half of them back.', icon: '➶' },
  { id: 'glans-plumbea', name: 'Lead Sling Bullet', latin: 'glans plumbea', type: 'ammo', slot: 'ammo', weight: 0.05, value: 0.1, stackable: true, weapon: ws('sling', 'archery', 12, 'blunt', 1, 0, 0), description: 'A lead bullet for a sling, the shape of an almond.', icon: '•', tags: ['lead'] },
  { id: 'glans-inscripta', name: 'Inscribed Sling Bullet', latin: 'glans inscripta', type: 'ammo', slot: 'ammo', weight: 0.05, value: 0.5, stackable: true, weapon: ws('sling', 'archery', 13.2, 'blunt', 1, 0, 0), description: 'A sling bullet with writing on it: FERI, “Hit him.” There are 12 to find.', icon: '•', tags: ['lead', 'collectible'] },
  { id: 'lapis', name: 'Sling Stone', latin: 'lapis', type: 'ammo', slot: 'ammo', weight: 0.06, value: 0, stackable: true, weapon: ws('sling', 'archery', 8, 'blunt', 1, 0, 0, { projectileSpeed: 45 }), description: 'A smooth stone from the river. They’re free.', icon: '•' },
];

/** §8.1 quality tiers, generated for blades and spear heads. */
const QUALITY = {
  noric: { suffix: 'noric', name: 'Noric-steel', latin: 'Noricus', dmg: 1.15, value: 2.5, desc: 'Steel from Noricum, up in the Alps. It’s harder than most.' },
  bilbilis: { suffix: 'bilbilis', name: 'Bilbilis-steel', latin: 'Bilbilitanus', dmg: 1.3, value: 6, desc: 'From Bilbilis, in Spain. They cool it in the river there. It’s the best there is, and it’s what Martial went home to.' },
  silvered: { suffix: 'silvered', name: 'Officer’s Silvered', latin: 'argentatus', dmg: 1, value: 4, desc: 'An officer’s, with silver on it. Soldiers listen to you (+5 persuasion with soldiers).' },
} as const;

function variant(base: ItemDef, q: keyof typeof QUALITY): ItemDef {
  const Q = QUALITY[q];
  const w = base.weapon!;
  return {
    ...base,
    id: `${base.id}-${Q.suffix}`,
    name: `${Q.name} ${base.name}`,
    latin: `${base.latin} ${Q.latin}`,
    value: Math.round(base.value * Q.value),
    description: `${Q.desc} ${base.description}`,
    weapon: { ...w, damage: +(w.damage * Q.dmg).toFixed(2), alt: w.alt ? { ...w.alt, damage: +(w.alt.damage * Q.dmg).toFixed(2) } : undefined, thrownDamage: w.thrownDamage ? +(w.thrownDamage * Q.dmg).toFixed(2) : undefined },
    tags: [...(base.tags ?? []), q],
    equipFlags: q === 'silvered' ? [...(base.equipFlags ?? []), 'dress.silvered'] : base.equipFlags,
  };
}

export const byId = (id: string) => BASE_WEAPONS.find((w) => w.id === id)!;
export const VARIANTS: ItemDef[] = [
  ...['pugio', 'sica', 'gladius', 'spatha', 'falx', 'hasta', 'lancea', 'venabulum'].map((id) => variant(byId(id), 'noric')),
  ...['pugio', 'sica', 'gladius', 'spatha'].map((id) => variant(byId(id), 'bilbilis')),
  ...['pugio', 'gladius', 'spatha'].map((id) => variant(byId(id), 'silvered')),
];

/** §8.1 uniques (v1.0). */
export const UNIQUES: ItemDef[] = [
  { ...variant(byId('gladius'), 'bilbilis'), id: 'gladius-primi-pali', name: 'Gladius of the Primus Palus', latin: 'gladius primi pali', value: 600, weapon: { ...byId('gladius').weapon!, damage: 13 * 1.4, alt: { damageType: 'cut', damage: 11 * 1.4 } }, description: 'It belonged to the champion of the Ludus Magnus. It’s Bilbilis steel. He had small hands.', tags: ['unique', 'bilbilis'] },
  { ...byId('falx'), id: 'falx-mucaporis', name: 'Falx of Mucapor', latin: 'falx Mucaporis', value: 400, weapon: { ...byId('falx').weapon!, damage: 24 * 1.15 }, description: 'Mucapor’s falx. It’s sharp on the inside, so mind how you carry it.', tags: ['unique', 'falx', 'dacian', 'hook'] },
  { ...byId('vitis'), id: 'vitis-vituli', name: 'Vitis of “Vitulus”', latin: 'vitis Vituli', value: 0, weapon: { ...byId('vitis').weapon!, damage: 11, stagger: 24 }, description: 'The vine staff of a centurion who hit people with it. Soldiers see it and step back.', tags: ['unique', 'knockout-miles', 'vitis'] },
  { ...byId('rete'), id: 'rete-nerei', name: 'Net of Nereus', latin: 'rete Nerei', value: 120, description: 'The champion retiarius’s net, weighted with lead: it entangles 1 s longer.', tags: ['unique', 'net', 'retiarius', 'entangle+1'] },
  { ...byId('pugio'), id: 'pugio-bruti', name: 'The “Dagger of Brutus”', latin: 'pugio Bruti', value: 3, description: 'They told you it’s the one that killed Caesar. The hilt’s new, and the blade’s from Gaul. A smith would laugh (Smithing 40).', tags: ['unique', 'dagger', 'fake'] },
];
