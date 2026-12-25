/**
 * Helpers for dialogue content: quest-state queries in one call, the physician's treatment, the
 * player's sex for framing (§3.7), and the rumor mill that popina keepers, barbers and passers-by
 * draw on. Rumors point at the content that is open: a quest not yet started, a place not yet
 * visited, tomorrow's Column, the war — and one of the day's picks from phase 2's rumour pool
 * (src/life, game.life.rumours) for the district you stand in, which the citizens' news hears too.
 */
import type { DialogueContext } from '../dialogue/types';
import { isDusk, templesShut } from './director';

export function stage(c: DialogueContext, questId: string): string | undefined {
  const s = c.quest(questId);
  return s?.running ? s.stage : undefined;
}

export function running(c: DialogueContext, questId: string): boolean {
  return !!c.quest(questId)?.running;
}

export function completed(c: DialogueContext, questId: string): boolean {
  return !!c.quest(questId)?.completed;
}

export function notStarted(c: DialogueContext, questId: string): boolean {
  const s = c.quest(questId);
  return !s || (!s.running && !s.done);
}

/** The quest's final stage once it is finished (its outcome), else undefined. */
export function outcome(c: DialogueContext, questId: string): string | undefined {
  const s = c.quest(questId);
  return s?.done ? s.stage : undefined;
}

export function objectiveDone(c: DialogueContext, questId: string, objectiveId: string): boolean {
  return !!c.game.quests?.isObjectiveDone(questId, objectiveId);
}

export function questVar(c: DialogueContext, questId: string, name: string): number | string | boolean | undefined {
  return c.game.quests?.state(questId)?.vars[name];
}

export function female(c: DialogueContext): boolean {
  return c.game.standing?.sex === 'female';
}

export const dusk = (c: DialogueContext) => isDusk(c.game);
export const shut = (c: DialogueContext) => templesShut(c.game);

/** On a Lemuria night or its eve (9–13 May). Without a calendar: true (v0.1 holds 11 May). */
export function lemuriaWindow(c: DialogueContext): boolean {
  const d = c.game.time?.date?.();
  if (!d) return true;
  return d.month === 4 && d.day >= 8 && d.day <= 13;
}

/** The eve of the Column's dedication (11 May; the calendar holds it until mq-04). Without a calendar: true. */
export function columnEve(c: DialogueContext): boolean {
  const d = c.game.time?.date?.();
  return !d || (d.month === 4 && d.day <= 11);
}

/** A physician's treatment: health back to full and the arena injury healed. */
export function treatWounds(game: DialogueContext['game']) {
  const sheet = game.player?.sheet;
  if (!sheet) return;
  sheet.cure('injury');
  sheet.vitals.restore('health', sheet.vitals.get('health').max);
}

export function treat(c: DialogueContext) {
  treatWounds(c.game);
}

/** Cycle through lines on each visit (per NPC memory). */
export function rotate(c: DialogueContext, key: string, lines: readonly string[]): string {
  if (!lines.length) return '';
  const n = typeof c.memory[key] === 'number' ? (c.memory[key] as number) : 0;
  c.memory[key] = n + 1;
  return lines[n % lines.length];
}

/** The player's origin id (civis-suburanus, hispanus, veteranus, dacus…), or '' without a character. */
export function origin(c: DialogueContext): string {
  return c.game.standing?.origin ?? '';
}

/** The hour of day (0..24). */
export function hourNow(c: DialogueContext): number {
  return c.game.time?.hour ?? 12;
}

/**
 * Rumors that fit the moment (docs/CONTENT.md §8.1, "Rumours"): hooks for content still open come
 * first, then the city's talk and the news of the day. Deterministic per NPC (rotates through the
 * list on each ask).
 */
export function rumors(c: DialogueContext): string[] {
  const out: string[] = [];
  if (notStarted(c, 'misc-lemuria-fabae') && lemuriaWindow(c)) out.push('You know Florus, the cooper, in the Velabrum? He throws his beans for the dead every Lemuria, like anybody, only in the morning his are gone. Every bean. He’s quite frightened about it.');
  if (notStarted(c, 'misc-insula-nutans')) out.push('You know the house by the Vicus Tuscus, where the widow Prima lives? There’s a crack in it from the cellar to the roof. The landlord’s man has put a beam against it and told them all it’s safe.');
  if (notStarted(c, 'misc-venus-cloacina')) out.push('Ianuarius, who sees to the drains, says somebody’s been lifting the grate at the little shrine of Venus Cloacina, in the Forum. He’s told everybody. He told my wife, and she was only buying string.');
  if (notStarted(c, 'misc-meta-sudans-rixa') && completed(c, 'lud-01-sacramentum')) out.push('Bassulus the butcher and Anicetus the tanner are at it again by the Meta Sudans, over whether you want a big shield or a small one. They’ve each brought one now.');
  if (stage(c, 'mq-02-tabella') === 'start' || completed(c, 'mq-01-madida-capena')) out.push('There was a courier killed at the Capena Gate, before it was light. A soldier’s courier. People went down to look. They all came back very quiet.');
  if (completed(c, 'lud-01-sacramentum')) out.push('They had a guest at the school who put Nereus on his knees! With the wooden swords, but still, Nereus! He’s asked who taught them that.');
  // Phase 2's rumour pool (src/life): one of today's talk rumours for the district you stand in.
  const life = c.game.life;
  const pooled = life?.rumours({ district: life.districtHere() ?? undefined, kind: 'talk' }, 1)[0];
  if (pooled) out.push(pooled.text);
  out.push(
    columnEve(c)
      ? 'Tomorrow the emperor dedicates his Column. They’re shutting the Forum to carts from the fourth hour, so if you’ve anything to move, move it tonight.'
      : 'Have you been to see the Column? People go round it looking for themselves. There’s a man there every day, and he’s sure that he’s the one holding the horse, and he brings friends.',
    'The doors of Janus are open, so it’s Parthia. There was a mule in the market at a hundred and thirty denarii. The man went off to ask his wife, and when he came back it was two hundred.',
    'Hadrian’s still in Athens, and he’s kept the beard. My barber’s worried sick, he’s had three of them ask him this month how long it takes to grow one.',
    'Tacitus is on his way home from Asia, they say, and he’s writing another history.',
    'Nobody’s heard from Pliny since the winter. The gentleman on our first floor used to get a letter from him every month, and he used to complain how long they were. He goes down to the door himself now, to ask.',
    'Lusius Quietus has got his Moors camped out on the Campus, and they ride without a bridle, just with a stick. My boy went home and tried it on the baker’s mule. He’s in bed.',
    'There’ll be games for the Column. Eighteen days, I heard, but the man at the bread stall says eight.',
    'The emperor came through the Forum yesterday on his own feet, and one of the fish-women touched his cloak! She did! She won’t wash the hand, and she’s got fish to gut!',
    'He’s nearly sixty, and there’s no son. They were taking bets on it in the wine shop, till a man came in and sat at the back and didn’t order anything.',
    'They’ve still got the boards up round the Pantheon, from when the lightning had it. That’s three years. There’s a family living in behind.',
  );
  return out;
}

export function rumor(c: DialogueContext): string {
  return rotate(c, '_rumor', rumors(c));
}
