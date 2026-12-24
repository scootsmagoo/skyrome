/**
 * Historical figures who appear in v0.1 (docs/CONTENT.md §2.B, §2.F; GDD §2.5 fixed stars): all
 * essential, never combat targets, their lines opinion rather than invented fact. Juvenal and
 * Apollodorus are present and talkable; Trajan is only ever seen at a distance (the `vig-traianus`
 * vignette stages him: he has no home here, so no ambient system spawns him); the chief Vestal
 * (Cassia Lucilla, an invented name: the Vestals of 113 are unknown) walks with a lictor.
 */
import { at } from '../../content/hours';
import type { NpcDef } from '../types';

const npcs: NpcDef[] = [
  {
    id: 'npc-iuvenalis',
    name: 'Decimus Iunius Iuvenalis',
    title: 'Satirist (Juvenal)',
    home: 'basilica-julia-gradus',
    schedule: [
      { from: at('h2'), at: 'rostra:front', activity: 'stand' }, // heckles the crier
      { from: at('h3'), at: 'basilica-julia-gradus', activity: 'sit' },
      { from: at('h7'), at: 'popina-vici-tusci', activity: 'sit' },
      { from: at('h9'), at: 'baths-titus:front', activity: 'sleep' }, // offstage
      { from: at('v1'), at: 'popina-vici-tusci', activity: 'drunk' },
      { from: at('v2'), at: 'popina-vici-tusci', activity: 'sleep' }, // home to his third-floor cenaculum (offstage)
    ],
    dialogue: 'npc-iuvenalis',
    disposition: 'neutral',
    essential: true,
    // A poor client: a threadbare patched toga over a grey tunic, shaved badly, calcei split at the toe.
    appearance: {
      sex: 'male', age: 'middle', build: 'slight', height: 1.64, skin: '#c99a72',
      hair: { style: 'receding', color: '#8a8580' }, beard: 'stubble',
      garments: [{ kind: 'tunica', color: '#8e8a80' }, { kind: 'toga', color: '#d8cfba' }],
      footwear: 'calcei',
    },
    barks: [
      'That was a chamber pot. That was a whole chamber pot.',
      'Eleven flights. And the roof lets in.',
      'I was up at four to say good morning to him, and he said, who’s that?',
      'He had the turbot. We had the cabbage.',
      'Somebody’s trodden on my foot. Somebody in boots.',
      'I’m not complaining.',
    ],
    tags: ['plebs', 'fixed-star', 'dignitas:civis'],
  },
  {
    id: 'npc-apollodorus',
    name: 'Apollodorus of Damascus',
    title: 'Architect of Trajan’s Forum and Column',
    home: 'forum-trajan',
    // 11 May, the eve of the dedication: at the Column and the carvers' hut all day.
    schedule: [
      { from: at('h1'), at: 'column-trajan:front', activity: 'work' },
      { from: at('h4'), at: 'officina-columnae', activity: 'talk' },
      { from: at('h7'), at: 'basilica-ulpia:front', activity: 'work' },
      { from: at('h10'), at: 'column-trajan:front', activity: 'work' },
      { from: at('v1'), at: 'forum-trajan', activity: 'sleep' }, // offstage, toward the Baths of Trajan
    ],
    dialogue: 'npc-apollodorus',
    disposition: 'neutral',
    essential: true,
    // A Greek-speaking Syrian intellectual: the short beard reads as Greek (GDD §3.6).
    appearance: {
      sex: 'male', age: 'middle', build: 'average', height: 1.67, skin: '#b07d58',
      hair: { style: 'curly-short', color: '#5a4a3a' }, beard: 'short',
      garments: [{ kind: 'tunica-long', color: '#e2dac6' }, { kind: 'lacerna', color: '#a5916c' }],
      footwear: 'calcei',
    },
    barks: ['No, it won’t fall down.', 'Who’s leaned a ladder on that?', 'Which way up did you have the drawing?', 'Don’t sit on the frieze.'],
    tags: ['fixed-star', 'greek', 'elite'],
  },
  {
    id: 'npc-traianus',
    name: 'Imperator Caesar Nerva Traianus Augustus',
    title: 'The Emperor',
    home: 'domus-augustana:front',
    // v0.1-Should (the bible's "Trajan on foot", 11 May h11): down from the palace along the Sacra Via to his forum and back by sunset.
    schedule: [
      { from: at('h11'), at: 'domus-augustana:front', activity: 'patrol', route: ['domus-augustana:front', 'arch-titus:front', 'forum-trajan', 'arch-titus:front', 'domus-augustana:front'] },
      { from: at('v1'), at: 'domus-augustana:front', activity: 'sleep' },
    ],
    dialogue: 'npc-traianus',
    disposition: 'friendly',
    essential: true,
    // Never approachable: ≥ 25 m togate cordon, 24 lictors; overheard lines only (vignette vig-traianus).
    appearance: {
      sex: 'male', age: 'middle', build: 'heavy', height: 1.78, skin: '#c99a72',
      hair: { style: 'cropped', color: '#8a8580' }, beard: 'none',
      garments: [{ kind: 'tunica', color: '#f2eee4' }, { kind: 'toga', color: '#efe8d8', trim: '#5b1f3b' }],
      footwear: 'calcei',
    },
    barks: ['Were you at Sarmizegetusa? Wet, wasn’t it?', 'Let him through, he’s only got a letter.', 'Is there anywhere to sit?', 'It’s very tall.'],
    tags: ['fixed-star', 'scripted', 'cordon-25m', 'elite'],
  },
  {
    id: 'npc-vestalis-maxima',
    name: 'Cassia Lucilla',
    title: 'Virgo Vestalis Maxima',
    home: 'atrium-vestae:front',
    schedule: [
      { from: at('h1'), at: 'temple-vesta:front', activity: 'pray' },
      { from: at('h6'), at: 'atrium-vestae:front', activity: 'sit' },
      { from: at('v1'), at: 'atrium-vestae:front', activity: 'sleep' },
    ],
    dialogue: 'npc-vestalis-maxima',
    disposition: 'neutral',
    essential: true, // sacrosanct
    appearance: {
      sex: 'female', age: 'middle', build: 'slight', height: 1.56, skin: '#ddb48f',
      hair: { style: 'vestal', color: '#4a3424' },
      garments: [{ kind: 'tunica-long', color: '#f2eee4' }, { kind: 'stola', color: '#f1eee6' }, { kind: 'palla', color: '#f2eee4', trim: '#5b1f3b' }],
      footwear: 'calcei',
    },
    barks: ['Who’s watching the fire? Well, somebody should be.', 'You can’t come in here. Not even to look.', 'Mind the ash.'],
    tags: ['elite', 'pious', 'incorruptible', 'vestal'],
  },
  {
    id: 'npc-patron-vettius',
    name: 'Sextus Vettius Crispinus',
    title: 'Senator',
    faction: 'clientela',
    home: 'domus-vettii',
    schedule: [
      { from: at('h1'), at: 'domus-vettii', activity: 'talk' }, // the salutatio
      { from: at('h2'), at: 'curia-julia:front', activity: 'stand' },
      { from: at('h4'), at: 'domus-vettii', activity: 'sit' },
      { from: at('v1'), at: 'domus-vettii', activity: 'sleep' },
    ],
    dialogue: 'npc-patron-vettius',
    disposition: 'neutral',
    essential: true,
    // A patrician of the old school: the broad stripe, a worn old-fashioned toga, calcei with the ivory crescent.
    appearance: {
      sex: 'male', age: 'old', build: 'slight', height: 1.62, skin: '#c99a72',
      hair: { style: 'receding', color: '#cfcbc4' }, beard: 'none',
      garments: [{ kind: 'tunica', color: '#f2eee4', clavi: 'wide', trim: '#5b1f3b' }, { kind: 'toga', color: '#e6dfcf' }],
      footwear: 'calcei',
    },
    barks: ['Whose boy are you? No, don’t tell me.', 'I walked here. They wanted to carry me.', 'Is it the Ides? It’s the Senate if it’s the Ides.'],
    tags: ['elite', 'official', 'dignitas:senator'],
  },
];

export default npcs;
