/**
 * Chapter 2: somebody is creeping about in the burned shop, and the Mouse has been a man short since
 * the Kalends (src/content/burned-shop.ts). What he says to everybody else is in main-quest.ts.
 */
import { defineDialogue } from '../types';

const UNDER = 'Voice under the floor';

export default [
  defineDialogue({
    id: 'mus-fourth',
    npcs: [],
    start: () => 'f0',
    nodes: {
      f0: {
        text: 'Who’s that creeping about? …Is that you? Have you come back?',
        choices: [
          { text: 'Yes.', goto: 'f1' },
          { text: 'I haven’t been paid.', goto: 'f1p' },
          { text: 'No. I want my bag.', goto: 'fNo' },
        ],
      },
      f1: { text: 'Look at the state of you! You’ve got taller. What did your sister say?', choices: [{ text: 'She says I’ve got to be paid.', goto: 'f1p' }, { text: 'She sends her love.', goto: 'f2' }] },
      f1p: { speaker: UNDER, text: 'That’s him. That’s him all right.', next: 'f2' },
      f2: { text: 'Now listen. There’s forty men in Rome with blue thread on them, and we’re going to go out and find one. You’re on the box. Nobody touches that box!', next: 'f3' },
      f3: {
        speaker: 'narrator',
        text: 'He gives you the key, to keep it safe.',
        effects: (c) => {
          if (!c.hasItem('clavis-cellae-muris')) c.giveItem('clavis-cellae-muris');
        },
        next: 'f4',
      },
      f4: { speaker: UNDER, text: 'I’m stopping here. I’ve only got one sock on.', end: true },
      fNo: { text: 'Bag? What bag? …It isn’t him!', end: true },
    },
  }),
];
