/**
 * The people of the first three side quests who stand at station posts (docs/design/world-life.md
 * §4.8, QUESTS I): Primus the coppersmith and his apprentice Felix in the Vicus Tuscus
 * (misc-urna-aenea), Crispina the fence in the Subura (misc-urna-aenea, misc-fur-balnearius),
 * who stays as Rome's fence once the quests are done, and Onesimus the letter-cutter among the tombs
 * outside the Porta Capena (misc-fur-balnearius). Their quest lines are choices in their talk:
 * each is gated on its quest and hands the story to src/quests/content/misc-*.ts through the
 * 'dialogue:node' events of the nodes below (the dialogue id is the keeper's id).
 *
 * Node ids the quests listen for, by keeper:
 *   keeper-tuscus-aerarius          urnaAccept, urnaReturned, urnaNamed, urnaCover
 *   keeper-tuscus-aerarius-felix    felixConfession
 *   keeper-subura-receptatrix       potShow, potBought, potScared, bundleTold
 *   keeper-capena-plumbarius        tabletBought
 */
import { defineLife } from '../../types';
import { completed, notStarted, questVar, stage } from '../../../content/talk';
import type { DialogueChoice, DialogueContext } from '../../../dialogue/types';

const POT = 'misc-urna-aenea';
const BATH = 'misc-fur-balnearius';
const OPENING = 'mq-01-madida-capena';

/** Primus's dialogue, Felix's and Crispina's are in the keepers' own ids. */
export const PRIMUS = 'keeper-tuscus-aerarius';
export const FELIX = 'keeper-tuscus-aerarius-felix';
export const CRISPINA = 'keeper-subura-receptatrix';
export const ONESIMUS = 'keeper-capena-plumbarius';

const at = (c: DialogueContext, s: string) => stage(c, POT) === s;
const potStage = (c: DialogueContext, ...ss: string[]) => ss.includes(stage(c, POT) ?? '');

/** The dyers' boy is standing there too, and has not been asked to keep quiet about Felix. */
const boyTells = (c: DialogueContext) => questVar(c, POT, 'boy') === 'with' && !questVar(c, POT, 'hushed');

const potChoices: DialogueChoice[] = [
  { text: 'Ten denarii. Here.', enabled: (c) => c.denarii() >= 10, goto: 'potBought' },
  { text: 'There’s a hammer cut under the rim. That’s Primus’s mark.', check: { skill: 'rhetoric', difficulty: 40, kind: 'intimidate', label: 'Intimidate', pass: 'potScared', fail: 'potRefused' } },
  { text: '(Leave it. For now.)', end: true },
];

export default defineLife({
  keepers: [
    // ---------------------------------------------------------------- Primus, the coppersmith
    {
      id: PRIMUS,
      district: 'dist-velabrum-boarium',
      station: {
        // A coppersmith's shop on the Vicus Tuscus, between the silk-sellers and the oil. The Vicus
        // Tuscus was a street of shops (Horace, Sat. 2.3.228).
        id: 'st-life-tuscus-aerarius',
        lane: 'vicus-tuscus',
        at: 0.42,
        when: ['salutatio', 'morning', 'afternoon'],
        members: [
          { role: 'artisan', out: -3.4, side: 0, loop: 'work', face: 'out', prop: null, label: 'Coppersmith', barks: 'worker' },
        ],
        dressing: [
          { kind: 'anvil', out: -2.9, side: 0 },
          { kind: 'stall-pots', out: -2.7, side: -1.6 },
        ],
      },
      member: 0,
      name: 'Primus',
      title: 'Coppersmith',
      appearance: {
        sex: 'male', age: 'middle', build: 'heavy', height: 1.66, skin: '#b07d58',
        hair: { style: 'receding', color: '#4a3a2a' }, beard: 'stubble',
        garments: [{ kind: 'tunica-short', color: '#7a6248' }, { kind: 'apron', color: '#5a4632' }],
        footwear: 'barefoot', weapon: 'hammer',
      },
      barks: ['Pots! Pans! Hit one, go on!', 'Listen to that. That’s a good one.', 'Who put that down on the stone?'],
      shop: {
        vendor: 'faber-ferrarius',
        stock: [{ id: 'patina', count: 3 }, { id: 'lucerna', count: 4 }, { id: 'clavus', count: 12 }, { id: 'malleus', count: 1 }],
        purse: 30,
      },
      // He listens: to metal, and to people the same way. Short orders; the pot is "she".
      talk: {
        flow: true,
        greet: 'Wait. Listen to this. …Hear it? There’s a crack in that. You can’t see it, you’d buy it off me tomorrow, and there’s a crack in it.',
        again: ['Listen to that. That’s a good one.', 'Pick it up. Hit it. Go on, hit it!', 'Not on the stone. Put it down on the wood.'],
        topics: [
          { ask: 'How is trade?', say: 'They come in and they look. I say, don’t look at it, hit it! And they won’t. They’re shy.' },
          { ask: 'Who works for you?', say: 'Felix. My sister’s boy. Good hands. He can’t hear a thing.' },
          {
            ask: 'How is she?',
            if: (c) => completed(c, POT),
            say: (c) => (c.flag('felix-named') ? 'Look at her! He’s had the sand on her since it was light.' : 'She’s on a chain. The other end goes round my bed.'),
          },
        ],
        news: 'Any news on the Vicus Tuscus?',
        bye: 'Goodbye.',
        choices: [
          // The offer: a hooked notice and Cerdo's cry bring the player here.
          { text: 'That notice by your shop. You’ve lost a pot?', if: (c) => completed(c, OPENING) && notStarted(c, POT), goto: 'urnaOffer' },
          { text: 'About your pot…', if: (c) => potStage(c, 'start', 'fence'), goto: 'urnaWaiting' },
          { text: '(Put the pot down in front of him.)', if: (c) => at(c, 'return') && c.hasItem('olla-aenea'), goto: 'urnaReturned' },
          { text: 'About who took her…', if: (c) => at(c, 'thief'), goto: 'urnaThief' },
        ],
        nodes: {
          urnaOffer: {
            text: 'She’s this wide! Two handles, and a fortnight’s work. She stood out here in the front where people could see her, with the sun on her, and at the fourth hour I came out and she wasn’t there.',
            choices: [
              { text: 'How do you lose a pot that size?', goto: 'urnaAsk' },
              { text: 'I’ll look for her.', goto: 'urnaAccept' },
              { text: 'Not today.', end: true },
            ],
          },
          urnaAsk: {
            text: 'I was round the back. But I’d have heard her. If he’d knocked her on a doorpost, on a step, on anything, I’d have heard that in the Forum. He must have wrapped her up.',
            choices: [
              { text: 'Who was in the front?', goto: 'urnaFront' },
              { text: 'I’ll look for her.', goto: 'urnaAccept' },
            ],
          },
          urnaFront: { text: 'Felix. He says he didn’t hear anything. Well, he wouldn’t.', choices: [{ text: 'I’ll look for her.', goto: 'urnaAccept' }, { text: 'Not today.', end: true }] },
          urnaAccept: {
            text: 'Sixty-five sesterces, when she’s back. She’s sold, you see. She’s the dyers’, they’ve paid me for her, and every morning they send a boy round to stand there and look at me.',
            end: true,
          },
          urnaWaiting: {
            text: (c) => (at(c, 'start') ? 'Felix was in the front. He’s just there. He’s polishing something that’s clean.' : 'Is that her? …No. That was the smith across the road.'),
            end: true,
          },
          urnaReturned: {
            speaker: 'narrator',
            text: 'He hits her once with the side of his hand, puts his ear down by the rim, and stays there until it has stopped.',
            next: 'urnaHeard',
          },
          urnaHeard: {
            text: (c) =>
              c.flag('urna-road') === 'vigiles'
                ? 'That’s her. The watch have had her, though. They’ve scratched a number on her! Forty, then. I’ve got to pay the watch.'
                : 'That’s her. There’s nothing wrong with her at all. Sixty-five. Count it, I’m no good at that.',
            next: 'urnaThief',
          },
          urnaThief: {
            text: 'Who had her? There’s twenty more for that.',
            choices: [
              { text: 'Felix. He owed money at dice.', goto: 'urnaNamed' },
              { text: 'I never found out.', if: (c) => !boyTells(c), goto: 'urnaCover' },
              { text: 'I never found out.', if: boyTells, goto: 'urnaBoy' },
              { text: 'I’ll tell you later.', end: true },
            ],
          },
          // The dyers' boy has come along, and nobody has asked him not to.
          urnaBoy: { speaker: 'npc-crocus', text: 'It was him! It was Felix! He went past our door with it in a blanket, and I said good morning, and he said good morning!', next: 'urnaNamed' },
          urnaNamed: {
            text: 'Yes. …He told me there was a big man who wanted a nail. I didn’t like the sound of it. I thought, I’ll ask somebody else, and perhaps it’ll be somebody else.',
            next: 'urnaNamed2',
          },
          urnaNamed2: {
            text: 'He’s my sister’s boy. He can polish her, out in the front, every morning till the dyers come. And if people ask him why, he can tell them. Here’s your twenty.',
            end: true,
          },
          urnaCover: { text: 'No. Well, people don’t notice things.', next: 'urnaCover2' },
          urnaCover2: { speaker: 'narrator', text: 'He looks at Felix for a time. Felix goes on polishing a ladle.', end: true },
        },
      },
      period: 'A bronze pot lost from a shop, CIL IV 64 (Pompeii); coppersmiths (aerarii) of the Vicus Tuscus [A, G]. The Vicus Tuscus a street of shops, Hor. Sat. 2.3.228 [A]',
    },
    // ---------------------------------------------------------------- Felix, the apprentice
    {
      id: FELIX,
      district: 'dist-velabrum-boarium',
      station: {
        // The apprentice minds the front 2.6 m up the street from the anvil (a station of his own: the
        // validator wants one keeper per new station).
        id: 'st-life-tuscus-discipulus',
        lane: 'vicus-tuscus',
        at: 0.4275,
        when: ['salutatio', 'morning', 'afternoon'],
        members: [{ role: 'attendant', out: -3.2, side: 0, loop: 'stand', face: 'out', prop: null, label: 'Apprentice' }],
      },
      member: 0,
      name: 'Felix',
      title: 'Coppersmith’s apprentice',
      appearance: {
        sex: 'male', age: 'young', build: 'slight', height: 1.6, skin: '#c4936d',
        hair: { style: 'curly-short', color: '#2a2018' }, beard: 'none',
        garments: [{ kind: 'tunica-short', color: '#b8a98c' }],
        footwear: 'barefoot',
      },
      barks: ['I haven’t touched it.', 'It was like that when I picked it up.', 'Pans! He’s round the back. I’ve been here the whole time.'],
      // He denies things before anybody has said them.
      talk: {
        flow: true,
        greet: 'I’ve been here the whole time. Ask anybody. Did you want a pan?',
        again: ['I haven’t gone anywhere.', 'It was like that when I picked it up.', 'I’m not doing anything. I’m polishing.'],
        topics: [
          { ask: 'Do you like the work?', if: (c) => !completed(c, POT), say: 'Yes! Who says I don’t?' },
          { ask: 'What do you do in the evenings?', if: (c) => !completed(c, POT), say: 'I don’t play dice.' },
          { ask: 'Why are you polishing that?', if: (c) => !!c.flag('felix-named'), say: 'Because I took it. I took it, and I sold it to a woman in a doorway for ten asses. I have to say so to everybody who asks. You’re the ninth.' },
          { ask: 'Did you tell him?', if: (c) => completed(c, POT) && !c.flag('felix-named'), say: 'I’m going to. I was going to this morning, only he was in a good mood.' },
          { ask: 'Your thirty asses are paid.', if: (c) => !!c.flag('felix-debt-paid') && completed(c, POT) && !c.memory.paid, effects: (c) => { c.memory.paid = true; }, say: 'I haven’t got any thirty asses. …Was that you? What did you do that for?' },
        ],
        bye: 'Goodbye.',
        choices: [{ text: 'The missing pot, Felix.', if: (c) => at(c, 'start'), goto: 'felixAsk' }],
        nodes: {
          felixAsk: {
            text: 'I didn’t sell it! I didn’t see it, I mean. A man came in, a big man, and he wanted a nail, and when I looked round it had gone. He had a beard.',
            choices: [
              { text: 'You said you didn’t sell it.', check: { skill: 'rhetoric', difficulty: 25, kind: 'persuade', label: 'Press him', pass: 'felixCracks', fail: 'felixHolds' } },
              { text: 'Thirty asses, at the Silver Pig.', if: (c) => !!c.flag('felix-debt-known'), goto: 'felixCracks' },
              { text: 'How big was he?', goto: 'felixMan', once: true },
              { text: 'I’ll come back.', end: true },
            ],
          },
          felixMan: {
            text: 'As big as the pot! Bigger. I don’t know, I was getting the nail.',
            choices: [
              { text: 'So you sold him a nail.', check: { skill: 'rhetoric', difficulty: 25, kind: 'persuade', label: 'Press him', pass: 'felixCracks', fail: 'felixHolds' } },
              { text: 'Thirty asses, at the Silver Pig.', if: (c) => !!c.flag('felix-debt-known'), goto: 'felixCracks' },
              { text: 'I’ll come back.', end: true },
            ],
          },
          felixHolds: { text: 'I said see. I didn’t see it. You can ask me as often as you like.', end: true },
          felixCracks: {
            text: 'He said he’d send a friend round! For thirty asses! So I put it in a blanket and I walked out with it, and nobody stopped me. All the way across the Forum. People said good morning.',
            next: 'felixConfession',
          },
          felixConfession: {
            text: 'There’s a woman in a doorway in the Argiletum, after the ninth hour. Crispina. She gave me ten asses. And I put the ten on the dice, to make it thirty. …Don’t tell him. I’ll tell him. I’ll do it tomorrow.',
            end: true,
          },
        },
      },
      period: 'Apprentices (discipuli) in the trades; dicing in the popinae, tolerated though illegal (Martial 4.14, 5.84) [A]',
    },
    // ---------------------------------------------------------------- Crispina, the fence
    {
      id: CRISPINA,
      district: 'dist-subura',
      station: {
        // A doorway in the Subura where a woman buys what nobody asks about. Her post is open from
        // the ninth hour (the bath thief's bundle arrives by afternoon), through the evening and
        // the night.
        id: 'st-life-subura-receptatrix',
        lane: 'argiletum',
        at: 0.86,
        when: ['afternoon', 'evening', 'night'],
        members: [{ role: 'citizen', out: -3.3, side: 0, loop: 'lean', face: 'out', prop: null, label: 'Crispina' }],
        dressing: [{ kind: 'stool', out: -2.8, side: 1.2 }],
      },
      member: 0,
      name: 'Crispina',
      title: 'Receiver of odds and ends',
      appearance: {
        sex: 'female', age: 'middle', build: 'average', height: 1.58, skin: '#b88a64',
        hair: { style: 'bun', color: '#3a2c22' },
        garments: [{ kind: 'tunica-long', color: '#6e4e5a' }, { kind: 'palla', color: '#4a3a46' }],
        footwear: 'soleae',
      },
      tags: ['plebs', 'fence'],
      barks: ['Mind the lamps, they’re my aunt’s.', 'It’s all my cousin’s. He’s moving house.', 'You can sit down. Not on that, that’s my uncle’s.'],
      shop: {
        vendor: 'receptator',
        stock: [
          { id: 'vitrum', count: 3 },
          { id: 'vasa-arretina', count: 2 },
          { id: 'argentum', count: 1 },
          { id: 'tali', count: 2 },
          { id: 'cucullus', count: 2 },
        ],
      },
      // Nothing in her doorway was ever bought: it is all family.
      talk: {
        flow: true,
        greet: 'Don’t mind all this, it’s my cousin’s. He’s moving house.',
        again: ['Mind the lamps. They’re my aunt’s.', 'Are you stopping? You can move that, it’s only my uncle’s.', 'It’s a bit full just now. We’ve had a wedding.'],
        topics: [
          { ask: 'What do you buy?', say: 'Buy? I look after things. People have to go away, or there’s been a fire, and they say, Crispina, you’ve got a doorway. I give them a little something so they needn’t worry.' },
          { ask: 'How many cousins have you got?', say: 'Ooh. Thirty? There’s some I’ve only met the once, in the dark.' },
        ],
        news: 'Anything I should hear?',
        bye: 'Goodbye.',
        choices: [{ text: (c) => (questVar(c, POT, 'out') ? 'About that pot.' : 'A coppersmith’s boy sold you a pot. A big one.'), if: (c) => at(c, 'fence'), goto: 'potAsk' }],
        nodes: {
          potAsk: {
            text: (c) => (questVar(c, POT, 'out') ? 'My cousin’s pot? He’s still very fond of it.' : 'Sold me? No, that’s my cousin’s. He cooks for a lot of people.'),
            choices: [
              { text: 'Show me.', if: (c) => !questVar(c, POT, 'out'), goto: 'potShow' },
              ...potChoices,
            ],
          },
          potShow: { speaker: 'narrator', text: 'Somebody indoors pushes it out past her knees. The whole doorway lights up.', next: 'potPrice' },
          potPrice: { text: 'He’d want ten denarii for it. He was brought up with that pot.', choices: potChoices },
          potBought: {
            text: 'Take it by the handles. And if anybody asks you, it’s your cousin’s.',
            effects: (c) => {
              if (c.pay(10)) c.giveItem('olla-aenea');
            },
            end: true,
          },
          potScared: {
            text: 'Is there? He never told me that! You think you know people. Take it, take it, and don’t shout, there’s a man of the watch over the bakery.',
            effects: (c) => c.giveItem('olla-aenea'),
            end: true,
          },
          potRefused: { text: 'A lot of people have hammers.', end: true },
        },
      },
      period: 'Receivers of stolen goods (receptatores) were punished like the thieves (Digest 47.16) [P]; doorway pawnbrokers [G]',
    },
    // ---------------------------------------------------------------- Onesimus, who writes tablets
    {
      id: ONESIMUS,
      district: 'dist-porta-capena',
      station: {
        // A letter-cutter among the first tombs on the Via Appia, 40 m outside the gate (the road
        // is lined with tombs: "siste viator et lege" is painted on one of them).
        id: 'st-life-capena-plumbarius',
        lane: 'via-appia',
        at: 0.02,
        when: ['salutatio', 'morning', 'midday', 'afternoon'],
        members: [{ role: 'artisan', out: 3.4, side: 0, loop: 'work', face: 'in', prop: null, label: 'Letter-cutter' }],
        dressing: [{ kind: 'stool', out: 3.0, side: 1.2 }],
      },
      member: 0,
      name: 'Onesimus',
      title: 'Letter-cutter of the tombs',
      appearance: {
        sex: 'male', age: 'old', build: 'slight', height: 1.6, skin: '#c4986f',
        hair: { style: 'bald', color: '#8a8580' }, beard: 'short',
        garments: [{ kind: 'tunica', color: '#9a8d72' }, { kind: 'apron', color: '#6e644e' }],
        footwear: 'soleae', weapon: 'hammer',
      },
      tags: ['plebs', 'faber', 'dignitas:libertus'],
      barks: ['It’s by the letter.', 'Is that one S or two?', 'He’s run over the edge again.'],
      // He charges by the letter, and counts everything you say.
      talk: {
        flow: true,
        greet: 'Twenty-one. “Good morning, are you open.” Sorry, I count them. It’s an as for four letters, and the little bird is free. Who’s died?',
        again: ['Is it a long name? People have such long names.', 'Who’s died?', 'Don’t sit on that one, it’s wet. He’s only been dead since the Nones.'],
        bye: 'Goodbye.',
        topics: [
          { ask: 'What do people put?', say: 'They come in with a poem. I tell them the price, and it’s “Here lies Marcus.” I did one last week that was just “Well.”' },
          { ask: 'You do curses as well?', say: 'On lead. It’s softer, I do it sitting down. There’s a man who’s had the same neighbour done every year since Domitian. I give him a discount on the name.' },
          { ask: 'Do they work?', say: 'I spelled one wrong once, and a man in Ostia had to go to bed.' },
        ],
        choices: [
          {
            text: 'I want somebody cursed. He has my cloak. (1 den.)',
            if: (c) => stage(c, BATH) === 'choose' && !c.hasItem('defixio-furtum'),
            enabled: (c) => c.denarii() >= 1,
            goto: 'tabletWho',
          },
        ],
        nodes: {
          tabletWho: {
            text: 'Man or woman? I put both. Slave or free, I put both. You don’t want him getting out of it on the wording.',
            choices: [
              { text: 'What does it do?', goto: 'tabletDoes' },
              { text: 'I know his name.', goto: 'tabletName' },
            ],
          },
          tabletName: {
            text: 'Put his name and you only get him. Put “whoever has it” and you get everybody who’s touched it. It’s the same price.',
            next: 'tabletDoes',
          },
          tabletDoes: {
            text: 'He can’t sleep and he can’t sit down till it’s back where it came from. Whoever he is.',
            next: 'tabletBought',
          },
          tabletBought: {
            text: 'There. Push it down the pipe of that round one over there. He was a grocer. He gets through a lot of post.',
            effects: (c) => {
              if (!c.hasItem('defixio-furtum') && c.pay(1)) c.giveItem('defixio-furtum');
            },
            next: 'hub',
          },
        },
      },
      period: 'Curse tablets (defixiones) against bath thieves survive from Bath in Britain, and were put in graves [A, outside Rome]; the Via Appia lined with tombs [A]',
    },
  ],
  // Tryphon's offer of the Hilara reward is a life line in his one ServiceSet, with his haircuts
  // (../services/vendors.ts): one set per NPC. The notices and rumours are in ../rumours/quests-f.ts.
});

