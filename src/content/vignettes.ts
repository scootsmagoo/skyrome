/**
 * Ambient vignettes (GDD §12.3 tier 3: "every 15–30 s by day, 30–60 s at night", ≥ 25 types in
 * v0.1): tiny staged scenes the NPC/crowd module plays near the player. Pure data: who takes part
 * (by schedule archetype and avatar role), where and when, what they say, and a one-line staging
 * note. Nothing here is a quest; a vignette never blocks the street for more than ~20 s.
 *
 * Sources: Juvenal Sat. 3 (the city's dangers), Martial (noise, clients, the barber), the Pompeian
 * graffiti and the Roman day (docs/research/society.md §3). Inventions are plain [G] flavour.
 */
import type { AvatarRole } from '../actors/avatar/variants';
import type { DistrictId } from './barks';

export interface VignetteActor {
  /** Schedule archetype (§14.7) or a free role name for the staging module. */
  role: string;
  /** Avatar role for a generated look (src/actors/avatar/variants.ts). */
  look: AvatarRole;
  count?: number;
}

export interface VignetteLine {
  /**
   * Who speaks: an index into the cast expanded by `count` (cast [{ a, count: 2 }, { b }] gives
   * 0 and 1 = the two a's, 2 = b); -1 = an unseen voice (a window, a crowd).
   */
  by: number;
  text: string;
  /** Seconds after the previous line (default 2.5). */
  after?: number;
}

export interface VignetteDef {
  id: string;
  title: string;
  /** v0.1 districts where it may play ('any' = all). */
  districts: DistrictId[] | 'any';
  /** Game hours [from, to); wraps past midnight when from > to. */
  hours: [number, number];
  /** Only on these festival days (ids as in barks.ts). */
  festivals?: string[];
  cast: VignetteActor[];
  lines: VignetteLine[];
  /** What the staging module does: positions, idle loops, a prop, an exit. */
  staging: string;
  /** Relative frequency (default 1). */
  weight?: number;
  source?: string;
}

/** Number of people in a vignette (the cast expanded by count). */
export function castSize(v: Pick<VignetteDef, 'cast'>): number {
  return v.cast.reduce((n, c) => n + (c.count ?? 1), 0);
}

const DAY: [number, number] = [6, 19];
const NIGHT: [number, number] = [20.5, 4.5];

export const VIGNETTES: VignetteDef[] = [
  {
    id: 'vig-pots-from-window', title: 'Something from a window', districts: ['dist-velabrum-boarium', 'dist-circus-maximus', 'dist-forum-holitorium'], hours: [18, 2],
    cast: [{ role: 'passer-by', look: 'plebeian-man' }],
    lines: [{ by: -1, text: 'Mind out down there!' }, { by: 0, text: 'You say it before! You say it before you throw it!', after: 1.2 }],
    staging: 'A pot shatters a few meters ahead of the player; the passer-by jumps back and shakes a fist at an upper window.',
    source: 'Juvenal 3.268–277',
  },
  {
    id: 'vig-dog-sausage', title: 'The dog and the sausage', districts: ['dist-velabrum-boarium', 'dist-forum-romanum', 'dist-vallis-colossei'], hours: DAY,
    cast: [{ role: 'tabernarius', look: 'plebeian-man' }, { role: 'dog', look: 'child' }],
    lines: [{ by: 0, text: 'Oi! Stop that dog! That’s paid for!' }, { by: 0, text: 'No. He’s gone. That was the long one.', after: 3 }],
    staging: 'A stray runs past with a sausage; the stallholder chases a few steps and gives up. (The dog uses the child slot until animals exist.)',
  },
  {
    id: 'vig-night-cart', title: 'Night carts', districts: ['dist-circus-maximus', 'dist-velabrum-boarium', 'dist-forum-romanum'], hours: NIGHT,
    cast: [{ role: 'plaustrarius', look: 'plebeian-man' }, { role: 'plaustrarius', look: 'slave' }],
    lines: [{ by: 0, text: 'Come on. Come on, get up there.' }, { by: 1, text: 'It’s that left wheel again.' }, { by: 0, text: 'I know. I’ll do it when we’re home.' }],
    staging: 'A loaded cart creaks past at walking pace with a driver and a boy at the mule’s head; carts are legal only at night.',
    source: 'Caesar’s Lex Iulia municipalis on daytime wheeled traffic; Juvenal 3.236–238',
    weight: 2,
  },
  {
    id: 'vig-compitum-offering', title: 'An offering at the crossroads', districts: 'any', hours: [5, 10],
    cast: [{ role: 'matrona', look: 'matron' }, { role: 'servus', look: 'slave' }],
    lines: [{ by: 0, text: 'For the house, and for everybody in the street. Have you got the cake?' }, { by: 1, text: 'It’s here. I kept the lid on.' }],
    staging: 'At a compitum shrine, a woman places a honey cake and a pinch of incense; the slave holds a small lamp.',
  },
  {
    id: 'vig-schoolmaster', title: 'The schoolmaster at dawn', districts: ['dist-forum-romanum', 'dist-velabrum-boarium'], hours: [5.5, 9],
    cast: [{ role: 'ludi-magister', look: 'greek' }, { role: 'puer', look: 'child', count: 3 }],
    lines: [{ by: 0, text: 'From the beginning. All together. Not you, Lucius, you’ve got something in your mouth.' }, { by: 1, text: 'He’s swallowed it now.' }, { by: 0, text: 'Then from the beginning.' }],
    staging: 'Under a shop awning, a teacher with a cane drills three children on benches.',
    source: 'Martial 9.68, 12.57 (schoolmasters at dawn)',
  },
  {
    id: 'vig-baker-dawn', title: 'Bread before dawn', districts: ['dist-velabrum-boarium'], hours: [3.5, 6.5],
    cast: [{ role: 'pistor', look: 'freedman' }, { role: 'servus', look: 'slave', count: 2 }],
    lines: [{ by: 0, text: 'Those are for the corner shop, and those are for the Forum. Mind the kerb, it’s dark.' }],
    staging: 'Two slaves carry boards of round loaves out of a bakery into the dark street.',
    source: 'Martial 12.57 (bakers before dawn)',
  },
  {
    id: 'vig-money-changer', title: 'A bad coin', districts: ['dist-forum-romanum'], hours: DAY,
    cast: [{ role: 'nummularius', look: 'merchant' }, { role: 'cliens', look: 'plebeian-man' }],
    lines: [{ by: 0, text: 'It’s plated. Look at the edge, there.' }, { by: 1, text: 'But I was given it this morning. I’ve got the rent to pay.' }, { by: 0, text: 'I’m sorry. I can’t take it.' }],
    staging: 'At a table by the Basilica Aemilia, a money-changer bites a denarius and slides it back.',
  },
  {
    id: 'vig-litter', title: 'A litter comes through', districts: ['dist-forum-romanum', 'dist-velia', 'dist-fora-imperialia'], hours: DAY,
    cast: [{ role: 'lecticarius', look: 'slave', count: 4 }, { role: 'patronus', look: 'patrician-man' }],
    lines: [{ by: 0, text: 'Make way! Mind your backs! Make way!' }, { by: -1, text: 'That was my foot!' }],
    staging: 'Four bearers shoulder through the crowd with a curtained litter; the crowd parts and closes behind.',
    source: 'Juvenal 3.239–248',
  },
  {
    id: 'vig-crier-column', title: 'The crier', districts: ['dist-forum-romanum', 'dist-fora-imperialia'], hours: [7, 17], festivals: ['fest-columna-eve'],
    cast: [{ role: 'praeco', look: 'freedman' }],
    lines: [{ by: 0, text: 'Tomorrow at the first hour the Senate and People dedicate the emperor’s Column, in his Forum!' }, { by: 0, text: 'The road will be shut from dawn! No carts! No dogs! …No, not on a rope, either!' }],
    staging: 'A crier on an upturned crate, with a small crowd gathering and drifting off.',
  },
  {
    id: 'vig-dice-steps', title: 'Dice on the steps', districts: ['dist-forum-romanum'], hours: DAY,
    cast: [{ role: 'otiosus', look: 'plebeian-man', count: 3 }],
    lines: [{ by: 0, text: 'That’s mine! All four different, that’s mine!' }, { by: 1, text: 'Again. Go on, again.' }, { by: 2, text: 'Put it away, that’s the aedile. …No, it’s only a priest.' }],
    staging: 'Three idlers squat over a gaming board cut into the Basilica Julia steps, tossing knucklebones.',
    source: 'Gaming boards on the Basilica Julia steps [A]; dice illegal outside the Saturnalia [A]',
    weight: 2,
  },
  {
    id: 'vig-fullers', title: 'The fullers', districts: ['dist-velabrum-boarium'], hours: DAY,
    cast: [{ role: 'fullo', look: 'slave', count: 2 }],
    lines: [{ by: 0, text: 'Is it noon yet?' }, { by: 1, text: 'No. Keep treading.' }],
    staging: 'Two workers tread cloth in vats at a fullery door, singing in time.',
  },
  {
    id: 'vig-beggar-gate', title: 'The old soldier', districts: ['dist-circus-maximus'], hours: DAY,
    cast: [{ role: 'mendicus', look: 'elderly' }],
    lines: [{ by: 0, text: 'Have you got an as? I was at Tapae. Have you got an as?' }],
    staging: 'An old man with a crutch sits under the Porta Capena arches holding out a bowl.',
  },
  {
    id: 'vig-fans-argue', title: 'Fans of the arena', districts: ['dist-vallis-colossei'], hours: DAY,
    cast: [{ role: 'fan', look: 'plebeian-man', count: 2 }],
    lines: [{ by: 0, text: 'He never touched him! He fell over his own net!' }, { by: 1, text: 'I was there! I was in the front!' }, { by: 0, text: 'You were behind a pillar! You told me you were behind a pillar!' }],
    staging: 'Two men argue nose to nose, then are pulled apart by friends. (Seeds misc-meta-sudans-rixa.)',
  },
  {
    id: 'vig-gladiator-drill', title: 'Drill at the posts', districts: ['dist-vallis-colossei'], hours: [7, 12],
    cast: [{ role: 'gladiator', look: 'murmillo', count: 2 }, { role: 'doctor', look: 'plebeian-man' }],
    lines: [{ by: 2, text: 'Again! Shield up, point out, and step!' }, { by: 0, text: 'Hah!' }],
    staging: 'Inside the Ludus, recruits strike wooden posts with the rudis on the trainer’s count.',
  },
  {
    id: 'vig-sacrifice', title: 'A small sacrifice', districts: ['dist-forum-romanum', 'dist-capitolium', 'dist-velabrum-boarium'], hours: [7, 12],
    cast: [{ role: 'sacerdos', look: 'priest' }, { role: 'victimarius', look: 'slave' }, { role: 'tibicen', look: 'greek' }],
    lines: [{ by: 0, text: 'Quiet, please, everybody.' }, { by: -1, text: '(The pipe starts, so that nobody can hear if anybody isn’t.)' }],
    staging: 'Before a temple altar, a veiled priest, a flute-player and an attendant with a cockerel. Bystanders fall silent.',
    source: 'Pliny NH 28.11 (the flute-player masks ill-omened sounds)',
  },
  {
    id: 'vig-barber', title: 'At the barber’s', districts: ['dist-forum-romanum'], hours: DAY,
    cast: [{ role: 'tonsor', look: 'freedman' }, { role: 'cliens', look: 'plebeian-man' }],
    lines: [{ by: 1, text: 'Ow!' }, { by: 0, text: 'Keep still, then. It’s only the one side to do.' }],
    staging: 'A barber shaves a customer on a stool in the street; a bowl of water, a razor, a small crowd of waiting chins.',
    source: 'Martial 11.84 (the slow barber)',
  },
  {
    id: 'vig-water-carrier', title: 'Water for the upper floors', districts: ['dist-velabrum-boarium', 'dist-circus-maximus'], hours: DAY,
    cast: [{ role: 'aquarius', look: 'slave' }],
    lines: [{ by: 0, text: 'Water! An as a jar, carried up!' }],
    staging: 'A man fills jars at a street fountain and hauls them toward an insula door.',
  },
  {
    id: 'vig-vigiles-patrol', title: 'The watch goes by', districts: 'any', hours: NIGHT,
    cast: [{ role: 'vigil', look: 'vigil', count: 3 }],
    lines: [{ by: 0, text: 'Lamps out! Water by the bed!' }, { by: 1, text: 'Can you smell that? …No. It’s bread.' }],
    staging: 'Three vigiles with a lantern, buckets and a hook pass at a steady walk, glancing at upper windows.',
    weight: 2,
  },
  {
    id: 'vig-lemuria-rite', title: 'Beans for the dead', districts: ['dist-velabrum-boarium', 'dist-circus-maximus', 'dist-forum-holitorium'], hours: [23, 1.5], festivals: ['fest-lemuria'],
    cast: [{ role: 'paterfamilias', look: 'elderly' }],
    lines: [{ by: 0, text: 'With these beans I buy back me and mine.' }, { by: 0, text: 'Go out now. Go on. Please.', after: 6 }],
    staging: 'In a doorway, a barefoot old man throws black beans over his shoulder without looking back, nine times, then clashes a bronze pan.',
    source: 'Ovid, Fasti 5.429–444',
  },
  {
    id: 'vig-lemuria-glimpse', title: 'At the edge of the lamplight', districts: ['dist-forum-romanum', 'dist-velabrum-boarium', 'dist-circus-maximus'], hours: [22, 3], festivals: ['fest-lemuria'],
    cast: [{ role: 'figure', look: 'elderly' }],
    lines: [{ by: -1, text: '(Somebody in a pale cloak is standing at the end of the street. When you look again there’s nobody.)' }],
    staging: 'GDD §2.4: only at night, only at the edge of vision, never in combat; the figure steps into a side alley when the player approaches within 25 m and despawns. A cloak on a hook is left behind.',
    weight: 0.5,
  },
  {
    id: 'vig-column-garlands', title: 'Garlands for tomorrow', districts: ['dist-fora-imperialia', 'dist-forum-romanum'], hours: [8, 19], festivals: ['fest-columna-eve'],
    cast: [{ role: 'servus-baiulus', look: 'slave', count: 2 }, { role: 'foreman', look: 'freedman' }],
    lines: [{ by: 2, text: 'Higher on the left! …Now the right. No, now it’s the left again.' }],
    staging: 'Workers hang laurel and myrtle swags from a portico on ladders.',
  },
  {
    id: 'vig-recruiter', title: 'The recruiter', districts: ['dist-forum-romanum', 'dist-circus-maximus'], hours: DAY,
    cast: [{ role: 'miles', look: 'legionary' }, { role: 'puer', look: 'plebeian-man' }],
    lines: [{ by: 0, text: 'Twenty-five years, and there’s land at the end of it. How old are you?' }, { by: 1, text: 'Eighteen. Is it hot there?' }, { by: 0, text: 'Some of it.' }],
    staging: 'A soldier with a centurion’s staff tucked under his arm talks to a gangling youth by a portico.',
  },
  {
    id: 'vig-dacian-captives', title: 'Men from the frieze', districts: ['dist-fora-imperialia'], hours: DAY,
    cast: [{ role: 'captivus', look: 'dacian', count: 2 }, { role: 'overseer', look: 'freedman' }],
    lines: [{ by: 0, text: '(In Dacian) That’s meant to be the king, up there. He was shorter.' }, { by: 2, text: 'Keep hold of that rope.' }],
    staging: 'Two bearded men haul a scaffold beam under an overseer’s eye near the Column court.',
  },
  {
    id: 'vig-astrologer', title: 'Your stars', districts: ['dist-circus-maximus'], hours: DAY,
    cast: [{ role: 'mathematicus', look: 'syrian' }, { role: 'matrona', look: 'plebeian-woman' }],
    lines: [{ by: 0, text: 'I see a journey, and a letter.' }, { by: 1, text: 'You said that to my sister. She hasn’t been anywhere.' }, { by: 0, text: 'And has she had a letter?' }],
    staging: 'Under the Circus arcades, an astrologer chalks a chart on a board for a client.',
    source: 'Juvenal 6.582–591; Horace Sat. 1.6.113–114',
  },
  {
    id: 'vig-porters-ship', title: 'The barges are in', districts: ['dist-velabrum-boarium'], hours: [6, 14],
    cast: [{ role: 'saccarius', look: 'slave', count: 3 }],
    lines: [{ by: 0, text: 'Oil from Spain! Mind that one, it’s got a crack in it!' }],
    staging: 'Porters carry amphorae on their shoulders from the river port toward the warehouses.',
  },
  {
    id: 'vig-insula-quarrel', title: 'Upstairs, downstairs', districts: ['dist-velabrum-boarium', 'dist-circus-maximus'], hours: [18, 23],
    cast: [{ role: 'inquilinus', look: 'plebeian-woman' }, { role: 'inquilinus', look: 'plebeian-man' }],
    lines: [{ by: -1, text: 'There’s water coming through my ceiling!' }, { by: -1, text: 'It isn’t ours! It’s from upstairs!' }, { by: -1, text: 'You are upstairs!' }],
    staging: 'Shouting between windows above the street; a shutter slams.',
    source: 'Juvenal 3.197–202 (life on the top floor)',
  },
  {
    id: 'vig-drunk-popina', title: 'Closing time', districts: ['dist-velabrum-boarium', 'dist-forum-romanum'], hours: [21, 2],
    cast: [{ role: 'ebrius', look: 'plebeian-man' }, { role: 'copa', look: 'plebeian-woman' }],
    lines: [{ by: 0, text: 'I’ve lost a shoe. Have you got my shoe?' }, { by: 1, text: 'You’re holding it, Sextus. Go home.' }],
    staging: 'A drunk is steered out of a popina door; he sways, bows to the player and wanders off.',
    source: 'Juvenal 3.292–293',
  },
  {
    id: 'vig-vestal-passes', title: 'A Vestal passes', districts: ['dist-forum-romanum'], hours: [9, 16],
    cast: [{ role: 'virgo-vestalis', look: 'vestal' }, { role: 'lictor', look: 'plebeian-man' }],
    lines: [{ by: 1, text: 'Stand aside, please. Stand aside for the Vestal.' }],
    staging: 'A lictor clears the path and a Vestal walks by with an attendant; people stop talking and step aside.',
    source: 'Vestals were escorted by a lictor [A]',
  },
];
