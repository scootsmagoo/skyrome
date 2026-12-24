/**
 * The Velabrum and the Vicus Tuscus (SHOPS, §4.2 #4-6): the smoked-cheese stall, the silk-seller
 * and the oil-seller. Golden-path shops: the player walks the Vicus Tuscus on the way to the Forum.
 */
import { defineLife } from '../../types';
import { stock } from './_shops';

export default defineLife({
  keepers: [
    {
      id: 'keeper-velabrum-casearius',
      district: 'dist-velabrum-boarium',
      station: 'st-velabrum-caseus',
      member: 0,
      name: 'Lucius Volusius Fumus',
      title: 'Cheese-seller',
      barks: ['Smoked cheese! Open your mouth!', 'Try it! Now try this one!', 'He’s still there. Don’t look.'],
      shop: {
        vendor: 'macellarius',
        stock: stock(['caseus', 10], ['olivae', 8], ['ficus', 8], ['mel', 4]),
      },
      talk: {
        greet: 'Open. …That’s the one with the beech smoke. Now this one. …That’s the same one. You made a different face.',
        again: ['Open. …No, don’t tell me yet. Swallow.', 'Don’t say anything about hills. He’s there again. Brown hat.'],
        topics: [
          { ask: 'Who’s in the brown hat?', say: 'He sells cheese on the other corner. He’s been stood there since March, waiting for me to say which hill it comes from. My own wife doesn’t know. She thinks I go to see my mother.', once: true },
          { ask: 'Why is it smoked?', say: 'So it keeps. That one was a year old in August. I dropped it on a man’s foot, and I had to pay for the foot.', once: true },
          { ask: 'Was all this a marsh?', say: 'That’s what they say, right up to the hill there. You can still tell. If you leave a cheese on the floor overnight, it’s not the same weight.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Martial 11.52 and 13.32 (Velabrum smoked cheese); the Velabrum as the city’s food-quarter [A]; the keeper [G]',
    },
    {
      id: 'keeper-tuscus-vestiarius',
      district: 'dist-velabrum-boarium',
      station: 'st-tuscus-vestarius',
      member: 0,
      name: 'Quintus Plotius Sericus',
      title: 'Silk-seller',
      barks: ['Silk! Linen! Hands up, please!', 'Not with the peach, madam!', 'Cloth from Cos! You may look!'],
      shop: {
        vendor: 'vestiarius',
        stock: stock(['tunica-linea', 3], ['palla-fina', 2], ['stola-fina', 2], ['pallium', 3], ['tunica', 4]),
      },
      talk: {
        greet: 'Good day. Would you show me the hands? …Both sides. …You’ve had an egg. I’m so sorry. If you’d hold them up by your ears, you may look.',
        again: ['And how are the hands today? …May I? …No.', 'A lady sat on that bale this morning with a peach. We’re not saying anything about it until my partner has had his dinner.'],
        topics: [
          { ask: 'Where does silk come from?', say: 'The Seres, at the far end of everything. I was taught that they comb it off the trees. There’s a Syrian who says that it comes out of worms. I’ve asked him not to say so in front of customers.', once: true },
          { ask: 'Who buys it?', say: 'Ladies. Gentlemen, for ladies. One gentleman, last week, for himself, and he looked very well, and we were all of us extremely careful what we said.', once: true },
          { ask: 'What should I wear to a great man’s door?', say: 'A toga. If you don’t have one, say that it’s at the fuller’s. The man on the door will say what a pity. They’ve all got one at the fuller’s.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'The vicus Tuscus as the cloth and luxury street (Horace Sat. 2.3.228; Plautus Curc. 482) [A]; Coan and eastern silk in Rome [A]; the keeper [G]',
    },
    {
      id: 'keeper-tuscus-olearius',
      district: 'dist-velabrum-boarium',
      station: 'st-tuscus-velabrum',
      member: 0,
      name: 'Aulus Caecilius Oleaster',
      title: 'Oil-seller',
      barks: ['Oil from Spain! Hold on to the wall!', 'Not there! Not there! …Never mind. Are you hurt?', 'Sand! Has anybody got sand?'],
      shop: {
        vendor: 'macellarius',
        stock: stock(['oleum', 8], ['olivae', 8], ['acetum', 5]),
      },
      talk: {
        greet: 'Stop there! Don’t come any nearer! One of the jars went, and it’s all over the floor. I’ve had a priest down, and two porters.',
        again: ['Along the wall! Hold on to the wall! That’s it!', 'There’s a dog now. He got as far as you are, and his legs went four ways, and he’s just stayed there.'],
        topics: [
          { ask: 'How much oil was it?', say: 'A whole jar! You could burn a lamp every evening for two years with that! I’ve put sand down. It’s oil with sand in it now.', once: true },
          { ask: 'What are the stamps on the handles?', say: 'That’s whose farm it was, and it’s painted on who shipped it, and what it weighs. So I know just who to write to, and it’ll take three months, and they’ll say it was all right when it left Spain.', once: true },
          { ask: 'Where do the empty jars go?', say: 'Down by the river wharves, on the heap. You can’t use them twice, the oil goes off in the clay. They’re stacked as high as a house there, and there’s a man keeps goats on it.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Baetican oil in stamped amphorae (Dressel 20) and the Monte Testaccio dump, begun in the early empire [A]; the Vicus Tuscus and the Velabrum as the oil and wine market [P]; the keeper [G]',
    },
  ],
});
