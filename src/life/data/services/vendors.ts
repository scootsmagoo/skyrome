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
  'I’m not saying anything about your feet, only that Mars is in them.',
  'There are people who would say that you’ll have a good dinner, and not care for whoever is next to you.',
  'It may be that you’ll be forgiven something, and I’d rather not know what.',
  'There’s a journey, though I don’t say how far, and it could be the stairs.',
  'Somebody may be thinking about you, in Mercury’s house, so it could be about money.',
];
const PURSE = [
  'I’d count my money tonight, if I were you, which I’m not.',
  'A friend might wish to borrow something, and it might be the big pan.',
  'There is a bargain in it for somebody today, and it doesn’t say who.',
  'You could be an as short by this evening, as could anybody.',
  'You may find something that you’d lost, and I don’t promise that it’ll work.',
];
const WARNING = [
  'I make no remark about a tall man. He might be only tallish.',
  'I’d not lend anybody a light on the ghost nights, but that’s not the stars, that’s my mother.',
  'I’d avoid the third door. It doesn’t say of what.',
  'One might look in the cup before drinking from it, as one always might.',
  'If a stranger should know your name, you could ask who told him.',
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
          result: 'It’s twenty sesterces, from the aedile’s man, he’s not been into work since, and she’s a big dog with a bronze tag, and ask round the Circus, because somebody there’ll have been feeding her!',
        },
        {
          id: 'haircut',
          text: 'A haircut',
          price: 2 * AS,
          gate: { notFlag: 'hilara-returned' },
          effects: [{ kind: 'condition', id: 'tonsus' }, { kind: 'rumour' }],
          result: ['There, I evened it up, and then I had to even up the other side, and it’s very cool, isn’t it, and the last man was telling me, listen to this:', 'Don’t feel behind your ear for a bit, it’s nothing, it’s only where it was, and did you hear this one?'],
        },
        {
          id: 'shave',
          text: 'A shave',
          price: AS,
          gate: { notFlag: 'hilara-returned' },
          effects: [{ kind: 'condition', id: 'tonsus' }, { kind: 'rumour' }],
          result: ['That’s only the alum, it’s meant to sting, and the man before you, no, press, he told me this:', 'There, press on that, no, harder, and they’re all saying it this morning, everybody who’s been in:'],
        },
        {
          id: 'haircut-free',
          text: 'A haircut, on the house',
          daily: true,
          gate: { flag: 'hilara-returned' },
          effects: [{ kind: 'condition', id: 'tonsus' }, { kind: 'rumour' }],
          result: ['Put your money away! He cried on my floor when he got that dog back, and the dog sat on him, and now listen to this:', 'Not an as, I wouldn’t hear of it, I’ll do the back twice, and did you hear?'],
        },
        {
          id: 'shave-free',
          text: 'A shave, on the house',
          daily: true,
          gate: { flag: 'hilara-returned' },
          effects: [{ kind: 'condition', id: 'tonsus' }, { kind: 'rumour' }],
          result: ['For you, the new razor, keep still, I’m not used to it, and they were saying:', 'No, no, on the house, tip your head, further, further, and this is what I heard:'],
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
          result: ['Done. Still wet. Walk about in it.', 'Done. Couldn’t shift the one on the back. Wear a cloak.'],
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
          result: ['What have you been hitting with it? No, don’t tell me, don’t tell me! Give it here! Lovely thing, lovely thing:', 'There! You’d hardly know! I could do you a new one, mind, I’ve one just like it, only better:'],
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
          result: ['Hold the lamp! Lower! Shoo! It is written:', 'There is a piece gone since this morning! It was a gull, and it will be sorry! What remains says:'],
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
