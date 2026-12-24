/**
 * The Column's people on the morning of 12 May AD 113 (mq-04-columna, docs/STORY.md chapter 4,
 * docs/design/mq-04-columna.md §4): Pudens, chief of the couriers, who takes the archer's fate and
 * the official story; Bitus, the archer, who talks once he is spared; and Crito, Caesar's physician,
 * who kneels by Gratus on the stair and in the court. Quests react to node ids, not to texts:
 *
 *   npc-bitus    bitusEnd (the archer is taken down)
 *   npc-pudens   summonsEnd (the summons to the Castra Peregrina; then the funeral); mq-05's nodes are in tabula.ts
 *   npc-crito    c0 (climb), c1gift (aftermath: gives quest-sagitta-dacica once)
 *
 * Flag set by Pudens: hawk-saw (plain / east / lamb), what the player is paid to have seen.
 *
 * Gratus's morning and wounded lines are in main-quest.ts (postEnd, w0).
 */
import { female, stage } from '../../content/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext } from '../types';
import { PUDENS_SACCULUS, pudensSacculusStart } from './sacculus';
import { PUDENS_AURUM, pudensAurumStart } from './aurum';
import { PUDENS_TABULA, pudensTabulaStart } from './tabula';

const MQ4 = 'mq-04-columna';

/** Pudens's word for the player: "my boy", "my girl", or "my friend" when the sex is unknown. */
const term = (c: DialogueContext) => (!c.game.standing?.sex ? 'my friend' : female(c) ? 'my girl' : 'my boy');

/** A question asked is not offered again in this NPC's conversations (saved in its memory). */
const notAsked = (key: string) => (c: DialogueContext) => !c.memory[`q:${key}`];
const asking = (key: string) => (c: DialogueContext) => {
  c.memory[`q:${key}`] = true;
};

/** Give an item once, and only if the catalogue and the bag allow it (a second give would stack). */
const giveOnce = (memoryKey: string, id: string) => (c: DialogueContext) => {
  if (c.memory[memoryKey]) return;
  c.memory[memoryKey] = true;
  if (!c.hasItem(id)) c.giveItem(id);
};

// ------------------------------------------------------------------ Bitus

const bitusChoices: DialogueChoice[] = [
  { text: 'Who are you?', if: notAsked('bwho'), effects: asking('bwho'), goto: 'bwho' },
  { text: 'Why?', if: notAsked('bwhy'), effects: asking('bwhy'), goto: 'bwhy' },
  { text: 'Who paid you?', if: notAsked('bpaid'), effects: asking('bpaid'), goto: 'bpaid' },
  { text: 'Who were you shooting at?', if: notAsked('btarget'), effects: asking('btarget'), goto: 'btarget' },
  { text: 'Get up. They’re coming for you.', goto: 'bitusEnd' },
];

/** He has little Latin and nothing to gain. Nobody jokes in this scene, and he is not eloquent. */
const bitus = defineDialogue({
  id: 'npc-bitus',
  npcs: ['npc-bitus'],
  priority: 90,
  start: () => 'b0',
  nodes: {
    b0: { text: 'A hundred eighty-five. The steps. I count them, in the dark.', choices: bitusChoices },
    bwho: { text: 'Bitus. Six years I carry stone for this. A man with a stone on his back, you open the door for him.', next: 'bmore' },
    bwhy: { text: 'My house is on it. You go round nine times, and it is there, by the river. …They have put two doors. It had one.', next: 'bmore' },
    bpaid: {
      text: 'Mucapor gives me the bow. He fights, at the Dacian school. The silver is from another man. He has rings, and he smells of pepper.',
      next: 'bpaid2',
    },
    bpaid2: { text: 'This is Mucapor’s. I don’t want it on me.', effects: giveOnce('gaveTessera', 'quest-tessera-mucaporis'), next: 'bmore' },
    btarget: {
      text: 'Not Caesar. The grey one, who goes round and asks about pepper. …Caesar is later. They said.',
      effects: (c) => c.setFlag('mq04-bitus-target', true),
      next: 'bmore',
    },
    bmore: { speaker: 'narrator', text: 'He is leaning out to look down the side of the Column.', choices: bitusChoices },
    bitusEnd: { text: 'Is there another way down?', end: true },
  },
});

// ------------------------------------------------------------------ Pudens

/** What you say you saw. The city repeats it, and it grows (the funeral; chapters 5 to 9). */
const sawHawk = (which: 'plain' | 'east' | 'lamb') => (c: DialogueContext) => c.setFlag('hawk-saw', which);

const pudensChoices: DialogueChoice[] = [
  { text: 'Will Gratus live?', if: notAsked('pgratus'), effects: asking('pgratus'), goto: 'pgratus' },
  { text: 'The archer was shooting at Gratus.', if: (c) => !!c.flag('mq04-bitus-target') && notAsked('ptarget')(c), effects: asking('ptarget'), goto: 'ptarget' },
  { text: 'Did you know what road Festus was on?', if: notAsked('pknew'), effects: asking('pknew'), goto: 'pknew' },
  { text: 'What happens now?', goto: 'pomen' },
];

/**
 * Polite, slow, and eating. He leaves a gap and you fill it. He never answers the question about
 * Festus' road (he gave it to two men, to see which would sell it: chapter 7), and he pays you to
 * have seen a bird. Whatever is funny here is funny to nobody in it.
 */
const pudens = defineDialogue({
  id: 'npc-pudens',
  npcs: ['npc-pudens'],
  priority: 90,
  start: (c) => {
    const s = stage(c, MQ4);
    if (s === 'aftermath' || s === 'aftermath-killed') return 'p0';
    if (s === 'funeral') return 'ptonight';
    // mq-06 (Act II, docs/STORY.md chapter 6): the board's groups, the Purse and its report.
    // mq-05 (the Castra Peregrina, docs/STORY.md chapter 5): the offer and the board.
    return pudensAurumStart(c) ?? pudensSacculusStart(c) ?? pudensTabulaStart(c) ?? 'pout';
  },
  nodes: {
    p0: {
      text: 'You’re the one he put on the door.',
      choices: [
        { text: 'Yes.', goto: 'p1' },
        { text: 'Who are you?', goto: 'p0who' },
      ],
    },
    p0who: { text: 'Pudens. I have the couriers. Would you like a fig?', next: 'p0fig' },
    p0fig: { speaker: 'narrator', text: 'He holds the bag out, and then he has one himself.', next: 'p1' },
    p1: {
      text: 'And the man was behind it.',
      choices: [
        { text: 'It was sealed.', goto: 'p1s' },
        { text: 'The seal had been cut. I tried to tell them.', if: (c) => !!c.flag('mq04-seal-seen'), goto: 'p1c' },
      ],
    },
    p1s: { text: 'Yes. It would have been sealed.', next: 'p2' },
    p1c: { text: 'They were reading, I expect. It does go on.', next: 'p2' },
    p2: {
      text: (c) => (c.flag('bitus-fate') === 'killed' ? 'And now he’s dead. …Well. Then nobody will have to ask him.' : 'And you’ve brought him down alive. That’s more than I’d have asked for.'),
      choices: pudensChoices,
    },
    pmore: { text: (c) => `Was there something else, ${term(c)}?`, choices: pudensChoices },
    pgratus: { text: 'Crito says so. He’ll want something to do, lying there. Don’t give him anything.', next: 'pmore' },
    ptarget: { text: 'Is that what he told you? …Who else have you said that to?', choices: [
      { text: 'Gratus.', if: (c) => !!c.flag('gratus-knows-target'), goto: 'ptarget3' },
      { text: 'Nobody.', if: (c) => !c.flag('gratus-knows-target'), goto: 'ptarget2' },
    ] },
    ptarget2: { text: 'Then that’s two of us. I should leave it at two.', next: 'pmore' },
    ptarget3: { text: 'Then that’s three of us. I should leave it at three.', next: 'pmore' },
    pknew: { speaker: 'narrator', text: 'He looks in the bag. There is one fig left in it.', next: 'pknew2' },
    pknew2: { text: 'You must be tired. All those steps.', next: 'pmore' },
    // ---- what you saw
    pomen: {
      text: 'A centurion was taken ill, in the sun. …And what did you see?',
      choices: [
        { text: 'An arrow.', goto: 'pwarn' },
        { text: 'What should I have seen?', goto: 'pwarn2' },
        { text: 'A bird?', goto: 'phawk' },
      ],
    },
    pwarn: { text: 'It was bigger than that. It was up by the statue, going round.', choices: [{ text: 'A bird?', goto: 'phawk' }, { text: 'It was an arrow.', goto: 'pwarn3' }] },
    pwarn2: { text: 'I wasn’t looking. I’d sooner hear it from you. It was up by the statue, going round.', choices: [{ text: 'A bird?', goto: 'phawk' }] },
    pwarn3: { text: 'There are forty thousand people out there who’d like to go home and say what they saw. They won’t want it to be that.', choices: [{ text: 'A bird, then.', goto: 'phawk' }] },
    phawk: {
      text: 'What sort of a bird?',
      choices: [
        { text: 'A hawk.', goto: 'pwhich' },
        { text: 'A pigeon.', goto: 'ppigeon' },
      ],
    },
    ppigeon: { text: 'No, I don’t think so. There’s a war on.', choices: [{ text: 'A hawk.', goto: 'pwhich' }] },
    pwhich: {
      text: 'A hawk. That’s very good. Which way was it going?',
      choices: [
        { text: 'East.', goto: 'peast', effects: sawHawk('east') },
        { text: 'It had a lamb.', goto: 'plamb', effects: sawHawk('lamb') },
        { text: 'I didn’t notice.', goto: 'pplain', effects: sawHawk('plain') },
      ],
    },
    peast: { text: 'East. Yes. It would be. That’s where the war is.', next: 'ppay' },
    plamb: { text: 'Did it? …Then it was a good big hawk.', next: 'ppay' },
    pplain: { text: 'No. You were looking after the centurion.', next: 'ppay' },
    ppay: {
      speaker: 'narrator',
      text: 'He counts twenty denarii into your hand. He doesn’t say what they are for.',
      effects: (c) => {
        if (!c.memory.hawkPaid) c.receive(20);
        c.memory.hawkPaid = true;
      },
      next: 'psummons',
    },
    psummons: {
      text: 'Come and see me tomorrow, at the camp, on the Caelian. This gets you in. It gets you in to most places.',
      effects: giveOnce('gaveRing', 'anulus-peregrinorum'),
      next: 'pfuneral',
    },
    pfuneral: {
      text: 'They’re burying him this evening. Festus. Outside the Capena Gate. I’m sending a man.',
      choices: [
        { text: 'Aren’t you going?', goto: 'pfig' },
        { text: 'I’ll be there.', goto: 'summonsEnd' },
      ],
    },
    pfig: { speaker: 'narrator', text: 'He folds the empty bag up small, and looks for somewhere to put it.', next: 'summonsEnd' },
    summonsEnd: { speaker: 'narrator', text: 'He goes back to the litter, and stands where Gratus can’t see him.', end: true },
    ptonight: { text: 'This evening. The Capena Gate. …They’ll be glad of you.', end: true },
    ...PUDENS_TABULA,
    ...PUDENS_SACCULUS,
    ...PUDENS_AURUM,
    // Outside mq-04 and mq-05.
    pout: { text: (c) => `Tomorrow, ${term(c)}. At the camp, on the Caelian. The Castra Peregrina.`, end: true },
  },
});

// ------------------------------------------------------------------ Crito

/** Caesar's doctor. He has the arrow in his hand and has been told that there isn't one. */
const crito = defineDialogue({
  id: 'npc-crito',
  npcs: ['npc-crito'],
  priority: 90,
  start: (c) => {
    const s = stage(c, MQ4);
    if (s === 'climb') return 'c0';
    if (s === 'aftermath' || s === 'aftermath-killed') return c.memory.gaveArrow || c.flag('mq04-arrow-given') ? 'c1again' : 'c1';
    return 'cOut';
  },
  nodes: {
    c0: { text: 'I’ve got him. Is it you that’s going up? Then go up.', end: true },
    c1: { text: 'It has gone in under the collar-bone, through the muscle, and out behind, which is what you want. It hasn’t touched the lung, or he would be pink at the mouth, and if you look, he isn’t.', next: 'c1b' },
    c1b: {
      text: 'So he will live, if he lies flat for nine days, and has barley water, and no meat, and nobody tells him anything. And I am to write down that he was taken ill in the sun.',
      choices: [
        { text: 'What’s that in your hand?', goto: 'c1gift' },
        { text: 'It isn’t very sunny.', goto: 'c1sun' },
      ],
    },
    c1sun: { text: 'No, it isn’t, and I told them so. A man with sunstroke is hot and dry, and this man is cold and wet and has a hole in him. And I was told that the sun would be out later on.', choices: [{ text: 'What’s that in your hand?', goto: 'c1gift' }] },
    c1gift: {
      text: 'A barbed head, on a cornel shaft, and I had to push it through, because you can’t pull them, people will try to pull them. …I am told there isn’t one. You had better have it.',
      effects: (c) => {
        c.memory.gaveArrow = true;
        if (!c.hasItem('quest-sagitta-dacica')) c.giveItem('quest-sagitta-dacica');
      },
      end: true,
    },
    c1again: { text: 'Flat on his back, and out of the sun, I am to tell people. If he’s hot, send for me. If he’s cold, put another blanket on him, and then send for me. And don’t let him talk, it pulls on the wound.', end: true },
    cOut: { text: 'Is somebody bleeding? If they are, press on it with something clean, and hold it up higher than the rest of them, and then come for me. If they aren’t, I have forty people waiting.', end: true },
  },
});

export default [bitus, pudens, crito];
