/**
 * The games (docs/design/world-life.md §4.5): two dice tables and, by the Flavian Amphitheatre,
 * the programme-seller and the bookmaker. Dice and bets run in src/life/wager (tali.ts, munus.ts);
 * the wagers themselves are in ../wagers/. The dicers sit at the crowd's own stations, so they come
 * and go with its hours (the Subura in the evening and at night, the Basilica Julia steps by day).
 */
import { AS } from '../../../rpg/money';
import { priceText } from '../../effects';
import { collectOwed, lastCollectText, owedNow } from '../../wager/bets';
import { gamesToday, programmeText } from '../../wager/programme';
import { defineLife } from '../../types';

export default defineLife({
  keepers: [
    {
      id: 'keeper-subura-aleator',
      district: 'dist-subura',
      station: 'st-subura-alea',
      member: 0,
      name: 'Phrixus',
      title: 'Dicer',
      barks: ['Has anybody seen a ring?', 'Throw, then! Quietly!', 'Good evening, officer. We’re only looking.'],
      wager: 'wgr.tali.subura',
      talk: {
        greet: 'We’re not playing. We dropped something, and we’re looking for it. There’s four of them, and they’re made of bone. Do you want to help us look?',
        again: ['Is that the watch? …No, it’s a man with a ladder. Go on, throw.', 'Keep it down, will you? There’s a woman up there who tips water.'],
        topics: [
          { ask: 'What are the rules?', say: 'Four bones each. For every one or six you throw, you put a stake in the middle. All four different, that’s Venus, and you take the lot. It’s how Augustus played. He wrote to Tiberius about it.', once: true },
          { ask: 'What about the watch?', say: 'They come by about the second watch, and we say good evening, and we say we’ve lost a ring. Last time they put down their buckets and helped. We were an hour. Somebody found a ring.', once: true },
          { ask: 'Does anyone ever win?', say: 'I’ve seen it. Venus comes up about once in twenty-six. I counted, one night when I’d nothing left to play with.', once: true },
        ],
        news: 'Any news?',
      },
      closed: [],
      period: 'Dice under the lamps of a popina: Juvenal 8.172–176 [A]; dog/six pays in, Venus takes the pot: Suetonius Aug. 71 [A]; tolerated but illegal: Martial 4.14, 5.84 [A]',
    },
    {
      id: 'keeper-forum-aleator',
      district: 'dist-forum-romanum',
      station: 'st-forum-tabulae',
      member: 0,
      name: 'Mnester',
      title: 'Gamer on the Basilica steps',
      barks: ['Is that us? Did they say Mnester?', 'Have a throw, while you’re waiting.', 'It’s four feet. It’s my wall by four feet.'],
      wager: 'wgr.tali.forum',
      talk: {
        greet: 'Sit down, there’s time. I’m waiting for my case. It’s about a wall. We’re on next after this one, and we have been since last summer.',
        again: ['They’ve called it! …No. That’s another Mnester.', 'Have a throw while you wait. My lawyer’s just gone for a bun. That was the second hour.'],
        topics: [
          { ask: 'Whose boards are these?', say: 'Whoever was waiting. That one was a will, that was four years. This big one was about a drain. They had time to put a border on it.', once: true },
          { ask: 'How do the bones pay?', say: 'Four each. A one or a six, and you put a stake in. All four different, and you take it all. He plays as well, him over there. He’s the other side in my wall. We don’t speak, we only throw.', once: true },
        ],
        news: 'Any news?',
      },
      closed: [],
      period: 'Gaming boards scratched into the steps of the Basilica Julia [A, the Forum Romanum]; dog/six pays in, Venus takes the pot: Suetonius Aug. 71 [A]',
    },
    {
      id: 'keeper-colos-libellio',
      district: 'dist-vallis-colossei',
      station: 'st-colos-libelli',
      member: 0,
      name: 'Sosibius',
      title: 'Programme-seller',
      barks: ['Programmes! An as!', 'Cross out the bear! There’s no bear!', 'All the pairs, in order! Nearly!'],
      talk: {
        greet: 'Programmes! All the pairs, in order, an as! Only where it says Hermes, read Felix, and where it says Felix, he’s got a cold.',
        again: ['Is that one of mine you’ve got? Then cross out the bear.', 'An as! And I’ll do the corrections for you while you wait, I’ve got the pen here!'],
        topics: [
          { ask: 'Who fights today?', say: 'It’s all in there, in order. The novices with wooden swords in the morning, and after the midday interval it’s the pairs, with sharp ones. Unless they’ve changed it. Have they changed it?', once: true },
          { ask: 'Who writes the programme?', say: 'They paint it on the wall for the giver of the games, and I copy it off the wall, before it’s light. I left out a “not” last week. Four hundred people came to see a hippopotamus.', once: true },
        ],
        news: 'Any news?',
      },
      services: [
        {
          id: 'programme',
          text: 'Buy a programme',
          price: AS,
          gate: { if: (g) => !!gamesToday(g) },
          effects: [],
          result: (g) => `There you are. ${programmeText(g)}`,
        },
      ],
      closed: [],
      period: 'Programmes and gladiators’ bills: Ovid Ars Amatoria 1.167–170; painted notices of the games, “vela erunt” (CIL IV 1180, Pompeii) [A, a Pompeian parallel]',
    },
    {
      id: 'keeper-colos-sponsor',
      district: 'dist-vallis-colossei',
      station: {
        id: 'st-life-colos-sponsor',
        landmark: 'meta-sudans',
        gap: 6,
        when: ['morning', 'midday', 'afternoon'],
        members: [{ role: 'merchant', out: 0.6, side: 7.4, loop: 'stand', face: 'out', prop: null, label: 'Bookmaker', barks: 'libelli' }],
        dressing: [{ kind: 'table', out: 1.3, side: 7.4 }],
      },
      member: 0,
      name: 'Gaius Nonius Faustinus',
      title: 'Bookmaker',
      barks: ['Name your man! Before the trumpet!', 'Left or right? Who’s for the left?', 'Where’s that boy with my purse?'],
      wager: 'wgr.munus.colos',
      talk: {
        greet: 'Who do you fancy? A quarter, a half, one or four, and I pay up when the palm goes up! You haven’t seen a boy with a purse? He’s about so high. It’s about so big.',
        again: ['He’s back! He’d only been to put a bet on! With another man!', 'Before the trumpet, anything you like! After the trumpet, I can’t, I’d be ruined! I was ruined in March!'],
        topics: [
          { ask: 'How does it work?', say: 'You get a programme off Sosibius, you pick your man in the next pair, and you put your stake down. He wins, I pay you nearly double! He loses, I keep it. They both walk off, and you have it back.', once: true },
          { ask: 'Is it legal?', say: 'Here? Everybody bets here! There’s a judge who has the left-hand man off me, every pair. He’s never once asked who it is.', once: true },
        ],
        news: 'Who’s the favourite today?',
        choices: [
          {
            text: (c) => `Collect my winnings. (${priceText(owedNow(c.game))})`,
            if: (c) => owedNow(c.game) > 0,
            effects: (c) => void collectOwed(c.game, 'keeper-colos-sponsor'),
            goto: 'collected',
          },
        ],
        nodes: { collected: { text: () => lastCollectText(), next: 'hub' } },
      },
      closed: [],
      period: 'Betting at the games: Ovid Ars Amatoria 1.167–170 [A]; Roman sponsio, a wager laid by stipulation [A]; the odds [G]',
    },
  ],
});
