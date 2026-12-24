/**
 * The river markets (SHOPS, §4.2 #18-19): the butcher at the Forum Boarium (the cattle market) and the
 * greengrocer and herb-seller at the Forum Holitorium (the vegetable market).
 */
import { defineLife } from '../../types';
import { look, stock } from './_shops';

export default defineLife({
  keepers: [
    {
      id: 'keeper-boarium-lanius',
      district: 'dist-velabrum-boarium',
      station: 'st-boarium-lanii',
      member: 0,
      name: 'Marcus Sulpicius Lanio',
      title: 'Butcher',
      barks: ['Fresh meat! This morning’s!', 'Two pounds of Flora! Who wanted Flora?', 'Don’t look at the apron, look at the ham!'],
      shop: {
        vendor: 'macellarius',
        stock: stock(['botulus', 12], ['patina', 4], ['corium', 4]),
      },
      talk: {
        greet: 'That’s Flora, on the end. Lovely nature, she’d eat out of your hand. How much would you like?',
        again: ['There’s some of Flora left. There’s not much of Marcus.', 'I shouldn’t ask them their names. My wife says I shouldn’t. The drover tells me before I can stop him.'],
        topics: [
          { ask: 'You knew the cow?', say: 'Only since yesterday. She walked in from past the Via Latina, and she put her chin on my shoulder. I had to go and stand round the back. Then I sold a pound and a half.', once: true },
          { ask: 'What’s in the sausage?', say: 'Pork. It’s mostly pork. There’s pepper in it, so I should think about the pepper.', once: true },
          { ask: 'What happens to the hides?', say: 'They go over the river to the tanners. They pay on the day, tanners. Nobody likes to go over there and ask twice, so they’ve got nobody owing them, either.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'The Forum Boarium as the cattle market; lanii and suarii (pork-butchers), sausage (botulus) and tripe [A]; tanners’ quarter across the Tiber [P]; the keeper [G]',
    },
    {
      id: 'keeper-holitorium-holitor',
      district: 'dist-forum-holitorium',
      station: 'st-holitorium-holitores',
      member: 0,
      name: 'Gaia Furia Holera',
      title: 'Greengrocer and herb-seller',
      get appearance() {
        return look('keeper-holitorium-holitor', 'plebeian-woman');
      },
      barks: ['Greens! Garlic! Yesterday’s, but they’ve kept!', 'Is that a brown mule?', 'It’s one turning! It’s on the left!'],
      shop: {
        vendor: 'macellarius',
        stock: stock(['allium', 14], ['salvia', 10], ['ruta', 8], ['absinthium', 6], ['cicer', 10], ['fabae', 10], ['ficus', 8]),
      },
      talk: {
        greet: 'Is there a cart behind you? A brown mule, and two big lads asleep on it? …No. Well, this is what’s left of yesterday.',
        again: ['Move over, dear, I can’t see the road.', 'They’ll have gone to Ostia. They did that in the autumn. They sold everything, and they were ever so pleased.'],
        topics: [
          { ask: 'How would they get to Ostia?', say: 'It’s one road, all the way, from our gate. There’s one turning in it. On the left. I tied a rag on the tree!', once: true },
          { ask: 'What are these for?', say: 'Rue for your eyes. Sage for a throat. Wormwood’s for the stomach, you won’t like it. And garlic, that’s for anything, and then you find you’ve got a seat to yourself.', once: true },
          { ask: 'Why so early?', say: 'They all want it before the sun gets on it. By the third hour it’s gone limp, and it’s only the cookshops, and they don’t mind limp.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'The Forum Holitorium, the greengrocers’ market (holitores) beside the Tiber; rue, sage, wormwood, garlic in Roman household medicine (Pliny NH 20, 22) [A]; the keeper [G]',
    },
  ],
});
