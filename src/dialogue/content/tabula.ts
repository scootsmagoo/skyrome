/**
 * mq-05-tabula, "The Board" (docs/STORY.md chapter 5): a night on the lamp shop's stairs (12 May),
 * and the Castra Peregrina the next morning. Quests react to node ids, not to texts:
 *
 *   mq05-capito             nLamps (you have the lamps: the stairs are yours to set), nQuiet / nShout (what
 *                           Capito is to do when the man comes; flag mq05-capito)
 *   mq05-lodger             lBed / lUnder / lDown (where the man from Brundisium goes; flag mq05-lodger)
 *   mq05-after              aEnd (the household on the landing, after the fight)
 *   npc-custos-peregrinus   gateEnd (the gate opens; Mardonius takes over)
 *   npc-mardonius           mEnd (he points the way to Pudens; flag mq05-told-mardonius if told)
 *   npc-aquarius-caelius    w0 (the warning, also said by the quest when he is staged)
 *   npc-sicarius-caelius    s0 (he never talks)
 *   npc-bitus-vinctus       v1 (where Mucapor trains)
 *   npc-pudens              offer (the offer is made), bitusCell (the archer is in the cell),
 *                           acceptEnd (the player accepts: the board)
 *   mq05-list               lEnd (Pudens has shown you your shopping list; flag pudens-list)
 *   npc-gratus              g5 (the visit in the infirmary)
 *
 * Pudens's and Gratus's nodes are merged into their own dialogues (dialogue/content/columna.ts,
 * main-quest.ts) through PUDENS_TABULA and GRATUS_TABULA; the other dialogues are here. The `mq05-*`
 * ones are opened by the quest: they belong to people whose own conversations are in other files.
 * The camp sees visitors from first light on 13 May until dark: the quest keeps the flag
 * `mq05-camp-open` in step, and the gate and Pudens read it.
 */
import { completed, questVar, rotate, stage } from '../../content/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext, type DialogueNode } from '../types';
import { CUSTOS_AURUM, CUSTOS_AURUM_CHOICES, MARDONIUS_AURUM, mardoniusAurumStart } from './aurum';

export const MQ5 = 'mq-05-tabula';
export const CAMP_OPEN_FLAG = 'mq05-camp-open';
/** Set when the knife-man died on the lamp shop's stairs, and not on the Caelian. */
export const NIGHT_FLAG = 'mq05-night';
/** What Pudens makes of the shopping list: 'mine' (you told him), 'pig' (two men in the Silver Pig), 'quiet'. */
export const LIST_FLAG = 'pudens-list';

const open = (c: DialogueContext) => c.flag(CAMP_OPEN_FLAG) === true;
/** "Tomorrow" is over once the quest has stepped the calendar onto 13 May (quest var `calDone`). */
const tomorrowCome = (c: DialogueContext) => questVar(c, MQ5, 'calDone') === true;
const night = (c: DialogueContext) => c.flag(NIGHT_FLAG) === 'stairs';
const mouseAlive = (c: DialogueContext) => c.flag('mus-fate') === 'spared' || c.flag('mus-fate') === 'fled';
const notAsked = (key: string) => (c: DialogueContext) => !c.memory[`q:${key}`];
const asking = (key: string) => (c: DialogueContext) => {
  c.memory[`q:${key}`] = true;
};
/** The name the player goes by, or nothing: Mardonius uses it. */
const called = (c: DialogueContext) => {
  const n = c.game.dialogue?.playerName;
  return n && n !== 'You' ? n.split(' ').slice(-1)[0] : '';
};

const FUSCUS = 'npc-marius-fuscus';
const FLORUS = 'npc-florus';
/** The man from Brundisium (the camera's name for him: content/stairNight.ts). */
const LODGER = 'npc-brundisinus';

// ------------------------------------------------------------------ the foot of the stairs, 12 May

/** Capito has the stairs. It is an as to go up, whoever you are. */
const capitoNight = defineDialogue({
  id: 'mq05-capito',
  npcs: ['npc-capito'],
  priority: 95,
  start: (c) => {
    const s = stage(c, MQ5);
    if (s !== 'summons' && s !== 'night') return '';
    if (s === 'night') return c.flag('mq05-capito') ? 'nReady' : 'nAsk';
    return c.memory.nightTold ? 'nAgain' : 'n0';
  },
  nodes: {
    n0: {
      text: 'That’s an as, to go up.',
      choices: [
        { text: 'I live here.', goto: 'nLive' },
        { text: '(Give him an as.)', if: (c) => c.denarii() >= 1 / 16, effects: (c) => c.pay(1 / 16), goto: 'nPaid' },
        { text: 'Aren’t you usually at the gate?', goto: 'nGate' },
      ],
    },
    nGate: { text: 'I was. Eight years by that arch, and it’s always wet, the wall, you can feel it come through. And he said every time, there’s room at ours, Capito, come round. So I’ve come round.', next: 'nGate_2' },
    nGate_2: { text: 'Only you can’t sit on people’s stairs all day with nothing in your hand, it isn’t decent. So I’m doing this.', next: 'nLive2' },
    nLive: { text: 'So does everybody that comes in off that road. If I do one for nothing they’ll all want it, and then it isn’t a stair, it’s the public street. It’s an as.', next: 'nLive2' },
    nLive2: { speaker: 'narrator', text: 'He moves his leg, so that you can get by it.', next: 'nPaid' },
    nPaid: { text: 'That’s two today, with yours.', choices: [{ text: 'Who was the other one?', goto: 'n1' }] },
    n1: { text: 'I don’t know his name. Good boots, new soles, he’d walked round the puddle. He didn’t go up. He gave me an as to tell him which was your bed, and I said, you needn’t pay for that, that’s only asking.', choices: [{ text: 'And you told him?', goto: 'n2' }, { text: 'What did he want with my bed?', goto: 'n2' }] },
    n2: { text: 'Well, he’d paid. So I said, it’s at the top, on the inside, and it’s a short one. And he said, were you a heavy sleeper? And I said I couldn’t tell him that, you’ve not been to bed yet.', next: 'n3' },
    n3: { text: 'And he’s coming back, when the lights are out. I told him, it’s another as to go up, it’s a separate thing from the asking. He was very nice about it. They’re not all nice about it.', next: 'n4' },
    n4: { speaker: 'narrator', text: 'Capito looks at the coin.', next: 'n5' },
    n5: {
      text: 'He might not be a friend of yours.',
      effects: (c) => {
        c.memory.nightTold = true;
      },
      next: 'n6',
    },
    n6: { speaker: 'narrator', look: FUSCUS, text: 'Fuscus comes out of the shop with a lamp in each hand.', next: 'nNote' },
    // The Mouse makes amends (if he lives): this time it was a warning.
    nNote: {
      speaker: FUSCUS,
      text: (c) => (mouseAlive(c) ? 'You! In or out! There was another one on the step when we got back! A ladle! Note round it! A knife, it said, tonight, up the stairs!' : 'You! In or out! There’s a draught! What is it?'),
      choices: [
        { text: 'Where’s the note?', if: mouseAlive, goto: 'nNote2' },
        { text: 'I need some lamps. Ones you can spare.', goto: 'nSpare' },
      ],
    },
    nNote2: {
      speaker: FUSCUS,
      text: 'Took it round to Florus! He’s been waiting on a knife!',
      effects: (c) => c.setFlag('mq05-florus-note', true),
      choices: [{ text: 'What did he say?', goto: 'nNote3' }],
    },
    nNote3: { speaker: FUSCUS, text: 'About time, he said! About time!', choices: [{ text: 'I need some lamps. Ones you can spare.', goto: 'nSpare' }] },
    nSpare: { speaker: FUSCUS, text: 'Lamps! By the kiln! There’s a whole shelf there I’m not happy with! What for?', choices: [{ text: 'The stairs.', goto: 'nStairs' }, { text: 'There’s a man coming to kill me.', goto: 'nKill' }] },
    nStairs: { speaker: FUSCUS, text: 'Stairs! Good! Nobody ever lights those stairs! Take six! In the middle, where he’ll see them! In the middle!', next: 'nLamps' },
    nKill: { speaker: FUSCUS, text: 'What, here? Over my shop?', choices: [{ text: 'Up the stairs, when the lights are out.', goto: 'nKill2' }] },
    nKill2: { speaker: FUSCUS, text: 'There’s no light on those stairs! He’ll break his neck! Six! Take six!', next: 'nLamps' },
    nLamps: { speaker: 'narrator', text: 'He gives you six lamps and wipes his hands down his front.', next: 'nAsk' },
    nAsk: {
      text: 'What do I do, when he comes?',
      choices: [
        { text: 'Take his coin, and don’t say anything about the stairs.', goto: 'nQuiet' },
        { text: 'Take his coin, and shout.', goto: 'nShout' },
        { text: 'Go and sit somewhere else tonight.', goto: 'nGo' },
      ],
    },
    nQuiet: { text: 'What, not even mind the step?', effects: (c) => c.setFlag('mq05-capito', 'quiet'), choices: [{ text: 'Not even that.', goto: 'nQuiet2' }] },
    nQuiet2: { text: 'I don’t like it. There’s a way of doing this. They pay, and you move your leg, and you say, mind the step. If a man goes down there on his neck and I never said it, that’s on me, that is.', next: 'nEnd' },
    nShout: { text: 'What shall I shout?', effects: (c) => c.setFlag('mq05-capito', 'shout'), choices: [{ text: 'Anything. Loud.', goto: 'nShout2' }] },
    nShout2: { text: 'I could shout what it costs. I’ve a good voice. I could make them hear me at the fountain, before my chest. I’ll give him the price, then, and I’ll give it him properly.', next: 'nEnd' },
    nGo: { text: 'I’m asleep at that hour, if it’s all the same to you. I’ll put the dish out. They’re mostly honest, with a dish.', effects: (c) => c.setFlag('mq05-capito', 'dish'), next: 'nEnd' },
    nEnd: { speaker: 'narrator', text: 'He tucks his foot in. You can go up.', end: true },
    nAgain: { text: 'He’s not been back yet. Are you going up?', next: 'nAsk' },
    nReady: { text: 'You’ve paid. Go on up.', end: true },
  },
});

/** The first man up the stairs, in the dark. */
const lodger = defineDialogue({
  id: 'mq05-lodger',
  npcs: [],
  start: (c) => (questVar(c, MQ5, 'hitLodger') ? 'l0fell' : 'l0'),
  nodes: {
    l0fell: { text: 'There’s oil on your stairs. I went right over on it, I’m sorry, I think one of them’s broken. Is this the top? Festus said there was room.', choices: lodgerChoices() },
    l0: { text: 'Is this the top? I’m sorry about the noise, I can’t see a thing. Festus said there was room. He said go up and shout, only I didn’t like to shout.', choices: lodgerChoices() },
    lDead: { text: '…No. He can’t be. I’ve got his blanket here. It was raining, at Beneventum, and I’d only the one cloak, and he said, give it me back when you come. I’ve brought it back.', effects: (c) => c.setFlag('lodger-told', true), choices: lodgerChoices() },
    lNow: { text: 'What, tonight?', choices: [{ text: 'Now.', goto: 'lNow2' }] },
    lNow2: {
      text: 'I’ve walked from Brundisium. I slept in a lime kiln, and I slept under a cart with a dead mule on it, and all the way I thought, well, there’s a bed at the end of it.', next: 'lNow2_2' },
    lNow2_2: { text: 'No, no. You weren’t to know. Where do you want me?',
      choices: [
        { text: 'Get in the bed.', goto: 'lBed' },
        { text: 'Get under the bed.', goto: 'lUnder' },
        { text: 'Go back down.', goto: 'lDown' },
      ],
    },
    lBed: { text: 'In it? Oh, that’s good of you. That’s very good of you. I’ll just get my boots off.', effects: (c) => c.setFlag('mq05-lodger', 'bed'), choices: [{ text: 'Leave your boots on.', goto: 'lBed2' }] },
    lBed2: { speaker: 'narrator', text: 'He gets in with his boots on. By the time you have found the wall again he is asleep.', end: true },
    lUnder: { text: 'I don’t mind that. I’ve had worse than that. …There’s a box under here. Is it all right if I move the box?', effects: (c) => c.setFlag('mq05-lodger', 'under'), choices: [{ text: 'Don’t move the box.', goto: 'lUnder2' }] },
    lUnder2: { speaker: 'narrator', text: 'He gets round it. His boots stick out at the end.', end: true },
    lDown: { text: 'I’ve only just paid to come up! No, I’m not complaining. It’s your house.', effects: (c) => c.setFlag('mq05-lodger', 'down'), choices: [{ text: 'You can come back up after.', goto: 'lDown2' }] },
    lDown2: { text: 'And is that another one, then, to come up again, or does the same one do? I’ll ask him. I’ll ask him, don’t you worry about it.', end: true },
  },
});

function lodgerChoices(): DialogueChoice[] {
  return [
    { text: 'There’s a man coming up here to kill me.', goto: 'lNow' },
    { text: 'Ssh.', if: notAsked('ssh'), effects: asking('ssh'), goto: 'lSsh' },
    { text: 'Festus is dead.', if: (c) => !c.flag('lodger-told'), goto: 'lDead' },
  ];
}
lodger.nodes.lSsh = { text: 'Is somebody asleep? Sorry. Sorry. …Is this better? I’ve been told I don’t know how to whisper. Is it better?', choices: lodgerChoices() };

/** The household on the landing, when it is over. */
const tripped = (c: DialogueContext) => questVar(c, MQ5, 'hitLamps') === true;
const after = defineDialogue({
  id: 'mq05-after',
  npcs: [],
  start: () => 'a0',
  nodes: {
    a0: { text: 'Are you cut? Show me. …Show me the other one.', next: 'a1' },
    a1: { speaker: 'narrator', look: FUSCUS, text: 'Fuscus holds a light over the man on the floor, and then over the stairs.', next: 'a2' },
    a2: { speaker: FUSCUS, to: 'npc', text: (c) => (tripped(c) ? 'Slipped! He’s slipped on something! Look at that!' : 'Look at his feet! He’s come up here in those!'), next: 'a3' },
    a3: { to: FUSCUS, text: (c) => (tripped(c) ? 'He’ll have had wet feet.' : 'He won’t be stopping.'), next: 'a4' },
    a4: {
      speaker: FUSCUS,
      to: 'npc',
      text: (c) => (tripped(c) ? 'It’s not rained! It’s not rained since the Nones!' : 'No! He isn’t!'),
      choices: [
        { text: 'He’d come to kill me. Somebody told him which bed.', goto: 'a5' },
      ],
    },
    a5: { speaker: 'narrator', look: LODGER, text: (c) => (c.flag('mq05-lodger') === 'bed' ? 'Helpis looks at the bed. There is a man in it, asleep, with his boots on.' : 'Helpis looks at the bed.'), next: 'a6' },
    // The one that is not funny.
    a6: { text: (c) => (c.flag('mq05-lodger') === 'bed' ? 'He’s not to be woken. …That was Festus’s, that bed. I’d have put you by the kiln, if I’d…' : 'That was Festus’s, that bed. I’d have put you by the kiln, if I’d…'), next: 'a7' },
    a7: { speaker: 'narrator', look: 'npc', text: 'She pulls the blanket straight.', next: 'a8' },
    a8: {
      text: (c) => (c.flag('mq05-lodger') ? 'Has he eaten, the other one?' : 'I’ll get a cloth.'),
      choices: [
        { text: 'He’s from Brundisium. Festus said there was room.', if: (c) => !!c.flag('mq05-lodger'), goto: 'a9' },
        { text: 'I’ll see to the floor.', if: (c) => !c.flag('mq05-florus-note'), goto: 'a10' },
        { text: 'I’ll see to the floor.', if: (c) => !!c.flag('mq05-florus-note'), goto: 'a10f' },
      ],
    },
    a9: { text: 'Then there’s room.', choices: [{ text: 'I’ll see to the floor.', if: (c) => !c.flag('mq05-florus-note'), goto: 'a10' }, { text: 'I’ll see to the floor.', if: (c) => !!c.flag('mq05-florus-note'), goto: 'a10f' }] },
    a10: { speaker: 'narrator', look: FUSCUS, text: 'They go down again. Fuscus takes the lamps with him, and counts them.', next: 'aEnd' },
    // The Mouse's note went to the wrong house.
    a10f: { speaker: 'narrator', look: FLORUS, text: 'Somebody else is coming up. It is Florus the cooper, in his bare feet.', next: 'f0' },
    f0: {
      speaker: FLORUS,
      text: 'Has it come? Fuscus said there was a knife, and I said, about time, I lent him that the winter before last, and I’ve been cutting hoops with my wife’s ever since. So I’ve sat up for it.',
      choices: [
        { text: 'It isn’t yours.', goto: 'f1' },
        { text: 'You can have this one. There’s poison on it.', goto: 'f2' },
      ],
    },
    f1: { speaker: FLORUS, text: 'I had a note! It was round a ladle. It said a knife, tonight, up the stairs. You can’t write that to a man and then tell him it isn’t his.', next: 'f3' },
    f2: { speaker: FLORUS, text: 'Poison? What, on the blade? …Is it a lot? Could I wash it?', effects: (c) => c.setFlag('mq05-florus-knife', true), choices: [{ text: 'Don’t cut anything with it.', goto: 'f2b' }] },
    f2b: { speaker: FLORUS, text: 'Then what am I meant to do with it? I’m a cooper! It’s all cutting! What do you think I do all day, I look at the wood?', next: 'f3' },
    f3: { speaker: 'narrator', text: 'Capito lets him down for nothing, since he was only asking.', next: 'aEnd' },
    aEnd: { speaker: 'narrator', text: 'The man on the floor is still there. Nobody has looked in his belt.', end: true },
  },
});

// ------------------------------------------------------------------ the gate

const custos = defineDialogue({
  id: 'npc-custos-peregrinus',
  npcs: ['npc-custos-peregrinus'],
  priority: 90,
  start: (c) => {
    const s = stage(c, MQ5);
    if (s === 'summons' || s === 'night' || s === 'followed' || s === 'search' || s === 'gate') return open(c) ? 'g0' : tomorrowCome(c) ? 'gNight' : 'gTomorrow';
    if (s || completed(c, MQ5)) return 'gIn';
    return 'gIdle';
  },
  nodes: {
    g0: { text: 'Token or business?', choices: gateChoices() },
    gToken: {
      text: 'That’s Gratus’s. How is he? We heard it was the sun. My sister’s husband had that, off a roof, and he talked to his mother for two days, and she’s in Capua.',
      choices: [
        { text: 'It was an arrow.', goto: 'gArrow' },
        { text: 'It was the sun.', goto: 'gSun' },
        { text: 'There was a hawk.', goto: 'gHawk' },
      ],
    },
    gArrow: { text: 'There wasn’t an arrow. We’ve been told. They had us all out in the yard and told us, and then they came along the line and asked us, one at a time, what there wasn’t.', next: 'gateEnd' },
    gSun: { text: 'You want a hat on, in May. I say it to everybody who goes out of here. They say, oh, it’s only May. Well, there you are, that’s a centurion.', next: 'gateEnd' },
    gHawk: { text: 'I saw that! I was stood here, where I am now, and it came right over! I said to the other fellow, look at that! And by the time he’d turned round it had gone. He’s missed everything, that one.', choices: [{ text: 'You can’t see the Forum from here.', goto: 'gHawk2' }, { text: 'How big was it?', goto: 'gHawk3' }] },
    gHawk2: { text: 'Well, it was high up. It was a big one, and it was high up.', next: 'gateEnd' },
    // (It is as you told Pudens it was, and it has grown.)
    gHawk3: { text: (c) => (c.flag('hawk-saw') === 'lamb' ? 'You know a goat? It was carrying one. I could see its feet.' : c.flag('hawk-saw') === 'east' ? 'It was hard to tell. It was over Praeneste by then. But I could see it, and it was over Praeneste, so you work it out.' : 'You know a goat? Well, then. Put wings on that.'), next: 'gateEnd' },
    gRing: { text: 'That’s the chief’s ring. …Did he give you that, or have you had it off him? No, don’t say, I’d have to go and find somebody. Go in. Go in.', next: 'gateEnd' },
    gTalked: { text: 'He did say there’d be somebody. He never says what they’ll look like! I’ve told him. I kept a man here all one morning, and he’d come about the drain. …Go on, I’ll say you showed me something.', next: 'gateEnd' },
    gNo: { text: 'They all say that. There’s one comes every day and says it, and he’s good, he’s got a cloak and everything. He says it’s urgent. I say, it was urgent yesterday.', end: true },
    // The bag is evidence.
    gBag: { text: 'Leather. There’s one in the store, under Unclaimed, Wet.', choices: [{ text: 'It’s mine.', goto: 'gBag2' }] },
    gBag2: { text: 'Then it’s not unclaimed, is it? Oh, that’s on the wrong shelf. That’ll have to be moved, that will, and he’s only just got that shelf how he likes it.', choices: [{ text: 'Can I have it, when it’s been moved?', goto: 'gBag3' }] },
    gBag3: { text: 'I’ll tell the store you asked. What’s your business?', effects: (c) => c.setFlag('mq05-bag-asked', true), choices: gateChoices() },
    gateEnd: { text: 'Mardonius! One for the chief!', end: true },
    gTomorrow: { text: 'He’s down in the Forum still, telling people what they saw. Come tomorrow. First light.', end: true },
    gNight: { text: 'Not after dark. First light.', end: true },
    gIn: { text: 'Across the court and on the right. Shut the gate, if you’re the last.', choices: [...bagChoices(), { text: 'Right.', end: true }] },
    // The bag, one shelf further on (chapter 6). Anybody in the camp can have it out, except whose it is.
    gB1: { text: 'It has. It’s under Claimed. That’s two shelves up.', choices: [{ text: 'Then can I have it?', goto: 'gB2' }] },
    gB2: { text: 'It’s not been released. I’d want to see something with your name on it.', choices: [{ text: 'That’s in the bag.', goto: 'gB3' }] },
    gB3: { text: 'Then you’ve not got it on you, have you?', effects: (c) => c.setFlag('mq06-bag', true), choices: [{ text: 'Who can get it out?', goto: 'gB4' }, { text: 'No.', end: true }] },
    gB4: { text: 'Anybody. They come and sign for it. It’s only you that can’t.', end: true },
    ...CUSTOS_AURUM,
    gIdle: { text: 'You can’t stand there. There’s a cart coming.', end: true },
  },
});

function bagChoices(): DialogueChoice[] {
  return [
    { text: 'Has my bag been moved?', if: (c) => completed(c, MQ5) && !!c.flag('bag-is-evidence') && !c.flag('mq06-bag'), goto: 'gB1' },
    ...CUSTOS_AURUM_CHOICES,
  ];
}

function gateChoices(): DialogueChoice[] {
  return [
    { text: '(Show him Gratus’s token.)', if: (c) => c.hasItem('quest-tessera-peregrina'), goto: 'gToken' },
    { text: '(Show him Pudens’s ring.)', if: (c) => c.hasItem('anulus-peregrinorum'), goto: 'gRing' },
    {
      text: 'Pudens sent for me. Ask him.',
      if: (c) => !c.hasItem('quest-tessera-peregrina') && !c.hasItem('anulus-peregrinorum'),
      check: { skill: 'rhetoric', difficulty: 40, label: 'Persuade', pass: 'gTalked', fail: 'gNo' },
    },
    { text: 'Have you got a bag here? It’s got one sock in it.', if: (c) => !!c.flag('bag-is-evidence') && !c.flag('mq05-bag-asked'), goto: 'gBag' },
    { text: 'Never mind.', end: true },
  ];
}

// ------------------------------------------------------------------ Mardonius

const mardonius = defineDialogue({
  id: 'npc-mardonius',
  npcs: ['npc-mardonius'],
  priority: 90,
  start: (c) => mardoniusAurumStart(c) ?? (stage(c, MQ5) && !c.memory.walked ? 'm0' : 'mIdle'),
  nodes: {
    m0: {
      // (They carried Festus together the evening before. A save from before the funeral was written has not met him.)
      text: (c) =>
        `There you are${called(c) ? `, ${called(c)}` : ''}! ${c.flag('mardonius-three') ? 'How’s the shoulder? I’ve still got the mark of that nail.' : 'Mardonius.'} It’s across the yard. Mind the chickens, they’re on the strength.`,
      effects: (c) => {
        c.memory.walked = true;
      },
      next: 'm0b',
    },
    m0b: {
      text: 'The brown one gets her discharge in June. I’ve told her, buy a bit of land, don’t buy a bar. …And how’s his bed?',
      choices: [
        { text: 'Somebody came up to it last night with a knife.', if: night, goto: 'mBed' },
        { text: 'Short.', goto: 'mShort' },
      ],
    },
    // He knows a thing that he has not been told: the lamps on the stairs, or that it was dark. Chapter 7 can bring it up.
    mBed: {
      text: (c) => (questVar(c, MQ5, 'setLamps') ? 'In the dark, over all those lamps? He should have asked for more money. …Are you all right?' : 'Up those stairs, in the dark? He should have asked for more money. …Are you all right?'),
      effects: (c) => {
        if (questVar(c, MQ5, 'setLamps')) c.setFlag('mq05-mardonius-lamps', true);
      },
      next: 'mAsk',
    },
    mShort: { text: 'I had one like that in Antioch. I used to put my feet out of the window and people hung things on them.', next: 'mAsk' },
    mAsk: {
      text: 'You went up the Column after him, didn’t you? What do people say, at the top of a thing like that?',
      choices: [
        { text: 'He said Caesar was for later.', effects: (c) => c.setFlag('mq05-told-mardonius', true), goto: 'mTold' },
        { text: 'He said, mind the step.', goto: 'mNot' },
        { text: 'He wanted to know about the pig.', if: (c) => !!c.flag('list-known'), goto: 'mPig' },
      ],
    },
    mTold: { text: 'Later? …Well, that’s considerate. Tell the chief. He likes a thing with a date on it.', next: 'mDoor' },
    mNot: { text: 'Ha! And did you? No, keep it, quite right. I wouldn’t tell me either.', next: 'mDoor' },
    mPig: { speaker: 'narrator', text: 'He has been walking a little ahead of you. He stops.', next: 'mPig2' },
    mPig2: { text: 'What did he say about it?', choices: [{ text: 'I thought you’d know.', goto: 'mPig3' }, { text: 'Nothing. I made it up.', goto: 'mPig4' }] },
    mPig4: { text: 'Ha! Oh, that’s very good. I went cold all down one side. A pig! Who told you to say pig?', effects: (c) => c.setFlag('mq05-mardonius-pig', true), next: 'mDoor' },
    mPig3: { text: 'A pig? No, no. I’ve known one or two pigs, but we never talked about work.', effects: (c) => c.setFlag('mq05-mardonius-pig', true), next: 'mDoor' },
    mDoor: { text: 'That’s his door, on the right. If he gives you a fig, eat it. He thinks people who don’t want a fig are hiding something.', next: 'mEnd' },
    mEnd: { speaker: 'narrator', text: 'He goes back across the yard, saying good morning to the chickens.', end: true },
    mIdle: {
      text: (c) =>
        rotate(c, 'mardoniusIdle', [
          'It’s six days to Brundisium, if you change horses. It’s five if you don’t tell the horses.',
          'If you’re looking for the latrine, keep going. When you think you’ve missed it, that’s it.',
          'There’s a man in there who draws the road maps. He’s never been past Aricia. We don’t mention it.',
        ]),
      end: true,
    },
    ...MARDONIUS_AURUM,
  },
});

// ------------------------------------------------------------------ the water-carrier

const WARNING = 'Don’t look round. There’s a man in a dark cloak been behind you since the Colosseum. He’s not stopped for anything.';

const aquarius = defineDialogue({
  id: 'npc-aquarius-caelius',
  npcs: ['npc-aquarius-caelius'],
  priority: 90,
  start: (c) => (stage(c, MQ5) === 'followed' ? 'w0' : 'wIdle'),
  nodes: {
    w0: { text: WARNING, end: true },
    wIdle: { text: 'It’s two asses, and I need the jar back.', end: true },
  },
});

/** The warning, said aloud by the quest when it stages the water-carrier. */
export const WATER_CARRIER_WARNING = WARNING;

// ------------------------------------------------------------------ the man in the dark cloak (he never talks)

const sicarius = defineDialogue({
  id: 'npc-sicarius-caelius',
  npcs: ['npc-sicarius-caelius'],
  priority: 90,
  start: () => 's0',
  nodes: {
    s0: { speaker: 'narrator', text: 'He doesn’t answer. He is looking at your hands.', end: true },
  },
});

/** The man from Brundisium by day: he is asleep, whenever you look. */
const brundisinus = defineDialogue({
  id: 'npc-brundisinus',
  npcs: [LODGER],
  priority: 80,
  start: () => 'z0',
  nodes: { z0: { speaker: 'narrator', text: 'He is asleep. He has his boots on.', end: true } },
});

// ------------------------------------------------------------------ Bitus in the cell

const bitusVinctus = defineDialogue({
  id: 'npc-bitus-vinctus',
  npcs: ['npc-bitus-vinctus'],
  priority: 90,
  start: (c) => (c.memory.seen ? 'vAgain' : 'v0'),
  nodes: {
    v0: {
      speaker: 'narrator',
      text: 'He is sitting against the far wall. His bread is by the door, where somebody put it down.',
      effects: (c) => {
        c.memory.seen = true;
      },
      next: 'vStair',
    },
    vStair: { text: 'Is it the stair?', choices: [{ text: 'No. I’ve only come to talk.', goto: 'vHub' }] },
    vAgain: { text: 'Not the stair?', choices: [{ text: 'Not the stair.', goto: 'vHub' }] },
    vHub: {
      text: 'Good.',
      choices: [
        { text: 'What is it about the stair?', if: notAsked('vstair'), effects: asking('vstair'), goto: 'vStone' },
        { text: 'Where do I find Mucapor?', goto: 'v1' },
        { text: '(Move the bread nearer to him.)', if: notAsked('vbread'), effects: asking('vbread'), goto: 'vBread' },
        { text: 'I’ll go.', end: true },
      ],
    },
    // The true thing of the chapter: nobody is funny in it.
    vStone: { text: 'You went past them. Near the top, on the stone. People with a pot, and they drink from it.', choices: [{ text: 'I saw them.', goto: 'vStone2' }, { text: 'I didn’t look.', goto: 'vStone2' }] },
    vStone2: { text: 'It is my father has the cup. He held it out to me. I was thirteen. I said, I am not thirsty.', next: 'vStone3' },
    vStone3: { speaker: 'narrator', text: 'He waits to see if you will say anything.', choices: [{ text: '(Stay a while.)', goto: 'vStay' }, { text: '(Leave him.)', end: true }] },
    vStay: { text: 'I carried that stone. Not that one. The one under it.', effects: (c) => c.changeDisposition(8), next: 'vHub' },
    vBread: { text: 'You eat it.', next: 'vHub' },
    v1: {
      text: 'The Dacian school. Beside the big theatre, where the noise is. He says it is for our people. …He has new shoes.',
      effects: (c) => c.setFlag('mq05-bitus-mucapor', true),
      next: 'vHub',
    },
  },
});

// ------------------------------------------------------------------ Pudens (merged into his dialogue in columna.ts)

/** The hub's questions, offered until asked. */
const hub = (): DialogueChoice[] => [
  { text: 'He said Caesar was for later.', if: (c) => !!c.flag('mq04-bitus-target') && notAsked('arrow')(c), effects: asking('arrow'), goto: 'tArrow' },
  { text: 'Not much.', if: (c) => !c.flag('mq04-bitus-target') && notAsked('arrow')(c), effects: asking('arrow'), goto: 'tArrow' },
  { text: 'Who are they?', if: notAsked('who'), effects: asking('who'), goto: 'tWho' },
  { text: 'You’ve got him here. Ask him.', if: (c) => c.flag('bitus-fate') === 'spared' && notAsked('bitus')(c), effects: asking('bitus'), goto: 'bitusCell' },
  { text: 'Did you know there’d be men waiting for Festus?', if: (c) => notAsked('knew')(c) && !c.flag('mq01-reported'), effects: asking('knew'), goto: 'tKnew' },
  // (Verecundus' clue, if you reported it to him.)
  { text: 'You had Festus’s body before the watch had sent to tell you.', if: (c) => notAsked('knew')(c) && !!c.flag('mq01-reported'), effects: asking('knew'), goto: 'tKnew' },
  { text: 'What do you want me for?', goto: 'offer' },
];

/** The offer's questions, then the answer. */
const offerChoices = (): DialogueChoice[] => [
  { text: 'You want me to spy for you.', if: notAsked('spy'), effects: asking('spy'), goto: 'tSpy' },
  { text: 'Why not tell Caesar?', if: notAsked('caesar'), effects: asking('caesar'), goto: 'tCaesar' },
  { text: 'What does it pay?', if: notAsked('pay'), effects: asking('pay'), goto: 'tPay' },
  { text: 'All right.', goto: 'tAccept' },
  { text: 'Not yet.', goto: 'tLater' },
];

/** Pudens's entry node in mq-05, or null when the quest is not his to answer. */
export function pudensTabulaStart(c: DialogueContext): string | null {
  const s = stage(c, MQ5);
  if (s === 'summons' || s === 'night' || s === 'followed' || s === 'search' || s === 'gate' || s === 'pudens') {
    if (!open(c)) return tomorrowCome(c) ? 'tNight' : 'tTomorrow';
    return c.memory.offered ? 'tAgain' : 't0';
  }
  if (s === 'board') return 'tBoard';
  if (completed(c, MQ5)) return 'tAfter';
  return null;
}

const t0Choices = (): DialogueChoice[] => [
  { text: '(Give him the knife-man’s tablet.)', if: (c) => c.hasItem('quest-tabula-sicarii'), goto: 'tTablet' },
  { text: 'A man tried to kill me. He’s dead.', if: (c) => !c.hasItem('quest-tabula-sicarii'), goto: 'tLeak' },
  { text: 'Who told you that?', if: (c) => night(c) && notAsked('told')(c), effects: asking('told'), goto: 'tTold' },
];

export const PUDENS_TABULA: Record<string, DialogueNode> = {
  t0: {
    text: (c) => (night(c) ? 'Come in, come in. You’ve been up half the night, I’m told. Do have a fig.' : 'Come in, come in. It’s a steep hill. Do have a fig.'),
    choices: t0Choices(),
  },
  tTold: { text: 'They’re very good this year. Have two.', choices: t0Choices() },
  tTablet: { speaker: 'narrator', text: 'He reads it. Then he turns it over and looks at the frame.', next: 'tTablet2' },
  tTablet2: {
    text: 'That’s our wax. …Who knew where you’d be?',
    choices: [
      { text: 'You told me to come here in front of the whole Forum.', goto: 'tForum' },
      { text: 'Everybody at the funeral knows where I sleep.', if: night, goto: 'tFuneral' },
      { text: 'Capito. He charges an as.', if: night, goto: 'tCapito' },
    ],
  },
  tForum: { text: 'I did, yes.', next: 'tWhyYou' },
  tFuneral: { text: 'Yes. I sent one of them.', next: 'tWhyYou' },
  tCapito: { text: 'Does he write it down? …No. A pity.', next: 'tWhyYou' },
  tWhyYou: {
    text: 'One of my own people wrote this. So I can’t very well send one of my own people to find out who.',
    next: 'tHub',
  },
  tLeak: {
    text: 'Then somebody knew where you’d be. …It’s somebody here, I’m afraid. So I can’t very well send somebody here to find out who.',
    next: 'tHub',
  },
  tHub: { text: 'I’ve four names I can’t use, and a fifth I can’t say. What did the archer tell you?', choices: hub() },
  tHub2: { text: 'Go on.', choices: hub() },
  tArrow: {
    text: 'Later will be October. He goes out to the East by the Appian road, and they’ll all come and stand along it to wave to him.',
    next: 'tHub2',
  },
  tWho: { text: 'There’s money in it, and it isn’t our money. There are Dacians. And there’s somebody I’ve had dinner with.', next: 'tHub2' },
  // He never answers this.
  tKnew: { speaker: 'narrator', text: 'He picks out a fig, looks at it, and puts it back.', next: 'tKnew2' },
  tKnew2: { text: 'I was very fond of Festus.', next: 'tHub2' },
  bitusCell: { text: 'I have. He’s across the yard. He asks everybody if it’s the stairs, and then he won’t eat. You got him to come down. Try him.', next: 'tHub2' },
  offer: {
    text: 'I’d like you to go and talk to some people. You won’t be on the books. If it goes badly, we’ve not met.',
    effects: (c) => {
      c.memory.offered = true;
    },
    choices: offerChoices(),
  },
  tSpy: { text: 'We carry letters here.', next: 'tOffer2' },
  tCaesar: { text: 'He’d ask me who. Then he’d ask me how long I’d known.', next: 'tOffer2' },
  tPay: { text: 'A hundred, today. After that it depends who you bring me.', next: 'tOffer2' },
  tOffer2: { text: 'Well?', choices: offerChoices() },
  tLater: { text: 'Take the figs with you, if you’d like to think.', end: true },
  tAgain: { text: 'Have you thought?', choices: offerChoices() },
  tAccept: { text: 'Good. …Would you wipe your hands?', next: 'acceptEnd' },
  acceptEnd: { speaker: 'narrator', text: 'He shuts the door, takes the figs off the table, and unlocks a chest.', end: true },
  tBoard: { text: 'Come round to this side. It’s upside down from there.', end: true },
  tTomorrow: { text: 'Tomorrow, I said. First light.', end: true },
  tNight: { text: 'It’s late. Come when it’s light.', end: true },
  tAfter: { text: 'Have you brought me a name?', end: true },
};

// ------------------------------------------------------------------ the board (opened by the quest, on Pudens)

// The four men who have worked on it. They have no names here: the list has eaten two of their nights.
const OLD_CLERK = 'The oldest of the four';
const TALL_CLERK = 'The tall one';
const INKY_CLERK = 'The one with ink on his chin';

const seen = (c: DialogueContext, v: string) => {
  if (!c.flag(LIST_FLAG)) c.setFlag(LIST_FLAG, v);
};
const listChoices = (): DialogueChoice[] => [
  { text: 'What does it say?', if: notAsked('lsay'), effects: asking('lsay'), goto: 'l2' },
  { text: 'What about the man with the fish?', if: (c) => !notAsked('lsay')(c) && notAsked('lfish')(c), effects: asking('lfish'), goto: 'lFish' },
  { text: 'That’s mine. It’s a shopping list.', goto: 'lMine' },
  { text: 'I know what the pig is.', goto: 'lKnow' },
  { text: '(Say nothing.)', goto: 'lQuiet' },
];

const list = defineDialogue({
  id: 'mq05-list',
  npcs: [],
  start: () => 'l0',
  nodes: {
    l0: { speaker: 'narrator', text: 'Twelve small tablets, all tied by red thread to one in the middle. The one in the middle is your shopping list. Four men stand behind it. None of them has shaved.', next: 'l1' },
    l1: { text: 'This is what Festus was carrying. These four have been two days on it. They’ve been very good.', choices: listChoices() },
    l2: { speaker: OLD_CLERK, text: 'Nails, forty, long ones. That’s swords, sir. We’re all agreed about swords.', next: 'l2_2' },
    l2_2: { speaker: INKY_CLERK, text: 'And they wear the blue thread, so they’ll know each other in the dark. Only you can’t see blue in the dark! I said that! I said it last night!', next: 'l2_3' },
    l2_3: { speaker: TALL_CLERK, text: 'I’m the foot. It’s the foot of something, so I go and stand at it, and see who comes. I’ve done six hills and the Column. A woman gave me some soup.', next: 'lPigNo' },
    lPigNo: { text: 'I don’t let them work on the pig after dark.', choices: listChoices() },
    lFish: { text: 'There are two hundred and eleven men who sell fish in Rome. I’ve six of them across the yard.', choices: [{ text: 'What have they said?', goto: 'lFish2' }] },
    lFish2: { text: 'That it was fresh.', choices: listChoices() },

    // ---- tell him
    lMine: { text: 'Yours. In what way?', choices: [{ text: 'Rufa gave it to me. She keeps the inn at Aricia. She wants some nails.', goto: 'lMine2' }] },
    lMine2: { speaker: 'narrator', text: 'He writes down Aricia, and ties a thread to it.', next: 'lMine3' },
    lMine3: { text: 'That’s on the Appian road. …How long has she been buying nails?', choices: [{ text: 'You could let the fishmongers go.', goto: 'lMine4' }, { text: 'It’s for the roof, I think.', goto: 'lRoof' }] },
    lRoof: { text: 'You think. …She didn’t say.', choices: [{ text: 'You could let the fishmongers go.', goto: 'lMine4' }] },
    lMine4: { text: 'Five of them.', effects: (c) => seen(c, 'mine'), choices: [{ text: 'Where did you get it?', goto: 'lCopy' }] },

    // ---- tell him what the pig is
    lKnow: {
      speaker: 'narrator',
      text: 'He stops with a fig halfway.',
      choices: [
        { text: 'It’s a wine shop. The Silver Pig, on the Vicus Tuscus.', goto: 'lShop' },
        { text: 'It got out, and they ate it.', if: (c) => !!c.flag('pig-known'), goto: 'lAte' },
        { text: 'It’s a pig.', goto: 'lJust' },
      ],
    },
    lJust: { text: 'There was a fifth man here who said that. He’s gone back to the stables.', choices: listChoices() },
    lShop: { text: 'And who goes there?', choices: [{ text: 'Anybody. They sell wine.', goto: 'lShop2' }] },
    lShop2: { text: 'Anybody at all.', next: 'lTwoMen' },
    lAte: { text: 'Who ate it?', choices: [{ text: 'The Silver Pig. It was a feast day.', goto: 'lAte2' }] },
    lAte2: { text: 'I’d want to know who was at that table.', next: 'lTwoMen' },
    lTwoMen: { speaker: 'narrator', text: 'He cuts a long piece of thread.', next: 'lTwoMen2' },
    lTwoMen2: { text: 'I’ll have two men in there tonight. They can say they’re thirsty.', effects: (c) => seen(c, 'pig'), choices: [{ text: 'Where did you get it?', goto: 'lCopy' }] },

    lQuiet: { text: 'You’ve gone a bad colour. …No? Well, if anything comes to you.', effects: (c) => seen(c, 'quiet'), choices: [{ text: 'Where did you get it?', goto: 'lCopy' }] },

    // ---- and what it leaves you asking
    lCopy: { text: 'It was on this table, the morning after Festus. Somebody had copied it out, in our ink. So that’s somebody in this camp.', choices: [{ text: 'Who by?', goto: 'lCopy2' }] },
    lCopy2: { text: 'I asked in the yard. Nobody had left it. …This thread doesn’t go to anything. Which of you tied this?', next: 'lThread' },
    lThread: { speaker: INKY_CLERK, text: 'Not me, sir! I do a bow!', next: 'lThread2' },
    lThread2: { speaker: OLD_CLERK, text: 'It was like that when I sat down, sir. I thought it was to do with the pig.', next: 'lThread3' },
    lThread3: { text: 'Leave it on. It can go to whoever copied this.', next: 'lGroups' },
    lGroups: { text: 'There are four lots of them, and three men in each. Start with the ones who pay, or the ones who bring the gold in. The other two can wait.', next: 'lEnd' },
    lEnd: { speaker: 'narrator', text: 'He sends the four men to bed. Then he turns the tablets round, so that you can read them.', end: true },
  },
});

// ------------------------------------------------------------------ Gratus (merged into his dialogue in main-quest.ts)

/** Gratus's entry node in mq-05 (the infirmary), or null. */
export function gratusTabulaStart(c: DialogueContext): string | null {
  const s = stage(c, MQ5);
  if (s === 'pudens' || s === 'board') return 'g5';
  if (s) return 'g5after';
  if (completed(c, MQ5)) return 'g5done';
  return null;
}

const g5Choices = (): DialogueChoice[] => [
  { text: 'How’s the sunstroke?', if: notAsked('g5sun'), effects: asking('g5sun'), goto: 'g5sun' },
  { text: 'What does Pudens want with me?', if: notAsked('g5want'), effects: asking('g5want'), goto: 'g5want' },
  { text: 'Who knew what road Festus was on?', if: notAsked('g5camp'), effects: asking('g5camp'), goto: 'g5camp' },
  { text: 'Have you still got the pepper?', if: notAsked('g5pep'), effects: asking('g5pep'), goto: 'g5pep' },
  { text: 'I’ll go and see him.', end: true },
];

export const GRATUS_TABULA: Record<string, DialogueNode> = {
  g5: { text: 'Shut that! I’m to have no light. It’s for the sunstroke. I haven’t got sunstroke! There’s a man comes in twice a day and puts a wet leaf on my head! Did you shut it? Have you seen Pudens?', choices: g5Choices() },
  g5more: { text: 'What else?', choices: g5Choices() },
  g5sun: { text: 'It went in here and it came out there. Put your thumb there. No, don’t. And he looks at it, he looks straight at it, and he writes down, sun.', next: 'g5more' },
  g5want: {
    text: 'How should I know? He’ll be polite, and then he’ll stop talking, and you’ll want to say something. Don’t! That’s how he got it out of me what road Festus was on! He only said it was warm!',
    next: 'g5more',
  },
  g5camp: {
    text: 'I did! I told Pudens. I didn’t tell my clerk, I didn’t tell my brother, and I was asked, my brother did ask me.', next: 'g5camp_2' },
    g5camp_2: { text: 'And I’ve been lying here in the dark trying to remember if I talk in my sleep. I’ve asked the man with the leaf. Do I look like a man who would?',
    next: 'g5more',
  },
  // He bought four pounds of it, to look like a customer.
  g5pep: { text: 'It’s in with my boots, I’ll never get it out of them! And it was the camp’s money, so I’ve to write down what it was for. Four pounds! Who wants four pounds of pepper? What would you put?', choices: [{ text: 'Cooking.', goto: 'g5pepA' }, { text: 'Tell them the truth.', goto: 'g5pepB' }] },
  g5pepA: { text: 'Four pounds? They’ve seen what I eat! They bring it! It’s barley! Has somebody told you I’ve been cooking?', next: 'g5more' },
  g5pepB: { text: 'What, that I was watching a pepper merchant? They pin it up! Everybody who comes in for his boots can read it!', next: 'g5more' },
  g5after: { text: 'Is that you? Who let you in? Don’t stand in the light! There isn’t to be a light! Has Pudens seen you?', end: true },
  g5done: { text: 'You’re working for him, then! Was I asked? I was not asked! Bring me the name first, if you get one, and then him. Did you shut that?', end: true },
};

export default [capitoNight, lodger, after, custos, mardonius, aquarius, sicarius, brundisinus, bitusVinctus, list];
