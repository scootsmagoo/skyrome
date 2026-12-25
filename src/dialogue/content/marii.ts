/**
 * Festus' family on the night of the Lemuria (mq-03-lemuria, docs/STORY.md chapter 3): his mother
 * Helpis, his father Fuscus (a veteran who makes lamps), and his twin Gemellus, hiding in Tryphon's
 * back room in his dead brother's cloak. Node ids the quest reacts to:
 *
 *   npc-helpis    stay (tell), tryphon (a clue: where Gemellus works)
 *   npc-gemellus  keyEnd (the key is given in g3)
 *
 * Helpis and Fuscus remember what the player did in the road and afterwards. Flags read: festus-room,
 * festus-coin, festus-family-known; flags set for later chapters: helpis-told (quick / truth / asked),
 * letter-given, jar-given, marii-paid, festus-coin-lie, festus-purse (returned / lied), fuscus-told,
 * gemellus-confessed, gemellus-home, gemellus-revealed, gemellus-saw-forger.
 */
import { completed, objectiveDone, questVar, rotate, stage } from '../../content/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext } from '../types';
import { GEMELLUS_AURUM, gemellusAurumStart } from './aurum';
import { FUSCUS_FUNUS, GEMELLUS_FUNUS, HELPIS_FUNUS, fuscusFunusStart, gemellusFunusStart, helpisFunusStart } from './funus';

const MQ2 = 'mq-02-tabella';
const MQ3 = 'mq-03-lemuria';

/** The player searched Festus's body in the road (mq-02's optional objective) and has his pay. */
const searchedHim = (c: DialogueContext) => objectiveDone(c, MQ2, 'search') && !c.flag('festus-purse');

const giveKey = (c: DialogueContext) => {
  if (!c.hasItem('quest-clavis-cifrae')) c.giveItem('quest-clavis-cifrae');
};

// ------------------------------------------------------------------ Helpis

/** Told: how he died, the letter, the jar, Gratus's money, and only then Gemellus. Each once. */
const LETTER = 'quest-epistula-festi';
const JAR = 'quest-lagoena-falerni';
const GRATUS_MONEY = 25;

const helpisTold: DialogueChoice[] = [
  { text: 'There’s a letter. He never sent it.', if: (c) => c.hasItem(LETTER), goto: 'l0' },
  {
    text: '(Give her the 25 denarii Gratus sent.)',
    if: (c) => completed(c, MQ2) && !c.flag('marii-paid'),
    enabled: (c) => c.denarii() >= GRATUS_MONEY,
    goto: 'm0',
    effects: (c) => {
      if (c.pay(GRATUS_MONEY)) c.setFlag('marii-paid', true);
    },
  },
  { text: 'I have to find Gemellus.', goto: 'h5' },
];

const noLamp = (c: DialogueContext) => !c.hasItem('lucerna');
const buyLamp = (c: DialogueContext) => {
  if (c.pay(1 / 16)) c.giveItem('lucerna');
};

const helpis = defineDialogue({
  id: 'npc-helpis',
  npcs: ['npc-helpis'],
  priority: 90,
  start: (c) => {
    const f = helpisFunusStart(c);
    if (f) return f;
    const s = stage(c, MQ3);
    if (s === 'start' || s === 'family') return c.flag('helpis-told') ? 'h4' : 'h0';
    if (s === 'rite') return questVar(c, MQ3, 'riteStarted') ? 'hush' : 'wait';
    if (s === 'clues') return 'c0';
    if (s === 'gemellus' || s === 'warn') return 'g0';
    if (completed(c, MQ3)) return 'after';
    // The same day, before Gratus has seen the tablet: she has heard something, and will not hear more.
    return c.flag('festus-dead') ? (c.memory.early ? 'early2' : 'early') : 'greet';
  },
  nodes: {
    greet: { text: (c) => rotate(c, 'helpisGreet', ['Two for an as. The chipped ones are the same price, they burn the same.', 'Mind the step, it’s wet.']), end: true },

    // ---- by day on 11 May
    early: {
      text: 'Two for an as. Only be quick, I’ve the beans to sort for tonight and the floor to do.',
      choices: [
        { text: 'I’ve come about Festus.', goto: 'early1' },
        { text: 'I’ll have a lamp. (1 as.)', if: noLamp, enabled: (c) => c.denarii() >= 1 / 16, effects: buyLamp, goto: 'lamp1' },
        { text: 'Nothing. Goodbye.', end: true },
      ],
    },
    early1: {
      text: 'He’s not due till the Ides. I can’t stand here talking. Come back later on, if it’s anything. We’ll be up till midnight.',
      effects: (c) => {
        c.memory.early = true;
      },
      end: true,
    },
    // The lamps leak. Everybody knows but the man who makes them.
    lamp1: { text: 'There. Stand it on a dish.', choices: [{ text: 'Does it leak?', goto: 'lamp2' }, { text: 'Thank you.', goto: 'lampEnd' }] },
    lamp2: { text: 'Not if you stand it on a dish.', next: 'lampEnd' },
    lampEnd: { speaker: 'narrator', text: 'She wipes the counter where it was.', end: true },
    early2: { text: 'Later, I said. I’ve got the floor wet.', end: true },

    // ---- that night
    h0: {
      text: (c) => (c.memory.early ? 'It’s you again. Wipe your feet, then. I’ve only just done the floor.' : 'We’re shut. Nobody’s selling tonight. What is it? You’ve been standing there a while.'),
      choices: [
        { text: 'It’s about Festus.', goto: 'h1' },
        { text: 'Festus said there was room here, over the shop.', if: (c) => !!c.flag('festus-room'), goto: 'h2' },
        { text: 'Festus was carrying this. It’s for you.', if: (c) => c.hasItem(LETTER), goto: 'h3' },
      ],
    },
    h1: { text: 'He’s not due till the Ides.', next: 'h1b' },
    h2: { text: 'There’s room. …When did he say that?', choices: [{ text: 'This morning. At the Capena Gate.', goto: 'h1b' }] },
    h3: { text: 'What’s he writing for? He’ll be here on the Ides, he can tell me himself.', choices: [{ text: 'He won’t be here on the Ides.', goto: 'h1b' }] },
    h1b: {
      text: 'There was a soldier killed at the Capena this morning. The water man told me. I said, well, that’s somebody’s.',
      choices: [{ text: 'It was Festus. I was with him.', goto: 'h1c' }],
    },
    h1c: { speaker: 'narrator', text: 'She sits down on the stairs. After a while she gets up and moves a lamp along the shelf, and moves it back.', next: 'h1d' },
    h1d: {
      text: 'Had he eaten?',
      choices: [
        { text: 'There was some cheese, on the cart.', if: (c) => !!c.flag('festus-room'), goto: 'h1e' },
        { text: 'I didn’t ask him.', goto: 'h1e' },
      ],
    },
    h1e: {
      text: 'And was it quick?',
      choices: [
        { text: 'Yes.', goto: 'h2q', effects: (c) => c.setFlag('helpis-told', 'quick') },
        { text: 'No. I stayed with him till it was over.', goto: 'h2t', effects: (c) => c.setFlag('helpis-told', 'truth') },
        { text: 'He asked me to tell you it was.', if: (c) => !!c.flag('festus-family-known'), goto: 'h2a', effects: (c) => c.setFlag('helpis-told', 'asked') },
      ],
    },
    h2q: { text: 'Well. That’s something.', next: 'h4' },
    h2t: { text: 'Then he wasn’t on his own.', next: 'h4' },
    h2a: { text: 'Did he.', next: 'h4' },
    h4: { text: 'I’ll have to tell Fuscus. He’s out the back. He’ll have heard us talking and he won’t come in.', choices: helpisTold },
    h4b: { text: 'What else?', choices: helpisTold },
    // The letter: she cannot read, and has never told the boys.
    l0: { text: 'Is that his writing? I can’t read. No, don’t call Fuscus. You do it.', choices: [{ text: '(Read it to her.)', goto: 'l1' }] },
    l1: {
      speaker: 'narrator',
      text: 'You read it to the end: the boat, the boots, the jar of Falernian, Gemellus to go to bed. She has you read the end again.',
      effects: (c) => {
        c.takeItem(LETTER);
        c.setFlag('letter-given', true);
        c.changeDisposition(10);
      },
      next: 'l2',
    },
    l2: {
      text: 'Was there a jar?',
      choices: [
        { text: '(Give her the jar.)', if: (c) => c.hasItem(JAR), goto: 'l3', effects: (c) => void (c.takeItem(JAR) && c.setFlag('jar-given', true)) },
        { text: 'I didn’t see one.', if: (c) => !c.hasItem(JAR), goto: 'l4' },
      ],
    },
    l3: { speaker: 'narrator', text: 'She puts it on the top shelf, behind the lamps, where Fuscus won’t look.', next: 'l6' },
    l4: { text: 'No. Well. It’d only have got broken.', next: 'l6' },
    l6: { text: 'He didn’t know about his brother. I’d have had to pay a man to write it, and I kept thinking Gemellus would be back.', next: 'h4b' },
    m0: { text: 'What’s this for? Put it on the shelf, then. There’s the rent in July.', next: 'h4b' },
    // And Gemellus.
    h5: {
      text: 'He went out on the Ides of April, and that’s the last we’ve seen of him. I’ve got both beds made up.',
      choices: [{ text: 'Festus wrote something that only Gemellus can read.', goto: 'h6' }],
    },
    h6: {
      text: (c) => `They had a game, when they were small. They shifted all the letters along, so I couldn’t read what they’d put. ${c.flag('letter-given') ? 'I never told them.' : 'I can’t read. I never told them.'}`,
      choices: [{ text: 'Where would he go?', goto: 'h7' }],
    },
    h7: {
      text: 'Not now. I’ve the lamps to fill, and Fuscus does the beans at midnight. Stop for that, and ask me after.',
      choices: [{ text: 'I’ll stay.', goto: 'kiln' }],
    },
    kiln: { text: 'You’ll have to go by the kiln, then. It’s warm down the one side. Don’t touch the lamps, they’re wet. They’re always wet.', next: 'stay' },
    stay: { speaker: 'narrator', text: 'She goes round lighting the lamps. It is a while yet until midnight.', end: true },
    wait: { text: 'It’s not time yet. Sit down, if you like. Not there, that’s Festus’s.', end: true },
    hush: { text: 'Shh. Not till he’s done.', end: true },

    // ---- after the rite
    c0: {
      text: 'You saw him, at the corner. That was Gemellus. Don’t say anything to Fuscus. He thinks it was Festus.',
      choices: [
        { text: 'Where would he go?', goto: 'tryphon' },
        { text: 'I’ll have a look round first.', end: true },
      ],
    },
    tryphon: {
      text: 'He does copying for Tryphon, the bookshop by the statue of Vortumnus. There’s a back room. I went on the Nones, and Tryphon said he hadn’t seen him, and he wouldn’t look at me.',
      end: true,
    },
    g0: { text: 'Tryphon’s, by the statue. If he won’t come home, tell him his bed’s made up.', end: true },
    after: {
      text: (c) =>
        rotate(c, 'helpisAfter', [
          'You’re thin. Does nobody feed you?',
          'Fuscus says the stone’s straight. I said, from where?',
          'That’s Festus’s stool. No, sit on it. Sit down.',
          'Could you reach me that down? Not that one, the one behind.',
        ]),
      end: true,
    },
    ...HELPIS_FUNUS,
  },
});

// ------------------------------------------------------------------ Fuscus

/** He asks about boots, coin and pay. He never says his son's name. */
const fuscus = defineDialogue({
  id: 'npc-marius-fuscus',
  npcs: ['npc-marius-fuscus'],
  priority: 90,
  start: (c) => {
    const f = fuscusFunusStart(c);
    if (f) return f;
    const s = stage(c, MQ3);
    if (s === 'rite') return questVar(c, MQ3, 'riteStarted') ? 'rite' : c.memory.asked ? 'beans' : 'f0';
    if (s === 'clues' || s === 'gemellus' || s === 'warn') return c.memory.went ? 'shop' : 'a0';
    if (completed(c, MQ3)) return 'shop';
    return s ? 'before' : 'greet';
  },
  nodes: {
    greet: { text: 'Two for an as! Not those! Those are wet!', end: true },
    before: { text: 'Talk to my wife! In there!', end: true },

    // ---- told, and waiting for midnight
    f0: { text: 'You were with him. Had he still got his boots on?', choices: [{ text: 'Yes.', goto: 'f1' }] },
    f1: {
      text: 'They take the boots, mostly. Had he a coin? In his mouth?',
      choices: [
        { text: 'I put one there. The denarius he’d paid me.', if: (c) => c.flag('festus-coin') === 'denarius', goto: 'f2d' },
        { text: 'I put one there. An as.', if: (c) => c.flag('festus-coin') === 'as', goto: 'f2a' },
        { text: 'No. He hadn’t.', if: (c) => !c.flag('festus-coin'), goto: 'f2n' },
        { text: 'I put one there. An as. (Lie)', if: (c) => !c.flag('festus-coin'), goto: 'f2a', effects: (c) => c.setFlag('festus-coin-lie', true) },
      ],
    },
    f2d: { text: 'A denarius? It’s an as. It’s only ever been an as.', next: 'f3d' },
    f3d: {
      speaker: 'narrator',
      text: 'He gets a pot down off the shelf and counts sixteen asses into your hand.',
      effects: (c) => c.receive(1),
      next: 'f4',
    },
    f2a: { text: 'That’s right. That’s the right money.', next: 'f3a' },
    f3a: {
      speaker: 'narrator',
      text: 'He gets a pot down off the shelf, finds an as, and holds it out until you take it.',
      effects: (c) => c.receive(1 / 16),
      next: 'f4',
    },
    f2n: { text: 'No. Well, he was nothing to you. I’ll see to it.', next: 'f4' },
    // His pay: six denarii and a little, which the player has if they searched the body (mq-02 'search').
    f4: {
      text: 'They paid the army on the Kalends. He’d have had it on him.',
      choices: [
        {
          text: '(Give him the six denarii from Festus’s purse.)',
          if: searchedHim,
          enabled: (c) => c.denarii() >= 6,
          goto: 'f5g',
          effects: (c) => {
            if (c.pay(6)) c.setFlag('festus-purse', 'returned');
          },
        },
        { text: 'His purse was empty. (Lie)', if: searchedHim, goto: 'f5l', effects: (c) => c.setFlag('festus-purse', 'lied') },
        { text: 'I didn’t look.', if: (c) => !searchedHim(c), goto: 'f5l' },
      ],
    },
    f5g: { text: 'Six. He’ll have bought something. He never could keep it.', next: 'f6' },
    f5l: { text: 'Somebody will have had it, then.', next: 'f6' },
    // What else there is to settle: a debt, and a bag.
    f6: {
      text: 'Is there anything else owing?',
      choices: [
        { text: 'He still owed me a denarius.', if: (c) => !!c.flag('festus-owes') && !c.memory.owed, goto: 'o1' },
        { text: 'He wouldn’t let go of my bag.', if: (c) => !!c.flag('mus-held-on') && !c.memory.bag, goto: 'b1' },
        { text: 'No.', goto: 'beans' },
      ],
    },
    o1: { text: 'What for?', choices: [{ text: 'For walking home with him.', goto: 'o2' }] },
    o2: {
      speaker: 'narrator',
      text: 'He gets the pot down, counts out sixteen asses, and counts them again.',
      effects: (c) => {
        if (!c.memory.owed) c.receive(1);
        c.memory.owed = true;
      },
      next: 'o3',
    },
    o3: { text: 'There. That’s him straight with you.', next: 'f6' },
    b1: {
      text: 'Was it a good bag?',
      effects: (c) => {
        c.memory.bag = true;
      },
      choices: [{ text: 'No.', goto: 'b2' }],
    },
    b2: { text: 'He was minding it for you, then.', next: 'f6' },
    beans: {
      text: 'I’ve these to sort! Black ones! It’s to be black ones, and she’s put them in with the cooking beans again!',
      effects: (c) => {
        c.memory.asked = true;
      },
      end: true,
    },
    rite: { speaker: 'narrator', text: 'He has his shoes off. He doesn’t look at you.', end: true },

    // ---- after: he believes the figure was Festus, and that it did as it was told
    a0: {
      text: 'Did you see? He went when he was told.',
      effects: (c) => {
        c.memory.went = true;
      },
      choices: [
        { text: 'That was Gemellus.', goto: 'a1', effects: (c) => c.setFlag('fuscus-told', true) },
        { text: 'I saw.', goto: 'a2' },
      ],
    },
    a1: { text: (c) => (c.flag('pot-banged') ? 'No. …You were banging a pot at him.' : 'No. …We banged a pot at him.'), end: true },
    a2: { text: 'I’ll put my shoes on.', end: true },
    shop: {
      text: (c) => rotate(c, 'fuscusShop', ['Don’t lean on that! It’s wet!', 'Sit down! She says you want feeding! Sit!', 'Hold this! No! By the edge! By the edge!']),
      choices: [
        { text: '(Show him your lamp. There’s oil all down it.)', if: (c) => completed(c, MQ3) && c.hasItem('lucerna') && !c.memory.lamp, goto: 'lamp1' },
        { text: 'Goodbye.', end: true },
      ],
    },
    lamp1: {
      speaker: 'narrator',
      text: 'Behind him, Helpis shakes her head at you.',
      effects: (c) => {
        c.memory.lamp = true;
      },
      next: 'lamp2',
    },
    lamp2: {
      text: 'That’s one of mine! What about it?',
      choices: [
        { text: 'It’s a good lamp.', goto: 'lamp3' },
        { text: 'Is it meant to be wet?', goto: 'lamp4' },
      ],
    },
    lamp3: { text: 'It’s the clay! I told the other shop where I get it, I gave them the man’s name, and they laughed!', end: true },
    lamp4: { text: 'Of course it’s wet! That’s how you can tell there’s oil in it!', end: true },
    ...FUSCUS_FUNUS,
  },
});

// ------------------------------------------------------------------ Gemellus

/** He comes home in the morning (he is at the funeral in mq-04, and in the shop's lines after that). */
const goingHome = (c: DialogueContext) => {
  c.setFlag('gemellus-revealed', true);
  c.setFlag('gemellus-home', true);
};

/** What he will talk about once you have the key. His mother is the way out. */
const gemellusHub: DialogueChoice[] = [
  { text: 'What are you hiding from?', if: (c) => !c.memory.letter, goto: 'g5' },
  { text: 'Who was the man?', if: (c) => !!c.memory.letter && !c.flag('gemellus-saw-forger'), goto: 'g5b' },
  { text: 'Did you copy it?', if: (c) => !!c.memory.letter && !c.memory.copied, goto: 'g5c' },
  { text: 'Did you pick the beans up?', if: (c) => !!questVar(c, MQ3, 'clue-beans') && !c.memory.beans, goto: 'g5d' },
  { text: 'Your mother’s made your bed up.', goto: 'g6' },
];

/**
 * He is a pedant and he is frightened. The scene turns on something the player can catch him in: he
 * writes the message out without having been shown it, because Festus sent him one as well. It is the
 * one plain, true thing in the chapter, so nothing in the second half is a joke.
 */
const gemellus = defineDialogue({
  id: 'npc-gemellus',
  npcs: ['npc-gemellus'],
  priority: 95,
  start: (c) => {
    const a = gemellusAurumStart(c) ?? gemellusFunusStart(c);
    if (a) return a;
    // (broken off after the key and before the message: he goes on from there)
    if (stage(c, MQ3) === 'warn' && !c.flag('gemellus-confessed')) return c.memory.wrote ? 'gt1' : 'g3b';
    return c.hasItem('quest-clavis-cifrae') || completed(c, MQ3) ? 'later' : 'g0';
  },
  nodes: {
    // (caught in the road: they have met, and the pot has come along)
    g0: { text: (c) => questVar(c, MQ3, 'chase') === 'caught' ? 'You found the door. It’s the second one, people always go in at the first. …You’ve still got the pot. That’s my father’s, did he say that you could have it?' : (c.flag('pot-banged') ? 'You are the person with the pot. Who had the pot, I should say. It’s my father’s pot.' : 'You were at the door, while they were doing the pot. While she was doing the pot. He did the beans.'), next: 'g0b' },
    g0b: {
      text: 'He never let either of us touch it. We asked every year. Or Festus asked, and I stood next to him, so that it would count as both.',
      choices: [
        { text: 'He thought you were Festus.', goto: 'g0c' },
        { text: 'You look just like him.', goto: 'g0d' },
        { text: 'Festus is dead.', goto: 'g0e' },
      ],
    },
    g0c: { text: 'Yes, I know he did. I was at the corner, or just short of the corner, and I could hear what he shouted.', next: 'g1' },
    g0d: { text: 'It’s the other way about, strictly. I’m the elder, by an hour, so he looked like me. He always said it was less than an hour.', next: 'g1' },
    g0e: { text: 'The water man told Tryphon. That was by noon, or a little before noon. And Tryphon told me to sit down, and then he gave me something to copy.', next: 'g1' },
    g1: {
      text: 'What was it that you wanted? Only I have this page to finish by the morning, and I’ve written the same line twice, and I can’t see which of them to take out.',
      choices: [
        { text: 'He wrote to your mother. “Four is still the number.”', if: (c) => !!c.flag('letter-given') || c.hasItem(LETTER), goto: 'g3' },
        { text: 'He left a message, and nobody can read it.', goto: 'g2' },
        { text: 'Give me the key to your code, or I’ll tell the street where you sleep.', check: { skill: 'rhetoric', difficulty: 25, kind: 'intimidate', label: 'Intimidate', pass: 'g4', fail: 'g2t' } },
      ],
    },
    g2: { text: 'No, they wouldn’t be able to. They’ll have tried it backwards, people always do, and it isn’t backwards, it’s only… Well, you would have to know.', next: 'g3' },
    g2t: { text: 'They know where I sleep. They’ve been very good about it. The woman opposite brings me soup, or not soup, exactly, it has things in it.', next: 'g3' },
    g4: { text: 'It isn’t a secret. It’s a game, or it was a game. You only had to ask, you know. You needn’t have put it like that.', effects: (c) => c.changeDisposition(-10), next: 'g3' },
    g3: {
      text: 'It’s four. You move each letter four along, so that A is E, and B is F, and so on. We did it so that our mother wouldn’t be able to read our notes.',
      effects: giveKey,
      choices: [
        { text: 'She can’t read.', goto: 'g3a' },
        { text: 'I haven’t got the message with me. It’s locked in a box.', goto: 'gw' },
      ],
    },
    g3a: { text: 'What do you mean, she can’t? She used to take them off us, and hold them up to the light, and she’d say, very nice. She said it every time.', next: 'g3b' },
    g3b: { text: '…Well. That is the key, at any rate. You have to be careful with X, because it runs out of letters, and goes round to C. To D. It goes round to D.', choices: [{ text: 'I haven’t got the message with me. It’s locked in a box.', goto: 'gw' }] },
    gw: {
      speaker: 'narrator',
      text: 'He turns over the page he is copying, writes three lines on the back of it, and gives it to you.',
      effects: (c) => {
        c.memory.wrote = true;
      },
      next: 'gw2',
    },
    gw2: {
      text: '“In the high place.” He doesn’t say which high place, and he should have done, there must be, well, a great many. He always left something out. I used to put it in for him.',
      choices: [
        { text: 'I never showed it to you.', goto: 'gt' },
        { text: 'Thank you.', goto: 'gtDoor' },
      ],
    },
    // ---- the turn. Straight from here to the end.
    gtDoor: { speaker: 'narrator', text: 'You have got as far as the door.', next: 'gt1' },
    gt: { speaker: 'narrator', text: 'He puts the pen down, and moves it until it is straight.', next: 'gt1' },
    gt1: { text: 'He sent me the same one. It came two days ago.', choices: [{ text: 'Who did you tell?', goto: 'gt2' }] },
    gt2: { text: 'Nobody. …It said, come and meet me. At the gate, before it’s light. He didn’t usually ask.', choices: [{ text: 'Did you go?', goto: 'gt3' }] },
    gt3: {
      text: 'I got as far as the Circus. There was a man behind me, so I went back.',
      effects: (c) => c.setFlag('gemellus-confessed', true),
      choices: [{ text: 'Who was he?', goto: 'gt4' }],
    },
    gt4: {
      text: 'He was a baker. He had his tray.',
      choices: [
        { text: 'There were three of them at the gate. They’d have killed you too.', goto: 'gt5' },
        { text: '(Say nothing.)', goto: 'gt6' },
      ],
    },
    gt5: { text: 'There’d have been two of us.', next: 'gt6' },
    gt6: {
      speaker: 'narrator',
      // (the night of the rite, or any hour the player gets round to it)
      text: (c) => ((c.game.time?.hour ?? 0) < 4 ? 'Up the street somebody is still banging a pot.' : 'In the front of the shop Tryphon asks somebody if they are going to buy that.'),
      choices: gemellusHub,
    },
    // ---- the letter in April. He does not answer whether he copied it (chapter 6 does).
    g5: {
      text: 'A man brought me a letter to copy, in April, on the Nones, or the day before the Nones. It was from Caesar. It said that it was from Caesar, I should say.',
      effects: (c) => {
        c.memory.letter = true;
      },
      choices: [{ text: 'How could you tell?', goto: 'g5a' }],
    },
    g5a: { text: 'Caesar never writes “furthermore”. I have copied a good deal of Caesar. And it had the wrong name in it, and I told him so, because I thought he would want to know.', next: 'g5e' },
    g5e: { text: 'He paid me double, and he told me I had a very good eye. And after that he stood across the road from our door for two days.', choices: gemellusHub },
    g5b: { text: 'I don’t know, he didn’t say, and I didn’t like to ask. I would know his ink. There was cedar in it, and that’s for books, it keeps the worms off. You wouldn’t put it in a letter.', effects: (c) => c.setFlag('gemellus-saw-forger', true), choices: gemellusHub },
    g5c: {
      text: 'It had the wrong name in it. I said.',
      effects: (c) => {
        c.memory.copied = true;
      },
      choices: gemellusHub,
    },
    g5d: {
      text: 'What beans? I never got past the corner. …Was the door open? I couldn’t see if the door was open.',
      effects: (c) => {
        c.memory.beans = true;
      },
      choices: gemellusHub,
    },
    g6: { text: 'She’ll have done his as well.', next: 'g6b' },
    g6b: {
      text: 'What are you going to tell her?',
      choices: [
        { text: 'That you’re all right.', goto: 'g7', effects: goingHome },
        { text: 'That you had the message.', goto: 'g7m', effects: goingHome },
        { text: 'Nothing.', goto: 'g8', effects: (c) => c.setFlag('gemellus-revealed', false) },
      ],
    },
    g7: { text: 'Would you tell her that I’ll come when it’s light? I have this page to finish. This line, at least, I ought to finish the line.', next: 'keyEnd' },
    g7m: { text: 'No. …No. I’ll come home, and I’ll tell her.', next: 'keyEnd' },
    g8: { text: 'No. All right.', next: 'keyEnd' },
    keyEnd: { speaker: 'narrator', text: 'He turns the lamp down. It is one of his father’s. He has stood it on a dish.', end: true },
    later: {
      text: (c) =>
        c.flag('gemellus-home')
          ? rotate(c, 'gemellusHome', ['I’m only here to finish the page. I sleep at home now. I’ve slept there once.', 'She gives me his dinner as well as mine, and I don’t like to say anything, so I’ve been eating both.', 'Would you mind not leaning on that? …No, I beg your pardon, you can. That one’s Tryphon’s.'])
          : rotate(c, 'gemellusLater', ['Is there somebody with you? I thought I heard two people. Or one person, twice.', 'I’m working, or I’m trying to. I’ve done this line before.', 'Did you see if she was all right?']),
      end: true,
    },
    ...GEMELLUS_AURUM,
    ...GEMELLUS_FUNUS,
  },
});

export default [helpis, fuscus, gemellus];
