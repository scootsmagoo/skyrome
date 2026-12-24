/**
 * Rumours that offer the QUESTS II crew's side quests (docs/design/world-life.md §4.8 Q4-Q6): a talk
 * rumour, a painted notice and, for the first two, the crier's call. A hooked rumour is dropped once
 * its quest has started; the ones gated on a running quest are leads; the one gated on a flag reacts
 * to how the quest ended. No hook shows before mq-01 is done (the life runtime), and the island
 * case waits for the Lemuria night to be over (§4.11).
 */
import { defineLife } from '../../types';

export default defineLife({
  rumours: [
    // ---------------------------------------------------------------- Forged Tokens
    {
      id: 'rum.quests-g.tokens-talk',
      kind: 'talk',
      districts: ['dist-subura', 'dist-forum-holitorium', 'dist-forum-romanum'],
      hook: 'misc-tesserae-falsae',
      text: 'They turned a man away from the dole with a false token. I saw it. It was a much better token than mine. I didn’t say anything.',
      period: 'The grain dole by token [A/P]; the forgery is invented [G]',
    },
    {
      id: 'rum.quests-g.tokens-notice',
      kind: 'notice',
      boards: ['board-subura'],
      hook: 'misc-tesserae-falsae',
      latin: 'TESSERAE · FALSAE · FRANGENTUR',
      text: 'False grain tokens are about. They can be told from the real ones. Do not ask how. Whoever knows who is selling them, speak to the curator of the dole at the Porticus Minucia, mornings, and do not shout.',
      period: 'Painted notices (programmata, edicta) on Pompeii’s walls [A, Pompeii]',
    },
    {
      id: 'rum.quests-g.tokens-cry',
      kind: 'cry',
      hook: 'misc-tesserae-falsae',
      text: 'False tokens at the dole! If your token is very good, take it to the curator!',
      period: 'The crier [G]',
    },
    {
      id: 'rum.quests-g.tokens-lead',
      kind: 'talk',
      districts: ['dist-subura'],
      gate: { questRunning: 'misc-tesserae-falsae' },
      text: 'There’s a lead-worker who dices down from the cookshop till the third watch and then sleeps all day next to his lead. He says that nobody would steal it. It’s lead. He says that to everybody.',
      period: 'Dice after dark; gambling tolerated and scolded (Martial 4.14, 5.84) [A]',
    },
    {
      id: 'rum.quests-g.tokens-new',
      kind: 'talk',
      gate: { flag: 'tess-new-tokens' },
      weight: 3,
      text: 'My token’s false. The curator gave it to me himself. I said, it’s the one you gave me, and he said yes, that’s how he knew.',
      period: 'The grain dole by token [A/P]; the change of tokens is invented [G]',
    },
    {
      id: 'rum.quests-g.tokens-fur',
      kind: 'talk',
      gate: { flag: 'tess-fur' },
      weight: 3,
      text: 'They ran a man from the Minucia to the river. He’d sold tokens with “thief” on them, all the way down the queue. What I want to know is who bought one after the first one was read out. It was four people.',
      period: 'The grain dole by token [A/P]; the forgery is invented [G]',
    },
    {
      id: 'rum.quests-g.tokens-rufus',
      kind: 'talk',
      gate: { flag: 'tess-rufus' },
      weight: 3,
      text: 'You know Rufus the baker? He makes grain tokens. They had to let him go. He’s got a queue outside the shop now, and none of them want bread.',
      period: 'The grain dole by token [A/P]; the forgery is invented [G]',
    },
    {
      id: 'rum.quests-g.tokens-again',
      kind: 'talk',
      districts: ['dist-subura', 'dist-forum-holitorium'],
      gate: { flag: 'tokens-still-about' },
      text: 'You can get a grain token for four denarii now. There’s a woman with six people pouring them. My brother got one, and he’s already on the list.',
      period: 'Receivers of stolen goods (receptatores) were punished like thieves [P]',
    },

    // ---------------------------------------------------------------- Mercury's Water
    {
      id: 'rum.quests-g.mercury-talk',
      kind: 'talk',
      hook: 'misc-mercuralia',
      text: 'On the Ides they all go down to Mercury’s spring to say sorry, everybody with a shop. Fadia’s got hers written out. There’s a clerk at the Temple of Ceres who’d give anything to hear it.',
      period: 'The Mercuralia (Ovid, Fasti 5.673-692) [A]',
    },
    {
      id: 'rum.quests-g.mercury-notice',
      kind: 'notice',
      boards: ['board-ceres', 'board-forum'],
      hook: 'misc-mercuralia',
      latin: 'MERCATORES · IDIBVS · MAIIS · AD · AQVAM · MERCVRII',
      text: 'Merchants: on the Ides of May to the spring of Mercury. Anybody who has been sold short is to see Naevius, clerk to the aediles, at the Temple of Ceres. A tenth of the fine is yours. Bring the loaf. Do not eat any of it first.',
      period: 'The aediles policed markets and measures [A]; painted edicta [A, Pompeii]',
    },
    {
      id: 'rum.quests-g.mercury-cry',
      kind: 'cry',
      hook: 'misc-mercuralia',
      text: 'Mercury’s spring on the Ides! Merchants, bring laurel! Bring a list, if it’s been that sort of year!',
      period: 'The crier [G]',
    },
    {
      id: 'rum.quests-g.mercury-septimius',
      kind: 'talk',
      districts: ['dist-velabrum-boarium'],
      gate: { questRunning: 'misc-mercuralia' },
      text: 'I get my oil from Septimius in the cattle market. It’s the cheapest there is. It does run out, though. It runs out on the twenty-fifth.',
      period: 'The fraud is invented [G]',
    },

    // ---------------------------------------------------------------- Free by the God's Hand
    {
      id: 'rum.quests-g.daos-talk',
      kind: 'talk',
      districts: ['dist-forum-holitorium', 'dist-velabrum-boarium'],
      hook: 'misc-servus-aesculapii',
      gate: { questDone: 'mq-03-lemuria' },
      text: 'There’s a cook on the Island who was left there to die, and he’s got better. Now the house wants him back. My brother’s in there with his chest. He says the man never stops talking about the porridge.',
      period: 'Claudius’ edict on slaves abandoned at the temple of Aesculapius (Suet. Claud. 25.2) [A]; the case is invented [G]',
    },
    {
      id: 'rum.quests-g.daos-notice',
      kind: 'notice',
      boards: ['board-ceres'],
      hook: 'misc-servus-aesculapii',
      gate: { questDone: 'mq-03-lemuria' },
      latin: 'SERVVS · AESCVLAPII · LIBER',
      text: 'A slave left sick at the temple on the Island who gets better is free, by the law of Claudius. Did you see a cook left there? He would like to meet you. Ask for Daos, on the bench. He was lying down at the time.',
      period: 'Claudius’ edict (Suet. Claud. 25.2) [A]; painted notices [A, Pompeii]',
    },
    {
      id: 'rum.quests-g.daos-witnesses',
      kind: 'talk',
      districts: ['dist-forum-holitorium', 'dist-velabrum-boarium'],
      gate: { questRunning: 'misc-servus-aesculapii' },
      text: 'If it’s about the cook, Philo at the temple writes everything down, and Bato at the bridge will have driven him. And there’s one with a leg, in the porch. He doesn’t sleep, that one. Ask him about the snake.',
      period: 'Incubation in the porches of Aesculapius [A]',
    },
  ],
});
