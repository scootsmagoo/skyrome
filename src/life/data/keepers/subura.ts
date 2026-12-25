/**
 * The Subura (SHOPS, §4.2 #10-15): the popina, the bread at the bakery door, the wine shop, the
 * smith, the street barber and the fuller. Most are on the Argiletum, the Clivus Suburanus and the
 * Vicus Patricius. The old "thermopolium" label is the popina of AD 113 (Appendix A.2).
 */
import { AS } from '../../../rpg/money';
import { defineLife } from '../../types';
import { condition, stock } from './_shops';

export default defineLife({
  keepers: [
    {
      id: 'keeper-subura-popina',
      district: 'dist-subura',
      station: 'st-subura-thermopolium',
      member: 0,
      name: 'Aulus Vettienus Dolium',
      title: 'Popina keeper',
      barks: ['Hot beans! …Sorry. Hot beans.', 'Shh! Not that stool, it squeaks!', 'Pass that down. Round the back of him.'],
      shop: {
        vendor: 'popina',
        stock: stock(['puls', 14], ['cicer', 12], ['lupini', 12], ['botulus', 10], ['panis', 12], ['vinum', 16], ['posca', 10]),
      },
      talk: {
        greet: 'Not so loud. He’s asleep. He came in at noon yesterday and put his head down on my counter, and he’s a fighter, and I’ve been serving round him.',
        again: ['Can you reach over his arm? The bread’s on the other side of him.', 'He moved! He only turned over. There’s a dish under there somewhere.'],
        topics: [
          { ask: 'Why don’t you wake him?', say: 'You wake him. I had two come in last night, wanting to fight each other. They looked at him, and they went outside, and I could hear them whispering at each other in the road.', once: true },
          { ask: 'What’s hot?', say: 'Porridge, beans, the wine. The sausage was hot, but it’s in front of him, and I’ve not liked to go and get it.', once: true },
          { ask: 'Who eats here?', say: 'Everybody on this stair, and the next one. They’ve no kitchens, they’re not allowed a fire. I had a woman bring her own fish in, and I cooked it, and then she told me what I’d done wrong.', once: true },
        ],
        news: 'Any news?',
      },
      services: [
        {
          id: 'calda',
          text: 'A hot cup',
          price: 2 * AS,
          effects: [{ kind: 'restore', target: 'stamina', amount: 10 }, ...condition('calefactus')],
          result: ['Wine, and hot water. Go on, but don’t slurp it.', 'There. That’ll see you to the next watch. He had four of those.'],
        },
      ],
      period: 'Popinae of Pompeii and Ostia, with sunk dolia and counters (the Thermopolium of Asellina, Regio IX) [A]; “popina” is the word of AD 113 [A]; the keeper [G]',
    },
    {
      id: 'keeper-subura-pistor',
      district: 'dist-subura',
      station: 'st-subura-pistrinum',
      member: 1,
      name: 'Gnaeus Popidius Panicus',
      title: 'Bread-seller',
      barks: ['Bread! …Bread!', 'What? Yes. An as.', 'Did I say that out loud?'],
      shop: {
        vendor: 'pistor',
        stock: stock(['panis', 24], ['libum', 6]),
      },
      talk: {
        greet: 'What? Yes. Bread. An as. I’m awake. I’ve been awake since the fourth watch, it’s only my eyes that are shut.',
        again: ['What? …You’ve had yours. Have you had yours?', 'A man’s just gone off with the board. I sold him six loaves, and he said thank you, and I let him have the board.'],
        topics: [
          { ask: 'Is there trouble with the mill?', say: 'It’s Spes, she’s lain down. It wasn’t anybody’s fault. I only yawned at her. She looked at me, and then she yawned, and then down she went.', once: true },
          { ask: 'What’s the little one?', say: 'That’s a libum. It’s cheese and flour and an egg, on a bay leaf. They’re for the gods in your cupboard. People buy two, and then you see them round the corner.', once: true },
          { ask: 'When do you sleep?', say: 'I don’t know. Is it dark, when it happens?', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Pistrinum with a donkey mill and oven (Pompeii, Region VII, the bakery of Modestus) [A]; the bakers up before dawn (Martial 12.57) [A]; Cato Agr. 75, libum [A]; the keeper [G]',
    },
    {
      id: 'keeper-subura-vinarius',
      district: 'dist-subura',
      station: 'st-subura-vinarius',
      member: 0,
      name: 'Sextus Pompeius Hedone',
      title: 'Wine-seller',
      barks: ['Wine! One as, two, or four!', 'Try that. Is that vinegar?', 'Ting. Did you hear that? That’s the Spanish.'],
      shop: {
        vendor: 'vinarius',
        stock: stock(['vinum', 14], ['vinum-melius', 8], ['vinum-falernum', 2], ['mulsum', 5], ['acetum', 4]),
      },
      talk: {
        greet: 'Would you say that’s the good one? I’ve lost the label. I’ve had to try them all again. I’m on the ninth. It’s… no, it’s gone.',
        again: ['You’re back! Or you’ve not gone! That’s nice, either way.', 'One as, two asses, four asses. It’s that way up. The four’s at the top. Hold on to the shelf.'],
        topics: [
          { ask: 'Where does it come from?', say: 'The one-as is from behind Tibur. The better one’s come round by Ostia. And the Falernian’s from Campania, and it’s one of these three, or else it’s that one, and that one’s vinegar.', once: true },
          { ask: 'Do you get any sleep here?', say: 'It’s the carts. They only let them in at night, and every one that goes by, all the jars go ting. You lie there. Ting. I’ve got to know which one’s which.', once: true },
          { ask: 'Is Hedone your real name?', say: 'It’s Greek for pleasure! My master had a book, and he went through the slaves with it. I was lucky. I’ve a brother called Nine.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Wine-shop price lists: Hedone’s, CIL IV 1679 [A, Pompeii]; the carts-by-night rule of the Tabula Heracleensis [A]; the keeper [G]',
    },
    {
      id: 'keeper-subura-faber',
      district: 'dist-subura',
      station: 'st-subura-faber-ferrarius',
      member: 0,
      name: 'Marcus Licinius Malleolus',
      title: 'Smith',
      barks: ['Nails! Blades! Wait. …There!', 'Not that bucket!', 'Bring it here if it’s iron!'],
      shop: {
        vendor: 'faber-ferrarius',
        stock: stock(['clavus', 30], ['ferrum', 8], ['pugio', 3], ['fustis', 4], ['instrumentum-fabri', 2]),
      },
      talk: {
        greet: 'Wait. … Wait. … There. What’s broken?',
        again: ['Wait. … No, it’s gone cold. Go on, then, talk.', 'If it’s nails, they’re in the bucket. Not that bucket. That one’s hot.'],
        topics: [
          { ask: 'What do you make?', say: 'Nails. I’ve made nails since I was a boy. Somebody came in this morning and he bought one. One nail. He said he’d be back if it worked.', once: true },
          { ask: 'Is it hard work?', say: 'It’s only the one arm. My wife makes me a tunic with two different sleeves.', once: true },
          { ask: 'Where’s the iron from?', say: 'Noricum, that’s good. Elba. Spain. That one there was a gate. A man sold it to me, and then another man came in and asked had I seen a gate.', once: true },
        ],
        news: 'Any news?',
      },
      services: [
        {
          id: 'repair',
          text: 'Mend my arms',
          effects: [{ kind: 'repair' }],
          result: ['Wait. … Wait. … There. Mind, it’s hot that end.', 'That’s only bent. Hold this. … There. You can let go. You can let go now.'],
        },
      ],
      period: 'Roman smiths: iron from Noricum, Spain and Elba, the fabri ferrarii (Pliny NH 34) [A]; the forge on the Clivus Suburanus, the smith’s trade in Rome [P]; the keeper [G]',
    },
    {
      id: 'keeper-subura-tonsor',
      district: 'dist-subura',
      station: 'st-subura-tonsor',
      member: 1,
      name: 'Anteros',
      title: 'Barber',
      barks: ['Shave! Haircut! No talking!', 'I couldn’t say. I really couldn’t say.', 'Head down! Don’t look, he’s going past!'],
      talk: {
        greet: 'Sit down, sit down! I can’t tell you anything. I promised my wife. Not one word about anybody, till the Kalends. So how short do you want it?',
        again: ['Did you see who that was, just left? No. I never said that. Head down.', 'That’s two days I’ve done! She asked me last night what was new, and I said nothing, and she sulked!'],
        topics: [
          { ask: 'What happened?', say: 'I told a man about somebody’s wife. He was very interested. He asked me the street, and he asked me what door. So I shaved the other half of him, and he went home.', once: true },
          { ask: 'Has it been hard?', say: 'You don’t know! There was a man in here this morning, and I can’t say who, he’s got a mill, and a lady whose name is on a wall, and I had to go and put my head in the bucket!', once: true },
          { ask: 'Have you ever cut anyone?', say: 'Only when they turn round to see who I mean. That’s why I say it quietly. I used to say it quietly.', once: true },
        ],
        news: 'Go on, tell me one thing.',
      },
      services: [
        {
          id: 'haircut',
          text: 'A haircut',
          price: 2 * AS,
          daily: true,
          effects: [...condition('tonsus'), { kind: 'rumour' }],
          result: ['There, that’s off your ears. And I never told you this:', 'Hold still. You’ve lost a bit there, but it’ll grow. Now, don’t say it was me:'],
        },
        {
          id: 'shave',
          text: 'A shave',
          price: AS,
          daily: true,
          effects: [...condition('tonsus'), { kind: 'rumour' }],
          result: ['There. That’s one chin. And this isn’t gossip, this is only what I heard:', 'All done, and no blood. She can’t mind me saying this one:'],
        },
      ],
      period: 'Street barbers (tonsores) cutting hair in public (Martial 7.61: Domitian had cleared the stalls, and the barbers came back; Plautus Aul. 312–313) [A]; the keeper [G]',
    },
    {
      id: 'keeper-subura-fullo',
      district: 'dist-subura',
      station: 'st-subura-fullonica',
      member: 1,
      name: 'Lucius Stephanus Calcator',
      title: 'Fuller',
      barks: ['Left. Right. Left. Right.', 'Leave it on the pile! Right!', 'Whose is the fish? Left.'],
      shop: {
        vendor: 'fullo',
        stock: stock(['tunica', 6], ['tunica-crassa', 4], ['linteum', 8]),
      },
      talk: {
        greet: 'Left. Right. Left. I can’t stop, they set. What is it, a tunic? Left. Put it on the pile.',
        again: ['Right. Left. You again. Right.', 'Left. Something’s moved. Right. There’s something in this one. Left.'],
        topics: [
          { ask: 'How long does it take?', say: 'A toga? Left. I worked it out once. Right. It’s about fourteen miles. I’ve never been further than the Porta Capena.', once: true },
          { ask: 'What’s in the vat?', say: 'Left. It’s out of the jars on the corners. Right. You know the ones. Everybody’s been very good this week, I’m up to my shins.', once: true },
          { ask: 'Do people leave things in them?', say: 'Right. A whole fish, this morning. Left. In a fold. I washed it. Right. I gave him it back, folded.', once: true },
        ],
        news: 'Any news?',
      },
      services: [
        {
          id: 'laundry',
          text: 'Wash my clothes',
          price: 3 * AS,
          effects: [{ kind: 'clean', to: 'normal' }],
          result: ['Left. Right. Left. That’s yours done. Right. It’ll be stiff until you sit down in it.', 'There you are. Right. It’s cleaner than you are. Left. That’s how it goes, they all find that.'],
        },
      ],
      period: 'Fullonicae: treading cloth in vats with urine and fuller’s earth, sulphur-whitening on frames (Pompeii, the Fullery of Stephanus, Region I; Pliny NH 35.196-8) [A]; the keeper [G]',
    },
  ],
});
