/**
 * Festus' funeral (mq-04 'funeral', docs/STORY.md chapter 4): what his family, Dromo and the man
 * Pudens sent say at the Capena Gate and beside the Appian Way. The nodes are merged into the
 * people's own conversations (marii.ts, main-quest.ts); src/content/funus.ts stages them.
 *
 *   npc-marius-fuscus  fuLift (the corner is yours), gaWreath (the ox eats it), gaEnd (through the gate)
 *   npc-dromo          fdEnd (told)
 *   npc-helpis         hgEnd / hgEgg2 (the end of the funeral)
 *
 * Mardonius is met here for the first time. He is good company, and he makes one mistake: at the
 * grave everybody has heard nine men, and he says "Three, I heard." Only Dromo, the player and
 * whoever sent them know that. It goes by as a joke, the flag is 'mardonius-three', and nobody in the
 * game is to point it out before chapter 7. Flags set: mardonius-three, dromo-nine, bed-festus.
 */
import { questVar, rotate, stage } from '../../content/talk';
import type { DialogueChoice, DialogueContext, DialogueDef, DialogueNode } from '../types';

const MQ4 = 'mq-04-columna';
const MARDONIUS = 'npc-mardonius';
const TIBICEN = 'Flute-player';

const atFuneral = (c: DialogueContext) => stage(c, MQ4) === 'funeral';
/** Which part of it is on: undefined (by day), 'wait', 'arch' or 'grave'. */
const part = (c: DialogueContext) => questVar(c, MQ4, 'part');
const home = (c: DialogueContext) => !!c.flag('gemellus-home');
const did = (key: string) => (c: DialogueContext) => !!c.memory[key];
const not = (key: string) => (c: DialogueContext) => !c.memory[key];
const mark = (key: string) => (c: DialogueContext) => {
  c.memory[key] = true;
};

// ------------------------------------------------------------------ Fuscus

export function fuscusFunusStart(c: DialogueContext): string | null {
  if (!atFuneral(c)) return null;
  if (part(c) === 'arch') return c.memory.stuck ? 'gaMore' : 'ga0';
  if (part(c) === 'grave') return 'fg0';
  if (part(c) === 'wait') return c.memory.corner ? 'fuWait' : c.memory.measured ? 'fu4' : 'fu0';
  return 'fuDay';
}

const cornerChoices: DialogueChoice[] = [
  { text: 'Is that the stone?', if: not('stone'), effects: mark('stone'), goto: 'st1' },
  { text: 'I’ll take the corner.', goto: 'fuLift' },
];

const stuckChoices: DialogueChoice[] = [
  { text: '(Push the ox.)', if: not('pushed'), effects: mark('pushed'), goto: 'gpush' },
  { text: 'Can’t you unhitch them?', if: not('unhitch'), effects: mark('unhitch'), goto: 'gunhitch' },
  { text: 'Keep left under the arch. It leaks.', if: (c) => did('wreath')(c) && !!c.flag('festus-room'), goto: 'gk1' },
  { text: 'Is there any room on the left?', if: (c) => did('wreath')(c) && !c.flag('festus-room'), goto: 'gk2n' },
];
/** Whatever you try first, the ox has the wreath; after that each try fails on its own. */
const afterTry = (c: DialogueContext) => !did('wreath')(c);

export const FUSCUS_FUNUS: Record<string, DialogueNode> = {
  fuDay: { text: 'This evening! At the gate! I’ve the stone to finish!', end: true },
  // ---- by the gate: he is one short, and it is to go level
  fu0: {
    text: 'You! Stand there! How tall are you?',
    effects: mark('measured'),
    choices: [
      { text: '(Stand up straight.)', goto: 'fu1b' },
      { text: 'What does it matter?', goto: 'fu1' },
      { text: 'Taller than I look.', goto: 'fu1t' },
    ],
  },
  fu1: { text: 'It’s for the bier! I want it level! I’m not having him go along on a slope!', next: 'fu1b' },
  fu1t: { text: 'That’s no good to me! I want it in feet!', next: 'fu1b' },
  fu1b: { speaker: 'narrator', text: 'He stands his stick up against you, and puts his thumb on it.', next: 'fu2' },
  fu2: { text: 'That’ll do! You’re the back, on the left! Left! That’s it!', next: 'fu3' },
  fu3: { speaker: MARDONIUS, text: 'You’ve got the good one. Mine has a nail in it. We’re old friends by now, me and the nail.', next: 'fu3b' },
  fu3b: { speaker: MARDONIUS, text: 'Mardonius. I’m from the camp. He was always on at me to come and stay, and I never did.', choices: cornerChoices },
  fu4: { text: 'Are you ready? Back, on the left!', choices: cornerChoices },
  st1: { text: 'I did it myself! I wouldn’t have the mason touch it! You should see how he does an R!', next: 'st2' },
  st2: {
    speaker: 'narrator',
    look: 'stone',
    text: 'It says FESTV. Then there isn’t any more stone.',
    choices: [
      { text: 'It wants an S.', goto: 'st3' },
      { text: 'It’s very straight.', goto: 'st3b' },
    ],
  },
  st3: { text: 'There wasn’t room!', choices: [{ text: 'There’s room underneath.', goto: 'st4' }] },
  st3b: { text: 'I used a line! …It wants an S.', choices: [{ text: 'There’s room underneath.', goto: 'st4' }] },
  st4: { text: 'Underneath’s mine.', next: 'fu4' },
  fuLift: { speaker: 'narrator', text: 'He goes round to the front, and waits for the rest of you.', effects: mark('corner'), end: true },
  fuWait: { text: 'The back! On the left! When you’re ready!', end: true },

  // ---- half-way through the gate, with a cart in front
  ga0: { speaker: 'narrator', look: TIBICEN, text: 'The flute-player starts up. You can hear people coming out of their doors to see.', effects: mark('stuck'), next: 'ga1' },
  ga1: { speaker: MARDONIUS, to: TIBICEN, text: 'Isn’t that the one they play at weddings?', next: 'ga1b' },
  ga1b: { speaker: TIBICEN, to: MARDONIUS, text: 'It’s the one I know. I did have another one, that my uncle taught me, and that’s a very sad one, but it goes down to a note I haven’t got on this.', next: 'ga2' },
  ga2: { speaker: 'narrator', look: 'ox', text: 'Then you stop. There’s a cart coming in, and the oxen have their noses against Festus’s feet.', choices: [
    { text: 'Dromo?', if: home, goto: 'gt0' },
    { text: 'Dromo?', if: (c) => !home(c), goto: 'ga3' },
  ] },
  // If the brother came home, he is carrying the front corner, and Dromo saw that face die.
  gt0: { speaker: 'narrator', look: 'npc-dromo', text: 'Dromo looks at who’s on the bier. Then he looks at who’s carrying it, and gets under the cart.', next: 'gt1' },
  gt1: { speaker: 'npc-dromo', to: 'npc-gemellus', text: 'He’s dead! I saw him dead! He’s got hold of his own feet!', next: 'gt2' },
  gt2: { speaker: 'npc-gemellus', to: 'npc-dromo', text: 'I’m his brother.', next: 'gt3' },
  gt3: { speaker: 'npc-dromo', to: 'npc-gemellus', text: 'Well, somebody might have said! I’ve been telling everybody he was dead!', next: 'ga3' },
  ga3: { speaker: 'npc-dromo', text: 'You’ll have to go back. They don’t, you see, oxen. They go on, and they stop, and there’s a thing you can do with a bucket, only I’ve lent my cousin the bucket.', next: 'ga4' },
  ga4: { to: 'npc-dromo', text: 'We’re not going back! You don’t take him back in!', choices: stuckChoices },
  gaMore: { text: 'Keep it level! Level!', choices: stuckChoices },
  gpush: { speaker: 'narrator', look: 'ox', text: 'You put your free shoulder against the ox, and push. The ox leans on you.', choices: [
    { text: '(Stop pushing.)', if: afterTry, goto: 'gaWreath' },
    { text: '(Stop pushing.)', if: did('wreath'), goto: 'gaMore' },
  ] },
  gunhitch: { speaker: 'npc-dromo', text: 'Unhitch them? Then there’s a cart in the gate with nothing on the front of it, and two oxen walking about, and me. I did that once, at Aricia, and they got into a bath-house.', choices: [
    { text: '(Look at the oxen.)', if: afterTry, goto: 'gaWreath' },
    { text: '(Look at the oxen.)', if: did('wreath'), goto: 'gaMore' },
  ] },
  gaWreath: { speaker: 'narrator', look: 'ox', text: 'The near one puts its head over the end of the bier, and takes the wreath, and eats it.', effects: mark('wreath'), next: 'gw1' },
  gw1: { to: 'npc-dromo', text: 'That was fourteen asses! That was the good bay!', next: 'gw2' },
  gw2: { speaker: 'npc-helpis', to: 'npc-marius-fuscus', text: 'Let him have it. He’s been working.', next: 'gw3' },
  gw3: { speaker: MARDONIUS, text: 'Well, we’ve got the music. Is anybody here getting married?', choices: stuckChoices },
  // The one straight thing in the chapter. The player says what Festus said, and nobody adds to it.
  gk1: { text: 'Who told you that?', choices: [{ text: 'He did.', goto: 'gk2' }] },
  gk2: { text: 'I told them that. The pair of them. Every time we came through.', next: 'gaEnd' },
  gk2n: { text: 'There’s always been room on the left. …I told them that. The pair of them. Every time we came through.', next: 'gaEnd' },
  gaEnd: { speaker: 'narrator', text: 'He moves over to the left. The rest of you have to go with him. There is room.', end: true },

  // ---- by the road
  fg0: {
    text: 'Is that straight? Get back! Further back! Is it straight?',
    choices: [
      { text: 'Yes.', goto: 'fg1' },
      { text: 'It leans a bit.', goto: 'fg2' },
    ],
  },
  fg1: { text: 'It isn’t! It leans! I can see it from here!', end: true },
  fg2: { speaker: 'narrator', look: 'stone', text: 'He gives it one knock with the side of his fist. Now it leans the other way.', end: true },
};

// ------------------------------------------------------------------ Dromo, and what everybody heard

export function dromoFunusStart(c: DialogueContext): string | null {
  if (!atFuneral(c)) return null;
  if (part(c) === 'arch') return 'fdStuck';
  if (part(c) === 'grave') return c.memory.told ? 'fdAgain' : 'fd0';
  return null;
}

const hawk = (which: string) => (c: DialogueContext) => String(c.flag('hawk-saw') ?? 'plain') === which;
const hawkChoices: DialogueChoice[] = [
  { text: 'What hawk?', if: hawk('plain'), goto: 'fdPlain' },
  { text: 'What hawk?', if: hawk('east'), goto: 'fdEast' },
  { text: 'What hawk?', if: hawk('lamb'), goto: 'fdLamb' },
];

export const DROMO_FUNUS: Record<string, DialogueNode> = {
  fdStuck: { text: 'They don’t go back! I’ve told him, and I’ve told them, and I told my master when he bought them, get mules, I said.', end: true },
  fd0: { to: MARDONIUS, text: '…so there’s nine of them. Nine! And I’ve only got the whip, and the big one comes at me, and I said to him, no, hold on, that was after. There’s nine of them, and I’ve got the whip…', effects: mark('told'), next: 'fd1' },
  fd1: { speaker: TIBICEN, to: 'npc-dromo', text: 'It was nine. My sister-in-law had it from the woman who does the towels at the baths, the one with that husband, and she said nine, and she wasn’t even there, so she’d no reason to make it up.', next: 'fd2' },
  fd2: { speaker: MARDONIUS, to: 'npc-dromo', text: 'Three, I heard. But they were big.', effects: (c) => c.setFlag('mardonius-three', true), next: 'fd3' },
  fd3: { speaker: 'narrator', look: 'npc-dromo', text: 'Everybody laughs, and so does Dromo.', next: 'fd4' },
  fd4: {
    speaker: MARDONIUS,
    text: 'You were there. Go on, settle it. How many?',
    choices: [
      { text: 'Nine.', goto: 'fd5n', effects: (c) => c.setFlag('dromo-nine', true) },
      { text: 'Three.', goto: 'fd5t' },
      { text: 'It was dark.', goto: 'fd5d' },
    ],
  },
  fd5n: { speaker: 'narrator', look: 'npc-dromo', text: 'Dromo breaks his bread in two, looks at both halves, and gives you the big one.', effects: (c) => c.giveItem('panis'), next: 'fd6' },
  fd5t: { text: 'Three? There were three where you were! You weren’t where I was!', next: 'fd6' },
  fd5d: { text: 'It was! It was very dark! It could easily have been nine! There could have been some that I never saw!', next: 'fd6' },
  fd6: { speaker: TIBICEN, text: 'You won’t have heard about the hawk, then. I only heard it myself off my wife’s cousin, him with the stall, that married the girl from Ostia.', choices: hawkChoices },
  fdPlain: { speaker: TIBICEN, text: 'At the Column! He was right there. Well, he’d gone for a sausage, but he’d left his boy, and the boy saw it. It went round Caesar three times, and then it bowed.', choices: [{ text: 'I was there.', goto: 'fd7' }] },
  fdEast: { speaker: TIBICEN, text: 'At the Column! He was right there. Well, he’d gone for a sausage, but he’d left his boy, and the boy saw it. It was going to Parthia, and it had a little helmet on.', choices: [{ text: 'I was there.', goto: 'fd7' }] },
  fdLamb: { speaker: TIBICEN, text: 'At the Column! He was right there. Well, he’d gone for a sausage, but he’d left his boy, and the boy saw it. It came down and took a sheep, a big one. There’s a man asking for the money.', choices: [{ text: 'It was a lamb.', goto: 'fd7b' }] },
  fd7b: { speaker: TIBICEN, text: 'A lamb? Who told you that? He never said a lamb. Were you there?', choices: [{ text: 'Yes.', goto: 'fd8b' }] },
  fd8b: { speaker: TIBICEN, text: 'Well, so was he, and it was a sheep. You’d have been standing in the wrong place. Were you by the sausages?', next: 'fdEnd' },
  fd7: { speaker: TIBICEN, text: 'You never were! Then you saw it! What was it like? Was it big? Did it look at you? It looked at the boy.', choices: [{ text: 'It was a hawk.', goto: 'fd8' }, { text: 'There wasn’t a hawk.', goto: 'fd8c' }] },
  fd8: { speaker: TIBICEN, text: 'There you are! That’s just what he said! That’s what the boy said, a hawk!', next: 'fdEnd' },
  fd8c: { speaker: TIBICEN, text: 'No, well, you’d have had to be looking up. He’d have missed it himself, if he’d been there.', next: 'fdEnd' },
  fdEnd: { text: 'I’ve got to go. I’ve left them on their own, and they’ll have started on the rope, and it isn’t my rope.', end: true },
  fdAgain: { text: 'Nine! You were there! Tell them about the whip!', end: true },
};

// ------------------------------------------------------------------ Helpis

export function helpisFunusStart(c: DialogueContext): string | null {
  if (!atFuneral(c)) return null;
  if (part(c) === 'arch') return 'hgHush';
  if (part(c) === 'grave') return c.memory.egg ? (c.memory.bed ? (home(c) ? 'hgHome' : 'hgEgg') : 'hg2') : 'hg0';
  return part(c) === 'wait' ? 'hgWait' : 'hgDay';
}

export const HELPIS_FUNUS: Record<string, DialogueNode> = {
  hgDay: { text: 'It’s this evening, at the Capena. Have you got something dark to put on? …No. Come as you are.', end: true },
  hgWait: { text: 'Mind the basket. That’s the eggs. They’re for after.', end: true },
  hgHush: { text: 'I said go by the other gate. There’s never anything in the other gate.', end: true },
  hg0: {
    text: 'Have you eaten?',
    choices: [
      { text: 'No.', goto: 'hg1' },
      { text: 'I’m not hungry.', goto: 'hg0n' },
    ],
  },
  hg0n: { text: 'I didn’t ask that.', next: 'hg1' },
  hg1: { speaker: 'narrator', text: 'She gives you an egg, and watches until you start on it.', effects: mark('egg'), next: 'hg2' },
  hg2: {
    text: 'Where are you sleeping?',
    choices: [
      { text: 'I don’t know yet.', goto: 'hg3' },
      { text: 'Festus said there was room.', if: (c) => !!c.flag('festus-room'), goto: 'hg3r' },
    ],
  },
  hg3r: { text: 'He says that to everybody. …Well, there is.', next: 'hg3' },
  hg3: {
    text: 'There’s his bed. It’s made up. It’ll only get damp.',
    choices: [
      { text: 'Thank you.', goto: 'hg4' },
      { text: 'I couldn’t take his bed.', goto: 'hg3b' },
    ],
  },
  hg3b: { text: 'I’d only have to strip it.', next: 'hg4' },
  hg4: {
    text: 'It’s short. His feet stuck out.',
    effects: (c) => {
      c.memory.bed = true;
      c.setFlag('bed-festus', true);
    },
    choices: [
      { text: '(Finish the egg.)', if: home, goto: 'hgHome' },
      { text: '(Finish the egg.)', if: (c) => !home(c), goto: 'hgEgg' },
    ],
  },
  // He came home: the two of them are putting the stone up.
  hgHome: { speaker: 'npc-gemellus', to: 'npc-marius-fuscus', text: 'You start from the middle, with letters, and work outwards, or at any rate you count them first. I did tell him that. He said, I know how to spell it.', next: 'hgHome2' },
  hgHome2: { speaker: 'npc-marius-fuscus', to: 'npc-gemellus', text: 'Hold it still! No! By the edge!', next: 'hgEnd' },
  hgEnd: { text: 'They’ll be at that till it’s dark. Come on back when you’re ready. Mind the step.', end: true },
  // He didn't.
  hgEgg: { speaker: 'narrator', look: 'cloak', text: 'There is somebody by the next tomb, in a brown cloak, standing where he thinks he can’t be seen.', next: 'hgEgg1' },
  hgEgg1: { text: 'Don’t look round.', next: 'hgEgg2' },
  hgEgg2: { speaker: 'narrator', look: 'egg', text: 'She puts an egg on the wall, and a piece of bread, and comes away from it.', end: true },
};

// ------------------------------------------------------------------ Gemellus, if he came home

export function gemellusFunusStart(c: DialogueContext): string | null {
  return atFuneral(c) && home(c) && part(c) ? 'gfWait' : null;
}

export const GEMELLUS_FUNUS: Record<string, DialogueNode> = {
  gfWait: { text: (c) => rotate(c, 'gemellusFunus', ['I have the front. The front on the right, that is, as you go along. He always made me go in front.', 'It’s short of an S. I did say so. I said so before he had finished the E.']), end: true },
};

/** The people's own files hold the conversations; this module only lends them nodes. */
const none: DialogueDef[] = [];
export default none;
