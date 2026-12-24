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
  if (notStarted(c, 'misc-lemuria-fabae') && lemuriaWindow(c)) out.push('Florus the cooper, in the Velabrum, throws his beans for the dead every Lemuria, and by cockcrow they’re gone. He thinks it’s the dead. He’s started worrying that they’re hungry.');
  if (notStarted(c, 'misc-insula-nutans')) out.push('You know the house by the Vicus Tuscus, where the widow Prima lives? There’s a crack in it from the cellar to the roof. The landlord’s man put a beam against it. He’s been back twice to look at the beam.');
  if (notStarted(c, 'misc-venus-cloacina')) out.push('Ianuarius, who sees to the drains, says somebody’s been lifting the grate at the little shrine of Venus Cloacina, in the Forum. He’s told everybody. He told my wife, and she was only buying string.');
  if (notStarted(c, 'misc-meta-sudans-rixa') && completed(c, 'lud-01-sacramentum')) out.push('Bassulus the butcher and Anicetus the tanner are at it again by the Meta Sudans, over whether you want a big shield or a small one. They’ve each brought one now.');
  if (stage(c, 'mq-02-tabella') === 'start' || completed(c, 'mq-01-madida-capena')) out.push('There was a courier killed at the Capena Gate, before it was light. A soldier’s courier. The man next door went to look, and he says he wishes he hadn’t.');
  if (completed(c, 'lud-01-sacramentum')) out.push('They had a guest at the school who put Nereus on his knees. It was only the wooden swords. But Nereus! They say he was very nice about it.');
  // Phase 2's rumour pool (src/life): one of today's talk rumours for the district you stand in.
  const life = c.game.life;
  const pooled = life?.rumours({ district: life.districtHere() ?? undefined, kind: 'talk' }, 1)[0];
  if (pooled) out.push(pooled.text);
  out.push(
    columnEve(c)
      ? 'Tomorrow the emperor dedicates his Column. They’re shutting the Forum to carts from the fourth hour, so if you’ve anything to move, move it tonight.'
      : 'Have you been to see the Column? My wife wanted to find her brother on it. He was only ever with the baggage, but she’s found somebody with a mule.',
    'The doors of Janus are open, so it’s Parthia. There was a mule in the market at a hundred and thirty denarii. The man went off to ask his wife, and when he came back it was two hundred.',
    'Hadrian’s still in Athens, with his beard. My barber’s very worried about it. He’s had three ask him how long one takes.',
    'Tacitus is on his way back from Asia, and he’s writing another history. You should see them in the Basilica, holding the door for each other.',
    'Nobody’s heard from Pliny since the winter. The gentleman on our first floor used to get a letter a month, and he said they were too long. Now he goes down to the door himself.',
    'Lusius Quietus has got his Moors camped on the Campus. They ride without a bridle, you know. My boy went and tried it. He’s in bed.',
    'There’ll be games for the Column. Eighteen days, I heard. The man at the bread stall says eight. I’ve already told my foreman eighteen.',
    'The emperor came through the Forum yesterday on his own feet, and my cousin touched his cloak. She won’t wash the hand. She guts fish.',
    'He’s nearly sixty, and there’s no son. They were taking bets on it in the wine shop, till a man came in and sat at the back and didn’t order anything.',
    'They’ve still got the boards up round the Pantheon, from when the lightning had it. Three years. There’s a family moved in behind. They’ve got washing out.',
  );
  return out;
}

export function rumor(c: DialogueContext): string {
  return rotate(c, '_rumor', rumors(c));
}
