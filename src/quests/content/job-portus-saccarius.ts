/**
 * job-portus-saccarius "Porter at the River Port" (docs/design/world-life.md §4.7): Thallus, the
 * tally clerk on the quay by the harbour office, hires the player for a load of Spanish oil. Three
 * times: shoulder an amphora from the heap off the barge (act.portus.amphorae), carry it down the
 * quay to the storeroom door under the HORREA sign and hand it to Daphnus the storekeeper. The jar
 * is heavy: the player walks at a porter's pace and can't sprint or jump while carrying it
 * (src/life/jobs/runtime.ts). 12 asses, a labourer's day [P]; twice a day, while the port works,
 * after the opening. Given up after six game hours: the jar goes back and nothing is paid.
 */
import { defineJob } from '../../life/jobs/defineJob';
import { stationTarget, ST_HORREUM, ST_TABULARIUS } from '../../life/jobs/posts';
import type { JobStep } from '../../life/types';
import type { ItemDef } from '../../rpg/types';
import { AS } from '../../rpg/money';

export const JOB_ID = 'job-portus-saccarius';
export const AMPHORA = 'quest-amphora-olei';

/** The job's goods: a quest item (it can't be sold or dropped); 'heavy' slows the bearer. */
export const items: ItemDef[] = [
  {
    id: AMPHORA,
    name: 'Amphora of Oil',
    latin: 'amphora olearia',
    type: 'quest',
    questItem: true,
    weight: 0,
    value: 0,
    icon: '⚱',
    description: 'A fat, round-bellied jar of Baetican olive oil, stamped on the handle by the estate that filled it. Heavy enough that you can only walk with it.',
    tags: ['job', 'heavy', 'carry:amphora'],
  },
];

const HEAP = stationTarget(ST_TABULARIUS, { dressing: 0 });
const DOOR = stationTarget(ST_HORREUM, { member: 0 });

const take = (n: number, journal: string): JobStep => ({
  id: `take${n}`,
  text: n === 1 ? 'Pick up a jar from the heap beside Thallus' : 'Fetch the next jar from the quay',
  target: HEAP,
  done: { use: 'act.portus.amphorae' },
  journal,
});

const carry = (n: number, journal: string): JobStep => ({
  id: `carry${n}`,
  text: `Carry the jar to Daphnus at the storeroom door (${n} of 3)`,
  target: DOOR,
  done: { deliver: { item: AMPHORA, count: 1, to: 'keeper-portus-horrearius' } },
  give: [{ item: AMPHORA, count: 1 }],
  journal,
});

export default defineJob(
  {
    id: JOB_ID,
    title: 'Porter at the River Port',
    latin: 'Saccarius',
    summary: 'Three jars of oil, from the quay to the storeroom door. Twelve asses.',
    giver: 'keeper-portus-tabularius',
    // Offered while Thallus is at his post (the port's working day); after the opening (defineJob).
    offer: {},
    daily: 2,
    // A load left half carried is given up by the evening, and the jar goes back to the quay.
    limitHours: 6,
    pay: 12 * AS,
    steps: [
      take(1, 'Thallus counts the jars at the river port. He’ll pay me twelve asses to carry three of them across to Daphnus. He says I’m not to talk to him while I do it.'),
      carry(1, 'It’s on my shoulder. I can walk with it. I can’t do anything else with it.'),
      take(2, 'That’s one. Two more on the quay.'),
      carry(2, 'The second one’s heavier. Thallus says they’re all the same.'),
      take(3, 'That’s two. Thallus thinks it’s one.'),
      carry(3, 'The last one. Somebody’s made the quay longer.'),
    ],
    period: 'Saccarii at the river ports [A]; a labourer’s wage of about 12 asses a day [P]',
  },
  {
    done: 'Three jars. Thallus says three and Daphnus says three, and they both looked at me as if I’d done something. Twelve asses.',
    failed: 'I didn’t finish the jars. Thallus has got the flute-player to do it.',
  },
);
