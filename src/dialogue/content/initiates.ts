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
      text: 'I’m not to talk! I’m a Raven! It’s a rank, it’s the first one, you don’t get anything to wear.',
      choices: [
        { text: 'What does a Raven do?', goto: 'i1' },
        { text: '(Leave him to it.)', end: true },
      ],
    },
    i1: { text: 'I bring in the bread, and I’m not to drop it. I’ve been practising at home with a tile, and my wife came in, and I couldn’t tell her what it was, because it’s a mystery.', end: true },
    i2: { text: 'I didn’t drop it! Did you see? All the way down and round the end, and there’s a step! Did he look pleased? He won’t say. Did he look it?', end: true },
  },
});

const modestus = defineDialogue({
  id: 'npc-initiate-2',
  npcs: ['npc-initiate-2'],
  priority: 90,
  start: (c) => (supper(c) && eaten(c) ? 'i3' : 'i0'),
  nodes: {
    i0: {
      text: 'Is this your first one? It’s mine! I’ve not eaten, I didn’t know if you were meant to. My uncle said, it’s only a supper, and then he laughed. What do we do?',
      choices: [
        { text: 'I was going to watch you.', goto: 'i1' },
        { text: 'Has nobody told you?', goto: 'i2' },
      ],
    },
    i1: { text: 'I was going to watch you! I’ve been so pleased since you came in! Who are you going to watch, then?', end: true },
    i2: { text: 'I asked him, and he said, you’ll see. So I’ve been looking the whole time, as hard as I can, and I haven’t, and now I’ve got something in my eye.', end: true },
    i3: {
      text: (c) => (c.flag('mq07-rite') === 'clean' ? 'Was that right? I just did what you did! I only thought once that you’d got it wrong, and I did it anyway!' : 'Was that right? It wasn’t, was it? I just did what you did! He looked straight at me! Can they send you back up?'),
      end: true,
    },
  },
});

export default [sabinus, modestus];
