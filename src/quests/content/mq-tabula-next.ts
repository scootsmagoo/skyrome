/**
 * Between two chapters of Act II: Pudens has the board, and he is asked for the next group. Without this the tracker,
 * the compass and the journal's Active page were empty from the end of The Board until he was spoken to, for somebody
 * who had missed the banner or came back to a save. It runs from the end of a chapter (or the load of a save made
 * there) until the next one starts, from whoever starts it, and says nothing of itself (`quiet`).
 */
import { defineQuest, type QuestContext } from '../types';

export const QUEST_ID = 'mq-tabula-next';
const BOARD = 'mq-05-tabula';
/** The chapters that begin at the board, as far as they are built. */
const GROUPS = ['mq-06-sacculus', 'mq-07-aurum'];

const over = (q: QuestContext, id: string) => q.quest(id)?.done === true;
const begun = (q: QuestContext, id: string) => over(q, id) || q.quest(id)?.running === true;

/** Pudens is the next step: the board is up, nobody on it is being followed, and there is a group left to ask for. */
function point(q: QuestContext) {
  if (!over(q, BOARD) || GROUPS.some((id) => q.quest(id)?.running) || GROUPS.every((id) => over(q, id))) return;
  q.start(GROUPS.some((id) => over(q, id)) ? 'next' : 'start');
}

const pudens = { kind: 'npc', id: 'npc-pudens' } as const;

export default defineQuest({
  id: QUEST_ID,
  title: 'The Board',
  category: 'main',
  giver: 'npc-pudens',
  summary: 'Four lots of three people, and somebody has to go round them.',
  quiet: true,
  repeatable: true,
  stages: {
    start: {
      journal: 'There are four lots of them on that table and I’ve not been told which is mine. Pudens will know. He’ll have a list. He’ll have a list of the lists.',
      objectives: [{ id: 'ask', text: 'Ask Pudens where to begin (at the camp on the Caelian)', target: pudens }],
    },
    next: {
      journal: 'Pudens will be wanting to know what I’m doing next, and so will I.',
      objectives: [{ id: 'ask-next', text: 'Ask Pudens for the next lot (at the camp on the Caelian)', target: pudens }],
    },
  },
  triggers: {
    'quest:completed': point,
    'save:loaded': point,
  },
  on: {
    'quest:started': (q) => {
      if (GROUPS.some((id) => begun(q, id) && !over(q, id))) q.complete();
    },
  },
});
