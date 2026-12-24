/**
 * The Ludus Magnus (docs/CONTENT.md §2.C) for lud-01-sacramentum: Glaucus the doctor (the giver;
 * signs on guests and sworn men), Sextus Attius Celer the procurator, Hermippus the physician of
 * the Saniarium, Successus who keeps the armory, Asiaticus the referee, and the three practice
 * opponents: the tiro Pullus, the thraex Auctus and the champion retiarius Nereus (boss-nereus).
 * Gladiators follow the §14.7 template: drill h1–h6 and h8–h10, locked in at night.
 */
import { at } from '../../content/hours';
import { AUCTUS_PROFILE, NEREUS_PROFILE, PULLUS_PROFILE } from '../../content/profiles';
import type { NpcDef, ScheduleEntry } from '../types';

/** GDD §14.7 'gladiator' template. */
function gladiatorDay(evening: ScheduleEntry['activity'] = 'sleep'): ScheduleEntry[] {
  return [
    { from: at('h1'), at: 'ludus-arena-center', activity: 'drill' },
    { from: at('h6'), at: 'ludus-cellae', activity: 'sit' },
    { from: at('h8'), at: 'ludus-arena-center', activity: 'drill' },
    { from: at('h10'), at: 'ludus-cellae', activity: 'sit' },
    { from: at('v1'), at: 'ludus-cellae', activity: evening },
  ];
}

const npcs: NpcDef[] = [
  {
    id: 'npc-glaucus',
    name: 'Glaucus',
    title: 'Doctor of the Ludus Magnus',
    faction: 'ludus-magnus',
    rank: 'rudiarius',
    home: 'ludus-cellae',
    schedule: [
      { from: at('h1'), at: 'ludus-arena-center', activity: 'talk' }, // calls the drills
      { from: at('h6'), at: 'ludus-cellae', activity: 'sit' },
      { from: at('h8'), at: 'ludus-arena-center', activity: 'talk' },
      { from: at('h10'), at: 'ludus-cellae', activity: 'talk' },
      { from: at('v1'), at: 'ludus-cellae', activity: 'sleep' },
    ],
    dialogue: 'npc-glaucus',
    disposition: 'neutral',
    essential: true,
    services: ['trainer', 'lanista'],
    trainer: { skill: 'blades', maxLevel: 70 },
    // A Thracian-born rudiarius: scars (one across the nose), barefoot on the sand, a long practice stick and his own rudis on the belt.
    appearance: {
      sex: 'male', age: 'middle', build: 'muscular', height: 1.72, skin: '#b07d58',
      hair: { style: 'cropped', color: '#8a8580' }, beard: 'none',
      garments: [{ kind: 'tunica-short', color: '#e2dac6' }, { kind: 'balteus', color: '#3b2a1c' }],
      footwear: 'barefoot', weapon: 'fustis',
    },
    barks: ['Whose foot is that?', 'Elbow! Elbow!', 'Again. …No. Again. And the foot. …And again.', 'Put that down, you’ll hurt the post.', 'Who taught you that? Was it me?'],
    tags: ['gladiator', 'arena-fan', 'rudiarius'],
  },
  {
    id: 'npc-celer',
    name: 'Sextus Attius Celer',
    title: 'Procurator of the Ludus Magnus',
    faction: 'ludus-magnus',
    home: 'lanista',
    schedule: [
      { from: at('h2'), at: 'lanista', activity: 'talk' }, // the office in the barracks block
      { from: at('h6'), at: 'ludus-magnus', activity: 'sleep' }, // offstage
    ],
    dialogue: 'npc-celer',
    disposition: 'neutral',
    essential: true,
    // An equestrian procurator: narrow stripes, a toga, a gold ring; a slave with tablets follows.
    appearance: {
      sex: 'male', age: 'middle', build: 'heavy', height: 1.66, skin: '#ddb48f',
      hair: { style: 'receding', color: '#cfcbc4' }, beard: 'none',
      garments: [{ kind: 'tunica', color: '#efe8d8', clavi: 'narrow', trim: '#5b1f3b' }, { kind: 'toga', color: '#efe8d8' }],
      footwear: 'calcei',
    },
    barks: ['Who’s left this sandal on the accounts?', 'Sign there. No, there. That’s the barley.', 'How much? For sand?'],
    tags: ['official', 'elite', 'dignitas:eques'],
  },
  {
    id: 'npc-hermippus',
    name: 'Hermippus of Cos',
    title: 'Physician of the Ludus',
    faction: 'ludus-magnus',
    home: 'medicus',
    schedule: [
      { from: at('h1'), at: 'medicus', activity: 'stand' },
      { from: at('v1'), at: 'medicus', activity: 'sleep' },
    ],
    dialogue: 'npc-hermippus',
    disposition: 'friendly',
    services: ['healer', 'vendor', 'trainer'],
    vendor: { stock: [{ id: 'fascia', count: 10 }, { id: 'emplastrum', count: 4 }, { id: 'collyrium', count: 2 }, { id: 'posca', count: 6 }], denarii: 150 },
    trainer: { skill: 'medicina', maxLevel: 40 },
    // A Greek physician: the full beard, a long white tunic and an apron, a bronze probe and a bowl of vinegar.
    appearance: {
      sex: 'male', age: 'old', build: 'slight', height: 1.62, skin: '#ddb48f',
      hair: { style: 'receding', color: '#cfcbc4' }, beard: 'full',
      garments: [{ kind: 'tunica-long', color: '#f2eee4' }, { kind: 'apron', color: '#cfc4ad' }],
      footwear: 'soleae',
    },
    barks: ['Next! Bring the bit with you!', 'Don’t pick at it!', 'Look at the door! …There. All done.', 'Shut the curtain, he’s shy.'],
    tags: ['vendor:medicus', 'greek'],
  },
  {
    id: 'npc-successus',
    name: 'Successus',
    title: 'Keeper of the Ludus armory',
    faction: 'ludus-magnus',
    home: 'armory',
    schedule: [
      { from: at('h1'), at: 'armory', activity: 'work' },
      { from: at('h11'), at: 'ludus-cellae', activity: 'sit' },
      { from: at('v1'), at: 'armory', activity: 'sleep' },
    ],
    dialogue: 'npc-successus',
    disposition: 'neutral',
    services: ['vendor'],
    vendor: {
      stock: [
        { id: 'manica-linea', count: 2 }, { id: 'ocrea', count: 2 }, { id: 'ocreae', count: 1 }, { id: 'fasciae', count: 4 }, { id: 'subarmalis', count: 1 },
        { id: 'galea-thraecis', count: 1 }, { id: 'galea-murmillonis', count: 1 }, { id: 'rete', count: 1 },
      ],
      denarii: 400,
    },
    appearance: {
      sex: 'male', age: 'adult', build: 'stocky', height: 1.6, skin: '#8e5e3e',
      hair: { style: 'cropped', color: '#1b1612' }, beard: 'none',
      garments: [{ kind: 'tunica-short', color: '#7a6248' }, { kind: 'apron', color: '#5e4a36' }],
      footwear: 'barefoot',
    },
    barks: ['That’s not where that goes!', 'Seven. Eight. …Seven. Eight.', 'Whose name is this? Is this a name?'],
    tags: ['vendor:lanista', 'servus'],
  },
  {
    id: 'npc-asiaticus',
    name: 'Asiaticus',
    title: 'Summa rudis (chief referee)',
    faction: 'ludus-magnus',
    home: 'ludus-cellae',
    schedule: [
      { from: at('h2'), at: 'ludus-arena-center', activity: 'guard' }, // referees the bouts
      { from: at('h6'), at: 'ludus-cellae', activity: 'sit' },
      { from: at('h8'), at: 'ludus-arena-center', activity: 'guard' },
      { from: at('v1'), at: 'ludus-cellae', activity: 'sleep' },
    ],
    dialogue: 'npc-asiaticus',
    disposition: 'neutral',
    services: ['trainer'],
    trainer: { skill: 'shield', maxLevel: 40 },
    // A retired rudiarius: bald, a white tunic with the referee's two red bands at the hem, a long staff.
    appearance: {
      sex: 'male', age: 'old', build: 'slight', height: 1.65, skin: '#c99a72',
      hair: { style: 'bald', color: '#8a8580' }, beard: 'none',
      garments: [{ kind: 'tunica', color: '#f2eee4', trim: '#9e3b2e' }],
      footwear: 'soleae', weapon: 'fustis',
    },
    barks: ['Apart!', 'One more like that and you’re out!', 'Eighteen wins! …No, that’s him. Who are you?', 'That’s a finger! He’s put a finger up! Stop!'],
    tags: ['rudiarius', 'arena-fan'],
  },
  {
    id: 'npc-pullus',
    name: 'Pullus',
    title: 'Tiro of the Ludus',
    faction: 'ludus-magnus',
    rank: 'tiro',
    home: 'ludus-cellae',
    schedule: gladiatorDay(),
    dialogue: 'npc-ludus-tirones',
    disposition: 'friendly',
    // A free volunteer from Capua, nineteen: a light first beard.
    appearance: {
      sex: 'male', age: 'young', build: 'slight', height: 1.66, skin: '#ddb48f',
      hair: { style: 'cropped', color: '#4a3424' }, beard: 'stubble',
      garments: [{ kind: 'subligaculum', color: '#efe9dc' }, { kind: 'balteus', color: '#5a3c24' }],
      footwear: 'barefoot', weapon: 'gladius', shield: { model: 'scutum', color: '#8e2a1e', emblem: 'wreath' },
    },
    combat: PULLUS_PROFILE,
    barks: ['Sorry!', 'Is that my left?', 'Was that one all right?', 'I’m up! I’m up.'],
    tags: ['gladiator', 'tiro', 'lud01-pullus'],
  },
  {
    id: 'npc-auctus',
    name: 'Auctus',
    title: 'Thraex (veteranus)',
    faction: 'ludus-magnus',
    rank: 'veteranus',
    home: 'ludus-cellae',
    schedule: gladiatorDay(),
    dialogue: 'npc-auctus',
    disposition: 'neutral',
    // Gallic-born, sunburned; high greaves, manica on the right, the griffin-crested thraex helmet for bouts.
    appearance: {
      sex: 'male', age: 'adult', build: 'muscular', height: 1.68, skin: '#ddb48f',
      hair: { style: 'cropped', color: '#6b3a22' }, beard: 'none',
      garments: [{ kind: 'subligaculum', color: '#e2dac6' }, { kind: 'balteus', color: '#3b2a1c' }],
      footwear: 'barefoot',
      armor: { helmet: { kind: 'thraex', crest: '#b3261e', metal: 'bronze' }, manica: 'right', greaves: 'both' },
      weapon: 'sica', shield: { model: 'parmula', color: '#c98b2e', emblem: 'none' },
    },
    combat: AUCTUS_PROFILE,
    barks: ['What? Other ear.', 'That was a good one. Do it again.', 'Eighteen. The rest I don’t remember.', 'My knee says rain.'],
    tags: ['gladiator', 'thraex', 'lud01-auctus'],
  },
  {
    id: 'npc-nereus',
    name: 'Nereus',
    title: 'Retiarius, victor of 31',
    faction: 'ludus-magnus',
    rank: 'palus-secundus',
    home: 'ludus-cellae',
    schedule: gladiatorDay('sit'), // mends nets in the evening
    dialogue: 'npc-nereus',
    disposition: 'neutral',
    essential: true,
    // The retiarius' bare face: no helmet; manica on the left arm, the galerus on the left shoulder.
    appearance: {
      sex: 'male', age: 'adult', build: 'slight', height: 1.75, skin: '#8e5e3e',
      hair: { style: 'curly-short', color: '#1b1612' }, beard: 'none',
      garments: [{ kind: 'subligaculum', color: '#efe9dc' }, { kind: 'balteus', color: '#c98b2e' }],
      footwear: 'barefoot',
      armor: { manica: 'left', greaves: 'left' },
      weapon: 'trident',
    },
    combat: NEREUS_PROFILE,
    services: [],
    trainer: { skill: 'spear', maxLevel: 40 }, // after lud-01 completes (his dialogue gates it)
    barks: ['After you.', 'I do beg your pardon.', 'Has anybody seen the other end of this?', 'Good day, Pullus. Good day, Auctus. After you.'],
    tags: ['gladiator', 'retiarius', 'boss-nereus'],
  },
];

export default npcs;
