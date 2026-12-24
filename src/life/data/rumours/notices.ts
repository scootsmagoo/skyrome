/**
 * Painted and scratched notices for the four boards (world-life.md §4.9, the CITY VOICE crew). Each
 * board shows today's picks (activities/boards, C's rule). Rooms to let copy the Pompeian lease
 * style (CIL IV 138) [A, Pompeii]; lost-and-found copies the Pompeian dog and slave notices; games
 * playbills show only on a show day (arena/munus.ts). Hooked notices carry a job id (docs/design/
 * world-life.md §4.7) and show only after mq-01 (STORY rule 2); the job drops them once it has
 * started. The side quests' notices are the quest crews' own (rumours/quests-f.ts, quests-g.ts).
 * Nothing here names a ruler after AD 113 or the Pepper Warehouses.
 */
import { munusOn } from '../../../arena/munus';
import type { Game } from '../../../core/Game';
import { defineLife } from '../../types';

/** A show is on today (arena/munus.ts: the season, minus the rest days). */
const showToday = (g: Game) => munusOn(g.time.date(), g.time.dayIndex) !== null;

/** After mq-01: the city has a reason to read its walls (STORY rule 2). */
const afterMq01 = { questDone: 'mq-01-madida-capena' };

export default defineLife({
  rumours: [
    // ---- games playbills (on show days only)
    { id: 'rum.notices.playbill-games', kind: 'notice', boards: ['board-meta', 'board-forum'], gate: { if: showToday }, latin: 'VELA · ERVNT', text: 'In the amphitheatre today, by the gift of Caesar: pairs of gladiators, with beasts in the morning. There will be awnings. Sit where your token says.', period: 'Painted games playbill, “vela erunt” (CIL IV 1180) [A, Pompeii]' },
    { id: 'rum.notices.playbill-card', kind: 'notice', boards: ['board-meta', 'board-subura'], gate: { if: showToday }, latin: 'MVNERA · GLADIATORVM', text: 'Today’s pairs. Secutor against net man, murmillo against Thracian. Felix is not fighting. Please do not ask at the gate about Felix.', period: 'Painted card of the day, the Pompeian arena notices [A, Pompeii]' },
    { id: 'rum.notices.playbill-tables', kind: 'notice', boards: ['board-ceres', 'board-forum'], gate: { if: showToday }, text: 'Show day: dice in the portico of the Basilica, for quiet people. Bring your own cup. If a soldier comes, we are waiting for a friend.', period: 'Gaming tolerated outside the Saturnalia [A]' },
    // ---- rooms to let (the Pompeian lease style, CIL IV 138)
    { id: 'rum.notices.lease-velabrum', kind: 'notice', boards: ['board-ceres', 'board-subura'], latin: 'LOCANTVR · CVM · PERGVLIS', text: 'To let from the first of July: a shop on the Velabrum, the rooms over it, and a well in the yard. Ask for Sosia at the baker’s next door. Ask her, not the baker.', period: 'Lease notices with shop and rooms above, CIL IV 138 pattern [A, Pompeii]' },
    { id: 'rum.notices.lease-subura', kind: 'notice', boards: ['board-subura'], latin: 'CENACVLA · LOCANTVR', text: 'Rooms to let, top floor, in the house of Lucius Fannius on the Vicus Patricius, over the cook’s. Sun in winter. Water on the stairs. (Another hand, underneath: “It is, too. Mind how you go.”)', period: 'Insula upper rooms, Subura [A, Pompeii]' },
    { id: 'rum.notices.lease-aventine', kind: 'notice', boards: ['board-ceres'], latin: 'DOMVS · LOCATVR', text: 'A small house on the Aventine, for one year, with a yard, a cistern and stabling for two mules. One of the mules is staying. Ask for Aulus at Diana’s gate.', period: 'Lease notices for houses [A, Pompeii]' },
    { id: 'rum.notices.lease-forum', kind: 'notice', boards: ['board-forum'], latin: 'TABERNA · LOCATVR', text: 'A shop with a counter and a back room, under the arcade of the Basilica. Rent by the quarter, in advance, to the banker opposite. No tanners, no coppersmiths, and no more flute teachers.', period: 'Shops under porticoes, Forum Romanum [A]' },
    // ---- lost and found
    { id: 'rum.notices.lost-ass', kind: 'notice', boards: ['board-subura'], text: 'Strayed from the fountain in the Subura: a grey she-ass, a rope on her neck, red wool on her tail. Four sesterces from Cerinthus the fuller. Don’t leave her near washing.', period: 'Lost-and-found notices [A, Pompeii]' },
    { id: 'rum.notices.lost-ring', kind: 'notice', boards: ['board-forum', 'board-ceres'], latin: 'ANVLVS · PERDITVS', text: 'Lost at the baths of Trajan, about the eighth hour: a gold ring with a garnet. One denarius if you give it to the attendant. It is my wife’s. She has not noticed yet.', period: 'Lost-property notices in baths [A, Pompeii]' },
    { id: 'rum.notices.lost-purse', kind: 'notice', boards: ['board-meta'], text: 'Lost by the Meta Sudans: a leather purse, with four denarii in it and a wax tablet. Keep the denarii. I need the tablet. Please do not read it to anybody.' },
    { id: 'rum.notices.lost-slave', kind: 'notice', boards: ['board-forum', 'board-subura'], latin: 'FVGITIVVS', text: 'Run away from the house by the Basilica Paulli: a boy called Hyacinthus, about twelve. Brown hair, no shoes, a burn on the left hand. Ten denarii to whoever brings him to the door.', period: 'A crier’s notice for a runaway boy, Petronius 97 [A]' },
    // ---- job hooks (after mq-01, or when the job itself opens: the letter after mq-02, the bout
    // after lud-01, §4.11). The side quests' own notices are in quests-f.ts and quests-g.ts.
    { id: 'rum.notices.job-porter', kind: 'notice', boards: ['board-ceres'], gate: afterMq01, hook: 'job-portus-saccarius', latin: 'OPERARII · QVAERVNTVR', text: 'Porters wanted at the river port, below the cattle market, for the oil barges. Twelve asses for three jars, paid when you put them down. Put down, not dropped. Ask the tally clerk at the storehouse door.', period: 'Labour notices for the Ostia and Rome trades [P]' },
    { id: 'rum.notices.job-bread', kind: 'notice', boards: ['board-subura'], gate: afterMq01, hook: 'job-subura-pistor', latin: 'PANIS · QVAERITVR', text: 'The baker by the Vicus Patricius wants somebody quick to take the rolls round in the morning. Six asses and a loaf. Come at the fourth watch. They wake up cross, so knock and stand back.', period: 'Baker’s boys and the bread round [P]' },
    { id: 'rum.notices.job-letter', kind: 'notice', boards: ['board-forum'], gate: { questDone: 'mq-02-tabella' }, hook: 'job-cliens-epistula', text: 'A gentleman on the Velia wants his letters taken round the Forum. Clean tunic, good shoes. Come early to the door on the Velia, and say it is about the letters, or they will hand you a basket.', period: 'Clientela, letters and the morning salutatio [A]' },
    { id: 'rum.notices.job-ludus', kind: 'notice', boards: ['board-meta'], gate: { questCompleted: 'lud-01-sacramentum' }, hook: 'job-ludus-lusio', latin: 'RVDIS · LVSIO', text: 'The school wants a free person for one practice bout, with wooden swords, at the drill hours. There is money in it and a bath. Ask for Asiaticus at the gate. You can hear him from the fountain.', period: 'Ludus practice bouts with wooden weapons [A]' },
  ],
});
