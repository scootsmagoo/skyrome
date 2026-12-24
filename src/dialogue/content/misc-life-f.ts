/**
 * Dialogue of the first three phase-2 side quests (docs/design/world-life.md §4.8, QUESTS I). The
 * keepers' own lines (Primus, Felix, Crispina) are in src/life/data/keepers/quests-f.ts; these are
 * the other people. The quests react to node ids:
 *
 *   npc-fuscus-carcerum          fuscusLead                                   misc-hilara
 *   misc-hilara-tryphon          hilaraReturned (Tryphon takes the dog)       misc-hilara
 *   npc-cnaeus-aleator           cnaeusDebt, cnaeusPay                        misc-urna-aenea
 *   npc-crocus                   cHandle, cHome, hEast, hNo, wHush            misc-urna-aenea
 *   npc-optio-vigilum            reportPotDone                                misc-urna-aenea
 *   dlg-bath-nicanor             sabShrug, sabFight, sabPaid                  misc-fur-balnearius
 *   dlg-bath-boy                 boyDone                                      misc-fur-balnearius
 *   dlg-bath-crispina            bundleTold, bWho, bOwnPaid                   misc-fur-balnearius
 *   dlg-bath-optio               reportSabinusDone                            misc-fur-balnearius
 */
import { person } from '../../content/people';
import { objectiveDone, questVar, rotate, stage } from '../../content/talk';
import { hilaraNear } from '../../quests/content/misc-hilara';
import { givesAway } from '../../quests/play';
import { defineDialogue, type DialogueContext } from '../types';

const HILARA = 'misc-hilara';
const POT = 'misc-urna-aenea';
const BATH = 'misc-fur-balnearius';
const TRYPHON = 'npc-tryphon';

const inStage = (c: DialogueContext, quest: string, ...stages: string[]) => stages.includes(stage(c, quest) ?? '');
/** Felix's debt at the dice: 30 asses, in denarii. */
const DEBT = 30 / 16;

// ------------------------------------------------------------------ Fuscus at the Inn at the Starting Gates

const fuscus = person({
  id: 'npc-fuscus-carcerum',
  greet: '(A thin lad with straw in his hair and a bucket in each hand.) Salve! Horses? Fuscus. I feed them, I water them, I clean up after them. Mind the dung. The Greens’ colts are kicking and the Reds’ are sulking, so it’s a normal day.',
  topics: [
    { ask: 'What goes on behind the starting gates?', say: 'Stalls, straw, a smell you stop noticing, and a hundred men who each know exactly how to win a race. At night the stray dogs come for the scraps. We throw things. They come anyway.' },
    { ask: 'Do the chariot teams stay here?', say: 'The four factions have their stables out beyond the walls. Here we only keep the colts that are being tried, and a few old horses that nobody has the heart to send away.' },
  ],
  news: 'Any word from the Circus?',
  choices: [
    {
      text: 'I’m looking for a lost dog: a big Molossian bitch, Hilara. Seen her?',
      if: (c) => inStage(c, HILARA, 'start'),
      goto: 'fuscusLead',
    },
    {
      text: 'About that Molossian bitch…',
      if: (c) => inStage(c, HILARA, 'hunt', 'follow'),
      goto: 'fuscusAgain',
    },
  ],
  nodes: {
    fuscusLead: {
      text: 'The big Molossian with the bronze bulla at her neck? I know her! She runs with the stray pack behind the gates, the yard just there where the straw goes. But not by day: at dusk they come out, all four of them, when the stable-lads go to supper. She’ll go to no one. Not to me, and I’ve tried with a bucket of scraps. But a sausage, a good smoked one, from the cook-shops: that she’ll take from a stranger’s hand. And nothing else.',
      next: 'hub',
    },
    fuscusAgain: {
      text: 'Dusk, in the yard behind the gates, and bring a sausage. A big smoked one: the cook-shops under the Circus arches sell them. Don’t run at her, she won’t follow if you run.',
      next: 'hub',
    },
  },
});

// ------------------------------------------------------------------ Tryphon takes the dog (Hilara's return)

const hilaraReturn = defineDialogue({
  id: 'misc-hilara-tryphon',
  npcs: [TRYPHON],
  priority: 70,
  start: (c) => {
    const p = c.game.player?.position;
    return stage(c, HILARA) === 'follow' && p && hilaraNear(c.game, p.x, p.z, 14) ? 'returned' : '';
  },
  nodes: {
    returned: {
      text: '(Tryphon looks up from his razor, then at what is trotting at your heel, and the razor goes into the customer’s neck, almost.) By every god of the crossroads! Hilara! Hilara, you ungrateful animal!',
      choices: [{ text: 'She was in the yard behind the starting gates. She took a sausage.', goto: 'hilaraReturned' }],
    },
    hilaraReturned: {
      text: '(He kneels, takes her great head in both hands and tells her what he thinks of her, at some length.) The aedile’s man will be beside himself. Twenty sesterces, as the notice says, and a promise besides: you’ll never pay for a shave in Rome while this razor holds. Hilara, say thank you. No. Of course not.',
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Cnaeus, who dices at the Silver Pig

const cnaeus = person({
  id: 'npc-cnaeus-aleator',
  // Everything is odds to him.
  flow: true,
  greet: 'Two to one you’re not here to play. …Look at your shoes. Four to one.',
  again: ['Evens you sit down.', 'It’s cold, this wall. I had three to one it would be.', 'Don’t stand in the light, I can’t see what I’ve lost.'],
  topics: [
    { ask: 'Do you win?', say: 'One time in three. I’ve told my wife that, I’ve shown her with beans. She says, which time is this?' },
    { ask: 'Who plays here?', say: 'Carters, bakers’ boys. There was a priest. Seven to one against, a priest, and in he came.' },
  ],
  bye: 'Goodbye.',
  news: 'Heard anything on the street?',
  choices: [
    {
      text: 'Does a coppersmith’s boy play here?',
      if: (c) => inStage(c, POT, 'start') && !c.flag('felix-debt-known'),
      goto: 'cnaeusDebt',
    },
    {
      text: 'Felix’s debt: thirty asses. I’ll settle it. (30 as)',
      if: (c) => !!c.flag('felix-debt-known') && !c.flag('felix-debt-paid') && inStage(c, POT, 'start', 'fence', 'return', 'thief'),
      enabled: (c) => c.denarii() >= DEBT,
      goto: 'cnaeusPay',
      effects: (c) => {
        if (c.pay(DEBT)) c.setFlag('felix-debt-paid', true);
      },
    },
  ],
  nodes: {
    cnaeusDebt: {
      text: 'Felix? He owes me thirty asses. He came in on the Nones with ten, and I’d have taken ten. I had it in my hand! And he says, double or nothing.',
      effects: (c) => c.setFlag('felix-debt-known', true),
      next: 'cnaeusDebt2',
    },
    cnaeusDebt2: { text: 'It was nothing.', next: 'hub' },
    cnaeusPay: { text: 'Thirty. I’d have given twenty to one against that. What’s the matter with you? Are you his mother?', next: 'hub' },
  },
});

// ------------------------------------------------------------------ the optio of the vigiles

const optio = person({
  id: 'npc-optio-vigilum',
  // He joined for the fires. It is always something else.
  flow: true,
  greet: 'Is it a fire? …No. You’d be out of breath. Theft or complaint, then. If it’s a complaint, there’s a bench.',
  again: ['Is it a fire?', 'Can you smell that? …No, it’s supper.', 'If it’s a complaint, there’s a bench.'],
  topics: [
    { ask: 'How do you keep watch?', say: 'We walk about and we smell the doors. Seven cohorts of us. Last night I smelled four hundred doors and it was onions.' },
    { ask: 'Do you hear cases?', say: 'The prefect hears them, in the morning. I only write them down. I didn’t join to write things down. We’ve got a pump! It needs six men! It’s been out twice.' },
  ],
  bye: 'Goodbye.',
  news: 'What’s the night been like?',
  choices: [
    {
      text: 'There’s a stolen pot in a doorway in the Argiletum.',
      if: (c) => inStage(c, POT, 'fence'),
      goto: 'reportPot',
    },
  ],
  nodes: {
    reportPot: { text: 'What’s it made of? …Bronze. Well, that won’t burn. All right, all right, we’ll go and get it.', next: 'reportPot2' },
    reportPot2: { speaker: 'narrator', text: 'Two men go off with a sack and a lamp. They come back with the pot between them and somebody’s supper in it.', next: 'reportPotDone' },
    reportPotDone: {
      text: 'She says it’s her cousin’s. They all say that. We’ve put a number on it, so it’ll be a bit less for the owner, tell him. You’ll have to carry it. The men have got to be back, in case.',
      end: true,
    },
  },
});

// ------------------------------------------------------------------ The Bronze Pot: the dyers' boy

/** Crispina, with the player's hand on the pot. */
const caught = defineDialogue({
  id: 'urna-caught',
  npcs: [],
  start: () => 'p0',
  nodes: {
    p0: {
      text: 'Put him down! Put it down, I mean. That’s my cousin’s!',
      choices: [
        { text: 'Ten denarii. Here.', enabled: (c) => c.denarii() >= 10, goto: 'potBought' },
        { text: 'Which cousin?', goto: 'which' },
        { text: '(Put it down.)', end: true },
      ],
    },
    which: { text: 'The one with the pot!', end: true },
    potBought: {
      text: 'You only had to ask. Take it by the handles.',
      effects: (c) => {
        if (c.pay(10)) c.giveItem('olla-aenea');
      },
      end: true,
    },
  },
});

const headed = (c: DialogueContext) => !!questVar(c, POT, 'head');

/** Crocus has been sent to look at Primus every morning. He talks to the player and to the whole street. */
const crocus = defineDialogue({
  id: 'npc-crocus',
  npcs: ['npc-crocus'],
  priority: 60,
  start: (c) => (stage(c, POT) !== 'return' ? 'idle' : questVar(c, POT, 'boy') === 'with' ? 'w0' : headed(c) ? 'h0' : 'c0'),
  nodes: {
    c0: {
      text: 'That’s ours! That’s our pot! Look, everybody, that’s it! They’ve got it!',
      choices: [
        { text: 'I’m taking it back to Primus.', goto: 'c1' },
        { text: 'What pot?', goto: 'c1b' },
      ],
    },
    c1: { text: 'Are you? Felix said that! He came past our door with it in a blanket, and I said, is that our pot, and he said, I’m just taking it back.', next: 'c2' },
    c1b: { text: 'That’s what Felix said! He came past our door with it in a blanket, and I said, is that our pot, and he said, what pot?', next: 'c2' },
    c2: {
      text: 'And I believed him! They sent me round to Primus every morning after that. They said, don’t come home without a pot. I’ve been sleeping in the wool.',
      choices: [
        { text: 'Take the other handle.', goto: 'cHandle' },
        { text: 'Go home.', goto: 'cHome' },
      ],
    },
    cHandle: { text: 'Can I? Can I really? Mind out, everybody! Mind your backs! Dyers!', end: true },
    cHome: { text: 'I can’t! I’ve told everybody now!', end: true },
    // The player has it on their head.
    h0: { text: 'Have you seen anybody with a pot? A big one, a bronze one. It’s about as big as… That’s a funny hat.', choices: [{ text: 'It’s from the East.', goto: 'hEast' }, { text: 'No. No pots.', goto: 'hNo' }] },
    hEast: { text: 'Is it? It’s very shiny. I like it. …Well, if you do see one.', end: true },
    hNo: { text: 'No. Nobody has. I’ve asked everybody in this street twice.', end: true },
    // On the way, one on each handle.
    w0: {
      text: 'Is it heavy at your end? It isn’t at mine.',
      choices: [
        { text: 'Don’t say anything about Felix.', if: (c) => !questVar(c, POT, 'hushed'), goto: 'wFelix' },
        { text: 'Lift, then.', end: true },
      ],
    },
    wFelix: {
      text: 'Why not? He said good morning to me!',
      choices: [
        { text: 'You can carry it in by yourself. In front of everybody.', goto: 'wHush' },
        { text: 'He owes money.', goto: 'wOwes' },
      ],
    },
    wOwes: { text: 'So do I! I owe four asses to a man with a dog, and I didn’t take anybody’s pot!', choices: [{ text: 'You can carry it in by yourself. In front of everybody.', goto: 'wHush' }, { text: 'Never mind.', end: true }] },
    wHush: { text: 'By myself? With both handles? …All right. I won’t say a word. I’ll just walk in with it.', end: true },
    idle: { text: (c) => rotate(c, '_crocus', ['We’ve got it! It’s ours! You can come and look at it, it’s full of blue.', 'Mind my hands, they come off on people.', 'I slept in a bed!']), end: true },
  },
});

// ------------------------------------------------------------------ The Bath Thief: Nicanor and his tickets

/** Nicanor away from the quest: a man with a system. */
const sabinus = person({
  id: 'npc-sabinus-capsarius',
  greet: (c) =>
    c.flag('bath-curse-ending')
      ? 'Don’t come close. It’s a fever. Three days I’ve had it, and I’ve eaten nothing I didn’t cook.'
      : 'You’re going in, so you get a ticket. You’re not coming out, or you’d have one. Name, garment, peg.',
  again: ['Which number?', 'Wet ones go on the low pegs.', 'I had a man yesterday with no ticket and no cloak. What am I supposed to do with that?'],
  topics: [
    { ask: 'How does it work?', say: 'You give me the cloak, I give you the number of the peg. You come out, you give me the number, I give you the cloak. Before me they just pointed.' },
    { ask: 'And if the cloak has gone?', if: (c) => !c.flag('bath-ending'), say: 'Then you’ve still got the ticket.' },
    { ask: 'Lost any cloaks lately?', if: (c) => c.flag('bath-ending') === 'confront', say: 'Not one. I’ve had to put up more pegs. I don’t know where they all go home to.' },
    { ask: 'What did you do?', if: (c) => !!c.flag('bath-curse-ending'), say: 'I hang things up! That’s all I do! I’ve hung up two hundred cloaks a day for nine years.' },
  ],
  bye: 'Never mind.',
});

const stolen = (c: DialogueContext) => !!c.flag('bath-stolen-cloak');

const nicanor = defineDialogue({
  id: 'dlg-bath-nicanor',
  npcs: ['npc-sabinus-capsarius'],
  priority: 60,
  start: (c) => {
    const s = stage(c, BATH);
    if (s === 'start') return stolen(c) ? 'n0' : 'n0b';
    if (s === 'watch') return 'nWatch';
    if (s === 'follow' || s === 'lost') return 'nBusy';
    if (s === 'choose') return 'a0';
    return '';
  },
  nodes: {
    // The player's cloak is gone.
    n0: {
      text: 'Ticket.',
      choices: [
        { text: 'You never gave me one.', goto: 'nNone' },
        { text: 'My cloak’s gone.', goto: 'nGone' },
      ],
    },
    nGone: {
      text: 'Gone from which peg?',
      choices: [
        { text: 'That one.', goto: 'nPeg' },
        { text: 'I don’t know. You hung it up.', goto: 'nNone' },
      ],
    },
    nPeg: { text: 'Thirty-one.', next: 'nPeg2' },
    nPeg2: { speaker: 'narrator', text: 'He runs his finger down a wax tablet and turns it round to show you.', next: 'nPeg3' },
    nPeg3: { text: 'Thirty-one’s down here as empty. And it is. So that’s right.', next: 'nOffer' },
    nNone: { text: 'Then you didn’t leave a cloak. I give a ticket for every cloak.', choices: [{ text: 'I came in with a cloak.', goto: 'nCame' }, { text: 'Then look on the pegs.', goto: 'nPeg' }] },
    nCame: { text: 'People do think so. It’s the hot room.', next: 'nOffer' },
    nOffer: {
      text: 'Look, do you want fourteen? Fourteen’s been here since the Kalends and nobody’s come. It’s good and thick.',
      choices: [
        { text: 'It isn’t mine.', goto: 'nNot' },
        { text: 'What happens when fourteen comes back?', goto: 'nWhen', once: true },
        { text: 'Yes. Give me fourteen.', goto: 'nFourteen' },
      ],
    },
    nWhen: { text: 'He’ll want a ticket. Have you got a better idea?', next: 'nOffer' },
    nNot: { text: 'No, but it’s a cloak. You came in with a cloak, you go out with a cloak. I don’t see what else I can do.', next: 'sabShrug' },
    nFourteen: {
      text: 'Make your mark there. No, under “fourteen”. That’s you now.',
      effects: (c) => {
        if (!c.hasItem('sagum-peg-xiv')) c.giveItem('sagum-peg-xiv');
      },
      next: 'sabShrug',
    },
    // The player has only read the notice.
    n0b: {
      text: 'You’re going in, so you get a ticket. Name, garment, peg.',
      choices: [{ text: 'I read a notice about your cloaks.', goto: 'nNotice' }],
    },
    nNotice: { text: 'I’ve asked them to take that down. It’s one a day. I hang up two hundred.', choices: [{ text: 'Where does the one go?', goto: 'sabShrug' }] },
    sabShrug: { text: 'They come in with a cloak and they go out without one. I don’t know what they do in there.', end: true },

    nWatch: { text: 'Are you going in or coming out? You can’t just stand. I’ve got no peg for standing.', end: true },
    nBusy: { text: 'The boy? He’s taken the washing. He’ll be an hour.', end: true },

    // Facing him.
    a0: {
      text: 'Ticket.',
      choices: [
        { text: '(Put the bundle on his table.)', if: (c) => c.hasItem('fascis-palliorum'), goto: 'aBundle' },
        {
          text: '(Put six denarii on his table, one at a time.)',
          if: (c) => !!c.flag('bath-paid'),
          enabled: (c) => c.denarii() >= 6,
          goto: 'aSix',
          effects: (c) => {
            c.pay(6);
          },
        },
        { text: 'Your boy carries a cloak a day to a doorway off the Argiletum.', goto: 'sabAccuse' },
        { text: 'I want my cloak. I’m not asking.', goto: 'sabFight' },
        { text: '(Leave it.)', end: true },
      ],
    },
    aBundle: { speaker: 'narrator', text: 'He looks at the towel. He counts the cloaks without touching them. He looks at the note, and puts his hand over it.', next: 'sabConfesses' },
    aSix: { speaker: 'narrator', text: 'He puts out his hand for them as he does every day, and stops with the hand out.', next: 'aSix2' },
    aSix2: { text: 'Who gave you those?', choices: [{ text: 'She says no more with holes in.', goto: 'sabConfesses' }] },
    sabAccuse: {
      text: 'Which boy?',
      choices: [
        { text: 'That one. Shall I ask him, or shall the watch?', check: { skill: 'rhetoric', difficulty: 40, kind: 'persuade', label: 'Confront', pass: 'sabConfesses', fail: 'sabDenies' } },
        { text: '(Leave it.)', end: true },
      ],
    },
    sabDenies: { text: 'That’s the washing. It goes out dirty and it comes back clean. It’s the coming back that takes the time.', end: true },
    sabConfesses: {
      text: 'It’s one a day. I never take a man’s twice, unless he’s rude.',
      choices: [
        { text: 'Where’s mine?', if: stolen, goto: 'sabWhere' },
        { text: 'Who has the last one?', if: (c) => !stolen(c), goto: 'sabWhere' },
      ],
    },
    sabWhere: { text: 'An optio of the watch bought it. He has it on every night, it’s been cold.', choices: [{ text: 'Get it back.', goto: 'sabBack' }] },
    sabBack: { text: 'You want me to go to an optio of the watch and tell him that his cloak is stolen.', choices: [{ text: 'Yes.', goto: 'sabGoes' }, { text: 'I could tell him myself.', goto: 'sabGoes' }] },
    sabGoes: { speaker: 'narrator', text: 'He goes. It takes him most of an hour. He comes back with the cloak over his arm, and no sandals.', next: 'sabPaid' },
    sabPaid: { text: 'He wanted something for it. Here. And five for your trouble, and we’ll say that it was on the wrong peg.', end: true },
    sabFight: { text: 'I’ll call the watch! No. Wait. I won’t.', end: true },
  },
});

// ------------------------------------------------------------------ The Bath Thief: the boy

const boy = defineDialogue({
  id: 'dlg-bath-boy',
  npcs: ['npc-servus-balnei'],
  priority: 60,
  start: (c) => {
    if (stage(c, BATH) === 'own') return 'b0';
    if (c.flag('bath-boy-desk')) return 'bDesk';
    if (stage(c, BATH) === 'follow') return 'g0';
    return 'bErrand';
  },
  nodes: {
    bErrand: { text: 'I can’t stop. He knows how long it takes.', end: true },
    // Caught.
    g0: { speaker: 'narrator', text: 'He has shut his eyes. When nothing happens he opens one of them.', next: 'g1' },
    g1: {
      text: 'They’ll say it was me. It’s always the boy.',
      choices: [
        { text: 'Who sent you?', goto: 'g2' },
        { text: 'What do you get for it?', goto: 'gGet' },
      ],
    },
    gGet: { text: 'I get to work upstairs. The last boy’s on the furnace.', next: 'g2' },
    g2: {
      text: 'He takes them off the pegs, and I take them to the lady in the doorway, up past the dice. She gives me six and I give him six.',
      choices: [
        { text: 'I’ll take the bundle.', goto: 'gGive' },
        { text: 'Go on, then. You never saw me.', goto: 'gGo' },
      ],
    },
    gGive: {
      text: 'You can’t go like that. She won’t know you if you look like somebody. You want a tunic and nothing else, like me. And she’ll give you six.',
      effects: (c) => {
        if (!c.hasItem('fascis-palliorum')) c.giveItem('fascis-palliorum');
      },
      end: true,
    },
    gGo: { text: 'I did, though. Can I say that I didn’t?', end: true },
    // The day after Nicanor lost his own.
    b0: { text: 'You don’t need a ticket. I know whose is whose.', choices: [{ text: 'Where’s Nicanor?', goto: 'b1' }] },
    b1: { text: 'Somebody had his cloak. Off peg one! He went to the watch about it, and they asked him if he knew where they should look.', choices: [{ text: 'What did he say?', goto: 'b2' }] },
    b2: { text: 'He told them the door. He told them what she’d ask for it.', next: 'b3' },
    b3: { speaker: 'narrator', text: 'He goes along the pegs to thirty-one and comes back with your cloak.', next: 'boyDone' },
    boyDone: { text: 'It came back with the watch. They had it there already.', end: true },
    bDesk: {
      text: (c) => rotate(c, '_desk', ['You don’t need a ticket. I know whose is whose.', 'He’s on the furnace. I go down and see him.', 'That’s the green one with the pin. She’s in till the tenth hour.', 'Nobody’s lost one. I just give them back.']),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ The Bath Thief: Crispina's doorway

/** What she sees that no bath boy has. */
const SOMEBODY: Record<string, string> = {
  cloak: 'I don’t know you. That’s a good cloak you’ve got on, and people with a cloak don’t carry washing.',
  body: 'I don’t know you. What’s that you’ve got on, for carrying washing?',
  head: 'I don’t know you. Nobody puts a hat on to carry washing.',
  mainHand: 'I don’t know you. What’s that on your belt, for carrying washing?',
  offHand: 'I don’t know you. What’s that you’ve got there, for carrying washing?',
};

const doorway = defineDialogue({
  id: 'dlg-bath-crispina',
  npcs: ['keeper-subura-receptatrix'],
  priority: 65,
  start: (c) => {
    const s = stage(c, BATH);
    const later = Number(c.memory._bathLater ?? -1) > c.game.time.totalHours;
    if (s === 'lost') return later ? '' : 'bLost';
    if (s !== 'choose' || later) return '';
    if (c.hasItem('paenula-nicanoris')) return 'bOwn';
    if (c.hasItem('fascis-palliorum')) {
      if (givesAway(c.game)) return 'bWhoAreYou';
      return c.memory._bathSeen ? 'bAgain' : 'bBoy';
    }
    return objectiveDone(c, BATH, 'who') || c.memory._bathTold ? '' : 'bAsk';
  },
  nodes: {
    // The player has the bundle and looks like nobody.
    bBoy: {
      text: 'You’re late. Where’s the other one?',
      choices: [
        { text: 'Ill.', goto: 'bIll' },
        { text: '(Say nothing. Hold out the bundle.)', goto: 'bCount' },
      ],
    },
    bIll: { text: 'He looked ill. Give it here.', next: 'bCount' },
    bAgain: {
      text: 'You were here just now, with your nose in the air.',
      choices: [{ text: 'That was my master.', goto: 'bMaster' }, { text: '(Hold out the bundle.)', goto: 'bCount' }],
    },
    bMaster: { text: 'He should send you first, then. Give it here.', next: 'bCount' },
    bCount: { speaker: 'narrator', text: 'She holds the brown one up to the light and puts a finger through it.', next: 'bPay' },
    bPay: {
      text: 'Tell him no more with holes. And I’ve still got the yellow one, tell him. Nobody will be seen in it. That’s his six.',
      effects: (c) => {
        if (c.takeItem('fascis-palliorum')) {
          c.receive(6);
          c.setFlag('bath-paid', true);
        }
      },
      choices: [
        { text: 'Who had the last one? He wants to know.', goto: 'bWho' },
        { text: '(Go.)', end: true },
      ],
    },
    // The player has the bundle and looks like somebody.
    bWhoAreYou: {
      text: (c) => SOMEBODY[givesAway(c.game) ?? 'cloak'],
      effects: (c) => {
        c.memory._bathSeen = true;
      },
      choices: [
        {
          text: '(Put it down in front of her anyway.)',
          goto: 'bCheap',
        },
        { text: '(Take it away again.)', end: true },
      ],
    },
    bCheap: {
      text: 'Three denarii, then, and you found it in the road.',
      choices: [
        {
          text: 'I found it in the road.',
          goto: 'bAsk2',
          effects: (c) => {
            if (c.takeItem('fascis-palliorum')) c.receive(3);
          },
        },
        { text: '(Take it away again.)', end: true },
      ],
    },
    bAsk2: { text: 'You did. Is there something else?', choices: [{ text: 'Who bought the last one?', goto: 'bWho' }, { text: 'No.', end: true }] },
    // Asked straight out.
    bAsk: {
      text: 'I’m only leaning. It’s my door.',
      choices: [
        { text: 'Nicanor’s boy brought you a cloak this week. Who bought it?', goto: 'bWho' },
        {
          text: 'I came about something else.',
          end: true,
          effects: (c) => {
            c.memory._bathLater = c.game.time.totalHours + 0.5;
          },
        },
      ],
    },
    bWho: {
      text: 'An optio of the watch. He asked me if it was stolen, and I said no. He was so pleased.',
      effects: (c) => {
        c.memory._bathTold = true;
      },
      end: true,
    },
    // Nobody was followed anywhere.
    bLost: {
      text: 'I’m only leaning. It’s my door.',
      choices: [
        { text: 'A boy came by with a bundle.', goto: 'bBoys' },
        {
          text: 'I came about something else.',
          end: true,
          effects: (c) => {
            c.memory._bathLater = c.game.time.totalHours + 0.5;
          },
        },
      ],
    },
    bBoys: {
      text: 'It’s a street. Boys come by.',
      choices: [
        { text: 'This one was carrying washing from the Titus.', goto: 'bundleTold' },
        { text: '(Look at the row of cloaks behind her.)', goto: 'bRow' },
      ],
    },
    bRow: { speaker: 'narrator', text: 'Eleven cloaks. Each has a ticket of the Baths of Titus on it. She moves along the doorway until she is in front of them.', next: 'bundleTold' },
    bundleTold: { text: 'Nicanor’s boy, then. If you knew, why did you ask? It’s one a day and he’s never once been early.', next: 'bWho' },
    // Nicanor's own cloak.
    bOwn: {
      speaker: 'narrator',
      text: 'She feels the cloth between two fingers. She turns the hem over and feels it again.',
      next: 'bOwn2',
    },
    bOwn2: {
      text: 'Now this is wool. Where’s he been keeping this?',
      choices: [
        { text: 'Peg one.', goto: 'bOwnPaid' },
        { text: '(Take it back.)', end: true },
      ],
    },
    bOwnPaid: {
      text: 'You tell him I’ll have all he’s got off peg one.',
      effects: (c) => {
        if (c.takeItem('paenula-nicanoris')) c.receive(9);
      },
      end: true,
    },
  },
});

// ------------------------------------------------------------------ The Bath Thief: the optio

const report = defineDialogue({
  id: 'dlg-bath-optio',
  npcs: ['npc-optio-vigilum'],
  priority: 65,
  start: (c) => (stage(c, BATH) === 'choose' && !(Number(c.memory._bathLater ?? -1) > c.game.time.totalHours) ? 'o0' : ''),
  nodes: {
    o0: {
      speaker: 'narrator',
      text: (c) => (stolen(c) ? 'The optio of the watch is wearing your cloak.' : 'The optio of the watch has a bath ticket hanging from the hem of his cloak.'),
      next: 'o1',
    },
    o1: {
      text: 'Fire, theft or complaint? If it’s a complaint, there’s a bench.',
      choices: [
        { text: 'Theft.', goto: 'oTheft' },
        { text: 'That’s my cloak.', if: stolen, goto: 'oMine' },
        {
          text: 'It can wait.',
          end: true,
          effects: (c) => {
            c.memory._bathLater = c.game.time.totalHours + 0.5;
          },
        },
      ],
    },
    oTheft: { text: 'Good. What’s gone?', choices: [{ text: 'A cloak. From the Baths of Titus.', goto: 'oWrite' }] },
    oWrite: { text: 'We get a lot of those. Describe it.', choices: [{ text: '(Describe what he has on.)', goto: 'oDescribe' }, { text: 'It has a ticket on the hem. Thirty-one.', goto: 'oHem' }] },
    oDescribe: { speaker: 'narrator', text: 'He writes it all down. The colour. The darn on the shoulder. Then he looks at his shoulder.', next: 'oDarn' },
    oDarn: { text: 'You see a lot of darns like that.', choices: [{ text: 'There’s a ticket on the hem. Thirty-one.', goto: 'oHem' }] },
    oMine: {
      text: 'It’s mine. I paid nine denarii for it.',
      effects: (c) => {
        c.memory._bathNine = true;
      },
      choices: [{ text: 'There’s a ticket on the hem. Thirty-one.', goto: 'oHem' }],
    },
    oHem: { speaker: 'narrator', text: 'He turns up the hem, and reads the ticket, and turns it down again.', next: 'oAsked' },
    oAsked: { text: 'I asked her if it was stolen.', choices: [{ text: 'What did she say?', goto: 'oNo' }, { text: 'Didn’t you want to know why it was only nine?', if: (c) => !!c.memory._bathNine, goto: 'oNine' }] },
    oNo: { text: 'She said no. So I paid her.', next: 'oForm' },
    oNine: { text: 'I thought she liked me.', next: 'oForm' },
    oForm: { text: 'Well, it’s stolen goods, and it’s on an officer. That has to be reported to the optio of the watch.', next: 'oForm2' },
    oForm2: { speaker: 'narrator', text: 'He takes it off, folds it, puts it on the table in front of him, and writes a line under your line. Then he signs it twice.', next: 'oFourteen' },
    oFourteen: {
      text: (c) => (c.hasItem('sagum-peg-xiv') ? 'And where did you get that one? The one with the burn.' : 'Recovered in good order. I had a cloak of my own, you know. I went to the baths in it on the Kalends.'),
      choices: [
        { text: 'Peg fourteen.', if: (c) => c.hasItem('sagum-peg-xiv'), goto: 'oMyBurn' },
        { text: 'Which baths?', if: (c) => !c.hasItem('sagum-peg-xiv'), goto: 'oWhich' },
      ],
    },
    oMyBurn: { text: 'That’s my burn. I got that burn in the Carinae. Who’s got the pegs at those baths?', choices: [{ text: 'Nicanor.', goto: 'oSend' }] },
    oWhich: { text: 'The Titus. The man gave me a very good ticket for it. What’s his name, that man?', choices: [{ text: 'Nicanor.', goto: 'oSend' }] },
    oSend: { speaker: 'narrator', text: 'He sends two men with a lamp. They are back before the wick wants trimming, with a box of money and, behind them, a boy with an armful of cloaks.', next: 'reportSabinusDone' },
    reportSabinusDone: { text: 'That’s eight from his box, for you. Sign for the cloak. No, there. I’ve signed there.', end: true },
  },
});

export default [fuscus, hilaraReturn, cnaeus, optio, caught, crocus, sabinus, nicanor, boy, doorway, report];
