/**
 * mq-06-sacculus, "The Purse" (docs/STORY.md chapter 6): the money behind the plot. Quests react to
 * node ids, not to texts:
 *
 *   npc-pudens              sLead (the Purse's lead: the quest starts), sDrachm (the drachm handed
 *                           back), sDone (the report is over: the quest completes)
 *   npc-horrearius          hNames (Avitus named, and his two visitors), hHire (you are a porter now:
 *                           content/porterDay.ts), hOpen (a bay opened by day)
 *   mq06-foreman            wEnd (paid off, less the sack)
 *   npc-ianitor-horreorum   nOpen (a bay opened at night: a bribe, or you were on the sacks)
 *   npc-euhodus             eConfessEnd (he gives up the buyer: unmasked by the arrow), ePage (he sells the page)
 *   npc-puer-euhodi         fLedger (the boy brings out the page: Euhodus unmasked)
 *   npc-hermogenes, npc-lycus  scale (the other porter's sack is on the banker's scale)
 *   npc-hermogenes          hgOthers (his ready price for Parthian silver: unmasked by the drachm)
 *   npc-lycus               lTablets (the clerk's tablets: Hermogenes unmasked)
 *   mq06-heads              kEnd (Callistus has counted the lamp shop)
 *   npc-avitus              aTake (he pays, and goes: no fight), aFight (he calls his knife-men),
 *                           aArrested / aRun / aKill (the player's choice once the knife-men are down)
 *   mq06-papers             pEnd (the last line of the accounts; flag mq06-copyist)
 *
 * Pudens's, Euhodus's and Hermogenes's nodes are merged into their own dialogues
 * (dialogue/content/columna.ts, vendors.ts) through PUDENS_SACCULUS, EUHODUS_SACCULUS and
 * HERMOGENES_SACCULUS. The `mq06-*` dialogues are opened by the quest. The flags kept: `board:<member>`
 * and `board-how:<member>` (the board), `mq06-bay-open`, `mq06-knives-found`, `mq06-knives-dead`,
 * `mq06-avitus-fate`; and what people will remember: `mq06-porter` (hired / paid), `mq06-heard` (you
 * dropped a sack more than once), `mq06-charge` (what Avitus was arrested for), `mq06-copyist` (what
 * became of the last line: whole / torn, then given / kept), `mq06-felix` (who the boy's master thinks
 * took the page), `mq06-debt` / `mq06-eleven`, `mq06-heads`, `mq06-fish`, `mq06-bill`.
 */
import { hourOf } from '../../content/director';
import { completed, notStarted, stage } from '../../content/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext, type DialogueNode } from '../types';
import { AURUM_CHOICES, MQ7 } from './aurum';

export const MQ6 = 'mq-06-sacculus';
const MQ5 = 'mq-05-tabula';
const DRACHM = 'quest-drachma-parthica';
const ARROW = 'quest-sagitta-dacica';
const PAGE = 'quest-rationes-euhodi';
const SILVER = 'quest-saccus-argenti';
const PAPERS = 'quest-chartae-aviti';
const AS = 1 / 16;

const HELPIS = 'npc-helpis';
const FUSCUS = 'npc-marius-fuscus';
const CAPITO = 'npc-capito';

const running = (c: DialogueContext) => c.quest(MQ6)?.running === true;
const unmasked = (c: DialogueContext, id: string) => c.flag(`board:${id}`) === true;
const fate = (c: DialogueContext) => c.flag('mq06-avitus-fate');
/** The Eastern Gold's three men are all proven (Chapter 7). */
const goldBroken = (c: DialogueContext) => ['mercator-piperis', 'asclepiodotus', 'mardonius'].every((id) => unmasked(c, id));
const notAsked = (key: string) => (c: DialogueContext) => !c.memory[`q6:${key}`];
const asking = (key: string) => (c: DialogueContext) => {
  c.memory[`q6:${key}`] = true;
};
/** Daytime at the warehouse: the keeper's hours (the porter has the night). */
const daytime = (c: DialogueContext) => {
  const h = hourOf(c.game);
  return h >= 6 && h < 19;
};
const porter = (c: DialogueContext) => typeof c.flag('mq06-porter') === 'string';

// ------------------------------------------------------------------ Pudens (merged into his dialogue in columna.ts)

/** Pudens's entry node once Act II has begun (after mq-05), or null. */
export function pudensSacculusStart(c: DialogueContext): string | null {
  if (!completed(c, MQ5)) return null;
  const s = stage(c, MQ6);
  if (s === 'report') return 'sR0';
  if (s) return !c.hasItem(DRACHM) && !c.memory.drachmBack ? 'sDrachmBack' : 'sBusy';
  if (c.quest(MQ7)?.running) return 'sBusy';
  return completed(c, MQ6) ? 'sAfter' : 'sHub';
}

/** The board's four groups: the Purse and the Eastern Gold lead somewhere (Chapters 8–9 come later). */
const groups = (): DialogueChoice[] => [
  { text: 'The money. Who’s paying for it.', if: (c) => notStarted(c, MQ6), goto: 'sLead' },
  ...AURUM_CHOICES,
  { text: 'The Dacians.', if: notAsked('falx'), effects: asking('falx'), goto: 'sFalx' },
  { text: 'The one you’ve had dinner with.', if: notAsked('toga'), effects: asking('toga'), goto: 'sToga' },
  { text: 'It’s the banker who has the fish. You can let the fishmongers go.', if: (c) => !!c.flag('mq06-ring') && !!c.flag('pudens-list') && !c.flag('mq06-fish'), goto: 'sFish' },
  { text: 'Not today.', end: true },
];

export const PUDENS_SACCULUS: Record<string, DialogueNode> = {
  sHub: { text: (c) => (goldBroken(c) ? 'That’s one of the four. Which will it be now?' : 'Sit down, if you like. Which of them would you like first?'), choices: groups() },
  sLead: {
    text: 'There’s half a name on that scraped tablet. “…NARIVS AVIT…” He buys wheat for the army, and he keeps it at Agrippa’s warehouse, on the Vicus Tuscus.',
    effects: (c) => c.startQuest(MQ6, 'lead'),
    choices: [
      { text: 'What do I say I’m there for?', goto: 'sLead2' },
      { text: 'What am I looking for?', goto: 'sLead3' },
    ],
  },
  sLead2: { text: 'They’re always short of porters.', next: 'sDrachm' },
  sLead3: { text: 'If I knew that I’d have written it down.', next: 'sDrachm' },
  sDrachm: {
    // (A node's effects run before its text is rendered: the effect notes whether it handed the coin over.)
    text: (c) => (c.memory.drachmHanded ? 'You’d better have this back. It was in with your sock. Show it to somebody who changes money, and watch his hands.' : 'You’ve still got that Parthian coin. Show it to somebody who changes money, and watch his hands.'),
    effects: (c) => {
      c.memory.drachmBack = true;
      c.memory.drachmHanded = !c.hasItem(DRACHM);
      if (!c.hasItem(DRACHM)) c.giveItem(DRACHM);
    },
    end: true,
  },
  sDrachmBack: {
    text: 'You’ve begun without me. …Quite right. You’d better have this coin back. It was in with your sock.',
    effects: (c) => {
      c.memory.drachmBack = true;
      if (!c.hasItem(DRACHM)) c.giveItem(DRACHM);
    },
    end: true,
  },
  sFalx: { text: 'They’ve shut the gate to visitors since the Column. I’m looking for somebody who has to deliver there.', next: 'sHub' },
  sToga: { text: 'He’s asked me again for the Kalends. I thought I’d go.', next: 'sHub' },
  // The man with the fish.
  sFish: { speaker: 'narrator', text: 'He looks along the threads until he comes to the fish.', next: 'sFish2' },
  sFish2: { text: (c) => (c.flag('pudens-list') === 'mine' ? 'A banker. …I’d only kept the one. I’d rather got used to him. He does a very good eel.' : 'A banker. …I’d rather got used to them. One of them does a very good eel.'), effects: (c) => c.setFlag('mq06-fish', true), next: 'sFish3' },
  sFish3: { text: (c) => (c.flag('pudens-list') === 'mine' ? 'I’ll have him sent home. He can leave the eel.' : 'I’ll have them sent home. They can leave the eel.'), next: 'sHub' },
  sBusy: { text: (c) => (stage(c, MQ6) && stage(c, MQ6) !== 'done' ? 'The grain, the swords and the bank. How many have you got?' : 'Have you brought me a name?'), choices: groups() },

  // ---- the report
  sR0: { text: 'You’ve got chaff in your hair. No, sit down, it doesn’t matter. …Well?', choices: [{ text: '(Tell him.)', goto: 'sR1' }] },
  sR1: { text: 'We’ll leave the sword man where he is, and the banker. They only know Avitus. But people will go and see them now, and I’d like to know who.', next: 'sR2' },
  sR2: {
    text: (c) =>
      fate(c) === 'arrested'
        ? c.flag('mq06-charge') === 'measure'
          ? 'And I’ve a man across the yard for false measure. The guard wrote down what he was told.'
          : 'And I’ve Avitus across the yard. He’s asked what we charge for the room.'
        : fate(c) === 'killed'
          ? 'And Avitus is dead. …Had he anything in his hand?'
          : 'And Avitus was on the river before it was dark. So they’ll have heard.',
    choices: [
      { text: 'It’s what he agreed to.', if: (c) => fate(c) === 'arrested' && c.flag('mq06-charge') === 'measure', goto: 'sRmeasure' },
      { text: 'No.', if: (c) => fate(c) === 'killed', goto: 'sRdead' },
      { text: 'He gave me two hundred and ninety-six denarii.', if: (c) => fate(c) === 'ran' && !!c.flag('mq06-took'), goto: 'sRtook' },
      { text: 'He got past me.', if: (c) => fate(c) === 'ran' && !!c.flag('mq06-took'), goto: 'sRlied' },
      { text: '(Go on.)', if: (c) => fate(c) === 'arrested' ? c.flag('mq06-charge') !== 'measure' : fate(c) === 'ran' ? !c.flag('mq06-took') : false, goto: 'sR3' },
    ],
  },
  sRmeasure: { text: 'It’s a fine, for that. He’s paid it. …I’ve asked them to lose the key till I can think of something else.', next: 'sR3' },
  sRdead: { speaker: 'narrator', text: 'He nods, and moves the figs a little to one side.', next: 'sR3' },
  sRtook: { text: 'He’ll have told you it was three hundred. Keep it.', next: 'sR3' },
  sRlied: { text: 'He’s a very large man to get past.', next: 'sR3' },
  sR3: {
    text: (c) => (c.hasItem(PAPERS) ? 'You’ve brought his accounts. Would you hold that end?' : 'And you didn’t look in his chest. …No, don’t go back. It’ll have been swept.'),
    choices: [
      { text: '(Hold that end.)', if: (c) => c.hasItem(PAPERS), goto: 'sR4' },
      { text: '(Say nothing.)', if: (c) => !c.hasItem(PAPERS), goto: 'sBill' },
    ],
  },
  sR4: { text: '“Chrysogonus, for the fine hand, two thousand.” I know him. He writes Caesar’s letters out.', next: 'sR4_2' },
    sR4_2: { text: 'When my wife died I had a letter from Caesar. It said that he remembered her at Antioch, and what she had worn.', next: 'sR4_3' },
    sR4_3: { text: 'I’ve kept it in with her things. I’ve been wondering, just now, which of them wrote it.', choices: [
    { text: '(Go on.)', if: (c) => c.flag('mq06-copyist') === 'torn', goto: 'sTorn' },
    { text: '(Go on.)', if: (c) => c.flag('mq06-copyist') !== 'torn', goto: 'sWhole' },
  ] },
  // The smallest line.
  sWhole: {
    text: '“To the copyist at Tryphon’s, forty.” …Who copies at Tryphon’s?',
    choices: [
      { text: 'Gemellus. Festus’s brother.', goto: 'sGiven' },
      { text: 'I don’t know.', goto: 'sKept' },
    ],
  },
  sTorn: {
    text: 'There’s a strip gone from the bottom.',
    choices: [
      { text: 'I tore it off.', goto: 'sTorn2' },
      { text: 'It was like that.', goto: 'sKept' },
    ],
  },
  sTorn2: { text: 'Was it anybody I’d mind about?', choices: [{ text: 'Gemellus. Festus’s brother.', goto: 'sGiven' }, { text: 'No.', goto: 'sKept' }] },
  sGiven: { text: 'Ah.', effects: (c) => c.setFlag('mq06-copyist', 'given'), next: 'sGiven2' },
  sGiven2: { text: 'I shan’t send anybody. Not this week. …She’s had rather a lot of people at the door.', next: 'sBill' },
  sKept: { speaker: 'narrator', text: 'He waits. There is somebody sweeping in the yard, and you both listen to it.', effects: (c) => c.setFlag('mq06-copyist', 'kept'), next: 'sKept2' },
  sKept2: { text: 'Then it’ll have to be a question mark.', next: 'sBill' },
  // Two men in the Silver Pig (if the pig was explained to him).
  sBill: {
    text: (c) => (c.flag('pudens-list') === 'pig' ? 'There’s this. It came here, but it has your name on it.' : 'Well. That’s one lot of them.'),
    choices: [
      { text: '(Read it.)', if: (c) => c.flag('pudens-list') === 'pig', goto: 'sBill2' },
      { text: 'Is it over?', if: (c) => c.flag('pudens-list') !== 'pig', goto: 'sOver' },
    ],
  },
  sBill2: {
    speaker: 'narrator',
    text: 'It is from Chreste. “Two men, one cup each. One stool, by the day. The other one stands. They want to know about the pig and I have told them it was very nice. Three denarii.”',
    choices: [
      { text: 'I’ll pay it.', enabled: (c) => c.denarii() >= 3, effects: (c) => { c.pay(3); c.setFlag('mq06-bill', 'paid'); }, goto: 'sBill3' },
      { text: 'They’re your men.', effects: (c) => c.setFlag('mq06-bill', 'refused'), goto: 'sBill4' },
    ],
  },
  sBill3: { text: 'I should get the other one a stool.', next: 'sOver' },
  sBill4: { text: 'It’s your pig.', next: 'sOver' },
  sOver: { text: (c) => (goldBroken(c) ? 'That makes two. I’d be easier with three.' : 'There are three more. I’d be easier with two of them.'), next: 'sDone' },
  sDone: { text: 'Here. It’s a hundred and fifty. You might brush yourself down before you go across the yard, the chickens will follow you.', end: true },
  sAfter: { text: (c) => (goldBroken(c) ? 'That’s two of them. I’ve nothing for you on the others yet. Have a fig.' : 'Which will it be now?'), choices: groups() },
};

// ------------------------------------------------------------------ Euhodus (merged into his dialogue in vendors.ts)

const priced = (n: number): Pick<DialogueChoice, 'enabled' | 'effects'> => ({ enabled: (c) => c.denarii() >= n, effects: (c) => void c.pay(n) });

export const EUHODUS_SACCULUS = {
  choices: [
    {
      text: '(Show him the Dacian arrow.)',
      if: (c: DialogueContext) => running(c) && c.hasItem(ARROW) && !unmasked(c, 'euhodus') && !c.memory.q6arrow,
      goto: 'eArrow',
    },
    // Felix says that he would (fLeave); and he will still sell when he will not talk.
    {
      text: 'I’d like three hundred arrows.',
      if: (c: DialogueContext) => running(c) && !unmasked(c, 'euhodus') && (c.memory.q6arrow === true || c.flag('mq06-three-hundred') === true),
      goto: 'eOrder',
    },
    {
      text: 'It was me that took your page. Not the boy.',
      if: (c: DialogueContext) => c.flag('mq06-felix') === 'took' && stage(c, MQ6) !== 'names',
      goto: 'eBoy',
    },
  ] as DialogueChoice[],
  nodes: {
    eArrow: {
      text: 'That’s one of mine! Look at that! That’s grey goose! They’d give you hen, next door, and tell you it was goose! I’ve done it myself, in a bad year! Where’s it been?',
      choices: [
        { text: 'In a centurion.', goto: 'eIn' },
        { text: 'I’ll take three hundred.', goto: 'eOrder' },
        { text: 'Never mind.', end: true },
      ],
    },
    eIn: {
      text: 'And look at it! As straight as the day it went out! Well, nearly! You could put that back on a string tomorrow! …Is he all right?',
      choices: [
        { text: 'He’ll live. Who did you sell it to?', check: { skill: 'rhetoric', difficulty: 40, label: 'Persuade', pass: 'eConfess', fail: 'eDeny' } },
        { text: 'I’ll take three hundred.', goto: 'eOrder' },
      ],
    },
    // The daft way is the short way: he cannot help it.
    eOrder: { text: 'Three hundred! With the red bands? They’re extra, the bands, and they don’t do anything, I won’t lie to you, but you can see them in long grass! I only ever did them for the one customer!', choices: [{ text: 'I want the same as he had.', goto: 'eOrder2' }] },
    eOrder2: { text: 'The same as Pinarius? What, the bows and everything? Oh, I knew you were somebody! I said so!', next: 'eConfess' },
    eConfess: {
      text: 'Two hundred of the curved knives, six bows and the arrows, and it all had to go in wheat sacks! He said people would talk! I said, I’ll do you a box! It’s a lovely box! It doesn’t shut!',
      effects: (c) => {
        c.memory.q6arrow = true;
      },
      next: 'eConfess2',
    },
    eConfess2: { text: 'He’s a slow payer, Avitus, it had to come through Hermogenes in the end! But it was good money! I never asked where it was from! …Should I have asked? You’d say, if I should have asked?', next: 'eConfessEnd' },
    eConfessEnd: {
      text: 'I’ve got the page here, if you’d like it in writing! My own hand! You can read nearly all of it! Twelve!',
      choices: [
        { text: 'Twelve.', if: (c) => !c.hasItem(PAGE), ...priced(12), goto: 'ePage' },
        { text: 'You want me to buy the proof?', if: (c) => !c.hasItem(PAGE), goto: 'eTen' },
        { text: 'I’ll do without.', end: true },
      ],
    },
    eTen: { text: 'Ten, then! It’s beautiful papyrus! There’s only one side been used! There’s only a horse on the other!', choices: [{ text: 'Ten.', ...priced(10), goto: 'ePage' }, { text: 'I’ll do without.', end: true }] },
    ePage: { text: 'My boy did the horse! You can tell it’s a horse, once you’ve been told! …You’ll want something to put it in! I’ve got a very nice case, it’s hardly been in the river at all!', effects: (c) => { if (!c.hasItem(PAGE)) c.giveItem(PAGE); }, end: true },
    eDeny: {
      text: 'I sell a great many arrows! I sell them, and off they go, and nobody’s ever come back to tell me where he put one! …You’ve got no belt! You could do with a belt! That one’s only a bit short!',
      effects: (c) => {
        c.memory.q6arrow = true;
      },
      end: true,
    },
    // Felix (below): somebody has been blamed for a page.
    eBoy: { text: 'Was it you? He never told me it was you! He never told me it wasn’t him! And I shouted at him, and I’m a dreadful shouter, ask anybody! …That’s twelve, for the page!', choices: [
      { text: '(Pay him twelve.)', enabled: (c) => c.denarii() >= 12, effects: (c) => { c.pay(12); c.setFlag('mq06-felix', 'cleared'); }, goto: 'eBoy2' },
      { text: 'I haven’t got twelve.', if: (c) => c.denarii() < 12, end: true },
      { text: 'I’m not paying for it.', if: (c) => c.denarii() >= 12, end: true },
    ] },
    eBoy2: { text: 'Felix! Felix, my dear boy! You can come out!', end: true },
  } as Record<string, DialogueNode>,
};

// ------------------------------------------------------------------ Hermogenes (merged into his dialogue in vendors.ts)

/** The other porter's sack, put down before whoever is standing at the table (content/otherOne.ts weighs it). */
const PUT_DOWN: DialogueChoice = { text: '(Put the sack on the scale.)', if: (c) => c.hasItem(SILVER), goto: 'scale' };
const ON_SCALE: DialogueNode = { speaker: 'narrator', text: 'You put it down on the scale. The other side goes up.', end: true };

export const HERMOGENES_SACCULUS = {
  choices: [
    PUT_DOWN,
    {
      text: 'What would you give me for this? (The Parthian drachm.)',
      if: (c: DialogueContext) => running(c) && c.hasItem(DRACHM) && !unmasked(c, 'hermogenes'),
      goto: 'hgDrachm',
    },
    {
      text: 'That’s a fish, on your ring.',
      if: (c: DialogueContext) => c.flag('list-known') === true && completed(c, MQ5) && !c.flag('mq06-ring'),
      goto: 'hgRing',
    },
    {
      text: 'Avitus sent you eleven.',
      if: (c: DialogueContext) => c.flag('mq06-eleven') === true && !c.memory.q6paid,
      goto: 'hgEleven',
    },
  ] as DialogueChoice[],
  nodes: {
    scale: ON_SCALE,
    hgDrachm: {
      text: 'One and a quarter. By weight, the same as the others.',
      choices: [
        { text: 'What others?', goto: 'hgOthers' },
        { text: 'I’ll keep it.', end: true },
      ],
    },
    hgOthers: {
      text: 'Pinarius’s. He’s had the good money for them since March, and he hasn’t paid me for the changing. It’s four thousand and eleven. …Has he sent you with it?',
      choices: [
        { text: 'I’m going to see him.', goto: 'hgOwe' },
        { text: 'No.', goto: 'hgNo' },
      ],
    },
    hgOwe: {
      text: 'Tell him I said four thousand and eleven. He’ll say he hasn’t got it on him. …I’d take the eleven.',
      effects: (c) => c.setFlag('mq06-debt', true),
      end: true,
    },
    hgNo: { text: 'No. …One and a quarter, if you change your mind.', end: true },
    hgEleven: {
      text: 'He sent it? …He sent eleven.',
      choices: [
        { text: '(Give him the eleven.)', enabled: (c) => c.denarii() >= 11, effects: (c) => { c.pay(11); c.memory.q6paid = true; c.changeDisposition(10); }, goto: 'hgEleven2' },
        { text: 'I’m keeping it for the carrying.', effects: (c) => { c.memory.q6paid = true; }, goto: 'hgEleven3' },
      ],
    },
    hgEleven2: { speaker: 'narrator', text: 'He counts it. He counts it again, and writes down four thousand.', end: true },
    hgEleven3: { text: 'I see. Then it’s still four thousand and eleven.', end: true },
    // The man with the fish.
    hgRing: {
      text: 'It’s a dolphin. A dolphin isn’t a fish, it says so in Aristotle, and you’re the fifth person this week. Is it on crooked?', next: 'hgRing_2' },
    hgRing_2: { text: 'There was a man on that step yesterday from the second hour to the ninth. He bought a brazier so as to go on standing there.',
      effects: (c) => c.setFlag('mq06-ring', true),
      choices: [
        { text: 'Do you know a Rufa? She keeps the inn at Aricia.', goto: 'hgRufa' },
        { text: 'I was told not to trust you.', goto: 'hgTrust' },
        { text: 'It’s a nice ring.', goto: 'hgNice' },
      ],
    },
    hgTrust: { text: 'By whom? Is it to do with money?', choices: [{ text: 'By Rufa. She keeps the inn at Aricia.', goto: 'hgRufa' }] },
    hgRufa: { text: 'At Aricia? I had one fish. I had one fish, and a bed, and hay for the mule, and she put down two fish. I said so at the time. I’d got to the third milestone, and I went back to say so.', next: 'hgRufa2' },
    hgRufa2: { text: 'I’ve kept the bill.', end: true },
    hgNice: { text: 'It was my wife’s father’s. He was in shipping.', end: true },
  } as Record<string, DialogueNode>,
};

// ------------------------------------------------------------------ Primigenius, keeper of the Horrea Agrippiana

const keeper = defineDialogue({
  id: 'npc-horrearius',
  npcs: ['npc-horrearius'],
  priority: 90,
  start: (c) => {
    // The keeper can start the Purse himself: before Pudens has sent the player, any time after the board is open.
    if (!c.memory.named && (running(c) || (notStarted(c, MQ6) && completed(c, MQ5)))) return daytime(c) ? 'h0' : 'hShut';
    if (c.flag('mq06-porter') === 'hired') return 'hWorking';
    if (c.flag('mq06-other') && !c.memory.other) return 'hOther1';
    if (running(c) && !c.flag('mq06-bay-open') && daytime(c)) return unmasked(c, 'euhodus') || unmasked(c, 'hermogenes') ? 'hProof' : 'hAgain';
    return 'hIdle';
  },
  nodes: {
    h0: {
      text: 'You’re late. Where’s the other one?',
      choices: [
        { text: 'What other one?', goto: 'hOther' },
        { text: 'He’s not coming.', goto: 'hNotComing' },
        { text: 'I’m not a porter.', goto: 'hNot' },
      ],
    },
    hOther: { text: 'I asked for two. I always ask for two, and they send me one, and he says the other one’s just coming, and I’ve stood at this gate till dark for the other one. …Can you lift?', choices: [{ text: 'Lift what?', goto: 'hJob' }, { text: 'Not much.', goto: 'hNotMuch' }] },
    hNotMuch: { text: 'Well, it’s only wheat. It isn’t marble. I had one here who’d come off the marble, and he used to sit and hold his own hands.', next: 'hJob' },
    hNotComing: { text: 'Is he ill? They’re always ill. There was one was ill for a week, and I saw him at the races.', choices: [{ text: 'He’s under a cart.', goto: 'hCart' }, { text: 'I never met him.', goto: 'hJob' }] },
    hCart: { text: 'What, under it? Oh, dear. Oh, that’s a pity. …Well, he’ll not want paying, then. You can do his.', next: 'hJob' },
    hNot: { text: 'Then what are you stood there for? That’s where the porter stands. I can’t have two people stood there, I’d not know which to shout at.', choices: [{ text: 'All right. I’m a porter.', goto: 'hJob' }, { text: 'Who has the bays at the back?', goto: 'hName' }] },
    hJob: { text: 'It’s five sacks, from here to the back, and two as the sack. It was one and a half, only nobody came. They’re for Pinarius, so mind how you put them down, he comes and looks at them.', next: 'hName' },
    hName: { text: 'Sextus Pinarius Avitus. He feeds the army, he’ll tell you so himself. He’s three bays, and he’s gone and put his own seal on them, on top of mine.', next: 'hName_2' },
    hName_2: { text: 'On top of it! I’ve had that seal thirty years. I’ve had senators in here, and I’ve never had a man do that.', next: 'hNames' },
    hNames: {
      text: 'He has two that come to see him. There’s Euhodus, that sells swords on the Sacred Way, he tried to sell me one, I said, what would I do with it? And there’s a banker from the Aemilia, Hermogenes.', next: 'hNames_2' },
    hNames_2: { text: 'He wipes his feet, I’ll say that for him. I write it all down, who it was and what day. Nobody’s ever asked me for it.',
      effects: (c) => {
        c.memory.named = true;
        // Arrived here before asking Pudens: this starts the Purse.
        if (notStarted(c, MQ6)) c.startQuest(MQ6, 'names');
      },
      choices: [
        { text: 'Where do you want them, the sacks?', if: (c) => !c.flag('mq06-bay-open'), goto: 'hHire' },
        { text: 'Open one of his bays for me.', goto: 'hSeal' },
        { text: 'I’ll come back.', end: true },
      ],
    },
    hHire: { text: 'Right at the back, where he’s got it open. Don’t drop them, and don’t lean on anything. And one at a time! You’ll get halfway and you’ll think, I could do two of these. They all think that.', effects: (c) => c.setFlag('mq06-porter', 'hired'), end: true },
    hSeal: { text: 'What, break it? No. No, I couldn’t break a man’s seal, whatever I thought of him, and I don’t think much of him. …You could carry something in, if you want to see it. That’s what it’s for.', choices: [
      { text: 'All right. Where are they?', if: (c) => !c.flag('mq06-bay-open'), goto: 'hHire' },
      { text: 'Another time.', end: true },
    ] },
    hAgain: { text: 'I’ve still got five sacks sat here.', choices: [{ text: 'I’ll do them.', goto: 'hHire' }, { text: 'Not now.', end: true }] },
    hWorking: { text: 'They won’t walk there.', end: true },
    hProof: {
      text: 'I’ve still got five sacks sat here. …What’s that you’ve got?',
      choices: [
        { text: '(Show him what you have on Avitus’s friends.)', goto: 'hOpen' },
        { text: 'I’ll carry your sacks.', goto: 'hHire' },
        { text: 'Nothing.', end: true },
      ],
    },
    hOpen: { text: 'In wheat sacks? In with the wheat? …I’ve signed for those. That’s my name on the tally, it isn’t his, every one of them, and I do it carefully. Go on in. It’s open. I want to know how many.', end: true },
    // The other one has been found (content/otherOne.ts).
    hOther1: {
      text: 'Did you see him? The other one? I shouted, and he waved. Where was he going?',
      effects: (c) => {
        c.memory.other = true;
      },
      choices: [
        { text: 'To the banker’s. It’s silver, and it goes in your sacks.', goto: 'hOther2' },
        { text: 'He thinks that you like it at the gate.', goto: 'hOther3' },
      ],
    },
    hOther2: { text: 'In one of mine? With my name on? …I’ve stood here till dark, every night since March, with a lamp out, in case he couldn’t find the gate.', next: 'hOther4' },
    hOther3: { text: 'I do like it. You get the smell of the cloth, of an evening. But I’d a lamp out. I wasn’t stood here with a lamp out because I liked it.', next: 'hOther4' },
    hOther4: { text: 'Is he all right? He isn’t ill?', choices: [
      { text: 'He’s very well. He was sitting down.', goto: 'hOther5' },
      { text: 'He’s been cheating you for two months.', goto: 'hOther6' },
    ] },
    hOther5: { text: 'Well, that’s something. I’d thought, under a cart. …I’ll leave the lamp, then. He’ll want it, coming back.', end: true },
    hOther6: { text: 'He has. He has, and I’ll tell him so. I’ll have it all ready, and he’ll come in, and I’ll ask him if he’s eaten.', end: true },
    hShut: { text: 'I’ve shut. Come when it’s light, and bring the other one.', end: true },
    hIdle: {
      text: (c) =>
        c.flag('mq06-sack') === 'rat'
          ? 'I’ve got a cat in, since you told me about the rat. She sits and looks at the hole in that sack all day, and I say to her, it’s been, it’s not going to come back to the same sack.'
          : fate(c)
            ? 'They’ve had the seals off. There’s a man in there from the camp, counting. He’s been wrong twice.'
            : c.flag('mq06-porter') === 'paid'
              ? 'There’s oil coming tomorrow, if you want it. It’s forty jars, and they’re sending me one man. He says there’s another one coming.'
              : 'Mind your feet, there’s one coming through.',
      end: true,
    },
  },
});

/** Five sacks later (opened by the quest: content/porterDay.ts). */
const foreman = defineDialogue({
  id: 'mq06-foreman',
  npcs: [],
  start: (c) => (c.flag('mq06-knives-found') ? 'w0' : 'w0whole'),
  nodes: {
    w0whole: { text: 'That’s five. That’s ten as. …You’ve put them all the right way up.', next: 'wStay' },
    w0: {
      text: 'That’s five. That’s ten as. …Who’s cut that one?',
      choices: [
        { text: 'It was a rat.', effects: (c) => c.setFlag('mq06-sack', 'rat'), goto: 'wRat' },
        { text: 'I did. Look in it.', effects: (c) => c.setFlag('mq06-sack', 'owned'), goto: 'wLook' },
        { text: 'It was like that when I picked it up.', effects: (c) => c.setFlag('mq06-sack', 'denied'), goto: 'wLike' },
      ],
    },
    wRat: { text: 'What, with a knife?', choices: [{ text: 'It was a big rat.', goto: 'wRat2' }] },
    wRat2: { text: '…I’ll have to get a cat. It’s an as off, for the sack.', next: 'wStay' },
    wLike: { text: 'Then it’s two as off. One for the sack, and one for not telling me.', next: 'wStay' },
    wLook: { speaker: 'narrator', text: 'He puts his hand in, takes it out, and looks at his tally.', next: 'wLook2' },
    wLook2: { text: 'It says wheat. I’ve put wheat. Look, that’s my name, there, and that’s me again, there, and there.', choices: [{ text: 'I’ll say that you didn’t know.', goto: 'wLook3' }, { text: 'How many have you signed for?', goto: 'wLook4' }] },
    wLook3: { text: 'You can say it. And they’ll ask me what I do all day, and I’ll say, I count them in and I count them out, and I’ve never been one short.', next: 'wLook3_2' },
    wLook3_2: { text: 'I was proud of that. It never came into my head to put my hand in one. …I’ll have to take an as off you, for the sack.', next: 'wStay' },
    wLook4: { text: 'Sixty-one. …I can tell you the days. It’s still an as off. It was a good sack.', next: 'wStay' },
    // Good at it.
    wStay: {
      text: 'I’ve had eleven men this month. One of them sat down on the second sack and told me about his father. Can you come tomorrow?',
      choices: [
        { text: 'No.', goto: 'wNo' },
        { text: 'Yes.', effects: (c) => { c.memory.tomorrow = true; }, goto: 'wYes' },
        { text: 'I’ve got another job.', goto: 'wOther' },
      ],
    },
    wNo: { text: 'There’s a room goes with it. It’s over the gate, and it’s dry, and my wife does a soup. You’d have it to yourself, bar the oil jars.', choices: [{ text: 'No. Thank you.', goto: 'wPay' }] },
    wYes: { text: 'At first light, then. And bring the other one.', next: 'wPay' },
    wOther: { text: 'What does it pay?', choices: [{ text: 'A hundred denarii.', goto: 'wOther2' }] },
    wOther2: { text: 'What do you have to carry?', next: 'wPay' },
    wPay: { speaker: 'narrator', text: (c) => `He counts ${pay(c) === 10 ? 'ten' : pay(c) === 9 ? 'nine' : 'eight'} as into your hand, one at a time.`, effects: (c) => { c.receive(pay(c) * AS); c.setFlag('mq06-porter', 'paid'); }, next: 'wEnd' },
    wEnd: { text: 'He’ll be in at dusk, Pinarius, to look at his seals. He doesn’t say good evening.', end: true },
  },
});

/** Ten as, less what the sack cost. */
function pay(c: DialogueContext): number {
  if (!c.flag('mq06-knives-found')) return 10;
  return c.flag('mq06-sack') === 'denied' ? 8 : 9;
}

// ------------------------------------------------------------------ the other one (content/otherOne.ts)

const other = defineDialogue({
  id: 'npc-baiulus-alter',
  npcs: ['npc-baiulus-alter'],
  priority: 90,
  start: (c) => (c.hasItem(SILVER) ? 'oBag' : c.memory.met ? 'oAgain' : 'o0'),
  nodes: {
    o0: {
      text: 'Oh, it’s you! You’re the other one! I said to him, there’s another one coming, and I’ve said it so long that I’d stopped looking!',
      effects: (c) => {
        c.memory.met = true;
      },
      choices: otherAsks(),
    },
    oYes: { text: 'Then half of it’s yours, by rights! It’s eleven sits, to the Aemilia, if you do it properly. I’ve done my half, so you have the sack, and I’ll walk in front and say mind your backs!', effects: (c) => { if (!c.hasItem(SILVER)) c.giveItem(SILVER); }, end: true },
    oWhat: { text: 'Wheat! It’s on the sack! It’s the small kind, it runs about in there, you can hear it. He’s ever so careful of it, for wheat. I’ve to say how many knots there were.', choices: otherAsks() },
    oMonth: { text: 'Here! I take him one of these over, and I sit down, and by the time I’ve sat down properly it’s too late to start on anything else. Why, has he said something?', choices: [
      { text: 'He waits at the gate for you till dark.', goto: 'oGate' },
      { text: 'Not a word.', goto: 'oWord' },
    ] },
    oGate: { text: 'Does he? I’ve seen him! I’ve seen him from the steps, with his lamp! I thought that he liked it out there! I said to somebody, look at that, that’s a man who enjoys his evenings!', choices: otherAsks() },
    oWord: { text: 'No, he wouldn’t! He’s a lovely man, he’s never once chased me. You could go your whole life and not be chased, with a man like that!', choices: otherAsks() },
    oNo: { text: 'You’re not stopping me, I’d stopped! Walk along, if you’re going that way. I’ll show you which steps.', end: true },
    oAgain: { text: 'There you are again! Have you sat on that one yet, by the statue? You’ve got to give it a minute!', choices: otherAsks() },
    oBag: { text: 'You’re doing it all in one! You’ll have nothing left to look forward to! …It’s the Aemilia. The banker’s table. He’ll want to weigh it, he always weighs it.', end: true },
  },
});

function otherAsks(): DialogueChoice[] {
  return [
    { text: 'I’m the other one.', goto: 'oYes' },
    { text: 'What’s in it?', if: notAsked('oWhat'), effects: asking('oWhat'), goto: 'oWhat' },
    { text: 'Where have you been all month?', if: notAsked('oMonth'), effects: asking('oMonth'), goto: 'oMonth' },
    { text: 'Don’t let me stop you.', goto: 'oNo' },
  ];
}

// ------------------------------------------------------------------ the order-book, if you are seen at it

const caught = defineDialogue({
  id: 'mq06-caught',
  npcs: [],
  start: () => 'c0',
  nodes: {
    c0: { text: 'Don’t pull! You’ll have the string out! Is that the one you want? You’ve got an eye! That’s my biggest order, that page, you couldn’t have picked a better! Twelve!', choices: [
      { text: 'Twelve.', ...priced(12), goto: 'cPage' },
      { text: 'I was only looking at the horse.', goto: 'cHorse' },
    ] },
    cHorse: { text: 'Everybody does! Then have the horse! It’s ten, for the horse, and I’ll throw the order in for nothing, it’s only on the back!', choices: [
      { text: 'Ten.', ...priced(10), goto: 'cPage' },
      { text: 'No, thank you.', goto: 'cNo' },
    ] },
    cPage: { text: 'And you want to shout, next time! I’m only out here! I love it when people shout!', effects: (c) => { if (!c.hasItem(PAGE)) c.giveItem(PAGE); }, end: true },
    cNo: { text: 'Then I’ll leave it open at that one for you! In case you go by!', end: true },
  },
});

// ------------------------------------------------------------------ the night porter

const ianitor = defineDialogue({
  id: 'npc-ianitor-horreorum',
  npcs: ['npc-ianitor-horreorum'],
  priority: 90,
  start: (c) => (running(c) && !c.flag('mq06-bay-open') && !daytime(c) ? 'n0' : 'nIdle'),
  nodes: {
    n0: { text: 'It’s shut. Get in under here! Get in, don’t stand out there in the middle! Did anything go over you?', choices: night() },
    // The hawk (it has grown).
    nHawk: {
      text: (c) => (c.flag('hawk-saw') === 'lamb' ? 'It’s that hawk. It’s finished with lambs. It’s had a child, off the Aventine.' : c.flag('hawk-saw') === 'east' ? 'It’s that hawk. It went east, and it’s come back. It’s had a child, off the Aventine.' : 'It’s that hawk. It’s had a child, off the Aventine.'),
      choices: [{ text: 'Whose child?', goto: 'nHawk2' }, { text: 'I was there. There wasn’t a hawk.', goto: 'nHawk3' }, { text: 'It’s night.', goto: 'nHawk4' }] },
    nHawk2: { text: 'They’re not saying. That’s how you can tell. If it was nothing they’d say whose.', choices: night() },
    nHawk3: { text: 'That’s what they’ve told you to say. They told my cousin that. He was right underneath it, and he says there wasn’t one, and he’s not been out of the house since.', choices: night() },
    nHawk4: { text: 'Well, then! You wouldn’t see it, would you? You could be looking straight at it!', choices: night() },
    nOpen: { text: 'Go on, then, but run, and keep in by the wall. And it’s no good shouting for me if it gets you, because I won’t come, I’m telling you now so you know.', end: true },
    nIdle: { text: (c) => (daytime(c) ? 'I’m not on till dark.' : 'Have you seen it? …No. Good.'), end: true },
  },
});

function night(): DialogueChoice[] {
  return [
    { text: 'What’s out there?', if: notAsked('hawk'), effects: asking('hawk'), goto: 'nHawk' },
    { text: 'I left something in with Pinarius’s sacks. I was carrying today.', if: porter, goto: 'nOpen' },
    { text: 'I want to see Pinarius’s bay. This is for looking up.', bribe: { amount: 15, goto: 'nOpen' } },
    { text: 'I’m only passing.', end: true },
  ];
}

// ------------------------------------------------------------------ Felix, Euhodus's shop boy

const felix = defineDialogue({
  id: 'npc-puer-euhodi',
  npcs: ['npc-puer-euhodi'],
  priority: 90,
  start: (c) => {
    if (c.flag('mq06-felix') === 'took' && stage(c, MQ6) !== 'names') return 'fCounted';
    if (c.flag('mq06-felix') === 'cleared') return 'fCleared';
    return running(c) && !unmasked(c, 'euhodus') && !c.memory.gave ? 'f0' : 'fIdle';
  },
  nodes: {
    f0: {
      text: 'He’s out at the back, hitting something. Do you want him to stop? I can go and ask him, but he doesn’t hear you, and then you have to go round the front of him, and then he jumps.',
      choices: [
        { text: 'No. Is Pinarius in his order-book?', goto: 'fAsk' },
        { text: 'I’ll wait.', end: true },
      ],
    },
    fAsk: {
      text: 'He’s got a page all to himself, and it’s got my horse on the back, you can tell it’s a horse. But you can’t have it, he counts them every night, and if there’s one gone then it’s me that took it.',
      choices: [
        { text: 'Would this help?', bribe: { amount: 10, goto: 'fLedger' } },
        { text: 'Tell him that it was me.', check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'fTell', fail: 'fNo' } },
        { text: 'Then leave it where it is.', goto: 'fLeave' },
      ],
    },
    fTell: { text: 'He’ll say, who’s me? And I’ll say I don’t know, and he’ll say, well, what did they look like, and I’ll have to say something. …I’ll say tall. Wait there.', effects: (c) => c.setFlag('mq06-felix', 'told'), next: 'fLedger' },
    fLedger: {
      speaker: 'narrator',
      text: 'He goes in with the broom, and comes out with the broom and one arm held close to his side.',
      effects: (c) => {
        c.memory.gave = true;
        if (!c.flag('mq06-felix')) c.setFlag('mq06-felix', 'took');
        c.giveItem(PAGE);
      },
      end: true,
    },
    fNo: { text: 'He won’t ask who it was, though. He’ll just ask me.', end: true },
    fLeave: { text: 'He’d sell it to you, you know. You’d only have to say you wanted three hundred of something, and then he can’t stop, he just goes on till you’ve got it all, I’ve seen a man go out of here with a tent.', effects: (c) => c.setFlag('mq06-three-hundred', true), end: true },
    fIdle: { text: 'Mind the end of that. It’s sharp both sides, and so’s that one, and that one isn’t but it falls on you.', end: true },
    // What it cost.
    fCounted: { text: 'He counted.', choices: [{ text: 'What did you say?', goto: 'fCounted2' }, { text: '(Say nothing.)', end: true }] },
    fCounted2: { text: 'Nothing. It’s quicker.', end: true },
    fCleared: { text: 'He says you owe him for the string.', end: true },
  },
});

// ------------------------------------------------------------------ Lycus, Hermogenes's clerk

const lycus = defineDialogue({
  id: 'npc-lycus',
  npcs: ['npc-lycus'],
  priority: 90,
  start: (c) => (running(c) && !unmasked(c, 'hermogenes') ? 'l0' : 'lIdle'),
  nodes: {
    l0: {
      text: 'Don’t move your foot! Sorry. Would you mind? There’s a quarter-as under there somewhere, and we can’t shut till it’s found, and we didn’t shut yesterday.',
      choices: [
        PUT_DOWN,
        { text: '(Move your foot.)', goto: 'lFoot' },
        { text: 'What does Pinarius change here?', goto: 'lAsk' },
        { text: 'I’ll come back.', end: true },
      ],
    },
    scale: ON_SCALE,
    lFoot: { text: 'That’s it! That’s it. Oh, thank you. I’d thought of putting one of my own in, but then it would have come out right when it was wrong, and I’d have known. …Was there something?', effects: (c) => { c.memory.foot = true; }, choices: [{ text: 'What does Pinarius change here?', goto: 'lAsk' }] },
    lAsk: {
      text: 'Silver. It’s by weight, so there’s no names. I’m not to put names. I did ask. I said, but there’s a column for it, it’s ruled, and he said, then leave it empty, Lycus.',
      choices: [
        { text: 'But you like it to be right.', if: (c) => !!c.memory.foot, goto: 'lTablets' },
        { text: 'Then who does the column say it’s from?', check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'lTablets', fail: 'lNo' } },
        { text: 'You could drop a tablet. I’d drop this.', bribe: { amount: 10, goto: 'lTablets' } },
        { text: 'Never mind.', end: true },
      ],
    },
    lTablets: {
      text: 'You can’t leave a column empty. You can’t! It looks as if you’d gone home. So it’s every Nones since March, and it’s all Pinarius, and I’ve put him in very small.', next: 'lTablets_2' },
    lTablets_2: { text: 'If anybody asks me on oath, I’d like it to have been in there. Do you think that it’s big enough to count?',
      effects: (c) => c.giveItem('quest-tabulae-lyci'),
      end: true,
    },
    lNo: { text: 'It says “the same”. It says “the same” all the way down. Please don’t ask me what the top one says. I’ve only just been given a stool.', end: true },
    lIdle: { text: 'Four hundred and six. Four hundred and… No, go on, you’ve said it now.', end: true },
  },
});

// ------------------------------------------------------------------ the landlord's man counts the lamp shop

const HOW_MANY = (c: DialogueContext) => (c.flag('gemellus-home') ? 'Somebody upstairs is humming.' : 'There is a pair of boots at the top of the stairs, with the toes up.');
const heads = defineDialogue({
  id: 'mq06-heads',
  npcs: [],
  start: () => 'k0',
  nodes: {
    k0: { text: 'Please, don’t get up. It’s only the count, everybody in the street has it, it’s nothing to be upset about. It’s so much a head, for the summer. I’ve got two down for you, and I’m sure it is two.', next: 'k1' },
    k1: { speaker: HELPIS, to: 'npc', text: 'There’s two.', next: 'k2' },
    k2: { speaker: 'narrator', look: HELPIS, text: HOW_MANY, next: 'k3' },
    k3: { to: HELPIS, text: 'I’m so sorry. What’s that?', next: 'k4' },
    k4: { speaker: HELPIS, to: 'npc', text: (c) => (c.flag('gemellus-home') ? 'That’s the kiln.' : 'They’re drying.'), next: 'k5' },
    k5: { speaker: FUSCUS, to: HELPIS, text: (c) => (c.flag('gemellus-home') ? 'Kiln’s out! It’s been out since noon!' : 'Drying? There’s feet in them!'), next: 'k6' },
    k6: {
      text: 'No, no. No, I’m sure. …And, forgive me, who’s this?',
      choices: [
        { text: 'I’ve come about a lamp.', goto: 'kBuy' },
        { text: '(Stand quite still, with the lampstands.)', goto: 'kLamp' },
        { text: 'I live here.', goto: 'kLive' },
      ],
    },
    // A customer has to buy one.
    kBuy: { speaker: FUSCUS, text: 'You’ve never bought one yet! Which? That one? That one?', choices: [
      { text: 'I’ll have that one.', enabled: (c) => c.denarii() >= AS, effects: (c) => { c.pay(AS); c.setFlag('mq06-heads', 'customer'); }, goto: 'kBuy2' },
      { text: 'I’m only looking.', effects: (c) => c.setFlag('mq06-heads', 'customer'), goto: 'kBuy3' },
    ] },
    kBuy2: { speaker: FUSCUS, text: 'One as! Hold it level! Level! Both hands!', next: 'kStairs' },
    kBuy3: { speaker: FUSCUS, text: 'Looking! They were looking all last night! Up and down those stairs, looking!', next: 'kStairs' },
    kLamp: { speaker: 'narrator', look: 'player', text: 'You stand between two tall ones and look at the wall. Callistus goes along the shelf with his finger, and stops.', effects: (c) => c.setFlag('mq06-heads', 'lamp'), next: 'kLamp2' },
    kLamp2: { to: FUSCUS, text: 'Now, that’s unusual. That’s got something. How much would that one be?', next: 'kLamp3' },
    kLamp3: { speaker: FUSCUS, to: 'npc', text: 'Not for sale! I’m not happy with it!', next: 'kStairs' },
    kLive: { text: 'Three, then. There! That’s all I ever ask of anybody, and you’d be surprised, I’ve had things thrown.', effects: (c) => c.setFlag('mq06-heads', 'counted'), next: 'kLive2' },
    kLive2: { speaker: FUSCUS, to: 'npc', text: 'That’s right. Festus said there was room.', next: 'kLive3' },
    kLive3: { speaker: HELPIS, text: 'We’ll put it with the July. …Is it warm enough for you, up there?', next: 'kStairs' },
    kStairs: { to: HELPIS, text: 'And I don’t like to ask, but there’s one on the stairs?', next: 'kStairs2' },
    kStairs2: { speaker: CAPITO, text: 'That’s an as, to go up.', next: 'kStairs3' },
    kStairs3: { speaker: 'narrator', look: 'npc', text: 'Callistus pays him, goes up two steps, finds they are wet, and comes down again.', next: 'kPaid' },
    // The plant: the rent, and where it came from.
    kPaid: { to: HELPIS, text: (c) => `I’ll put ${c.flag('mq06-heads') === 'counted' ? 'three' : 'two'}. You’re straight to the Kalends, in any case. It was forty, all in one go! There’s a place on the sheet for owing, and there’s a place for sorry, and there isn’t one for that.`, next: 'kPaid2' },
    kPaid2: { speaker: HELPIS, to: 'npc', text: 'That was my Gemellus sent that round. He’d had a good week.', effects: (c) => c.setFlag('mq06-rent', true), next: 'kEnd' },
    kEnd: { speaker: 'narrator', look: HELPIS, text: 'She tells you, and then she tells Capito.', end: true },
  },
});

// ------------------------------------------------------------------ Avitus

const offers = (): DialogueChoice[] => [
  { text: 'Three hundred.', goto: 'aTake' },
  { text: 'Hermogenes says it’s four thousand and eleven.', if: (c) => !!c.flag('mq06-debt') && !c.flag('mq06-eleven'), goto: 'aDebt' },
  { text: 'You’re coming to see Pudens.', goto: 'aFight' },
  { text: 'No.', goto: 'aFight' },
];

const avitus = defineDialogue({
  id: 'npc-avitus',
  npcs: ['npc-avitus'],
  priority: 90,
  start: (c) => {
    if (fate(c)) return 'aGone';
    if (c.flag('mq06-knives-dead') === true) return 'aDecide';
    if (c.memory.fought) return 'aWait';
    if (c.memory.talked) return 'aOffer';
    // Your last job: he sees a porter, unless you were heard dropping his sacks.
    return porter(c) && !c.flag('mq06-heard') ? 'aPorter' : 'a0';
  },
  nodes: {
    aPorter: {
      text: 'By the wall. Not that wall.',
      choices: [
        { text: '(Go and stand by the wall.)', goto: 'aWall' },
        { text: 'I’ve come from Pudens.', goto: 'a1' },
        { text: 'You owe me for five sacks.', goto: 'aSacks' },
      ],
    },
    // He does his sums out loud, and nobody looks at a porter.
    aWall: { text: 'Two hundred at nine, that’s eighteen hundred, less the six that came blunt. Two thousand for the lettering! And forty to the copyist, forty, for one page, I could have… no, I couldn’t. Forty.', effects: (c) => c.setFlag('mq06-overheard', true), next: 'aWall2' },
    aWall2: { speaker: 'narrator', text: 'He holds the tablet out to one side for you to take.', choices: [{ text: '(Take it.)', goto: 'aWall3' }, { text: 'I’ve come from Pudens.', goto: 'a1' }] },
    aWall3: { text: 'That wants to go in the chest. …You’re stood in my light. What are you waiting for?', choices: [{ text: 'You. I’ve come from Pudens.', goto: 'a1' }] },
    aSacks: { text: 'Ask Primigenius. How much? Two as? I said one and a half.', choices: [{ text: 'I’ve come from Pudens.', goto: 'a1' }] },
    a0: {
      text: (c) => (c.flag('mq06-heard') ? 'You’re the one that dropped my wheat. I heard it from here. It rang.' : 'If it’s about the seal, I’ve had it looked at, and it’s two as. …It’s not about the seal.'),
      choices: [{ text: 'I’ve come from Pudens.', goto: 'a1' }],
    },
    a1: {
      text: 'What’s he paying you? No, don’t tell me. A hundred. It’s a hundred, he pays everybody a hundred.',
      effects: (c) => {
        c.memory.talked = true;
      },
      choices: [{ text: 'There are two hundred knives in your wheat.', goto: 'a2' }],
    },
    a2: { text: 'A hundred and ninety-four. And I never touched anybody. I rent out bays. Ask Primigenius, I rent out bays.', next: 'aOffer' },
    aOffer: { text: 'Two hundred, and I’m on the river tonight. …Two hundred and fifty. You’re not saying anything. Three hundred, and that’s with me carrying my own bag.', choices: offers() },
    aDebt: { text: 'He’s sent you? For that? It’s not even due till… How did he look?', choices: [{ text: 'He said he’d take the eleven.', goto: 'aDebt2' }] },
    aDebt2: { speaker: 'narrator', text: 'He opens his purse at once and gives you eleven denarii.', effects: (c) => { c.receive(11); c.setFlag('mq06-eleven', true); }, next: 'aDebt3' },
    aDebt3: { text: 'I want it in writing that I paid that. Now. Three hundred.', choices: offers() },
    aTake: {
      speaker: 'narrator',
      text: 'He counts it out twice, very fast. It comes to two hundred and ninety-six.',
      effects: (c) => {
        c.receive(296);
        c.setFlag('mq06-took', true);
      },
      end: true,
    },
    aFight: {
      text: 'You two! In here! It’s forty. …Forty each, all right, but it was forty for the both of you when I asked.',
      effects: (c) => {
        c.memory.fought = true;
      },
      end: true,
    },
    aWait: { text: 'Don’t look at me. I’ve paid.', end: true },
    aDecide: {
      text: 'That’s eighty gone. …Eighty, and they never even broke anything. What do you want?',
      choices: [
        { text: 'You’re under arrest.', goto: 'aHag1' },
        { text: 'Get out of Rome.', goto: 'aRun' },
        { text: '(Kill him.)', goto: 'aKill' },
      ],
    },
    // He haggles over it, and gets it down.
    aHag1: { text: 'What for?', choices: [{ text: 'Treason.', goto: 'aHag2' }] },
    aHag2: { text: 'No. No, I can’t do treason. What about receiving?', choices: [{ text: 'It’s treason.', goto: 'aHag3' }, { text: 'It isn’t a market.', goto: 'aHagM' }] },
    aHagM: { text: 'It’s Rome, isn’t it? What do you call it, then, me asking and you saying no?', next: 'aHag3' },
    aHag3: { text: 'Who’s going to carry me? Look at me. It’s uphill all the way to the Caelian. False measure, and I’ll walk.', choices: [
      { text: 'False measure.', effects: (c) => c.setFlag('mq06-charge', 'measure'), goto: 'aArrested' },
      { text: 'Treason, and you’ll walk.', effects: (c) => c.setFlag('mq06-charge', 'treason'), goto: 'aHag4' },
    ] },
    aHag4: { text: 'Treason, and we stop halfway for a drink.', next: 'aArrested' },
    aArrested: { speaker: 'narrator', text: 'He puts his cloak on, and counts what is on the table before he leaves it.', end: true },
    aRun: { speaker: 'narrator', text: 'He is out of the door before you have finished. Then he comes back for the scales.', end: true },
    aKill: { text: 'Wait. Wait, what would it take to…', effects: (c) => c.attack(), end: true },
    aGone: { speaker: 'narrator', text: 'He has left a lamp burning. It isn’t one of Fuscus’s.', end: true },
  },
});

// ------------------------------------------------------------------ the accounts, and the last line of them

const copyist = (v: 'whole' | 'torn') => (c: DialogueContext) => c.setFlag('mq06-copyist', v);
const papers = defineDialogue({
  id: 'mq06-papers',
  npcs: [],
  start: () => 'p0',
  nodes: {
    p0: { speaker: 'narrator', text: '“Wheat, old. Sacks, new. Sacks, mended. Knives, 200, less 6.” He has written everything down, and what he thinks it should have cost.', next: 'p1' },
    p1: { speaker: 'narrator', text: '“To M. Ulpius Chrysogonus, of the chancery, for the fine hand: 2,000 sesterces.”', next: 'p2' },
    p2: { speaker: 'narrator', text: 'And at the bottom, in the margin, because there was no room: “To the copyist at Tryphon’s, for the one page: 40 denarii.”', choices: [{ text: '(Read it again.)', goto: 'p3' }] },
    // Nobody is funny in it.
    p3: {
      speaker: 'narrator',
      text: (c) => (c.flag('mq06-rent') ? 'Gemellus is the copyist at Tryphon’s. Forty is what Helpis gave the landlord.' : 'Gemellus is the copyist at Tryphon’s.'),
      choices: [
        { text: '(Leave the page as it is.)', effects: copyist('whole'), goto: 'pEnd' },
        { text: '(Tear off the last line.)', effects: copyist('torn'), goto: 'pTear' },
      ],
    },
    pTear: { speaker: 'narrator', text: 'It comes away crooked. Anybody could see that there was something there.', next: 'pEnd' },
    pEnd: { speaker: 'narrator', text: 'You fold up the rest and put it inside your tunic.', end: true },
  },
});

export default [keeper, foreman, ianitor, felix, lycus, heads, avitus, papers, other, caught];
