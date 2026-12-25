/**
 * The Argiletum (SHOPS, §4.2 #16-17): the bookseller with titles on his door-posts, and the cobbler.
 * (The Subura's other shops are in subura.ts.)
 */
import { defineLife } from '../../types';
import { stock } from './_shops';

export default defineLife({
  keepers: [
    {
      id: 'keeper-argiletum-librarius',
      district: 'dist-subura',
      station: 'st-argiletum-librarius',
      member: 0,
      name: 'Gaius Atrectus Volumen',
      title: 'Bookseller',
      barks: ['Books! …Not so loud. Books.', 'Read the door-post! You can stand there!', 'What have you written? What’s “bless you”?'],
      shop: {
        vendor: 'librarius',
        stock: stock(['liber-martialis', 1], ['liber-celsus', 1], ['liber-columella', 1], ['liber-fasti', 1], ['liber-vitruvius', 1], ['liber-satyricon', 1], ['tabula-cerata', 6]),
      },
      talk: {
        greet: 'Would you keep your voice down? The boy’s copying, and he writes what he hears. We’ve sold a Martial with “shut that door” in the middle of it.',
        again: ['Quietly, please. He’s on the last page, and he’s already got “fish, two asses” in it.', 'There’s a man been reading that door-post since it got light. He’s nearly finished it, and then he’ll go home.'],
        topics: [
          { ask: 'Why are the titles on the door-posts?', say: 'So that people can see what there is from the road. They do stop. You get nine or ten of them, all reading, and then a cart can’t get by, and then it’s my fault.', once: true },
          { ask: 'Did anybody bring back the Martial?', say: 'He did, and I thought, here we go, but he wanted another one the same, for his brother. He says it’s the best poem in it.', once: true },
          { ask: 'What sells?', say: 'Anything short. I’ve a history of the Etruscans there in twenty books, by the emperor Claudius himself, and I’ve got it holding the shelf up.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'The Argiletum and Vicus Sandalarium booksellers, titles on door-posts (Martial 1.117, 1.3; Horace Ep. 1.20) [A]; copying by educated slaves (librarii) [A]; the keeper [G]',
    },
    {
      id: 'keeper-argiletum-sutor',
      district: 'dist-subura',
      station: 'st-argiletum-sutor',
      member: 0,
      name: 'Lucius Sentius Calceus',
      title: 'Cobbler',
      barks: ['Shoes! Mended while you stand!', 'Mm-mm! …I said shoes!', 'Whose is this? It’s a left one.'],
      shop: {
        vendor: 'vestiarius',
        stock: stock(['soleae', 8], ['calcei', 4], ['carbatinae', 5], ['caligae', 3]),
      },
      talk: {
        greet: 'Mm. Mm-mm. …Sorry, nails. I said sit down, and which foot is it?',
        again: ['Mm-mm! …I said mind the glue.', 'Did you see a man go by with one shoe on? I’ve got the other one. He only came in to ask the way.'],
        topics: [
          { ask: 'What do you make?', say: 'Sandals, and country shoes, those are all out of the one piece. The red ones go with a toga. And I’ve got nineteen army boots there, all left ones.', once: true },
          { ask: 'Why are they all left ones?', say: 'They wear them out on that side, from the turning. So it’s the left ones get sent to me, and there’s a man up at the camp with nineteen right ones. Mm. …I said we’ve written to each other.', once: true },
          { ask: 'Why do you sit on the ground?', say: 'It’s where the feet are.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Shoemakers (sutores, sandalarii) of the Argiletum and the Vicus Sandalarius; soleae, calcei, carbatinae, caligae [A]; the keeper [G]',
    },
  ],
});
