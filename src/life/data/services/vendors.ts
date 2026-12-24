/**
 * Services crew, life lines for existing named people (docs/design/world-life.md §4.4). Each one
 * reaches the person's own conversation through one `lifeChoices('<npc>')` spread in
 * src/dialogue/content/vendors.ts.
 *
 *  - Tryphon the barber (Basilica Paulli): haircut 2 as, shave 1 as; free once Hilara is home.
 *    (Not Tryphon the bookseller of the Vicus Tuscus: Appendix A.3.)
 *  - Cerinthus the fuller (Velabrum): laundry, 3 as.
 *  - Euhodus the arms dealer: mending, and nothing else (Appendix A.5: he is protected).
 *  - Arruns the haruspex and Zenon the astrologer: an omen and a nativity.
 *
 * The pallet behind the Silver Pig is rented in Chreste's own conversation (she sets the flag
 * `pallet-until` to the day the rent runs out), and Cerdo's news reads the 'cry' picks there too.
 */
import { AS } from '../../../rpg/money';
import { defineLife } from '../../types';

/** Three lines of a nativity: the body, the purse, the warning, each one something he is not saying. One of each, drawn by the day. */
const BODY = [
  'I’m not saying anything about your feet. I’m saying Mars is in them.',
  'You’ll have a good dinner, and you won’t like who’s next to you.',
  'You’ll be forgiven something. I can’t see what. You’ll probably know.',
  'There’s a journey. It might only be the stairs.',
  'Somebody’s thinking about you. It’s Mercury’s house, so it could be about money.',
];
const PURSE = [
  'Count your money tonight. Then count it again tomorrow, and don’t tell me.',
  'A friend will want to borrow something. It’ll be the big pan.',
  'There’s a bargain in it for somebody today. It doesn’t say it’s you.',
  'You’ll be an as short by evening. That’s not the stars, that’s everybody.',
  'You’ll find something you’d lost. It won’t work.',
];
const WARNING = [
  'Keep out of the way of a tall man. A tallish man.',
  'Don’t lend anybody a light on the ghost nights. That’s not astrology, my mother used to say it.',
  'The third door’s no good. It doesn’t say where.',
  'Look in the cup before you drink it. There’ll be a wasp.',
  'If a stranger knows your name, ask him who told him.',
];

export default defineLife({
  services: [
    {
      npc: 'npc-tryphon',
      services: [
        // QUESTS I (misc-hilara): his offer of the reward for the lost dog. One ServiceSet per NPC
        // (lifeChoices reads the first), so it sits here with his razor. The return is the quest's
        // own dialogue (src/dialogue/content/misc-life-f.ts).
        {
          id: 'hilara-offer',
          text: 'About the lost dog, Hilara…',
          gate: { questDone: 'mq-01-madida-capena', questNotStarted: 'misc-hilara' },
          effects: [{ kind: 'startQuest', quest: 'misc-hilara' }],
          result: 'Twenty sesterces, from the aedile’s man. He’s not been into work since. She’s a big dog, with a bronze tag. She won’t answer to Hilara. Ask round the Circus. Somebody there’ll have fed her.',
        },
        {
          id: 'haircut',
          text: 'A haircut',
          price: 2 * AS,
          gate: { notFlag: 'hilara-returned' },
          effects: [{ kind: 'condition', id: 'tonsus' }, { kind: 'rumour' }],
          result: ['There. I evened it up, and then I had to even up the other side. The last man was telling me:', 'Don’t feel behind your ear for a bit. Did you hear this one?'],
        },
        {
          id: 'shave',
          text: 'A shave',
          price: AS,
          gate: { notFlag: 'hilara-returned' },
          effects: [{ kind: 'condition', id: 'tonsus' }, { kind: 'rumour' }],
          result: ['That’s only the alum, it’s meant to sting. The man before you told me this:', 'There. Press on that. They’re all saying it this morning:'],
        },
        {
          id: 'haircut-free',
          text: 'A haircut, on the house',
          daily: true,
          gate: { flag: 'hilara-returned' },
          effects: [{ kind: 'condition', id: 'tonsus' }, { kind: 'rumour' }],
          result: ['Put your money away. That man cried on my floor when he got his dog back. Now, listen to this:', 'Not an as. I’ll do the back twice. Did you hear?'],
        },
        {
          id: 'shave-free',
          text: 'A shave, on the house',
          daily: true,
          gate: { flag: 'hilara-returned' },
          effects: [{ kind: 'condition', id: 'tonsus' }, { kind: 'rumour' }],
          result: ['For you, the new razor. Keep still, I’m not used to it. They were saying:', 'No, no, on the house. Tip your head. Further. This is what I heard:'],
        },
      ],
    },
    {
      npc: 'npc-cerinthus',
      services: [
        {
          id: 'laundry',
          text: 'Wash my clothes',
          price: 3 * AS,
          effects: [{ kind: 'clean', to: 'normal' }],
          result: ['It’s still a bit wet. It’ll dry on you. Walk about in it, and not behind any horses.', 'There’s your tunic. There’s a stain I couldn’t shift, so I’ve done the rest to match.'],
        },
      ],
    },
    {
      // Euhodus is protected (coniuratio-masked): he mends arms, and that is all.
      npc: 'npc-euhodus',
      services: [
        {
          id: 'mend',
          text: 'Mend my arms',
          effects: [{ kind: 'repair' }],
          result: ['What have you been hitting? …No, don’t tell me. Give it here:', 'That’s the worst of it out. I could sell you a new one. I’m only saying:'],
        },
      ],
    },
    {
      npc: 'npc-arruns',
      services: [
        {
          id: 'signs',
          text: 'Ask for the day’s omen',
          price: 1,
          daily: true,
          effects: [{ kind: 'omen' }, { kind: 'skillXp', skill: 'religio', amount: 10 }],
          result: ['Hold the lamp. No, lower. There:', 'There’s a bit gone off the end since this morning. That was a gull. The rest says:'],
        },
      ],
    },
    {
      npc: 'npc-zenon',
      services: [
        {
          id: 'nativity',
          text: 'Cast my nativity',
          price: 12 * AS,
          daily: true,
          effects: [{ kind: 'skillXp', skill: 'religio', amount: 5 }],
          result: (game) => {
            const d = game.time.dayIndex;
            return `${BODY[d % BODY.length]} ${PURSE[(d * 3 + 1) % PURSE.length]} ${WARNING[(d * 7 + 2) % WARNING.length]} And if anybody asks you, we talked about the weather.`;
          },
        },
      ],
    },
  ],
});
