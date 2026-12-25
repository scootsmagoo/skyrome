/**
 * Services crew, keepers (docs/design/world-life.md §4.4, §4.5): the bath attendants of the Baths
 * of Titus and of Trajan, and the doorkeeper at the salutatio on the Velia.
 *
 * The baths open at the bell of the eighth hour (Martial 14.163, 10.48). Before it the attendant
 * refuses and nothing is charged; the bath, the tip and the rub-down are one option each, so a
 * poor player sees what each costs. Mixed bathing was banned only later (Hadrian), so there is no
 * rule about it here.
 *
 * The salutatio is at the door of a fictional senator, Gaius Vettius Rufinus, who is never seen
 * to speak (Appendix A.1: the old post at Pliny's shut house is gone). The sportula was 100
 * quadrantes, 25 asses (Martial 1.59, 3.7). The job `job-cliens-epistula` (JOBS crew) is offered
 * by this doorkeeper: add `jobs: ['job-cliens-epistula']` here when that job has merged.
 */
import { AS, QUADRANS } from '../../../rpg/money';
import { defineLife } from '../../types';
import type { OptionDef } from '../../types';

/** The bell rings at the eighth hour; the doors shut at the eleventh. */
const BELL = [{ from: 'h8', to: 'h11' }] as const;
const NOT_YET = 'Not until the bell, at the eighth hour.';

/** The three ways in: the plain bath, with a tip for the cloakroom slave, and with a rub-down. */
const bathOptions = (): OptionDef[] => [
  {
    id: 'bathe',
    text: 'Bathe',
    price: QUADRANS,
    needs: { gate: { hours: [...BELL] }, why: NOT_YET },
    effects: [{ kind: 'bathe' }, { kind: 'rumour' }],
    result: [
      'You have a hot bath and a cold one. Nobody’s watching your clothes, so you think about them the whole time.',
      'You sit in the steam for an hour next to a man who sings. You come out clean.',
    ],
  },
  {
    id: 'bathe-tip',
    text: 'Bathe, and tip the cloakroom slave',
    price: QUADRANS + AS,
    needs: { gate: { hours: [...BELL] }, why: NOT_YET },
    effects: [{ kind: 'bathe', tip: true }, { kind: 'rumour' }],
    result: [
      'The boy at the pegs puts your things under his own stool and sits on it. They’re all there when you come out.',
      'You come out clean. The boy gives you back your clothes, and somebody else’s sandal, and you give him back the sandal.',
    ],
  },
  {
    id: 'bathe-massage',
    text: 'Bathe, with a rub-down',
    price: QUADRANS + 3 * AS,
    needs: { gate: { hours: [...BELL] }, why: NOT_YET },
    effects: [{ kind: 'bathe', tip: true, massage: true }, { kind: 'rumour' }],
    result: [
      'He finds a place in your back that hurts, and he’s very pleased, and he stays there. Afterwards you can turn your head.',
      'Oil, and the scraper, and then he walks on you. You get up two fingers taller.',
    ],
  },
];

export default defineLife({
  keepers: [
    {
      id: 'keeper-thermae-titi-balneator',
      district: 'dist-vallis-colossei',
      station: 'st-thermae-titi',
      member: 0,
      name: 'Corinthus',
      title: 'Bath attendant',
      barks: ['Hot baths! Hotter than up the road!', 'A quadrans! Not till the bell!', 'Who’s left a towel? It says Trajan’s on it.'],
      talk: {
        greet: 'A quadrans, when the bell goes. That’s the eighth hour. It’s hotter here than it is up the road. A man came out this morning, and he’d only gone in to mend a tap, and he was the colour of a crab.',
        again: ['Have you been up there? To Trajan’s? You can tell me. Was it lukewarm?', 'Not till the bell. You can stand by the wall, if you’re cold. It’s the wall with the furnace behind it. We don’t charge for the wall.'],
        topics: [
          { ask: 'Isn’t Trajan’s bigger?', say: 'It’s big, yes. We had a man come in here still wet, with his towel on. He’d gone in up there on the Ides, and he’d come out of a door, and he was in a library.', once: true },
          { ask: 'Why does it open so late?', say: 'It takes them all morning to get the water hot. There’s four men down there with wood. You can hear them, if you put your ear to the floor. They’re not happy.', once: true },
          { ask: 'Will my clothes be safe?', say: 'Give the boy on the pegs an as. He’s a good boy. If you don’t give him an as he’s still a good boy, only he looks out of the window.', once: true },
        ],
        news: 'Any news?',
      },
      services: bathOptions(),
      period: 'The bath bell at the eighth hour (Martial 14.163, 10.48) [A]; a quadrans to bathe (Horace Sat. 1.3.137; Juvenal 2.152) [A]; cloakroom thieves (Catullus 33, Digest 1.15.3) [A]',
    },
    {
      id: 'keeper-thermae-traiani-balneator',
      district: 'dist-vallis-colossei',
      station: 'st-thermae-traiani',
      member: 0,
      name: 'Philargyrus',
      title: 'Bath attendant',
      barks: ['Trajan’s baths! The big ones!', 'Stay where you are and shout!', 'A quadrans! At the bell!'],
      talk: {
        greet: 'Good day! A quadrans, at the eighth hour, when the bell goes! If you get lost in there, stay where you are, and shout. Somebody goes round at sunset.',
        again: ['You found your way out, then! Well done! Which door was it?', 'Did you see a man in there with a sponge? He’s my brother-in-law. He went in on the Nones.'],
        topics: [
          { ask: 'Is it really that big?', say: 'I’ve been on this door four years, and there’s a door at the far end that I’ve never got to. I set off once. I took bread. And then the bell went and I had to come back.', once: true },
          { ask: 'What’s in there?', say: 'Hot, warm, cold, the pool, two libraries. We get people in the library with nothing on. They came round a corner. They generally take down a book, and hold it.', once: true },
          { ask: 'Is it as hot as the Baths of Titus?', say: 'Did Corinthus say that? You could boil an egg at his. I’ve told him so. What you couldn’t do is find anywhere to put it down.', once: true },
        ],
        news: 'Any news?',
      },
      services: bathOptions(),
      period: 'The baths dedicated in June 109 (Fasti Ostienses; Apollodorus of Damascus) [A]; the bell at the eighth hour (Martial 14.163) [A]; a quadrans (Horace Sat. 1.3.137) [A]',
    },
    {
      // The doorkeeper at the salutatio. The senator, Gaius Vettius Rufinus, is fictional, and seen
      // and never heard: the clients stand in the street, the doorkeeper counts them in.
      id: 'keeper-velia-ostiarius',
      district: 'dist-velia',
      station: {
        id: 'st-life-velia-salutatio',
        lane: 'via-sacra',
        at: 0.41,
        when: ['salutatio'],
        members: [
          { role: 'attendant', out: 0.3, side: 0, loop: 'guard', face: 'out', prop: 'lantern', label: 'Doorkeeper', barks: 'ostiarius' },
          { role: 'client', out: 1.4, side: -0.8, loop: 'stand', face: 'in', prop: null },
          { role: 'client', out: 2.2, side: -0.4, loop: 'talk', face: 'in', prop: null },
          { role: 'client', out: 2.4, side: 0.8, loop: 'talk', face: 2.4, prop: null },
          { role: 'client', out: 3.2, side: 0.2, loop: 'stand', face: 'in', prop: null },
        ],
      },
      member: 0,
      name: 'Syrus',
      title: 'Doorkeeper',
      barks: ['One at a time! Say it quietly!', 'Togas on the left! Is that a toga?', 'You’ve been in. You had a hat on.'],
      talk: {
        greet: 'Name? …It doesn’t matter, I put them all down. You go in, you say good morning, and you come out. Don’t wait for him to say it back. He’s asleep.',
        again: ['Were you in before? You can’t come round twice. There’s one who does it with a different hat.', 'He’s still asleep. He’s sitting up, though. They’ve put a cushion behind him.'],
        topics: [
          { ask: 'He’s asleep?', say: 'He gets up for it, and he gets dressed for it, and then he sits down. My mistress says it’s the sitting down that does it. Ninety people have wished him good morning today, and he’s missed all of them.', once: true },
          { ask: 'What do they get?', say: 'Twenty-five asses, in a hundred little coins. They used to get a dinner. They’ve asked could they have the money and not see him, but he says he’d miss the company.', once: true },
          { ask: 'Do I need a toga?', say: 'You do, for the door. If it’s only the front half that’s clean, go in forwards and come out backwards. Most of them do. It looks like respect.', once: true },
        ],
        news: 'Any news?',
      },
      services: [
        {
          id: 'salutatio',
          text: 'Wait in the queue and greet the patron',
          daily: true,
          // As long as he and the queue stand there.
          gate: { hours: [{ from: 'h1', to: 'h3' }] },
          needs: { gate: { wearing: ['toga', 'toga-fina', 'stola', 'stola-fina'] }, why: 'You are not dressed for a salutatio.' },
          effects: [
            { kind: 'hours', hours: 1 },
            { kind: 'receive', denarii: 25 * AS },
            { kind: 'skillXp', skill: 'rhetoric', amount: 5 },
            { kind: 'fama', faction: 'clientela', amount: 1 },
          ],
          result: ['You wait an hour in the road. Then you go in, and say good morning to a senator, and he goes on breathing. A slave gives you twenty-five asses in small coins.', 'You wait an hour behind a man who’s practising. When it’s his turn he forgets it. You say good morning, and somebody gives you twenty-five asses.'],
        },
      ],
      period: 'The salutatio and the sportula of 100 quadrantes (Martial 1.59, 3.7, 3.36; Juvenal 1.95–126) [A]; the patron, Gaius Vettius Rufinus, is invented [G]',
    },
  ],
});
