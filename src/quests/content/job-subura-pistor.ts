/**
 * job-subura-pistor "The Bread Round" (docs/design/world-life.md §4.7): before dawn Fortunatus, the
 * baker of the Vicus Patricius, loads the player with three baskets of warm bread. The first is left
 * on the counter of the popina on the Argiletum, which opens at the third hour
 * (act.subura.popina-panis); the second goes to Vibia Chreste at the Silver Pig and the third to
 * Dama at the Inn at the Starting Gates (lines in their talk). All before the third hour: at h3 the
 * bread is cold and the job fails cleanly. 6 asses and a loaf; once a day, offered from the fourth
 * watch to the first hour, after the opening.
 */
import { defineJob } from '../../life/jobs/defineJob';
import { stationTarget } from '../../life/jobs/posts';
import type { ItemDef } from '../../rpg/types';
import { AS } from '../../rpg/money';

export const JOB_ID = 'job-subura-pistor';
export const BASKET = 'quest-corbis-panis';

export const items: ItemDef[] = [
  {
    id: BASKET,
    name: 'Basket of Bread',
    latin: 'corbis panis',
    type: 'quest',
    questItem: true,
    weight: 0,
    value: 0,
    icon: '◒',
    description: 'Round loaves, eight cuts, still warm. They’ve been counted.',
    tags: ['job', 'carry:basket'],
  },
];

export default defineJob(
  {
    id: JOB_ID,
    title: 'The Bread Round',
    latin: 'Panis',
    summary: 'Carry the baker’s baskets of warm bread to a popina and two inns before the third hour.',
    giver: 'keeper-subura-furnarius',
    offer: { hours: [{ from: 'v4', to: 'h1' }] },
    daily: 1,
    pay: 6 * AS,
    rewards: { items: [{ id: 'panis', count: 1 }] },
    steps: [
      {
        id: 'popina',
        text: 'Leave a basket on the counter of the popina on the Argiletum', short: 'Leave a basket at the Argiletum cook-shop',
        target: stationTarget('st-subura-thermopolium', { dressing: 0 }),
        done: { use: 'act.subura.popina-panis' },
        give: [{ item: BASKET, count: 3 }],
        journal: 'Three baskets, all to be there by the third hour, while they’re warm: the cook-shop on the Argiletum, Chreste at the Silver Pig, and Dama’s inn by the Circus.',
      },
      {
        id: 'chreste',
        text: 'Bring a basket to Vibia Chreste of the Silver Pig',
        target: { kind: 'npc', id: 'npc-chreste' },
        done: { deliver: { item: BASKET, count: 1, to: 'npc-chreste' } },
        journal: 'That’s the cook-shop. Next is Chreste, at the Silver Pig on the Vicus Tuscus.',
      },
      {
        id: 'dama',
        text: 'Bring the last basket to Dama at the Inn at the Starting Gates', short: 'Bring the last basket to Dama at the inn',
        target: { kind: 'npc', id: 'npc-dama' },
        done: { deliver: { item: BASKET, count: 1, to: 'npc-dama' } },
        journal: 'The last one’s for Dama, at the inn by the starting gates of the Circus. It’s cooling down.',
      },
    ],
    period: 'Bakers baked through the night (Martial 12.57) [A]; popinae and inns bought their bread [P]; the round is invented [G]',
  },
  {
    until: 'h3',
    // Chreste and Dama speak from hand-written dialogues: what they say as the bread arrives.
    talk: {
      steps: {
        chreste: {
          hail: 'Oh, my lovely, look at you, you’re all flour. Put it down there, no, there, where they can smell it from the road.',
          thanks: 'Those shoulders, carrying that! You ought to be carrying something better. It’s two asses the slice, with oil, if you’re stopping. No? Dama’s is next, he’ll be in the road.',
        },
        dama: {
          hail: 'Is that the bread? Gaius! It’s the bread! No, the bread! They’ve been banging on the floor up there for it since it got light.',
          thanks: 'It’s still warm! Six asses, that’s the baker’s, and have that one, it’s been sat on. Coming! It’s coming! Gaius, take it up before they come down!',
        },
      },
    },
    done: 'All three baskets, and still warm. Dama gave me the baker’s six asses and a loaf with a dent in it.',
    failed: 'It’s the third hour, and the bread’s gone cold. Nobody would pay for it.',
  },
);
