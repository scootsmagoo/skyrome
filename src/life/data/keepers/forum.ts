/**
 * The Forum and the Via Sacra (SHOPS, §4.2 #7-9): the letter-writer by the courts, the spice and
 * drug dealer, the pearl-dealer. The spice dealer trades and makes small talk only (Appendix A.4):
 * nothing he says touches the Pepper Warehouses, which are a main-quest lead.
 */
import { AS } from '../../../rpg/money';
import { defineLife } from '../../types';
import { stock } from './_shops';

export default defineLife({
  keepers: [
    {
      id: 'keeper-forum-scriba',
      district: 'dist-forum-romanum',
      station: 'st-forum-scriba',
      member: 0,
      name: 'Zosimus',
      title: 'Letter-writer',
      barks: ['Letters written! Letters read!', 'Is that one “n” or two?', 'Who left this? It only says “Come home.”'],
      shop: {
        vendor: 'librarius',
        stock: stock(['tabula-cerata', 8], ['stilus', 8], ['cera-signatoria', 6]),
      },
      talk: {
        greet: 'Do sit down. Who’s it to, and are we angry? I only ask because it’s a different pen.',
        again: ['Is it for the same person? Did they answer? …Oh dear. Then we’ll want the other pen.', 'One moment. “And I hope your goats are well.” He didn’t say that, I put it in. People like to be asked.'],
        topics: [
          { ask: 'Who do you write for?', say: 'Soldiers, to their mothers. Then the mothers come, and I read it to them, and they cry, and I write back. There’s a pair where I’ve done both sides for six years. They’re getting on very well.', once: true },
          { ask: 'What does a letter cost?', say: 'Four asses, with the seal. If it’s love I charge by the line, because otherwise they’re here until the lamps are lit.', once: true },
          { ask: 'Do you tell anybody what’s in them?', say: 'Never. A man asked me yesterday what his wife had written. I said I couldn’t say. He asked was it about him, and I said I couldn’t say, and he went away looking dreadful.', once: true },
        ],
        news: 'Any news?',
      },
      services: [
        {
          id: 'letter',
          text: 'Write a letter for me',
          price: 4 * AS,
          effects: [{ kind: 'give', item: 'epistula-signata' }],
          result: ['There. You press your thumb on it while it’s soft. I’ve put “with all my heart” at the end. It’s inside, so nobody can see.', 'Folded, tied, sealed. It’s a very civil letter. You only have to say who it’s for.'],
        },
      ],
      period: 'Letter-writers and scribes in the Forum and by the courts of the Basilica Julia (Horace Sat. 1.6.73-75; the librarii and scribae) [A]; the keeper [G]',
    },
    {
      id: 'keeper-sacra-piperarius',
      district: 'dist-forum-romanum',
      station: 'st-sacra-piperatarii',
      member: 0,
      name: 'Hanno the Spice-dealer',
      title: 'Spice and drug dealer',
      barks: ['Incense! Myrrh! Pepper by the pinch!', 'Don’t sneeze that way!', 'How tall was he, madam?'],
      shop: {
        vendor: 'seplasiarius',
        stock: stock(['piper', 6], ['piper-album', 3], ['piper-longum', 2], ['tus', 8], ['myrrha', 4], ['papaver', 5], ['mandragora', 2]),
      },
      talk: {
        greet: 'Good day. Is it for a dinner, or for a funeral? It makes a difference to the quantity. If it’s a funeral, I would need to know how tall.',
        again: ['Please don’t lean over the pepper. A gentleman leaned over the pepper this morning, and he’s still outside.', 'A man bought incense today for his brother, and an hour later he came back and bought it all again. I didn’t like to ask.'],
        topics: [
          { ask: 'What sells best?', say: 'Incense. It’s for the gods, or it’s for somebody’s uncle, and either way it goes by the pound. Pepper only sells to people who have a cook.', once: true },
          { ask: 'Is poppy safe?', say: 'A pinch, and you will sleep. Three, and they will not wake you. I ask who it’s for, and I write the name down, and I read the name back to them aloud.', once: true },
          { ask: 'Where does it all come from?', say: 'The incense from Arabia, by camel. The pepper, from the far side of the Red Sea. That sack has been a year and a half on the road, and a customer told me this morning that it looked tired.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'The seplasiarii and pigmentarii: Seplasia at Capua, the Via Sacra spice and perfume trade (Pliny NH 12-13); Red Sea trade, the Periplus of the Erythraean Sea [A]; the keeper [G]',
    },
    {
      id: 'keeper-sacra-margaritarius',
      district: 'dist-forum-romanum',
      station: 'st-sacra-margaritarii',
      member: 0,
      name: 'Publius Servilius Unio',
      title: 'Pearl-dealer',
      barks: ['Pearls! From the Red Sea, and the Gulf!', 'Is she asking for anything?', 'Not between the teeth, madam, please!'],
      shop: {
        vendor: 'margaritarius',
        stock: stock(['margarita', 5], ['gemma', 3], ['lunula', 3], ['armilla-dacica', 1]),
      },
      talk: {
        greet: 'Do come in. If you hear anything from behind the curtain, it’s a lady, and she’s quite comfortable. She has swallowed one.',
        again: ['Nothing yet. Her maid has been reading to her.', 'She’s asking whether she may go home. I said, madam, by all means, and I shall come with you.'],
        topics: [
          { ask: 'Why did she swallow it?', say: 'She wished to see if it was real. One rubs it on the teeth. One shouldn’t, at the same moment, be told a joke.', once: true },
          { ask: 'What’s it worth?', say: 'Eleven hundred denarii. We’ve given her figs.', once: true },
          { ask: 'Why do pearls cost so much?', say: 'A man goes down for each of them, in the Persian Gulf, with a stone tied to his foot. Most days what he comes up with is an oyster.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'The Porticus Margaritaria on the Via Sacra, the pearl-dealers (margaritarii); pearls as the great luxury of the Roman matron (Pliny NH 9.105-122) [A]; the keeper [G]',
    },
  ],
});
