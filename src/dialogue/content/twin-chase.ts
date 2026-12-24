/**
 * Chapter 3: a word with Gemellus in the road, with the player holding on to his cloak and to his
 * father's pot (src/content/twin-chase.ts). The rest of what he has to say is in marii.ts, at Tryphon's.
 */
import { defineDialogue } from '../types';

export default [
  defineDialogue({
    id: 'mq03-caught',
    npcs: [],
    priority: 0,
    start: () => 'c0',
    nodes: {
      c0: { speaker: 'narrator', look: 'npc-gemellus', text: 'You pull him round by the cloak, and it’s Festus.', next: 'c1' },
      c1: {
        speaker: 'npc-gemellus',
        text: 'Is my father behind you?',
        choices: [
          { text: 'You’re dead.', goto: 'dead' },
          { text: 'No. Only me.', goto: 'only' },
          { text: '(Hold up the pot.)', goto: 'pot' },
        ],
      },
      dead: { speaker: 'npc-gemellus', text: 'No, that’s my brother. We look alike. Or we did, I don’t know how you would put it now.', next: 'c2' },
      only: { speaker: 'npc-gemellus', text: 'He wouldn’t have caught me. It’s his knee. I don’t know why I ran, to be honest with you, only everybody was shouting at me to go.', next: 'c2' },
      pot: { speaker: 'npc-gemellus', text: 'Please don’t. There’s a baby in that house, and I think they had just got it off to sleep.', next: 'c2' },
      c2: { speaker: 'npc-gemellus', text: 'I can’t stand here in the road. I’m in the back room at Tryphon’s, the bookshop, by the statue. Come and knock. You needn’t run.', next: 'c3' },
      c3: { speaker: 'narrator', text: 'You let go of the cloak. He straightens it.', end: true },
    },
  }),
];
