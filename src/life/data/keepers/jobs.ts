/**
 * The people who give the jobs work (docs/design/world-life.md §4.7, the JOBS crew): the tally
 * clerk and the storekeeper at the river port, and the baker of the Subura; and the two things the
 * jobs use: the heap of amphorae on the quay and the Subura popina's counter, where the first
 * basket of the bread round is left before the popina opens.
 *
 * The jobs themselves are quests (src/quests/content/job-*.ts); their posts are in
 * src/life/jobs/posts.ts. The practice bout is offered by Asiaticus in his own conversation and the
 * patron's letter by the doorkeeper at the Velia (the SERVICES crew's keeper).
 */
import { jobStep, ST_HORREUM, ST_TABULARIUS } from '../../jobs/posts';
import { defineLife } from '../../types';

const PORTER = 'job-portus-saccarius';
const BREAD = 'job-subura-pistor';

/** What shouldering each load feels like (the porter's steps take1…take3). */
const SHOULDER: Record<string, string> = {
  take1: 'You get a jar of oil up on your shoulder. It’s heavy, and it moves.',
  take2: 'You pick up the second jar. It’s heavier than the first. They’re all the same size.',
  take3: 'You pick up the last jar. Thallus writes it down, looks at it, and writes it down again.',
};

export default defineLife({
  keepers: [
    {
      id: 'keeper-portus-tabularius',
      district: 'dist-velabrum-boarium',
      station: ST_TABULARIUS,
      member: 0,
      name: 'Thallus',
      title: 'Tally clerk of the river port',
      barks: ['Thirty-nine. Forty. Forty-one. No.', 'Who moved that? Did somebody move that?', 'Shoulders! Not elbows! Shoulders!'],
      talk: {
        greet: 'Forty-one. It was forty-two on the barge. I counted it off the barge, and I’ve counted it on the quay, and don’t talk to me until I get to the end.',
        again: ['Thirty-nine, forty… don’t speak. Forty-one. No!', 'You’re not standing in front of one, are you? Turn round. …No.'],
        topics: [
          { ask: 'Daphnus has one he can’t account for.', say: 'He’s got it? He’s had it since this morning, and he’s sat there and watched me count? Four times! I got down and looked in the river!', once: true, if: (c) => !!c.flag('jar-lost'), effects: (c) => c.setFlag('jar-told', true) },
          { ask: 'What comes up the river?', say: 'Oil, from Spain. Wine. Marble, if somebody’s building. It’s three days from Ostia, with the oxen pulling on the bank. It’s been five when they’ve met another lot of oxen.', once: true },
          { ask: 'Who does the carrying?', say: 'Porters. They’ve got a guild, and they’ve got a feast day, and it’s always tomorrow. That’s why I’ll take anybody with two shoulders. I’ve taken a flute-player.', once: true },
        ],
        news: 'Any news?',
      },
      jobs: [PORTER],
      period: 'Porters (saccarii) carrying cargo from river boats: the Isis Giminiana fresco from Ostia [A]; Baetican oil in Dressel 20 amphorae (Monte Testaccio) [A]; the clerk is invented [G]',
    },
    {
      id: 'keeper-portus-horrearius',
      district: 'dist-velabrum-boarium',
      station: ST_HORREUM,
      member: 0,
      name: 'Daphnus',
      title: 'Storekeeper of the horrea',
      barks: ['Back wall! Necks up!', 'What jar? There’s no jar.', 'Is he coming over here?'],
      talk: {
        greet: 'Back wall, necks up. And if Thallus asks you, you’ve not seen me with a jar. I’ve got one here that’s nobody’s.',
        again: ['Is he still counting? Is he on his knees? Oh dear.', 'Back wall. Not that one. That’s the one we don’t mention.'],
        topics: [
          { ask: 'Whose is it?', say: 'I don’t know! It was here when I sat down this morning. It’s not on my list. So either it’s come in without me, or I’ve been asleep, and I’m not telling him I’ve been asleep.', once: true, effects: (c) => c.setFlag('jar-lost', true) },
          { ask: 'Thallus knows about the jar.', say: 'Is that what the shouting was? I thought somebody had gone in the river. Well, he can have it. I’ve been sitting with a cloak over it since daybreak, and I’m cold.', once: true, if: (c) => !!c.flag('jar-told') },
          { ask: 'What’s kept in here?', say: 'Oil, wine, roof-tiles. They rent it by the cell, by the month. There’s a cell at the end that’s been paid up for nine years, and he’s never come. It hums, a bit. In summer.', once: true },
        ],
        news: 'Any news?',
      },
      period: 'Horrea with rented cells and a keeper (horrearius) [A]; the cells of the river port follow the builder [G]',
    },
    {
      id: 'keeper-subura-furnarius',
      district: 'dist-subura',
      station: 'st-subura-pistrinum',
      member: 0,
      name: 'Aulus Cossutius Fortunatus',
      title: 'Baker of the Vicus Patricius',
      barks: ['Spes! Up! Good girl! Up!', 'Who’s got a carrot?', 'Shut that door, she’ll feel the draught!'],
      talk: {
        greet: 'You haven’t got a carrot? She’s lain down. Spes, the donkey. There’s half a batch still to grind, and she’s lain down in the middle of the mill and shut her eyes.',
        again: ['Still down. I’ve tried singing. She opened one eye.', 'She’s up! …No. She was only getting comfortable.'],
        topics: [
          { ask: 'Is she ill?', say: 'She’s not ill, she’s stopped. She’s been nine years going round with a cloth on her eyes. I think she thinks she was going somewhere. I think she thinks she’s got there.', once: true },
          { ask: 'What will you do?', say: 'There’s a boy pushing. He’s done eleven times round, and he’s asked me if he can lie down with her.', once: true },
          { ask: 'What do you bake?', say: 'Round loaves, eight cuts, an as. And the inns have theirs by the basket. They’re waiting for it now, the inns. They’ll all be stood at their doors, looking up the road.', once: true },
        ],
        news: 'Any news?',
      },
      jobs: [BREAD],
      period: 'Bakeries with mills and ovens: Pompeii [A]; bakers working through the night (Martial 12.57) [A]; the delivery round is invented [G]',
    },
  ],

  activities: [
    {
      // The heap by the tally clerk: the porter shoulders one amphora at a time from here.
      id: 'act.portus.amphorae',
      name: 'Amphorae off the barge',
      verb: 'Shoulder an amphora',
      at: { station: ST_TABULARIUS.id, dressing: 0 },
      reach: 2.8,
      gate: { questRunning: PORTER, if: (g) => (jobStep(g, PORTER) ?? '').startsWith('take') },
      options: [
        {
          id: 'shoulder',
          text: 'Shoulder an amphora',
          effects: [],
          // Said before the job moves on, so the step is still the load being taken.
          result: (g) => SHOULDER[jobStep(g, PORTER) ?? ''] ?? SHOULDER.take1,
        },
      ],
      period: 'Saccarii carrying amphorae from boat to storeroom: the Isis Giminiana fresco from Ostia [A]',
    },
    {
      // The bread round's first basket: the popina opens at the third hour, so it waits on the counter.
      id: 'act.subura.popina-panis',
      name: 'The popina’s counter',
      verb: 'Leave the bread',
      at: { station: 'st-subura-thermopolium', dressing: 0 },
      reach: 2.8,
      gate: { questRunning: BREAD, if: (g) => jobStep(g, BREAD) === 'popina' },
      options: [
        {
          id: 'leave',
          text: 'Leave a basket of bread on the counter',
          effects: [{ kind: 'take', item: 'quest-corbis-panis' }],
          result: 'You leave a basket of bread on the counter, against the shutters. The popina opens at the third hour.',
        },
      ],
      period: 'Popinae served bread bought from bakers [P]; the delivery is invented [G]',
    },
  ],
});
