/**
 * job-cliens-epistula "The Patron's Letter" (docs/design/world-life.md §4.7, §4.5 the salutatio):
 * after the morning greeting at Gaius Vettius Rufinus' door on the Velia, his doorkeeper (the
 * SERVICES crew's keeper-velia-ostiarius) gives a client a sealed letter to carry. The recipient is
 * the day's: Philetus at the Temple of Castor (4 asses), Zethus at the Vicus Tuscus shrine (6) or
 * Dama at the Inn at the Starting Gates (8), paid by the distance. Offered once a day, on one day in
 * two, after the sportula has been taken that morning (runtime.ts remembers it) and once mq-02 is
 * done (§4.11). Given up at nightfall, twelve game hours on.
 *
 * Rufinus is fictional and never speaks (STORY rule 5); the letter's seal stays unbroken.
 */
import { defineJob } from '../../life/jobs/defineJob';
import { SPORTULA } from '../../life/jobs/runtime';
import type { JobStep } from '../../life/types';
import { AS } from '../../rpg/money';

export const JOB_ID = 'job-cliens-epistula';
/** The catalogue's sealed note from a patron's house (src/rpg/data/items/quest.ts). */
export const LETTER = 'quest-epistula-patroni';

/**
 * The day's recipient, and what the walk is worth (asses, by distance from the Velia). `hail` and
 * `thanks` are said where the recipient's own talk has no life lines (src/life/jobs/handover.ts).
 */
const ROUTES: { id: string; npc: string; who: string; text: string; short?: string; journal: string; pay: number; hail: string; thanks: string }[] = [
  {
    id: 'philetus',
    npc: 'npc-philetus',
    who: 'Philetus, who keeps the Temple of Castor in the Forum',
    hail: 'Good morning, good morning! Not on the step, it’s wet! Is that a seal? Is that a senator’s seal? Hold it up, I’ve got suds on.',
    thanks: 'It’s from the house of Rufinus! Did you hear that, everybody? He wants a cushion found, he left it here in March. Four asses, and go round by the dry side!',
    text: 'Carry the letter to Philetus at the Temple of Castor',
    journal: 'This one’s for Philetus, who washes the steps at the Temple of Castor.',
    pay: 4,
  },
  {
    id: 'zethus',
    npc: 'npc-zethus',
    who: 'Zethus, the magistrate of the Vicus Tuscus, at its crossroads shrine',
    hail: 'You are the bearer of a letter. I am the person named on it. Kindly remain where you are, while I put on the toga.',
    thanks: 'Received, on the present day, by Marcus Lucretius Zethus, one letter. It asks if I am the Zethus who sells mattresses. I am not. He may keep the toga in mind, all the same. Six asses.',
    text: 'Carry the letter to Zethus, magistrate of the Vicus Tuscus',
    journal: 'This one’s for Zethus, at the crossroads altar on the Vicus Tuscus. He’ll have a toga on.',
    pay: 6,
  },
  {
    id: 'dama',
    npc: 'npc-dama',
    who: 'Dama, at the Inn at the Starting Gates by the Circus',
    hail: 'Is it a bill? Gaius, don’t let the mule out! It’s got a seal on, it’s never a bill with a seal on. Is it?',
    thanks: 'It’s an aunt of his, four nights, somewhere quiet. Quiet! Did you hear that, up there? You’re all to be quiet! …Eight asses. It’s a long way, I know. Gaius, the mule!',
    text: 'Carry the letter to Dama at the Inn at the Starting Gates', short: 'Carry the letter to Dama at the inn',
    journal: 'This one’s for Dama, who keeps the inn by the starting gates of the Circus. It’s a long way for a very small letter.',
    pay: 8,
  },
];

const variants: JobStep[][] = ROUTES.map((r) => [
  {
    id: r.id,
    text: r.text,
    short: r.short,
    target: { kind: 'npc', id: r.npc },
    done: { deliver: { item: LETTER, count: 1, to: r.npc } },
    give: [{ item: LETTER, count: 1 }],
    journal: r.journal,
  },
]);

export default defineJob(
  {
    id: JOB_ID,
    title: 'The Patron’s Letter',
    latin: 'Epistula patroni',
    summary: 'Take a letter from the house of Vettius Rufinus to whoever’s name is on it.',
    giver: 'keeper-velia-ostiarius',
    // On one day in two (12 May is the first), and only after this morning's greeting at the door.
    offer: { questDone: 'mq-02-tabella', if: (g) => g.time.dayIndex % 2 === 1 && (g.life?.store.today(SPORTULA) ?? 0) > 0 },
    daily: 1,
    limitHours: 12,
    pay: 4 * AS,
    steps: variants[0],
    variants,
    period: 'The morning salutatio and the client’s small services to his patron (Martial 3.7, Juvenal 1.95–126) [A]; the letter is invented [G]',
  },
  {
    intro: 'Syrus, on the door at Vettius Rufinus’ house, gave me a letter to deliver. This time I looked at the name before I left.',
    pay: (q) => (ROUTES[Number(q.vars.variant) || 0]?.pay ?? 4) * AS,
    talk: {
      offer: 'He’s written a letter. He woke up, and he wrote it, and he’s gone off again. Have you got legs? The one it’s for pays for the walk.',
      taken: (g) => {
        const r = ROUTES[Number(g.quests?.state(JOB_ID)?.vars.variant) || 0] ?? ROUTES[0];
        return `It’s for ${r.who}. Look at the name. Everybody says they’ve looked at the name.`;
      },
      steps: Object.fromEntries(ROUTES.map((r) => [r.id, { hail: r.hail, thanks: r.thanks }])),
    },
    done: 'The letter’s delivered, and to the person on the front of it.',
    failed: 'It got dark and I still had the letter. Somebody came from the house and asked for it back. He was very nice about it.',
  },
);
