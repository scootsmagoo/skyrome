/**
 * Market day (SHOPS, §4.3). On every 8th elapsed day (the nundinae, barter.isMarketDay) four keepers
 * set up at the Forum Boarium and the Forum Holitorium, each under a banner on a pole: a country woman
 * with honey and cheese, a herb-woman, a potter and a cloth-seller. Their stations are manned only on
 * market days (`marketDay`), and they are stalls, so the 10% market-day discount applies (vendors).
 * Each station has the keeper and one customer: eight extra people a market, no more.
 */
import { defineLife } from '../../types';
import type { StationDef } from '../../../npc/crowd/stations';
import { look, stock } from './_shops';

/** The country people come in at dawn and are gone by the sixth hour. */
const MARKET = ['salutatio', 'morning', 'midday'] as const;

/** A market stall at one of the two fora: the keeper behind a table under a banner, one customer. */
const stall = (id: string, landmark: string, side: number, label: string, barks: string, dressing: 'stall-food' | 'stall-cloth' | 'stall-pots', customer: 'citizen-woman' | 'citizen', out = -1.6): StationDef => ({
  id,
  landmark,
  gap: 2,
  when: MARKET,
  marketDay: true,
  members: [
    { role: customer === 'citizen' ? 'merchant' : 'farmer', out, side, loop: 'stand', face: 'out', prop: null, label, barks },
    { role: customer, out: out + 1.2, side: side + 0.9, loop: 'talk', face: 'in', prop: customer === 'citizen-woman' ? 'basket' : null },
  ],
  dressing: [
    { kind: dressing, out: out + 0.7, side },
    { kind: 'banner', out, side: side - 1.6 },
  ],
});

export default defineLife({
  keepers: [
    {
      id: 'keeper-boarium-melaria',
      district: 'dist-velabrum-boarium',
      station: stall('st-life-boarium-rustica', 'forum-boarium', -16, 'Country woman', 'merchant', 'stall-food', 'citizen-woman'),
      member: 0,
      name: 'Vibia Rustica',
      title: 'Country woman',
      get appearance() {
        return look('keeper-boarium-melaria', 'plebeian-woman');
      },
      barks: ['Honey! Cheese! Mind the bees!', 'Don’t flap, my love. They don’t like flapping.', 'Off home at noon!'],
      shop: { vendor: 'macellarius', stock: stock(['mel', 6], ['caseus', 8], ['ficus', 10]) },
      talk: {
        greet: 'Morning. Stand still a minute, would you? They’re mine, they come in with me. They won’t hurt you, they only like to know who’s who.',
        again: ['Oh, they know you now. You can go like this with your hand, if you want to. Slowly.', 'I’ll be off at noon, whatever I’ve got left. It’s twelve miles, and they don’t like to be out after dark.'],
        topics: [
          { ask: 'There’s a garland-seller with bees she says aren’t hers.', say: 'Are they the little dark ones? Then they’re mine! I was a dozen short, last market. You tell her to put her flowers down by the road about noon, and I’ll come past slowly, and they’ll get on.', once: true, if: (c) => c.flag('licinia-bees') === 'asked', effects: (c) => c.setFlag('licinia-bees', 'known') },
          { ask: 'How is the honey?', say: 'That’s thyme, the dark one, it catches you at the back. They don’t like that up on the Palatine, so I put a bit of clover with it. It’s the same bees.', once: true },
          { ask: 'Why every eighth day?', say: 'It always has been. My father came in on the market day, and his father did. If you came in on the day before, there’d be nobody here.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'The nundinae, the 8-day market cycle: country people (rustici) came into Rome on market days (Macrobius Sat. 1.16; Varro RR 2 pref.) [A]; the keeper [G]',
    },
    {
      id: 'keeper-holitorium-herbaria',
      district: 'dist-forum-holitorium',
      station: stall('st-life-holitorium-herbaria', 'forum-holitorium', -14, 'Herb-woman', 'merchant', 'stall-food', 'citizen-woman'),
      member: 0,
      name: 'Nonia Herbaria',
      title: 'Herb-woman',
      get appearance() {
        return look('keeper-holitorium-herbaria', 'plebeian-woman');
      },
      barks: ['Rue! Sage! Wormwood!', 'Where does it hurt?', 'Boil it! Don’t chew it, boil it!'],
      shop: { vendor: 'macellarius', stock: stock(['allium', 12], ['salvia', 8], ['ruta', 6], ['absinthium', 5]) },
      talk: {
        greet: 'Tongue out. …No? Then tell me where it hurts, and don’t say “all over”. I’ve had three “all overs” since it got light.',
        again: ['Did you take it? All of it? You smelled it. You only smelled it.', 'Let me look at your eyes. Did you sleep? Is there a dog where you live?'],
        topics: [
          { ask: 'What’s good for a fever?', say: 'Wormwood, hot, and a wet cloth. If you’ve still got it on the third day, see a doctor. If you’ve got it on the fourth, see a different doctor.', once: true },
          { ask: 'Do your herbs really work?', say: 'The rue does. Sage does. Garlic does, if everybody has it. That one on the end I’ve never been sure of, but they do come back for it.', once: true },
          { ask: 'Where do you find them?', say: 'Ditches! I was in one at first light, and a man climbed in and carried me out. He thought I’d fallen. I’d only just got to the good patch.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Herb-sellers at the Roman markets; rue, sage, wormwood, garlic in household remedies (Pliny NH 20, 22, 27) [A]; nundinae [A]; the keeper [G]',
    },
    {
      id: 'keeper-boarium-figulus',
      district: 'dist-velabrum-boarium',
      station: stall('st-life-boarium-figulus', 'forum-boarium', -9, 'Potter', 'merchant', 'stall-pots', 'citizen'),
      member: 0,
      name: 'Spurius Cornelius Olla',
      title: 'Potter',
      barks: ['Cups! Lamps! These ones are whole!', 'Straw! Who wants straw?', 'Give it a knock! Go on!'],
      shop: { vendor: 'figulus', stock: stock(['lucerna', 14], ['vasa-arretina', 3]) },
      talk: {
        greet: 'They were all whole when I left home! It’s that last hill, and there’s a kerb at the bottom of it. These are the ones that were underneath. They’re good, the ones that were underneath!',
        again: ['Give it a knock, you’ll hear if it’s cracked. …Give that other one a knock.', 'I sold the straw! I’ve not sold a cup yet, but a man came by and he wanted the straw!'],
        topics: [
          { ask: 'Are you a potter or a dealer?', say: 'I make them, and I drive them in, and then I sell what there is. My wife says I ought to make fewer and drive slower.', once: true },
          { ask: 'How are lamps made?', say: 'It’s two moulds. You press the clay in, stick the top on the bottom, and poke a hole for the wick. My boy does a hundred a day, if you count the ones with two holes.', once: true },
          { ask: 'Are those fine cups?', say: 'That’s the red ware, like they do at Arretium. It isn’t from Arretium. It holds the same amount.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Potters selling at market; mould-made lamps and Arretine ware, early empire [A]; nundinae [A]; the keeper [G]',
    },
    {
      id: 'keeper-holitorium-pannarius',
      district: 'dist-forum-holitorium',
      station: stall('st-life-holitorium-pannarius', 'forum-holitorium', 4, 'Cloth-seller', 'merchant', 'stall-cloth', 'citizen', -6),
      member: 0,
      name: 'Decimus Livius Pannus',
      title: 'Cloth-seller',
      barks: ['Tunics! Good plain wool!', 'Hold that end! Hold that end!', 'Has anybody seen a brown one go by?'],
      shop: { vendor: 'pannarius', stock: stock(['tunica', 8], ['tunica-crassa', 5], ['fasciae', 4], ['pileus', 3]) },
      talk: {
        greet: 'Catch that sleeve, would you? It’s this wind, off the river. I lost two of them this morning. They went over the theatre together, arm in arm.',
        again: ['Would you stand just there? You’re a good size, you keep it off.', 'Is that one of mine? Up there? On the god?'],
        topics: [
          { ask: 'Why are you cheaper than the shops?', say: 'There’s no rent on a pole. They’ve got a roof on the Vicus Tuscus, and you pay for the roof. I did think about a roof, this morning.', once: true },
          { ask: 'Where does the wool come from?', say: 'Hill sheep. My mother-in-law spins it, and my wife weaves it, and my wife’s sisters stand there and tell her how. I only do the pole.', once: true },
          { ask: 'What’s the thick one?', say: 'That’s for winter, or if you work outside. It’s the only thing on here that hasn’t moved all day. Ten years, you’ll get out of that. You could keep a tent up with it.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Cloth and clothing sold by country people at the nundinae; plain wool tunics for the plebs [A]; the keeper [G]',
    },
  ],
});
