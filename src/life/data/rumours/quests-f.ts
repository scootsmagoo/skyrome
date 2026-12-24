/**
 * Offers and leads of the first three side quests (docs/design/world-life.md §4.8, QUESTS I): the
 * painted notices and the folk talk that bring the player to Hilara (misc-hilara), the Bronze Pot
 * (misc-urna-aenea) and the Bath Thief (misc-fur-balnearius). A rumour with a `hook` shows only
 * after mq-01 is done and disappears the moment its quest has started; a missed offer keeps coming
 * back on other days. The unhooked ones are the quests' leads and echoes.
 */
import { defineLife } from '../../types';

export default defineLife({
  rumours: [
    // ---------------------------------------------------------------- Q1. Hilara
    {
      id: 'rum.quests-f.hilara-notice',
      kind: 'notice',
      boards: ['board-forum'],
      hook: 'misc-hilara',
      latin: 'CANIS · MOLOSSA · AVFVGIT',
      text: 'Lost, since the eighth day before the Ides: Hilara, a Molossian. She is very big and has a bronze locket. She does not come when called. Twenty sesterces, from Tryphon the barber, in the shops of the Basilica Paulli.',
      period: 'Lost-and-found notices painted on walls [A, Pompeii]; Molossian hounds [A]; this notice [G]',
    },
    {
      id: 'rum.quests-f.hilara-talk',
      kind: 'talk',
      districts: ['dist-forum-romanum'],
      hook: 'misc-hilara',
      text: 'Tryphon’s lost that dog. Well, it’s not his, it’s a customer’s, but he’s the one telling everybody. Twenty sesterces! For a dog that ate my hat!',
      period: '[G]',
    },
    {
      id: 'rum.quests-f.hilara-lead',
      kind: 'talk',
      districts: ['dist-circus-maximus'],
      gate: { questRunning: 'misc-hilara' },
      weight: 4,
      text: 'There’s a big dog comes into the yard behind the starting gates at dusk. She’s got a locket on. The lad with the buckets is feeding her, and he thinks nobody knows.',
      period: '[G]',
    },
    // ---------------------------------------------------------------- Q2. The Bronze Pot
    {
      id: 'rum.quests-f.pot-notice',
      kind: 'notice',
      boards: ['board-forum', 'board-subura'],
      hook: 'misc-urna-aenea',
      latin: 'VRNA · AENEA · PEREIT · DE · TABERNA',
      text: 'A bronze pot has gone from this shop. 65 sesterces to whoever brings it back, and 20 more for the thief. She is as big as a boy and rings if you knock. Ask for Primus the coppersmith, in the Vicus Tuscus.',
      period: 'A real Pompeian notice, “Urna aenea pereit de taberna”, CIL IV 64 [A, Pompeii]; the shop and the name [G]',
    },
    {
      id: 'rum.quests-f.pot-talk',
      kind: 'talk',
      districts: ['dist-velabrum-boarium', 'dist-forum-romanum'],
      hook: 'misc-urna-aenea',
      text: 'Somebody’s had a pot out of Primus’s shop. It’s the size of a boy! He goes about knocking on other people’s. He knocked on mine. I had soup in it.',
      period: '[G]',
    },
    {
      id: 'rum.quests-f.pot-subura',
      kind: 'talk',
      districts: ['dist-subura'],
      gate: { questDone: 'mq-01-madida-capena' },
      weight: 0.5,
      text: 'There’s a woman off the Argiletum, in a doorway, afternoons. I bought a chair from her, and it was my chair.',
      period: '[G]',
    },
    // ---------------------------------------------------------------- Q3. The Bath Thief
    {
      id: 'rum.quests-f.bath-talk',
      kind: 'talk',
      hook: 'misc-fur-balnearius',
      gate: { questDone: 'mq-02-tabella' },
      text: 'My brother-in-law went to the Titus in a cloak and came home in a towel. They told him he’d never had a cloak. He’d had it nine years.',
      period: 'Theft of clothes at the baths (Digest 1.15.3.5, 47.17); curse tablets against bath thieves, Bath in Britain [A]',
    },
    {
      id: 'rum.quests-f.bath-notice',
      kind: 'notice',
      boards: ['board-meta', 'board-forum'],
      hook: 'misc-fur-balnearius',
      gate: { questDone: 'mq-02-tabella' },
      latin: 'BALNEVM · PALLIA · PEREVNT',
      text: 'Cloaks are going from the Baths of Titus, one a day. If yours has gone, ask Nicanor at the side door, 8th to 11th hour. If you have one that is not yours, so has somebody else.',
      period: 'The warning is [G]; the theft, Digest 1.15.3.5 (the prefect of the watch hears cases against bath thieves) [A]',
    },
    {
      id: 'rum.quests-f.bath-fever',
      kind: 'talk',
      gate: { flag: 'bath-curse-ending' },
      weight: 3,
      text: 'The cloak man at the Titus has a fever, and so has an optio of the watch, and they say it’s the same fever. The watch sent a cloak back to the baths on the end of a pole.',
      period: 'Curse tablets (defixiones) sent against bath thieves [A, outside Rome]; the result is left to the reader [G]',
    },
    {
      id: 'rum.quests-f.bath-boy',
      kind: 'talk',
      gate: { flag: 'bath-boy-desk' },
      weight: 2,
      text: 'There’s a boy on the pegs at the Titus now. No tickets. You come out and he’s standing there with your cloak. My wife doesn’t like it. She says, how does he know?',
      period: 'The capsarius at the baths [A]; the boy is ours [G]',
    },
  ],
});
