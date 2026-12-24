/**
 * Keepers and a thing for the QUESTS II crew's side quests (docs/design/world-life.md §4.8 Q4-Q6):
 *
 *   keeper-minucia-curator    the curator of the dole at the Porticus Minucia (Forged Tokens)
 *   keeper-boarium-olearius   Lucius Septimius, oil-dealer of the Forum Boarium (Mercury's Water)
 *   act.capena.mercury-rite   "Dip a laurel and sprinkle yourself" at Mercury's spring on the Ides
 *
 * Their quest conversations live in src/dialogue/content/misc-life-g.ts and sit on top of the talk
 * written here (a quest dialogue answers only while its quest has something to say).
 */
import { AS } from '../../../rpg/money';
import { defineLife } from '../../types';

export default defineLife({
  keepers: [
    {
      id: 'keeper-minucia-curator',
      district: 'dist-forum-holitorium',
      station: 'st-minucia-frumentatio',
      member: 0,
      name: 'Aulus Cluvius Pansa',
      title: 'Curator of the dole',
      barks: ['Name, number, token.', 'Five modii. It’s always five. It was five last month.', 'Next!'],
      talk: {
        greet: 'Name, number, token. If you’re not on the list, you’re in the wrong queue. There isn’t another queue.',
        topics: [
          { ask: 'How does the dole work?', say: 'You’re on the list, so you have a token. You bring it to the door with your number on it and you take away five modii of grain. There are two hundred thousand of you, and I have a bench.' },
          { ask: 'Is it only for citizens?', say: 'Citizens on the list. Freedmen, if they’ve got the papers. Slaves and foreigners aren’t. People tell me that they’re hungry, and I say, are you on the list?' },
          { ask: 'Is the grain good?', say: 'It’s from Egypt. It was good when it left.' },
        ],
        news: 'Any word at the dole?',
      },
      period: 'The grain dole by token at the Porticus Minucia [A/P]; the curator is invented [G]',
    },
    {
      id: 'keeper-boarium-olearius',
      district: 'dist-velabrum-boarium',
      // A new post at the cattle market, west of the butchers.
      station: {
        id: 'st-life-boarium-olearius',
        landmark: 'forum-boarium',
        gap: 2,
        when: ['salutatio', 'morning', 'midday', 'afternoon'],
        members: [
          { role: 'merchant', out: -2.2, side: -6.4, loop: 'stand', face: 'out', prop: null, label: 'Oil-dealer', barks: 'merchant' },
          { role: 'porter', out: -0.9, side: -5.2, loop: 'stand', face: 'in', prop: 'amphora', label: 'Porter' },
          { role: 'citizen', out: -0.9, side: -7.4, loop: 'talk', face: 'in', prop: null },
        ],
        dressing: [
          { kind: 'amphorae', out: -1.5, side: -5.2 },
          { kind: 'stall-pots', out: -1.6, side: -6.5 },
        ],
      },
      member: 0,
      name: 'Lucius Septimius',
      title: 'Oil-dealer',
      barks: ['Smell that! That’s Venafrum!', 'Taste it! Go on, taste it again!', 'It’s a full measure! Who says it isn’t?'],
      shop: {
        vendor: 'macellarius',
        stock: [
          { id: 'olivae', count: 12 },
          { id: 'acetum', count: 6 },
          { id: 'ficus', count: 6 },
        ],
      },
      services: [
        {
          id: 'olives-at-cost',
          text: 'A jar of olives, at cost',
          price: 2 * AS,
          gate: { flag: 'septimius-at-cost' },
          effects: [{ kind: 'give', item: 'olivae' }],
          result: ['There, that’s over the top, look, it’s running down my arm. Is he watching, do you think?', 'At cost. That’s what I paid for it, I swear. Not out loud, though. I’ve stopped doing that out loud.'],
        },
      ],
      talk: {
        greet: 'Come in, come in, smell that! That’s Venafrum, that is. I know the tree! I’ve met the man who owns the tree!', bye: 'Goodbye.',
        topics: [
          { ask: 'Where does the oil come from?', say: 'Venafrum, in the hills. There’s Spanish next door, it’s cheaper, I won’t say a word against it. Have you smelled it? It smells of boat.' },
          { ask: 'Do the aediles check your measures?', say: 'Why? Who’s asking? Is he here? He’s a lovely man, Naevius. He never tells you when he’s coming, that’s all, but somebody always shouts.' },
          { ask: 'Do you go to Mercury’s spring on the Ides?', say: 'Every year! We all go. You tell him about it, you splash yourself, and that’s it, it’s gone. I take a jar. My brother takes a cart.' },
        ],
        news: 'What are they saying in the cattle market?',
      },
      period: 'Oil merchants and their measures (Pompeii, CIL IV; the aediles’ standard weights and measures) [A]; Ovid, Fasti 5.673-692, the merchant at Mercury’s spring [A]. The fraud is invented [G]',
    },
  ],

  activities: [
    {
      id: 'act.capena.mercury-rite',
      name: 'Mercury’s Spring',
      verb: 'Take the water',
      at: { place: 'fons-mercurii' },
      reach: 3.5,
      // The Mercuralia, from the first light to the third hour; the festival gate holds only on the Ides itself.
      gate: { festival: 'fest-mercuralia' },
      open: [{ from: 'h1', to: 'h3' }],
      closedText: 'They’ve all gone back to their shops. There’s laurel all over the ground.',
      intro: ['There’s a queue. Everybody in it has a branch of laurel, and most of them are moving their lips.'],
      options: [
        {
          id: 'sprinkle',
          text: 'Dip a laurel and sprinkle yourself',
          price: AS,
          daily: true,
          effects: [{ kind: 'skillXp', skill: 'religio', amount: 25 }, { kind: 'pietas', amount: 2 }],
          result: [
            'You dip the laurel and shake it over your head. It’s very cold. The man behind you says that you’ve missed your purse.',
            'You tell him about it, quietly. The woman next to you stops praying to listen.',
          ],
        },
      ],
      period: 'The Mercuralia: merchants sprinkled with laurel from the spring by the Porta Capena (Ovid, Fasti 5.673-692) [A]',
    },
  ],
});
