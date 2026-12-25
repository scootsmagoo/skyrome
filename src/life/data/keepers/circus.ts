/**
 * The Circus valley (SHOPS, docs/design/world-life.md §4.2 #1-3): the cook-shop under the arcades,
 * the fortune-teller, the potter and lamp-seller. The golden path walks past all three.
 */
import { AS } from '../../../rpg/money';
import { defineLife } from '../../types';
import { condition, look, stock } from './_shops';

export default defineLife({
  keepers: [
    {
      id: 'keeper-circus-popina',
      district: 'dist-circus-maximus',
      station: 'st-circus-popina',
      member: 0,
      name: 'Gaius Cassius Bulbus',
      title: 'Popina keeper',
      barks: ['Beans! Beans and pork!', 'Who had the spoon last?', 'Out of the wind, under the arch! Beans!'],
      shop: {
        vendor: 'popina',
        stock: stock(['puls', 12], ['botulus', 8], ['lupini', 10], ['panis', 10], ['vinum', 14], ['posca', 10]),
      },
      talk: {
        greet: 'Beans and pork, two asses, and that pot’s not been empty since the Dacian games. You don’t wash it. You’d only be throwing it away.',
        again: ['You want it off the top, or from the bottom? The bottom’s older.', 'Eat up, there’s a man waiting for that spoon. He’s been very good about it.'],
        topics: [
          { ask: 'What’s in the pot?', say: 'Beans, spelt, there’s a bone, there’s an onion. That’s what I put in. One of the grooms had a ring in his this morning. It’s not mine. I’ve asked round.', once: true, effects: (c) => c.setFlag('bean-ring', 'asked') },
          { ask: 'It’s the fortune-teller’s ring.', say: 'Is it? Well, she might have said! She’s come over here and looked in that pot every day since March, and I thought she liked the beans!', once: true, if: (c) => c.flag('bean-ring') === 'known', effects: (c) => c.setFlag('bean-ring', 'told') },
          { ask: 'Is it always this crowded?', say: 'Race days I can’t get out from behind here. This morning it’s only grooms, and the man who rakes the sand. They all eat standing up, as if somebody’s about to blow a horn.', once: true },
        ],
        news: 'Any news?',
      },
      services: [
        {
          id: 'calda',
          text: 'A hot cup',
          price: 2 * AS,
          effects: [{ kind: 'restore', target: 'stamina', amount: 10 }, ...condition('calefactus')],
          result: ['Wine and hot water. Mind your tongue, it’s only just off the boil.', 'There. Hold it in both hands, that’s half of what you’re paying for.'],
        },
      ],
      period: 'Popinae with counters and dolia sunk in them, Pompeii and Ostia [A]; Horace Sat. 1.6.113 (leeks, chickpeas and fritters at a stall) [A]; the keeper [G]',
    },
    {
      id: 'keeper-circus-sortilega',
      district: 'dist-circus-maximus',
      station: 'st-circus-sortilega',
      member: 0,
      name: 'Phryne of Antioch',
      title: 'Fortune-teller',
      get appearance() {
        return look('keeper-circus-sortilega', 'plebeian-woman');
      },
      barks: ['Two asses, draw a lot!', 'Don’t tell me! Just draw!', 'Who’s next? Not the dog.'],
      talk: {
        greet: 'Two asses, and you draw one. Don’t tell me what it’s about. They will tell me what it’s about, and then there’s nothing left for me to say.',
        again: ['Is it the same question? You’ll get the same answer, then, there’s only forty of them in there.', 'Mind your foot, that’s somebody’s future. …Oh, no, it’s a bit of the awning.'],
        topics: [
          { ask: 'How do the lots work?', say: 'You pull out a stick, and there’s something cut on it, and I say it to you slowly. There’s forty. There were forty-one, only a dog went off with “a long journey”.', once: true },
          { ask: 'Somebody found a ring in the beans, across the road.', say: 'Is it a snake, with one green eye? That’s mine! I lost it in March! I’ve been telling that man for two months that he’d come into gold, so that he’d look!', once: true, if: (c) => c.flag('bean-ring') === 'asked', effects: (c) => c.setFlag('bean-ring', 'known') },
          { ask: 'Who comes to you?', say: 'Girls, about a man, and men, about a horse. I had a girl this morning about a horse, and I’d said he was tall and dark before I’d noticed.', once: true },
        ],
        news: 'Any news?',
      },
      services: [
        {
          id: 'lot',
          text: 'Draw a lot',
          price: 2 * AS,
          daily: true,
          effects: [{ kind: 'omen' }],
          result: ['No, not that one. The one you touched first. Let’s see.', 'Give it here, it’s upside down. There.'],
        },
      ],
      period: 'Juvenal 6.582-91 (the plebeian girl asks her fate at the Circus; sortilegi); fortune-tellers expelled from Rome and returning (Tacitus Ann. 2.32) [A]; the keeper [G]',
    },
    {
      id: 'keeper-circus-figulus',
      district: 'dist-circus-maximus',
      station: 'st-circus-figlinae',
      member: 0,
      name: 'Titus Fabricius Tegula',
      title: 'Potter and lamp-seller',
      barks: ['Lamps! Cups! Mind your elbow!', 'Not off the end! Not off the end!', 'Did you hear something go?'],
      shop: {
        vendor: 'figulus',
        stock: stock(['lucerna', 12], ['vasa-arretina', 3]),
      },
      talk: {
        greet: 'If you drop it, it’s yours. That’s the rule. That shelf there, that’s all other people’s.',
        again: ['Hands behind your back, if it’s only looking.', 'We had a wedding party in this morning, with the grandmothers. I’ve had to put up another shelf.'],
        topics: [
          { ask: 'Why do you keep the broken ones?', say: 'They’ve been paid for! That jug belongs to a priest. That’s a whole dinner service, that’s a lady at Ostia’s. She sneezed.', once: true },
          { ask: 'Where do you fire your pots?', say: 'Up the valley, past the tombs. It’s clay from across the river, and the brickmakers get first pick of it, and I get what they’ve walked on.', once: true },
          { ask: 'Which lamp would you take?', say: 'That one. No, the one behind. Not off the end! If you take it off the end, the rest of them come too!', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Mould-made clay lamps (lucernae) of the early empire; Arretine ware [A]; potters’ and brickmakers’ quarters beyond the walls, Tiber clay [P]; the keeper [G]',
    },
  ],
});
