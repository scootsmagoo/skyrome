/**
 * mq-07-aurum, "The Eastern Gold" (docs/STORY.md chapter 7): the Parthian silver, and the leak in
 * the couriers' camp. Quests react to node ids, not to texts:
 *
 *   npc-pudens              gLead (the Eastern Gold's lead: the quest starts), gLion (who "the Lion"
 *                           is likely to be: the Mithras cave), gDone (the report is over)
 *   npc-clerk-piperataria   kMalchus (the clerk points out Malchus)
 *   npc-malchus             mMet (met: the objectives), mStars / mList2 (his Chaldaean named),
 *                           mPrices / mList3 / mDrachm2 (you know which sack: flag mq07-pepper-cheap)
 *   npc-zenon               zTraced (the copyist names the Chaldaean, and gives a star table)
 *   npc-asclepiodotus       cAlone (he leaves the room: his table can be looked at)
 *   npc-gemellus            gmRead (the star table read: the Chaldaean unmasked), xlEnd (the forty)
 *   npc-custos-peregrinus   gS3 (the slip in the bag: Mardonius has had it out)
 *   npc-cassius-ursus       uTells (the Father's account: Mardonius unmasked by the cave)
 *   mq07-supper             suEnd (Mardonius has been to supper at the lamp shop)
 *   mq07-lamp               slTold / slSpared (Fuscus' sixth lamp: Mardonius unmasked by the lamp)
 *   mq07-eye                eyL / eyR / eyB (which eye you cover: content/caveRite.ts)
 *   npc-mardonius           mdDraw (after the rite in the cave: he draws a knife)
 *   mq07-home               hoTold / hoLied (what you tell the house about Mardonius)
 *
 * Pudens's, Zenon's, Gemellus's, the gate soldier's and Mardonius's nodes are merged into their own
 * dialogues (columna.ts, vendors.ts, marii.ts, tabula.ts); the `mq07-*` ones are opened by the quest.
 * The flags the quest keeps: `board:<member>` and `board-how:<member>`, `mq07-pepper-cheap`,
 * `mq07-chaldaean-named`, `mq07-cave-known`, `mq07-cipher-read`, `mq07-saw-nativity`,
 * `mq07-mardonius-fate`. And what people will remember: `mq07-slip`, `mq07-supper`, `mq07-lent` (he
 * could not say what Festus lent him), `mq07-lamp` (you have the sixth lamp), `mq07-fuscus` (told /
 * spared), `mq07-forty` (Gemellus has said it), `mq07-rite` (clean / near / vouched: the cave,
 * content/caveRite.ts), `mq07-figs` (took / refused), `mq07-told-house` (told / lied).
 */
import { hourOf } from '../../content/director';
import { completed, notStarted, questVar, stage } from '../../content/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext, type DialogueNode } from '../types';

export const MQ7 = 'mq-07-aurum';
const MQ5 = 'mq-05-tabula';
const DRACHM = 'quest-drachma-parthica';
const TABLE = 'quest-tabula-siderum';
const LEDGER = 'quest-rationes-malchi';
const NATIVITY = 'quest-genitura-caesaris';
const LETTER = 'quest-epistula-mardonii';

const HELPIS = 'npc-helpis';
const FUSCUS = 'npc-marius-fuscus';
const HILARUS = 'npc-clerk-piperataria';

const running = (c: DialogueContext) => c.quest(MQ7)?.running === true;
const unmasked = (c: DialogueContext, id: string) => c.flag(`board:${id}`) === true;
const fate = (c: DialogueContext) => c.flag('mq07-mardonius-fate');
const purseBroken = (c: DialogueContext) => ['pinarius-avitus', 'euhodus', 'hermogenes'].every((id) => unmasked(c, id));
const notAsked = (key: string) => (c: DialogueContext) => !c.memory[`q7:${key}`];
const asking = (key: string) => (c: DialogueContext) => {
  c.memory[`q7:${key}`] = true;
};
const night = (c: DialogueContext) => {
  const h = hourOf(c.game);
  return h >= 19 || h < 4;
};

// ------------------------------------------------------------------ Pudens (merged into his dialogue in columna.ts)

/** Pudens's entry node for this chapter's report, or null (his hub is the Purse's: sacculus.ts). */
export function pudensAurumStart(c: DialogueContext): string | null {
  return stage(c, MQ7) === 'report' ? 'gR0' : null;
}

/** The Eastern Gold's choices on Pudens's hub (sacculus.ts groups()). */
export const AURUM_CHOICES: DialogueChoice[] = [
  { text: 'The pepper. Where it comes from.', if: (c) => completed(c, MQ5) && notStarted(c, MQ7), goto: 'gLead' },
  // Known from Malchus's bay (the stage), or in black and white from his ledger.
  {
    text: 'Malchus is paying somebody he calls the Lion.',
    if: (c) => running(c) && (stage(c, MQ7) === 'names' || c.hasItem(LEDGER)) && !c.flag('mq07-cave-known') && !unmasked(c, 'mardonius'),
    goto: 'gLion',
  },
];

export const PUDENS_AURUM: Record<string, DialogueNode> = {
  gLead: {
    text: 'Gratus bought four pounds of it, on the Sacred Way, and a week later he had his sunstroke. …He says it was good pepper.',
    effects: (c) => c.startQuest(MQ7, 'lead'),
    next: 'gLead2',
  },
  gLead2: { text: 'They know his face there now. They don’t know yours. Would you go and buy some? It’s a man with a great many rings.', next: 'gLead3' },
  gLead3: { speaker: 'narrator', text: 'He gets up, looks into the yard, and shuts the door again.', next: 'gLead4' },
  gLead4: { text: 'I shouldn’t say where you’re going.', end: true },
  gLion: {
    text: 'I’d hoped that was somebody’s name. …It’s the soldiers’ cave, under the Subura. They’re all animals down there. About half my people go.',
    effects: (c) => c.setFlag('mq07-cave-known', true),
    next: 'gLion2',
  },
  gLion2: { text: 'Ask for Cassius Ursus. He’s never told a lie in his life. It made him very hard to promote.', end: true },

  // ---- the report
  gR0: {
    text: 'You’ve got wax on your sleeve. …Which of them was it?',
    choices: [
      { text: 'Mardonius.', goto: 'gR1' },
      { text: 'Which of whom?', goto: 'gRwhom' },
    ],
  },
  gRwhom: { speaker: 'narrator', text: 'He waits. He has gone back to not saying anything.', choices: [{ text: 'Mardonius.', goto: 'gR1' }] },
  gR1: { text: 'Yes. …He did the chickens. I’ll have to find somebody.', choices: [{ text: 'You told two of them what road Festus was on.', goto: 'gR2' }] },
  gR2: { text: 'Yes. Him, and Aebutius on the gate. I ought to tell Aebutius that it wasn’t him. He doesn’t know that it might have been.', choices: [{ text: 'You told two of them, and you let Festus come.', goto: 'gR3' }] },
  // He never says more than this about it.
  gR3: { speaker: 'narrator', text: 'He picks out a fig, looks at it, and puts it back.', next: 'gR4' },
  gR4: { text: 'I was very fond of Festus.', choices: [{ text: 'What did you think would happen?', goto: 'gR5' }, { text: '(Say nothing.)', goto: 'gR5b' }] },
  gR5: { text: 'I thought there’d be nobody at the gate. I thought I’d turn out to be a suspicious old man.', next: 'gR6' },
  gR5b: { text: 'I didn’t think there would be anybody at the gate.', next: 'gR6' },
  gR6: {
    text: (c) =>
      fate(c) === 'taken'
        ? 'He’s across the yard. He’s made the guard laugh twice already. I’ve had to change the guard.'
        : fate(c) === 'father'
          ? 'And Ursus has him. No, let him. I don’t think I could have asked him anything.'
          : 'And he’s dead. It’ll be the Capena, then, this evening. I’ve to find four people who’ll carry him.',
    next: 'gR7',
  },
  gR7: { text: '“The courier will say which gate.” Well, he won’t now. So they’ll have to ask somebody else, and I’d like it to be somebody I know. Would you have a fig?', choices: [
    { text: '(Take one.)', effects: (c) => c.setFlag('mq07-figs', 'took'), goto: 'gFig' },
    { text: 'No.', effects: (c) => c.setFlag('mq07-figs', 'refused'), goto: 'gNoFig' },
  ] },
  gFig: { speaker: 'narrator', text: 'It is a good fig. He watches you eat it.', next: 'gDone' },
  gNoFig: { speaker: 'narrator', text: 'He puts the bag in the chest with the tablets, and locks it.', next: 'gDone' },
  gDone: {
    text: (c) => (purseBroken(c) ? 'That’s two of the four. It’s a hundred and fifty. I’d be easier with three.' : 'That’s one of the four. It’s a hundred and fifty. I’d be easier with three.'),
    end: true,
  },
};

// ------------------------------------------------------------------ the gate soldier, and the slip in the bag (tabula.ts)

export const CUSTOS_AURUM_CHOICES: DialogueChoice[] = [
  { text: 'Who’s had my bag out?', if: (c) => running(c) && !!c.flag('bag-is-evidence') && !c.flag('mq07-slip'), goto: 'gS1' },
];

export const CUSTOS_AURUM: Record<string, DialogueNode> = {
  gS1: { text: 'Oh, I can’t tell you that. That’s between the store and whoever had it. It’s all on the slip, with the days and everything.', choices: [{ text: 'Can I see the slip?', goto: 'gS1b' }] },
  gS1b: { text: 'Yes, of course! Nobody’s ever said anything about the slip. It’s only the bag you can’t see. Hold on, I’ll fetch it, I’ll run.', next: 'gS2' },
  gS2: { speaker: 'narrator', text: '“Bag, one. Out: Mardonius. In: Mardonius. Out: Mardonius. In: Mardonius.” There are three of each. The first is for the night after Festus died.', next: 'gS3' },
  gS3: { text: 'He always brings it back, I’ll say that for him, and he wipes his hands first. He asked me once what I thought the pig was, he was quite serious, and I thought about it, and I said, well, bacon.', effects: (c) => c.setFlag('mq07-slip', true), end: true },
};

// ------------------------------------------------------------------ Zenon (merged into his dialogue in vendors.ts)

export const ZENON_AURUM = {
  choices: [
    {
      text: 'Who do you copy star tables for?',
      if: (c: DialogueContext) => running(c) && !c.flag('mq07-chaldaean-named-zenon') && !unmasked(c, 'asclepiodotus'),
      goto: 'zAsk',
    },
  ] as DialogueChoice[],
  nodes: {
    zAsk: {
      text: 'I copy for a number of persons, and I’d rather not give the number. I copy what is put in front of me. Has somebody said that one of them is wrong? I don’t ask who. I only ask if it was in writing.',
      choices: [
        { text: 'There are two men from the camp round the corner. They could ask you.', check: { skill: 'rhetoric', difficulty: 25, kind: 'intimidate', label: 'Intimidate', pass: 'zTraced', fail: 'zNo' } },
        { text: 'I heard that they were all wrong.', check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'zTraced', fail: 'zNo' } },
        { text: 'Never mind.', goto: 'hub' },
      ],
    },
    zTraced: {
      text: 'I’ve nothing to say against Asclepiodotus, on the Clivus Victoriae. I did remark to him that he had the sun in it twice. I understand that there’s only the one, though I don’t insist on it.',
      effects: (c) => {
        c.setFlag('mq07-chaldaean-named', true);
        c.setFlag('mq07-chaldaean-named-zenon', true);
        if (!c.hasItem(TABLE)) c.giveItem(TABLE);
      },
      next: 'zTraced2',
    },
    zTraced2: { text: 'He said, then copy it twice. Now, I’m not giving you this. I’m putting it down here, at the edge, and I’m going to look at something else, and I may be some time.', end: true },
    zNo: { text: 'They were right when they left here, so far as I’m aware, and I have never said that I was aware. If the sky has moved since then, that would be a matter for the sky.', end: true },
  } as Record<string, DialogueNode>,
};

// ------------------------------------------------------------------ Gemellus (merged into his dialogue in marii.ts)

/** Gemellus's entry node when the player brings him a star table, or the last line of Avitus's accounts; or null. */
export function gemellusAurumStart(c: DialogueContext): string | null {
  if (stage(c, 'mq-04-columna') === 'funeral') return null;
  if (running(c) && !c.flag('mq07-cipher-read') && (c.hasItem(TABLE) || c.hasItem(NATIVITY))) return 'gm0';
  return c.flag('mq06-copyist') && !c.flag('mq07-forty') ? 'xl0' : null;
}

export const GEMELLUS_AURUM: Record<string, DialogueNode> = {
  gm0: { text: 'What is that, that you’ve got there? Are they numbers? They’re arranged as if they were numbers, but one wouldn’t, nobody would arrange them like that.', choices: [{ text: 'It’s meant to be the stars.', goto: 'gm1' }] },
  gm1: { text: 'Then it’s been copied wrongly, because there’s the sun in it twice, and you can’t have, no, wait. It hasn’t been copied wrongly.', next: 'gm1_2' },
    gm1_2: { text: 'They’re letters. He has put a planet for each letter, and there are more letters than there are planets, so when he got to the end of the planets he went round again.', next: 'gm2' },
  gm2: { speaker: 'narrator', text: 'He is already writing it out. He has moved along the bench, as if somebody were going to sit down and do the other half.', next: 'gmRead' },
  gmRead: {
    text: '“October. The courier will say which gate.” That’s all there is. He has spelt courier wrong. He has put, well, I don’t suppose that it matters now what he’s put.',
    effects: (c) => c.setFlag('mq07-cipher-read', true),
    choices: [
      { text: '“To the copyist at Tryphon’s, for the one page: forty.”', if: (c) => !!c.flag('mq06-copyist') && !c.flag('mq07-forty'), goto: 'xl1' },
      { text: 'Thank you.', end: true },
    ],
  },
  // ---- the forty. He answers what he would not answer in chapter 3. Nobody is funny in it.
  xl0: { speaker: 'narrator', text: 'He is ruling lines on a clean page.', choices: [
    { text: '“To the copyist at Tryphon’s, for the one page: forty.”', goto: 'xl1' },
    { text: '(Leave him to it.)', end: true },
  ] },
  xl1: { speaker: 'narrator', text: 'He goes on to the end of the line, and lifts the pen off.', next: 'xl1b' },
  xl1b: { text: 'Yes. The copyist is, that’s me.', effects: (c) => c.setFlag('mq07-forty', true), choices: [{ text: 'You said it had the wrong name in it.', goto: 'xl2' }] },
  xl2: { text: 'It had. I told the man who’d brought it, and he said, copy it as it is, so I copied it exactly as it was.', next: 'xl2_2' },
    xl2_2: { text: 'He’d brought me an old letter of Caesar’s, so that I could get the hand from it. It took me two evenings. It was the best, I got it very nearly right.', choices: [{ text: 'Did you know what it was for?', goto: 'xl3' }] },
  xl3: { text: 'I told you that he paid me double. It’s two as for a page, and he gave me forty denarii. So I didn’t know what it was for, but I knew that there was something for me not to know.', choices: [{ text: 'It went on the rent.', goto: 'xl4' }] },
  xl4: { text: 'I told her that I’d had a good week. I believe that she has told everybody in the street.', choices: [
    { text: 'Why didn’t you say, when Festus wrote to you?', goto: 'xl5' },
  ] },
  xl5: { text: 'Because I should have had to say the other thing first. I’d have had to say how I came to know that somebody meant it.', next: 'xl5_2' },
    xl5_2: { text: 'I had his letter inside my tunic for two days. I stood across the road from the shop, and I could see her through the door, and each time I thought, now, somebody came in for a lamp.', next: 'xl5_3' },
    xl5_3: { text: 'I thought, I’ll do it tomorrow. He wasn’t coming until the eleventh, so I thought that I had until the eleventh.', choices: [
    { text: 'Pudens knows.', if: (c) => c.flag('mq06-copyist') === 'given', goto: 'xlGiven' },
    { text: 'Pudens asked me who it was. I said that I didn’t know.', if: (c) => c.flag('mq06-copyist') === 'kept', goto: 'xlKept' },
    { text: 'Nobody else has seen it.', if: (c) => c.flag('mq06-copyist') !== 'given' && c.flag('mq06-copyist') !== 'kept', goto: 'xlKept' },
  ] },
  xlGiven: { text: 'That’s good. No, I do mean that it’s good. I have been listening for somebody at the door since April.', next: 'xlAsk' },
  xlKept: { text: 'You shouldn’t have to do that. It ought not to be you who has to do that, for me.', next: 'xlAsk' },
  xlAsk: { text: 'Does my mother know?', choices: [{ text: 'No.', goto: 'xlEnd' }] },
  xlEnd: { speaker: 'narrator', text: 'He looks at the page. Then he rules the next line.', end: true },
};

// ------------------------------------------------------------------ supper at the lamp shop

/**
 * Mardonius comes to supper. He has to be good company: he is the only one in Rome who is funny on
 * purpose, and Helpis laughs for the first time since the eleventh of May. What is wrong with it goes by.
 */
const supper = defineDialogue({
  id: 'mq07-supper',
  npcs: [],
  start: () => 'su0',
  nodes: {
    su0: { speaker: 'narrator', text: 'Mardonius has the stool by the kiln, and a bowl on his knees. He has hung his cloak up where it won’t get wet.', next: 'su1' },
    su1: { text: 'There you are! Sit down, before I have yours. Go on, Helpis, where was I?', next: 'su2' },
    su2: { speaker: HELPIS, to: 'npc', text: 'Bithynia.', next: 'su3' },
    su3: { to: HELPIS, text: 'Bithynia. So it’s eleven hundred miles, and it’s snowing, and I find the man, and I give him his letter. He reads it. He says, is that all? I said, why, what does it say?', next: 'su4' },
    su4: { to: HELPIS, text: '“Did you get my last letter?”', next: 'su5' },
    su5: { speaker: 'narrator', look: HELPIS, text: 'Helpis has to put the pan down. She holds on to the edge of the table, and wipes her eyes with her wrist.', next: 'su6' },
    su6: { speaker: FUSCUS, to: 'npc', text: 'And had he? Had he got it?', next: 'su7' },
    su7: { to: FUSCUS, text: 'No! Festus had that one. He got in two days after me.', next: 'su8' },
    su8: { speaker: HELPIS, to: 'npc', text: 'He’ll have stopped to talk to somebody.', next: 'su9' },
    su9: { speaker: 'narrator', look: FUSCUS, text: 'Nobody says anything for a bit. It isn’t a bad sort of quiet. Fuscus has some more beans.', choices: table() },
    suMore: { speaker: HELPIS, text: 'There’s plenty. He’s having a third.', choices: table() },
    // He was never invited, and everybody who was came with something of Festus'.
    suLent: { speaker: HELPIS, to: 'npc', text: 'He lent everybody something. What was yours?', next: 'suLent2' },
    suLent2: { speaker: 'narrator', look: 'npc', text: 'Mardonius stops with the spoon in the air. It is the first time he hasn’t had something ready.', next: 'suLent3' },
    suLent3: { to: FUSCUS, text: 'Money! I still owe it him. …Don’t look at me like that, Fuscus, it was four as.', effects: (c) => c.setFlag('mq07-lent', true), next: 'suLent4' },
    suLent4: { speaker: 'narrator', look: FUSCUS, text: 'Fuscus holds his hand out, and Mardonius puts four as in it.', next: 'suMore' },
    suHim: { text: 'I was going by, and I smelled it from the arch. I haven’t had a dinner since March with nobody shouting “courier!” in the middle of it.', next: 'suMore' },
    // He would like to know what you know.
    suAsk: { text: 'And what’s he got you doing? No, don’t say. …Is it far?', choices: [
      { text: 'It’s pepper.', effects: (c) => c.setFlag('mq05-told-mardonius', true), goto: 'suPepper' },
      { text: 'It’s chickens.', goto: 'suChickens' },
      { text: 'I’m not to say.', goto: 'suNot' },
    ] },
    suPepper: { text: 'Pepper! Then I’ll say good night now, you’ll be no use to anybody for a week. Mind your eyes.', next: 'suGo' },
    suChickens: { text: 'It’s the grey one, isn’t it? I knew it. She’s been out twice without a pass.', next: 'suGo' },
    suNot: { text: 'Quite right. I’d only tell the chickens.', next: 'suGo' },
    suGo: { speaker: 'narrator', look: 'npc', text: 'He washes his own bowl. He says good night to each of them by name, and to Capito, on the stairs, and gives him two as.', next: 'suGo2' },
    suGo2: { speaker: HELPIS, text: 'He’s a nice man, that. He’s too thin.', next: 'suGo3' },
    suGo3: { speaker: HELPIS, text: 'I’ve said he’s to come on the Ides.', effects: (c) => c.setFlag('mq07-supper', true), next: 'suEnd' },
    suEnd: { speaker: FUSCUS, text: 'Good man! Never leaned on anything! Not once!', end: true },
  },
});

function table(): DialogueChoice[] {
  return [
    { text: 'What did Festus lend you?', if: notAsked('lent'), effects: asking('lent'), goto: 'suLent' },
    { text: 'What are you doing here?', if: notAsked('here'), effects: asking('here'), goto: 'suHim' },
    { text: 'How’s the camp?', if: notAsked('camp'), effects: asking('camp'), goto: 'suCamp' },
    { text: '(Eat your beans.)', goto: 'suAsk' },
  ];
}
supper.nodes.suCamp = { text: 'It’s very quiet. Somebody’s been counting the ink.', choices: table() };

// ------------------------------------------------------------------ the sixth lamp

/** You have brought it home. To say what it proves, somebody has to say that it leaks. */
const sixth = defineDialogue({
  id: 'mq07-lamp',
  npcs: [],
  start: () => 'sl0',
  nodes: {
    sl0: { text: 'That’s mine! That’s one of my six! Five, I’ve got! Five! I’ve counted them every night! Where was it?', choices: [
      { text: 'At the camp. It was under Mardonius’s bed.', goto: 'sl1' },
      { text: 'Are you sure it’s yours?', goto: 'slSure' },
    ] },
    slSure: { text: 'Thumb! There, on the handle! Look! That’s my thumb! Whose thumb do you think that is?', choices: [{ text: 'It was under Mardonius’s bed, at the camp.', goto: 'sl1' }] },
    sl1: { speaker: 'narrator', look: HELPIS, text: 'Helpis stops sweeping.', next: 'sl2' },
    sl2: { text: 'Bought it, then! Good man!', choices: [{ text: 'It was one of the six on the stairs. You never sold them.', goto: 'sl3' }] },
    sl3: { text: 'He could have one like it! Anybody could! How do you know it was ever on my stairs?', choices: [
      { text: 'It’s stood in a ring of oil. They all leak, Fuscus.', goto: 'slLeak' },
      { text: 'It was damp where he’d put it.', goto: 'slDamp' },
    ] },
    // ---- told
    slLeak: { speaker: 'narrator', look: 'npc', text: 'He wipes the bottom of it with his hand, and stands it on the bench, and waits. It doesn’t take long.', next: 'slLeak2' },
    slLeak2: { to: HELPIS, text: 'How long have they done that?', next: 'slLeak3' },
    slLeak3: { speaker: HELPIS, to: 'npc', text: 'Since the wedding.', next: 'slLeak4' },
    slLeak4: { to: HELPIS, text: 'People buy them.', next: 'slLeak5' },
    slLeak5: { speaker: HELPIS, to: 'npc', text: 'They’re a lovely shape.', next: 'slLeak6' },
    slLeak6: { speaker: 'narrator', look: 'npc', text: 'He looks along the shelf. It takes him some time to get to the end of it.', next: 'slLeak7' },
    slLeak7: { text: 'So he was on my stairs. That night.', next: 'slLeak8' },
    slLeak8: { text: (c) => (c.flag('mq07-supper') ? 'He carried Festus. He sat there and had three bowls.' : 'He carried Festus. He had the back corner.'), next: 'slTold' },
    slTold: { speaker: 'narrator', look: 'npc', text: 'He puts the lamp back with the other five.', effects: (c) => c.setFlag('mq07-fuscus', 'told'), end: true },
    // ---- spared
    slDamp: { text: 'It’s that camp! It’s all marsh, up there! I’ve always said it was marsh!', next: 'slDamp2' },
    slDamp2: { speaker: 'narrator', look: HELPIS, text: 'Helpis looks at the lamp, and at the wet on your hand, and at you.', next: 'slDamp3' },
    slDamp3: { speaker: HELPIS, to: 'npc', text: 'Go and see if the kiln’s all right.', next: 'slDamp4' },
    slDamp4: { to: HELPIS, text: 'It’s out!', next: 'slDamp5' },
    slDamp5: { speaker: HELPIS, to: 'npc', text: 'Go and see.', next: 'slDamp6' },
    slDamp6: { speaker: 'narrator', look: HELPIS, text: 'She waits until he has gone.', next: 'slDamp7' },
    slDamp7: { speaker: HELPIS, text: (c) => (c.flag('mq07-supper') ? 'He was on the stairs, then. That night. …I gave him Festus’s bowl.' : 'He was on the stairs, then. That night. …He carried him. He had the back corner.'), next: 'slSpared' },
    slSpared: { speaker: HELPIS, text: 'Don’t you tell Fuscus. Either thing.', effects: (c) => c.setFlag('mq07-fuscus', 'spared'), end: true },
  },
});

// ------------------------------------------------------------------ after it: she has done extra

const homeAgain = defineDialogue({
  id: 'mq07-home',
  npcs: [],
  start: () => 'ho0',
  nodes: {
    ho0: { text: 'Is he with you, Mardonius? I’ve done extra.', choices: [
      { text: 'He was the one who told them which gate.', goto: 'hoTell' },
      { text: 'He’s been sent away. For the couriers.', goto: 'hoLie' },
    ] },
    hoTell: { text: 'Which gate what?', choices: [{ text: 'Festus’s gate.', goto: 'hoTell2' }] },
    hoTell2: { speaker: 'narrator', look: 'npc', text: 'She has a bowl in one hand and the spoon in the other. She goes on holding them.', next: 'hoTell3' },
    hoTell3: { speaker: FUSCUS, text: 'He had the back corner. On the right. He kept it level.', next: 'hoTell4' },
    hoTell4: { text: 'I gave him Festus’s bowl.', next: 'hoTold' },
    hoTold: { speaker: 'narrator', look: 'npc', text: 'She washes it. Then she washes it again.', effects: (c) => c.setFlag('mq07-told-house', 'told'), end: true },
    hoLie: { text: 'What, tonight? With nothing to eat?', next: 'hoLie2' },
    hoLie2: { speaker: FUSCUS, text: 'They never tell them. They never told Festus.', next: 'hoLied' },
    hoLied: { text: 'I’ll keep it by for him, then. He’ll be back for the Ides.', effects: (c) => c.setFlag('mq07-told-house', 'lied'), end: true },
  },
});

// ------------------------------------------------------------------ Mardonius (merged into his dialogue in tabula.ts)

/** Mardonius's entry node at the feast, or null. */
export function mardoniusAurumStart(c: DialogueContext): string | null {
  if (stage(c, MQ7) !== 'feast' || fate(c)) return null;
  if (!questVar(c, MQ7, 'riteDone')) return 'mdHush';
  return c.memory.md7 ? 'mdHub' : 'md0';
}

/** What you have on him. Each once; he answers all of it, and none of it is what he minds. */
const proofs = (): DialogueChoice[] => [
  { text: '“Three, I heard. But they were big.”', if: (c) => !!c.flag('mardonius-three') && notAsked('three')(c), effects: asking('three'), goto: 'mdThree' },
  { text: '(Stand the lamp on the bench.)', if: (c) => !!c.flag('mq07-lamp') && notAsked('lamp')(c), effects: asking('lamp'), goto: 'mdLamp' },
  { text: 'You’ve had my bag out three times.', if: (c) => !!c.flag('mq07-slip') && notAsked('bag')(c), effects: asking('bag'), goto: 'mdBag' },
  { text: '(Give him his letter.)', if: (c) => c.hasItem(LETTER) && notAsked('letter')(c), effects: asking('letter'), goto: 'mdLetter' },
  { text: 'What did Festus lend you?', if: (c) => !!c.flag('mq07-lent') && notAsked('lend')(c), effects: asking('lend'), goto: 'mdLend' },
  { text: 'You told them which gate.', goto: 'mdGate' },
];

export const MARDONIUS_AURUM: Record<string, DialogueNode> = {
  mdHush: { text: 'Not yet. Do this bit first. I’ll help you.', end: true },
  md0: {
    text: (c) => (c.flag('mq07-rite') === 'clean' ? 'Look at you! My first time I’d got both of them covered. I walked into the bull.' : 'It’s the left, for next time. Nobody tells you. My first time I’d got both of them covered, and I walked into the bull.'),
    effects: (c) => {
      c.memory.md7 = true;
    },
    next: 'md1',
  },
  md1: { speaker: 'narrator', text: 'He breaks his bread, and holds half of it out to you.', choices: [
    { text: '(Take it.)', goto: 'md1a' },
    { text: '(Leave it in his hand.)', goto: 'md1b' },
  ] },
  md1a: { text: 'It’s not bad, is it? Ursus does it himself. Nobody’s allowed to say so.', next: 'mdHub' },
  md1b: { text: '…Ah. Is it that?', next: 'mdHub' },
  mdHub: { text: 'Go on, then.', choices: proofs() },
  mdThree: { text: 'Did I say that? …Dromo said nine. I ought to have said nine. It was such a good place for it.', choices: proofs() },
  mdLamp: { text: 'I only took it to see the step by. I’d come to see if it was… It ruined two letters. How does she live with them?', choices: proofs() },
  mdBag: { text: 'They showed me the list, that night, to see if I could read it. Nails, forty! I thought it was orders. I thought, somebody’s being told something, and it isn’t me. So I copied it out for the chief.', next: 'mdBag_2' },
    mdBag_2: { text: 'He shut his door for a whole day over it. And I kept going back to your bag for the rest of it, and there’s one sock. I’ve had it inside out. …What is the pig?', choices: [
    { text: 'It’s a pig. It got out, and they ate it.', goto: 'mdPig' },
    { text: 'I’m not telling you.', goto: 'mdPigNo' },
  ] },
  mdPig: { speaker: 'narrator', text: 'He starts to laugh. Then he sees that you mean it, and he can’t stop.', choices: proofs() },
  mdPigNo: { text: 'No. I wouldn’t either.', choices: proofs() },
  mdLetter: { speaker: 'narrator', text: 'He reads it through, as if somebody else had written it. He folds it up on the old creases, and gives it back.', choices: proofs() },
  // The one thing he minds.
  mdLend: { text: 'Nothing. He never asked me, either. He asked everybody. He asked a man at Capua while I was standing there. …I’d have gone.', choices: proofs() },
  // ---- straight from here
  mdGate: { text: 'They wanted to know what time he’d be there. That was all it was. A man bought me a dinner, and he knew my mare’s name, and he asked me what time.', next: 'mdGate_2' },
    mdGate_2: { text: 'He said it was a robbery. There was something in the bag that somebody wanted back, and your friend would wake up with a headache.', next: 'mdGate_3' },
    mdGate_3: { text: 'I thought about that, under the bier, all the way out to the tomb. If it had been a headache he’d have been telling it for years. He’d have told it better than I do.', choices: [
    { text: 'How much?', goto: 'mdMuch' },
    { text: 'You carried him.', goto: 'mdCarried' },
  ] },
  mdMuch: { text: 'Five hundred. …It was for March as well.', choices: [{ text: 'You carried him.', goto: 'mdCarried' }] },
  mdCarried: { text: 'They were one short.', choices: [{ text: 'Who told you what road he was on?', goto: 'mdChief' }] },
  mdChief: { text: 'The chief did. He told two of us, me and Aebutius, and nobody else in Rome. And then he waited to see if there’d be anybody at the gate.', next: 'mdChief2' },
  mdChief2: { text: 'So he’s known it was one of us since that morning. He’s been giving us both figs.', choices: [
    { text: 'Get up.', goto: 'mdUp' },
  ] },
  mdUp: { text: 'I’ve a horse at the Viminal gate. I’d be at Tibur before they’d finished the bread. …You could be looking at the bull.', choices: [
    { text: 'No.', goto: 'mdNo' },
    { text: '(Look at the bull.)', goto: 'mdBull' },
  ] },
  mdBull: { speaker: 'narrator', text: 'When you look round he has got as far as the stair, and Cassius Ursus is standing on it.', next: 'mdNo' },
  mdNo: { text: 'No. …I did like it, at your house.', next: 'mdDraw' },
  mdDraw: { speaker: 'narrator', text: 'He has a knife out. He is holding it as though somebody had asked him to cut the bread.', end: true },
};

/** In the middle of the supper, on your feet, with everybody's hand up. The man you have come for helps you. */
const eye = defineDialogue({
  id: 'mq07-eye',
  npcs: [],
  start: () => 'ey0',
  nodes: {
    ey0: { speaker: 'narrator', text: 'Everybody has put a hand up over one eye.', choices: eyes() },
    eyNew: { speaker: 'narrator', look: 'npc-initiate-2', text: 'Modestus is looking at you. He has a hand ready.', choices: eyes() },
    eyMard: { speaker: 'narrator', to: 'npc-mardonius', look: 'npc-mardonius', text: 'Mardonius is further along. He has turned round to look for you, and he taps with one finger, so that you’ll see which. It’s his left.', effects: (c) => c.setFlag('mq07-shown', true), choices: eyes() },
    eyL: { speaker: 'narrator', look: 'npc-initiate-2', text: 'You cover the left. Modestus covers his left.', end: true },
    eyR: { speaker: 'narrator', look: 'npc-initiate-2', text: 'You cover the right. Modestus covers his right. Nobody else has.', end: true },
    eyB: { speaker: 'narrator', text: 'It goes dark. Somebody beside you whispers, “Is it over?”', end: true },
  },
});

function eyes(): DialogueChoice[] {
  return [
    { text: '(Look at the new one.)', if: notAsked('eyNew'), effects: asking('eyNew'), goto: 'eyNew' },
    { text: '(Look at Mardonius.)', if: notAsked('eyMard'), effects: asking('eyMard'), goto: 'eyMard' },
    { text: '(Cover the right one.)', goto: 'eyR' },
    { text: '(Cover the left one.)', goto: 'eyL' },
    { text: '(Cover both.)', goto: 'eyB' },
  ];
}

// ------------------------------------------------------------------ the clerk of the Horrea Piperataria

const clerk = defineDialogue({
  id: 'npc-clerk-piperataria',
  npcs: ['npc-clerk-piperataria'],
  priority: 90,
  start: (c) => (c.flag('mq07-malchus-taken') ? 'kGone' : running(c) && !c.memory.pointed ? 'k0' : 'kIdle'),
  nodes: {
    k0: { speaker: 'narrator', text: 'He puts one finger up, and shuts his eyes. You both wait.', next: 'k1' },
    k1: {
      text: '…No. It’s gone. It’s worse when it goes. Are you buying, or… Hold on. …No. Or are you asking?',
      choices: [
        { text: 'What’s pepper, today?', if: (c) => !c.memory.price, goto: 'kPrice' },
        { text: 'There’s a man with a lot of rings.', goto: 'kMalchus' },
        { text: 'Neither.', end: true },
      ],
    },
    kPrice: { text: 'It’s seven the pound. It was seven yesterday, and it’ll be seven when I’m dead, which’ll be the pepper. It comes from the other side of the world, and it’s seven, and I can’t taste my dinner.', effects: (c) => { c.memory.price = true; c.setFlag('mq07-seven', true); }, choices: [{ text: 'There’s a man with a lot of rings.', goto: 'kMalchus' }, { text: 'I’ll think about it.', end: true }] },
    kMalchus: {
      text: 'That’s Malchus! By the door, there, giving somebody a cinnamon stick. He gives everybody something. I’ve had a shawl off him, and a goose, and he remembers the children, he does all their names.',
      effects: (c) => {
        c.memory.pointed = true;
      },
      end: true,
    },
    kIdle: { text: (c) => (c.memory.price ? 'Seven the pound.' : 'Don’t breathe in! Out’s all right. It’s in that does it.'), end: true },
    kGone: { text: 'Two soldiers came for his sacks, big lads, and they put them over their shoulders, and one of the sacks had a hole in it. They had to be led home. …I’ve still got the shawl.', end: true },
  },
});

// ------------------------------------------------------------------ Malchus son of Iarhai, of Palmyra

const malchusHub = (): DialogueChoice[] => [
  { text: '“Nails, forty, long ones.”', if: (c) => !!c.flag('list-known') && notAsked('list')(c), effects: asking('list'), goto: 'mList' },
  { text: 'What’s pepper, today?', if: (c) => !c.flag('mq07-pepper-cheap'), goto: 'mPriceList' },
  { text: 'Who does your stars?', if: (c) => !c.flag('mq07-chaldaean-named'), goto: 'mStars' },
  { text: 'Could you change this for me? (The Parthian drachm.)', if: (c) => c.hasItem(DRACHM) && !c.memory.drachm, goto: 'mDrachm' },
  { text: 'Nothing today.', end: true },
];

/** He wants everybody in Rome to be his friend, and he is frightened of a shopping list. */
const malchus = defineDialogue({
  id: 'npc-malchus',
  npcs: ['npc-malchus'],
  priority: 90,
  start: (c) => {
    if (unmasked(c, 'mercator-piperis')) return 'mUnmasked';
    if (running(c)) return c.memory.met ? 'mHub' : 'm0';
    return 'mIdle';
  },
  nodes: {
    m0: {
      text: 'Come in, come in out of the sun! I saw you come round the sacks, and I said, that’s a friend of somebody’s, you can always tell, it’s the way they walk! Whose friend are you?',
      effects: (c) => {
        c.memory.met = true;
      },
      choices: [
        { text: 'Gratus’s. He bought four pounds off you.', goto: 'mGratus' },
        { text: 'Nobody’s.', goto: 'mNobody' },
      ],
    },
    mGratus: { text: 'He did! Oh, a lovely man! It was all for his mother, he said, she can’t get enough of it. How is she? Is she still in bed?', choices: [{ text: 'He’s been taken ill. It was the sun.', goto: 'mGratus2' }, { text: 'Somebody shot him.', goto: 'mGratus3' }] },
    mGratus2: { speaker: 'narrator', text: 'He ties up a pound of pepper in a cloth, and he won’t take anything for it.', effects: (c) => { if (!c.memory.gift) c.giveItem('piper'); c.memory.gift = true; }, next: 'mGratus4' },
    mGratus3: { text: 'Shot him? Who’d shoot him? He was a very nice man. Is he… He’s not dead? Oh, good. Oh, that’s very good.', next: 'mGratus2' },
    mGratus4: { text: 'Say it’s from a friend. Sit down. …Not on that one. On this one.', next: 'mLion' },
    mNobody: { text: 'Nobody’s! Then you’re mine! Sit down, sit down, have a cushion. …Not on that one. On this one.', next: 'mLion' },
    mLion: { speaker: HILARUS, text: 'Malchus! This five hundred for the Lion. What am I putting it under?', next: 'mMet' },
    mMet: { text: 'Presents! Put presents! He asks me every month, and it’s always presents! I can’t help it, I see a thing and I think, who’d like that? …What can I get you? What do you like?', choices: malchusHub() },
    mHub: { text: 'My friend! You came back! I said you would, I said to Hilarus, that one’ll be back. What can I get you?', choices: malchusHub() },
    mMore: { text: 'What else? There must be something! Have you got a mother?', choices: malchusHub() },

    // ---- the list
    mList: { speaker: 'narrator', text: 'He goes on smiling for a while after he has stopped.', next: 'mListB' },
    mListB: { text: 'Who are you from?', choices: [{ text: 'Rufa.', goto: 'mList2' }, { text: 'The man with the fish.', goto: 'mList2f' }] },
    mList2f: { text: 'No! No, it says not to trust him! And I haven’t! I’ve not spoken to him since! I crossed the road, I nearly went under a mule!', next: 'mList2' },
    mList2: {
      text: 'Rufa! Nobody told me there was a Rufa! I sent it straight to Asclepiodotus, on the Clivus Victoriae, I didn’t sleep, he’s had the pig a week. He says it’s under Mars. Does she know it’s under Mars?',
      effects: (c) => c.setFlag('mq07-chaldaean-named', true),
      next: 'mList3',
    },
    mList3: {
      text: 'Is it money? Is it more money she wants? It’s in the usual… Have some pepper. Have it at three. Have it at two, it’s nothing to me, it’s only there to go on top.',
      effects: (c) => c.setFlag('mq07-pepper-cheap', true),
      next: 'mList4',
    },
    mList4: { speaker: 'narrator', text: 'He looks at the sack that you weren’t to sit on, and then at all the others, one after another.', next: 'mMore' },

    // ---- the ordinary ways
    mStars: {
      text: 'Asclepiodotus, on the Clivus Victoriae. Oh, you must go! Say I sent you! He’s told me I’ll have a long life, he’s told me that twice, it was fifty each time, and I came out so happy!',
      effects: (c) => c.setFlag('mq07-chaldaean-named', true),
      next: 'mMore',
    },
    mPriceList: {
      text: 'For you? For you, four! And I’ll put something in with it.',
      choices: [
        { text: 'It’s seven everywhere else.', if: (c) => !!c.flag('mq07-seven'), goto: 'mPrices' },
        { text: '(Work out what it cost him.)', if: (c) => !c.flag('mq07-seven'), check: { skill: 'mercatura', difficulty: 25, label: 'Mercatura', pass: 'mPrices', fail: 'mPricesNo' } },
        { text: 'That’s very kind of you.', goto: 'mMore' },
      ],
    },
    mPrices: { text: 'Is it? Is it seven? Everywhere? …Well, they’ve got their reasons, I’m sure. Don’t tell them, will you? They’re all friends of mine.', effects: (c) => c.setFlag('mq07-pepper-cheap', true), next: 'mPrices2' },
    mPrices2: { speaker: 'narrator', text: 'It costs five to land it. He moves round until he is standing between you and one of the sacks.', next: 'mMore' },
    mPricesNo: { speaker: 'narrator', text: 'You get as far as Alexandria, and lose your place.', next: 'mMore' },
    mDrachm: {
      text: 'Oh, now, that’s kind, but I couldn’t. That’s foreign, that is. I don’t think I’ve ever seen one. Put it away, put it away, my friend! …Where did you get it?',
      effects: (c) => {
        c.memory.drachm = true;
      },
      choices: [{ text: 'It was in a dead man’s sock.', goto: 'mDrachmD' }, { text: 'I thought it might be one of yours.', goto: 'mDrachmM' }],
    },
    mDrachmD: { text: 'Oh, the poor man! In his sock? Had he a family? Give them something from me. No, don’t say it’s from me.', next: 'mDrachm2' },
    mDrachmM: { text: 'Mine? No! No, no, no! What would I want with one of those? Where would I keep it?', next: 'mDrachm2' },
    mDrachm2: { speaker: 'narrator', text: 'He goes and stands next to one of the sacks. He puts his hand on it, as you would on a dog.', effects: (c) => c.setFlag('mq07-pepper-cheap', true), next: 'mMore' },
    mUnmasked: { text: 'You could have just asked! I’d have given you some! I’d have given you a bag for it!', end: true },
    mIdle: { text: 'Come in, come in! No? Another day, then! Take a cinnamon stick, take two! I’m always here!', end: true },
  },
});

// ------------------------------------------------------------------ Asclepiodotus, the Chaldaean

/** He has been paid to cast a horoscope for Rufa's pig. It has got hold of him. */
const asclepiodotus = defineDialogue({
  id: 'npc-asclepiodotus',
  npcs: ['npc-asclepiodotus'],
  priority: 90,
  start: (c) => {
    if (unmasked(c, 'asclepiodotus') || !running(c)) return 'cIdle';
    if (c.memory.alone) return c.memory.pig ? 'cBackPig' : 'cBack';
    return c.memory.met ? 'cAsk' : 'c0';
  },
  nodes: {
    c0: {
      text: 'Is it about the pig?',
      effects: (c) => {
        c.memory.met = true;
      },
      choices: [
        { text: 'Yes.', if: (c) => !!c.flag('list-known'), goto: 'cPig' },
        { text: 'What pig?', goto: 'cWhat' },
      ],
    },
    cWhat: { text: 'No. No, no. There is no pig. It’s a word we have, among ourselves. Is it a birth or a journey?', next: 'cAsk' },
    cAsk: {
      text: 'It’s fifty for a birth. It’s seventy if you don’t know the hour, because then I must do all twelve, and eleven of those are for nobody. You’d be surprised who has eleven for nobody. Consuls.',
      choices: [
        { text: 'I’ve come about the pig.', if: (c) => !!c.flag('list-known'), goto: 'cPig' },
        { text: '(Pay him fifty.)', enabled: (c) => c.denarii() >= 50, effects: (c) => { c.pay(50); }, goto: 'cReading' },
        { text: 'Malchus said that you’d do it for nothing.', if: (c) => !!c.flag('mq07-chaldaean-named'), check: { skill: 'rhetoric', difficulty: 40, label: 'Persuade', pass: 'cMalchus', fail: 'cNo' } },
        { text: 'Not today.', end: true },
      ],
    },
    cPig: { text: 'I have cast it four times. I had nine years at Alexandria, under men who had never been wrong, and I never saw one like it.', next: 'cPig_2' },
    cPig_2: { text: 'It is born under Mars. It has Saturn in the house of its friends. The Moon wants nothing to do with it. That is not a pig. That is a general.', choices: [
      { text: 'Can I see it?', goto: 'cPig2' },
      { text: 'What if it’s only a pig?', goto: 'cPig1' },
    ] },
    cPig1: { text: 'That is what I put, the first time! I wrote, it appears to be a pig. And he sent it back, with a cheese, and he said, look again.', choices: [{ text: 'Can I see it?', goto: 'cPig2' }] },
    cPig2: { text: 'Would you? Would you look at it? I have had nobody I could show it to. It is the best thing I’ve done, and it’s for a pepper merchant. It’s at the back, it’s on four sheets. Don’t touch the table.', effects: (c) => { c.memory.pig = true; }, next: 'cAlone' },
    cMalchus: { text: 'He would. He owes me for two long lives and a voyage, and each time he brings a cheese. …Sit down, then. What hour were you born?', choices: [{ text: 'About dawn.', goto: 'cDawn' }, { text: 'I don’t know.', goto: 'cDawn2' }] },
    cReading: { text: 'And what hour was it?', choices: [{ text: 'About dawn.', goto: 'cDawn' }, { text: 'I don’t know.', goto: 'cDawn2' }] },
    cDawn: { text: 'They all say dawn. I have done four hundred births, and by their account there was nobody in Rome ever born after breakfast. I shall need the big book. Don’t touch the table.', next: 'cAlone' },
    cDawn2: { text: 'You don’t know. No. Your mother was there, but one doesn’t like to ask her. Then it’s the big book. Don’t touch the table.', next: 'cAlone' },
    cAlone: {
      speaker: 'narrator',
      text: 'He goes through to the back. You can hear him moving things.',
      effects: (c) => {
        c.memory.alone = true;
      },
      end: true,
    },
    cBackPig: { text: 'There. Look where Saturn is. …You do see it?', choices: [
      { text: 'It’s a general.', goto: 'cGeneral' },
      { text: 'It got out, and they ate it.', if: (c) => !!c.flag('pig-known'), goto: 'cAte' },
      { text: 'It’s a pig.', goto: 'cJust' },
    ] },
    cGeneral: { text: 'Thank you. I shall remember that you said that. Nine years, at Alexandria, and one evening somebody comes in off the street and simply sees it.', end: true },
    cAte: { text: 'They ate it? …But that’s here! That’s this, look, here, going down, on the seventh day! I had that as the fall of a city! I wasn’t wrong! I was only wrong about the size!', end: true },
    cJust: { text: 'I had a wife who spoke like that. I’d show her the whole heaven, laid out, in two colours, and she’d say, that’s a goat.', end: true },
    cBack: { text: 'You’ll have a long life. They nearly all do, when I’ve drawn it. In your case I should keep out of caves, there’s something about a cave, I didn’t like the look of it at all.', end: true },
    cNo: { text: 'Did he! Then he may come and say so himself, and he may bring what he owes me, for two long lives and a voyage, and not another cheese!', end: true },
    cIdle: { text: 'Not today. I’m not at leisure. The Moon is in a very poor position, and I have a cheese to finish.', end: true },
  },
});

// ------------------------------------------------------------------ Cassius Ursus, the Father of the cave

/** He doesn't lie and he doesn't explain. */
const ursus = defineDialogue({
  id: 'npc-cassius-ursus',
  npcs: ['npc-cassius-ursus'],
  priority: 90,
  start: (c) => {
    if (fate(c)) return 'uAfter';
    if (stage(c, MQ7) === 'feast') return !night(c) ? 'uDay' : questVar(c, MQ7, 'riteDone') ? 'uFeast' : 'uPlace';
    if (running(c) && !unmasked(c, 'mardonius')) return c.memory.met ? 'uAsk' : 'u0';
    return 'uIdle';
  },
  nodes: {
    u0: {
      text: 'You want the baths. They’re next door. I say next door. It’s the door after.',
      effects: (c) => {
        c.memory.met = true;
      },
      choices: [{ text: 'I don’t want the baths.', goto: 'uAsk' }],
    },
    uAsk: {
      text: 'What, then?',
      choices: [
        { text: 'One of your Lions sold a man at the Capena Gate.', check: { skill: 'rhetoric', difficulty: 40, label: 'Persuade', pass: 'uTells', fail: 'uNo' } },
        { text: 'Pudens sent me. He says that you’ve never told a lie.', if: (c) => completed(c, MQ5), check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'uTells', fail: 'uNo' } },
        // (slower, and it doesn't depend on being clever)
        { text: '(Help him with the lamps.)', if: (c) => !c.memory.lamps, goto: 'uLamps' },
        { text: 'Nothing.', end: true },
      ],
    },
    uLamps: { speaker: 'narrator', text: 'He looks at you, and gives you the oil. You go down one side and he goes down the other. There are twenty-two of them.', effects: (c) => { c.memory.lamps = true; }, next: 'uLamps2' },
    uLamps2: { text: 'You’ve not spilt any. No, that isn’t so. You spilt some at the fourth one, and I saw it and said nothing. …Now ask me what you came to ask.', choices: [{ text: 'Which of your Lions gets money from a pepper merchant?', goto: 'uTells' }] },
    uTells: {
      text: 'Mardonius. I’ve not seen it done. I’ve seen the pepper man hand him a purse, and I’ve heard him say, you shouldn’t have.', next: 'uTells_2' },
    uTells_2: { text: 'He makes the others laugh. He has made me laugh, twice, and I didn’t want to. He’s brought two down here who were never asked. One smells, and the other one looks at my ceiling and says it’s wrong.',
      next: 'uTells2',
    },
    uTells2: {
      text: 'There’s a supper, when it’s dark. All three will be here. They’ve said they will, that’s all I know. You may come, if you’ll do as the others do. I can’t tell you what it is that they do. It’s secret.',
      effects: (c) => c.setFlag('mq07-feast-promised', true),
      end: true,
    },
    uNo: { text: 'I won’t tell you I don’t know, because I do. But what’s said down here stays down here. Mind the third step. It isn’t dangerous, I only mean that people have fallen on it.', end: true },
    uDay: { text: 'It’s when it’s dark. You’re early. I don’t mind that you’re early, but there’s nothing to eat.', end: true },
    uPlace: { text: 'Over there, by the new one. Do what the others do, and don’t talk. I’m allowed to talk. I’m telling you what to do.', end: true },
    uFeast: { text: 'He’s along there, on the bench. Say what you have to say to him. I’ll be on the stair. I’m not guarding it, I’m standing on it, but he won’t get by me.', end: true },
    uAfter: {
      text: (c) => (fate(c) === 'father' ? 'He’s not here now. I’ll tell you where, if you ask me, because I’d have to, so I’d be glad if you didn’t ask me.' : 'There’s a place on the bench now, if you want one. I’d not say that if there weren’t. You’d have to learn which eye.'),
      end: true,
    },
    uIdle: { text: 'You want the baths. They’re next door. I say next door. It’s the door after.', end: true },
  },
});

export default [clerk, malchus, asclepiodotus, ursus, supper, sixth, homeAgain, eye];
