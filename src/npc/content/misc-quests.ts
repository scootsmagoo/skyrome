/**
 * Givers and players of the v0.1 misc quests (docs/CONTENT.md §2.E, §3.3): the Meta Sudans brawl
 * (Bassulus of the scutarii, Anicetus of the parmularii), Black Beans (Florus the cooper and
 * Thallusa), the Leaning Insula (Iulia Prima, Callistus the rent collector, Dento the aediles'
 * man), What Venus Hides (Ianuarius of the drains, the Rex Cloacae) and the Face on the Column
 * (Antiochus the carver, Moschus the foreman).
 */
import { at, shift } from '../../content/hours';
import { REX_CLOACAE_PROFILE, archetype } from '../../content/profiles';
import type { NpcDef } from '../types';

const npcs: NpcDef[] = [
  // ---------------------------------------------------------------- misc-meta-sudans-rixa
  {
    id: 'npc-bassulus',
    name: 'Bassulus',
    title: 'Butcher, leader of the scutarii',
    home: 'meta-sudans:front',
    schedule: [
      { from: at('h8'), at: 'meta-sudans:front', activity: 'stand' },
      // At the fountain through the first watch (the brawl's window, misc-meta-sudans-rixa, runs to
      // 21:36); then to the Silver Pig.
      { from: at('v2'), at: 'popina-vici-tusci', activity: 'drunk' },
    ],
    dialogue: 'npc-rixa',
    disposition: 'neutral',
    // A cloth painted with a big rectangular shield tied round the arm; blood on the tunic.
    appearance: {
      sex: 'male', age: 'adult', build: 'heavy', height: 1.69, skin: '#b07d58',
      hair: { style: 'cropped', color: '#1b1612' }, beard: 'none',
      garments: [{ kind: 'tunica-short', color: '#9c4a3a' }],
      footwear: 'barefoot',
    },
    combat: archetype('collegium-bruiser', { kit: 0 }, { name: 'Leader of the scutarii' }),
    barks: ['You can sleep under a big shield!', 'He’s married to my sister!', 'Say that again! Say it louder, he’s deaf on that side!'],
    tags: ['plebs', 'arena-fan', 'scutarii'],
  },
  {
    id: 'npc-anicetus',
    name: 'Anicetus',
    title: 'Tanner, leader of the parmularii',
    home: 'meta-sudans:front',
    schedule: [
      { from: at('h8'), at: 'meta-sudans:front', activity: 'stand' },
      // At the fountain through the first watch (the brawl's window, misc-meta-sudans-rixa, runs to
      // 21:36); then to the Silver Pig.
      { from: at('v2'), at: 'popina-vici-tusci', activity: 'drunk' },
    ],
    dialogue: 'npc-rixa',
    disposition: 'neutral',
    // A small square shield painted on a board hung from his neck; stinks of the tannery.
    appearance: {
      sex: 'male', age: 'adult', build: 'slight', height: 1.66, skin: '#8e5e3e',
      hair: { style: 'curly-short', color: '#1b1612' }, beard: 'none',
      garments: [{ kind: 'tunica-short', color: '#7a6248' }],
      footwear: 'barefoot',
    },
    combat: archetype('collegium-bruiser', { kit: 0 }, { name: 'Leader of the parmularii' }),
    barks: ['Auctus had the sun in his eyes!', 'You can see over a small one! See!', 'I’m not shouting! He’s shouting!'],
    tags: ['plebs', 'arena-fan', 'parmularii'],
  },
  // ---------------------------------------------------------------- misc-lemuria-fabae
  {
    id: 'npc-florus',
    name: 'Marcus Tuccius Florus',
    title: 'Cooper of the Velabrum',
    home: 'insula-tuccii',
    schedule: [
      { from: at('v3'), at: 'insula-tuccii', activity: 'pray' }, // the Lemuria rite at midnight
      { from: at('h1'), at: 'insula-tuccii', activity: 'work' }, // hammering hoops
      { from: at('h9'), at: 'popina-vici-tusci', activity: 'sit' },
      { from: at('v1'), at: 'insula-tuccii', activity: 'sleep' },
    ],
    dialogue: 'npc-fabae',
    disposition: 'neutral',
    appearance: {
      sex: 'male', age: 'middle', build: 'stocky', height: 1.64, skin: '#b07d58',
      hair: { style: 'cropped', color: '#8a8580' }, beard: 'none',
      garments: [{ kind: 'tunica-short', color: '#7a6248' }, { kind: 'apron', color: '#5a4632' }],
      footwear: 'barefoot', weapon: 'axe',
    },
    barks: ['Not that one! It’s only just glued!', 'He’d have done it the other way. Well, he’s dead!', 'Thallusa! Where’s my other shoe?'],
    tags: ['plebs', 'pious', 'dignitas:civis'],
  },
  {
    id: 'npc-thallusa',
    name: 'Thallusa',
    title: 'Housekeeper of Florus',
    home: 'insula-tuccii',
    schedule: [
      { from: at('v3', 0.5), at: 'insula-tuccii', activity: 'work' }, // after the rite: gathers the beans
      { from: at('v4'), at: 'compitum-velabri', activity: 'sitGround' }, // feeds her grandchildren
      // By day about his errands: the two of them in his doorway hide him from the street.
      { from: at('h1'), at: 'lacus-velabri', activity: 'work' },
      { from: at('h7'), at: 'pistrinum-velabri', activity: 'talk' },
      { from: at('v1'), at: 'insula-tuccii', activity: 'sleep' },
    ],
    dialogue: 'npc-fabae',
    disposition: 'friendly',
    appearance: {
      sex: 'female', age: 'old', build: 'slight', height: 1.48, skin: '#8e5e3e',
      hair: { style: 'bun', color: '#cfcbc4' },
      garments: [{ kind: 'tunica-long', color: '#7a6248' }],
      footwear: 'barefoot',
    },
    barks: ['It’s on your foot!', 'Not on the wet bit!'],
    tags: ['servus', 'pious'],
  },
  // Her daughter and the daughter's two, under a sheet by the crossroads shrine from the evening to the morning.
  {
    id: 'npc-nebris',
    name: 'Nebris',
    title: 'Freed in March',
    home: 'compitum-velabri',
    schedule: [
      { from: at('h2'), at: 'compitum-velabri', activity: 'sleep' },
      { from: at('h11'), at: 'compitum-velabri', activity: 'sitGround' },
    ],
    dialogue: 'npc-fabae-compitum',
    disposition: 'friendly',
    appearance: {
      sex: 'female', age: 'young', build: 'slight', height: 1.52, skin: '#8e5e3e',
      hair: { style: 'long-tied', color: '#2c2019' },
      garments: [{ kind: 'tunica-long', color: '#6d6152' }],
      footwear: 'barefoot',
    },
    barks: ['Come away from the road.'],
    tags: ['libertus', 'plebs'],
  },
  {
    id: 'npc-nebris-puella',
    name: 'Nebris’s girl',
    home: 'compitum-velabri',
    schedule: [
      { from: at('h2'), at: 'compitum-velabri', activity: 'sleep' },
      { from: at('h11'), at: 'compitum-velabri', activity: 'sitGround' },
    ],
    dialogue: 'npc-fabae-compitum',
    disposition: 'friendly',
    appearance: {
      sex: 'female', age: 'child', build: 'slight', height: 1.1, skin: '#94643f',
      hair: { style: 'long-tied', color: '#2c2019' },
      garments: [{ kind: 'tunica', color: '#8a7a5c' }],
      footwear: 'barefoot',
    },
    barks: ['Seven, eight, nine. One, two…'],
    tags: ['puer', 'plebs'],
  },
  {
    id: 'npc-nebris-puer',
    name: 'Nebris’s boy',
    home: 'compitum-velabri',
    schedule: [
      { from: at('h2'), at: 'compitum-velabri', activity: 'sleep' },
      { from: at('h11'), at: 'compitum-velabri', activity: 'sitGround' },
    ],
    dialogue: 'npc-fabae-compitum',
    disposition: 'friendly',
    appearance: {
      sex: 'male', age: 'child', build: 'slight', height: 1.0, skin: '#94643f',
      hair: { style: 'cropped', color: '#2c2019' }, beard: 'none',
      garments: [{ kind: 'tunica', color: '#7c3a2c' }],
      footwear: 'barefoot',
    },
    barks: ['Is it dinner?'],
    tags: ['puer', 'plebs'],
  },
  // ---------------------------------------------------------------- misc-insula-nutans
  {
    id: 'npc-prima',
    name: 'Iulia Prima',
    title: 'Widow of a stonemason, third floor',
    home: 'insula-nutans',
    schedule: [
      { from: at('h1'), at: 'lacus-velabri', activity: 'work' },
      { from: at('h2'), at: 'insula-nutans', activity: 'work' }, // spins wool on the stair
      { from: at('h8'), at: 'compitum-vici-tusci', activity: 'pray' },
      { from: at('v1'), at: 'insula-nutans', activity: 'sleep' },
    ],
    dialogue: 'npc-prima',
    disposition: 'friendly',
    // A grey palla drawn over the head.
    appearance: {
      sex: 'female', age: 'adult', build: 'slight', height: 1.53, skin: '#c99a72',
      hair: { style: 'veiled', color: '#2a1d14' },
      garments: [{ kind: 'tunica-long', color: '#4f6e6a' }, { kind: 'palla', color: '#8e8a80' }],
      footwear: 'soleae',
    },
    barks: ['Walk on the left. The left!', 'Sh. It’s listening.', 'Who’s over there? Then one of you come back.'],
    tags: ['plebs', 'dignitas:civis'],
  },
  // The other three households of the Leaning Insula (the evacuation counts four with Prima's): minor extras [G].
  {
    id: 'npc-sutor-nutans',
    name: 'Felix the cobbler',
    title: 'Cobbler, ground floor of the Leaning Insula',
    home: 'insula-nutans-taberna',
    schedule: shift('insula-nutans-taberna', 'work', 'h1', 'v2'),
    dialogue: 'npc-nutans-tenants',
    disposition: 'friendly',
    appearance: {
      sex: 'male', age: 'middle', build: 'stocky', height: 1.6, skin: '#b07d58',
      hair: { style: 'receding', color: '#4a3424' }, beard: 'stubble',
      garments: [{ kind: 'tunica-short', color: '#7a6248' }, { kind: 'apron', color: '#5a4632' }],
      footwear: 'barefoot',
    },
    barks: ['Mm. Nails.', 'Left. Left. Left. That’s another left.', 'It’s only plaster.'],
    tags: ['plebs', 'faber', 'dignitas:libertus'],
  },
  {
    id: 'npc-senes-nutans',
    name: 'Fabia',
    title: 'Old tenant of the Leaning Insula (with her husband)',
    home: 'insula-nutans-scalae',
    schedule: shift('insula-nutans-scalae', 'sit', 'h1', 'v2'),
    dialogue: 'npc-nutans-tenants',
    disposition: 'friendly',
    appearance: {
      sex: 'female', age: 'old', build: 'slight', height: 1.48, skin: '#ddb48f',
      hair: { style: 'veiled', color: '#cfcbc4' },
      garments: [{ kind: 'tunica-long', color: '#8e8a80' }, { kind: 'palla', color: '#7a6248' }],
      footwear: 'soleae',
    },
    barks: ['Gnaeus! The lamp!', 'He’s not deaf. He’s resting.', 'Not the third step, dear.'],
    tags: ['plebs', 'dignitas:civis'],
  },
  {
    id: 'npc-syri-nutans',
    name: 'Abdes',
    title: 'Syrian tenant of the Leaning Insula',
    home: 'insula-nutans-tectum',
    schedule: shift('insula-nutans-tectum', 'stand', 'h1', 'v2'),
    dialogue: 'npc-nutans-tenants',
    disposition: 'friendly',
    // A long striped tunic of the Orontes, little Latin; his wife and two children are with him.
    appearance: {
      sex: 'male', age: 'adult', build: 'average', height: 1.68, skin: '#b07d58',
      hair: { style: 'curly-short', color: '#1b1612' }, beard: 'short',
      garments: [{ kind: 'tunica-long', color: '#cc9a35', trim: '#6b3a6e' }],
      footwear: 'soleae',
    },
    barks: ['This is nothing. This is a good floor.', 'In Antioch, the whole street!', 'No, no, eat, there is more.'],
    tags: ['plebs', 'syrian', 'dignitas:peregrinus'],
  },
  {
    id: 'npc-callistus',
    name: 'Callistus',
    title: 'Rent collector of the Leaning Insula',
    home: 'insula-nutans',
    schedule: [
      { from: at('h2'), at: 'insula-nutans', activity: 'work' }, // collects
      { from: at('h5'), at: 'tabernae-aemiliae', activity: 'talk' },
      { from: at('h8'), at: 'popina-vici-tusci', activity: 'drunk' },
      { from: at('v1'), at: 'popina-vici-tusci', activity: 'sleep' },
    ],
    dialogue: 'npc-callistus',
    disposition: 'neutral',
    appearance: {
      sex: 'male', age: 'middle', build: 'heavy', height: 1.67, skin: '#ddb48f',
      hair: { style: 'cropped', color: '#4a3424' }, beard: 'none',
      garments: [{ kind: 'tunica', color: '#f2eee4' }, { kind: 'lacerna', color: '#7a6248' }],
      footwear: 'calcei',
    },
    barks: ['It’s settling.', 'There’s a man coming on market day.', 'You get a better view from over here.'],
    tags: ['servus'],
  },
  {
    id: 'npc-dento',
    name: 'Sextus Furius Dento',
    title: 'Apparitor of the aediles',
    home: 'rostra:front',
    schedule: [
      { from: at('h2'), at: 'rostra:front', activity: 'work' }, // by the aediles' tribunal
      { from: at('h6'), at: 'basilica-julia-gradus', activity: 'sit' },
      { from: at('h7'), at: 'rostra:front', activity: 'patrol', route: ['rostra:front', 'vicus-tuscus', 'forum-boarium', 'vicus-tuscus', 'rostra:front'] }, // markets and weights
      { from: at('v1'), at: 'rostra:front', activity: 'sleep' },
    ],
    dialogue: 'npc-dento',
    disposition: 'neutral',
    // A set of bronze test weights on a cord.
    appearance: {
      sex: 'male', age: 'middle', build: 'average', height: 1.66, skin: '#c99a72',
      hair: { style: 'cropped', color: '#4a3424' }, beard: 'none',
      garments: [{ kind: 'tunica', color: '#f2eee4' }, { kind: 'toga', color: '#efe8d8' }],
      footwear: 'calcei',
    },
    barks: ['Is it down? Then it’s not mine.', 'I’ve only just sat down.', 'No. No. After lunch.'],
    tags: ['official', 'dignitas:civis'],
  },
  // ---------------------------------------------------------------- misc-venus-cloacina
  {
    id: 'npc-ianuarius',
    name: 'Ianuarius',
    title: 'Public slave of the drains',
    home: 'shrine-venus-cloacina:front',
    schedule: [
      { from: at('h1'), at: 'shrine-venus-cloacina:front', activity: 'patrol', route: ['shrine-venus-cloacina:front', 'cloaca-grate-aemiliae', 'basilica-julia-gradus', 'cloaca-maxima-outlet', 'shrine-venus-cloacina:front'] }, // checks grates
      { from: at('h8'), at: 'popina-vici-tusci', activity: 'sit' },
      { from: at('v1'), at: 'popina-vici-tusci', activity: 'sleep' },
    ],
    dialogue: 'npc-ianuarius',
    disposition: 'friendly',
    // Leather leggings to the thigh, a long iron hook and a lantern.
    appearance: {
      sex: 'male', age: 'adult', build: 'stocky', height: 1.61, skin: '#6b4229',
      hair: { style: 'cropped', color: '#1b1612' }, beard: 'none',
      garments: [{ kind: 'tunica-short', color: '#7a6248' }, { kind: 'braccae', color: '#5a4632' }],
      footwear: 'barefoot', weapon: 'torch',
    },
    barks: ['You can come closer!', 'Somebody’s oiled her bolt.', 'Listen to that. That’s the Subura coming through.'],
    tags: ['servus', 'publicus'],
  },
  {
    id: 'npc-rex-cloacae',
    name: 'Saturninus, called Rex Cloacae',
    title: 'King of the Cloaca',
    faction: 'latrones',
    // Lives in the junction chamber of dun-cloaca-maxima (an interior cell): no surface home.
    dialogue: 'npc-rex-cloacae',
    disposition: 'hostile',
    // Pale from the dark, greasy long hair and a full beard (an outcast), a stolen bath toga worn as a cloak, a crown of drain-grate iron.
    appearance: {
      sex: 'male', age: 'middle', build: 'heavy', height: 1.7, skin: '#b07d58',
      hair: { style: 'long-tied', color: '#2a1d14' }, beard: 'full',
      garments: [{ kind: 'tunica', color: '#5a4632' }, { kind: 'palla', color: '#c8bfa8' }],
      footwear: 'barefoot',
      armor: { body: { kind: 'leather' } },
      weapon: 'gladius',
    },
    combat: REX_CLOACAE_PROFILE,
    barks: ['Mind your hair, it drips.', 'Who’s been standing on the carpet?', 'You bow. I said you bow!'],
    tags: ['underworld', 'boss-rex-cloacae', 'dun-cloaca-maxima'],
  },
  // ---------------------------------------------------------------- misc-facies-columnae (v0.1-Could)
  {
    id: 'npc-antiochus',
    name: 'Antiochus of Aphrodisias',
    title: 'Stone carver of the Column’s frieze',
    home: 'officina-columnae',
    schedule: [
      { from: at('v3'), at: 'officina-columnae', activity: 'sleep' },
      { from: at('h1'), at: 'officina-columnae', activity: 'work' },
      { from: at('v1'), at: 'column-trajan:front', activity: 'sitGround' }, // keeps watch over "his" face
    ],
    dialogue: 'npc-antiochus',
    disposition: 'friendly',
    // Marble dust in his curls; a Greek craftsman's short beard; chisels and a drill bow.
    appearance: {
      sex: 'male', age: 'adult', build: 'slight', height: 1.66, skin: '#c99a72',
      hair: { style: 'curly-short', color: '#6a5f55' }, beard: 'short',
      garments: [{ kind: 'tunica-short', color: '#e2dac6' }, { kind: 'apron', color: '#cfc4ad' }],
      footwear: 'barefoot', weapon: 'hammer',
    },
    barks: ['Hold still. No, you moved.', 'Look at that chin. Who’d believe that chin?', 'I need one more ear.'],
    tags: ['greek', 'faber', 'dignitas:peregrinus'],
  },
  {
    id: 'npc-moschus',
    name: 'Moschus',
    title: 'Foreman of the carving crew',
    home: 'column-trajan:front',
    schedule: [
      { from: at('h1'), at: 'column-trajan:front', activity: 'work' },
      { from: at('v1'), at: 'officina-columnae', activity: 'talk' },
      { from: at('v2'), at: 'officina-columnae', activity: 'sleep' },
    ],
    dialogue: 'npc-moschus',
    disposition: 'neutral',
    appearance: {
      sex: 'male', age: 'middle', build: 'heavy', height: 1.64, skin: '#ddb48f',
      hair: { style: 'receding', color: '#8a8580' }, beard: 'none',
      garments: [{ kind: 'tunica-short', color: '#cfc4ad' }],
      footwear: 'soleae', weapon: 'hammer',
    },
    barks: ['Same height! All of them!', 'Who gave that one a smile?', 'It’s a spear.'],
    tags: ['faber', 'dignitas:libertus'],
  },
];

export default npcs;
