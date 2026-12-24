/**
 * The two soldiers on the benches of the cave of Mithras at night (docs/STORY.md chapter 7,
 * npc/content/aurum.ts): Sabinus, who is a Raven and has the bread to carry, and Modestus, who is new and
 * is copying whoever is beside him. No quest nodes: the supper itself is content/caveRite.ts.
 */
import { questVar, stage } from '../../content/talk';
import { defineDialogue, type DialogueContext } from '../types';

const MQ7 = 'mq-07-aurum';
const supper = (c: DialogueContext) => stage(c, MQ7) === 'feast';
const eaten = (c: DialogueContext) => questVar(c, MQ7, 'riteDone') === true;

const sabinus = defineDialogue({
  id: 'npc-initiate-1',
  npcs: ['npc-initiate-1'],
  priority: 90,
  start: (c) => (supper(c) && eaten(c) ? 'i2' : 'i0'),
  nodes: {
    i0: {
      text: 'I can’t talk. I’m being a Raven.',
      choices: [
        { text: 'What does a Raven do?', goto: 'i1' },
        { text: '(Leave him to it.)', end: true },
      ],
    },
    i1: { text: 'I bring the bread in. I’m not to drop it. …That’s all of it. There’s other ones do more.', end: true },
    i2: { text: 'I didn’t drop it.', end: true },
  },
});

const modestus = defineDialogue({
  id: 'npc-initiate-2',
  npcs: ['npc-initiate-2'],
  priority: 90,
  start: (c) => (supper(c) && eaten(c) ? 'i3' : 'i0'),
  nodes: {
    i0: {
      text: 'Is this your first one? It’s mine. What do we do?',
      choices: [
        { text: 'I was going to watch you.', goto: 'i1' },
        { text: 'Has nobody told you?', goto: 'i2' },
      ],
    },
    i1: { text: 'I was going to watch you!', end: true },
    i2: { text: 'I asked. He said, you’ll see. I’ve been looking the whole time, and I haven’t.', end: true },
    i3: {
      text: (c) => (c.flag('mq07-rite') === 'clean' ? 'Was that right? I just did what you did.' : 'You said you’d done it before. …Didn’t you? Somebody did.'),
      end: true,
    },
  },
});

export default [sabinus, modestus];
