/**
 * A small kit for the many people who need a real conversation but not a quest: a greeting, a few
 * things to ask about, the news of the street, an optional trade (barter, healing, training) and
 * an optional Rhetoric check. `person()` builds an ordinary DialogueDef from such a spec, so every
 * named Roman on the golden path can be talked to and each one has something of their own to say.
 *
 * Quest graphs (Festus, Glaucus, Mus…) are written out by hand in src/dialogue/content/*.ts.
 */
import type { DialogueChoice, DialogueContext, DialogueDef, DialogueNode, SkillCheck, Text } from '../dialogue/types';
import { rotate, rumor } from './talk';

export interface Topic {
  /** The player's line. */
  ask: Text;
  /** The NPC's answer. */
  say: Text;
  /** Visible only when true. */
  if?: (c: DialogueContext) => boolean;
  /** Offered once per conversation partner (saved in the NPC's memory). */
  once?: boolean;
  effects?: (c: DialogueContext) => void;
}

export interface Trade {
  /** The player's line ("Show me your wares."). */
  ask: Text;
  service: 'barter' | 'heal' | 'train' | 'repair' | 'rent';
  if?: (c: DialogueContext) => boolean;
  /** Offer the daily haggle (GDD §7.4, a Rhetoric check against the vendor's grade); default: for barter. */
  haggle?: boolean;
}

export interface Persuasion {
  ask: Text;
  /** Rhetoric tier (10 · 25 · 40 · 55 · 70 · 85) and the approach. */
  dc: 10 | 25 | 40 | 55 | 70 | 85;
  kind?: SkillCheck['kind'];
  pass: Text;
  fail: Text;
  /** Runs when the check passes. */
  reward?: (c: DialogueContext) => void;
  once?: boolean;
  if?: (c: DialogueContext) => boolean;
}

export interface PersonSpec {
  /** Dialogue id (by convention the NPC id, as in NpcDef.dialogue). */
  id: string;
  /** NPC ids it applies to (default: [id]). */
  npcs?: string[];
  priority?: number;
  /**
   * Answers keep the questions on the table: every answer carries the hub's choices itself, instead
   * of going back through a greeting after each one, and the shop comes first. Nodes of the spec
   * that say no more (no choices, no end, `next` absent or 'hub') do the same.
   */
  flow?: boolean;
  /** First greeting; later visits rotate through `again` (default "Back again?"-style lines). */
  greet: Text;
  again?: readonly string[] | ((c: DialogueContext) => string);
  topics?: Topic[];
  /** Label of the "what's the news?" choice: the rumor mill of src/content/talk.ts answers. */
  news?: string;
  /** What this person says for news, instead of the rumor mill. */
  newsSay?: Text;
  trade?: Trade;
  /** This vendor's own words for a haggle won, lost, and already had today. */
  haggleSay?: { pass: Text; fail: Text; done: Text };
  persuade?: Persuasion;
  /** Choices that answer what the greeting asks (flow mode): they stand at the top. */
  answers?: DialogueChoice[];
  /** Extra hub choices (before the farewell) and the nodes they lead to. */
  choices?: DialogueChoice[];
  nodes?: Record<string, DialogueNode>;
  /** The player's farewell line (default "Vale."). */
  bye?: string;
}

/** A node the player sees happen: no name over it, in italics. */
export const sees = (text: Text, next?: string): DialogueNode => ({ speaker: 'narrator', text, next });

const AGAIN = ['Yes? I have a moment.', 'Back again? Ask, then.', 'Quid vis?', 'Well?'];

/** Build a DialogueDef from a PersonSpec. */
export function person(spec: PersonSpec): DialogueDef {
  const topics = spec.topics ?? [];
  const again = spec.again ?? AGAIN;
  const say = (t: Text, c: DialogueContext) => (typeof t === 'function' ? t(c) : t);
  const nodes: Record<string, DialogueNode> = {};
  const hubChoices = () => {
    // In flow mode the same choice stands on many nodes, so `once` is kept in the NPC's memory by
    // name (the engine's own mark belongs to one node).
    const place = (key: string, ch: DialogueChoice): DialogueChoice => {
      if (!spec.flow || !ch.once) return ch;
      const { once: _once, if: shown, effects, ...rest } = ch;
      return {
        ...rest,
        if: (c) => !c.memory[`_once:${key}`] && (shown ? shown(c) : true),
        effects: (c) => {
          c.memory[`_once:${key}`] = true;
          effects?.(c);
        },
      };
    };
    const asked = topics.map((t, i) => place(`t${i}`, { text: t.ask, if: t.if, once: t.once, goto: `t${i}` }));
    const news: DialogueChoice[] = spec.news ? [{ text: spec.news, goto: 'news' }] : [];
    const trade: DialogueChoice[] = [];
    const haggle: DialogueChoice[] = [];
    if (spec.trade) trade.push({ text: spec.trade.ask, if: spec.trade.if, end: true, effects: (c) => c.openService(spec.trade!.service) });
    if (spec.trade && spec.trade.service === 'barter' && spec.trade.haggle !== false) {
      haggle.push({
        text: 'Let’s talk about the price. (Haggle)',
        if: spec.trade.if,
        goto: 'haggle',
        effects: (c) => {
          const r = c.game.barter?.haggle(c.npcId);
          c.memory._haggle = !r?.ok ? 'done' : r.pass ? 'pass' : 'fail';
        },
      });
    }
    const persuade: DialogueChoice[] = [];
    if (spec.persuade) {
      const p = spec.persuade;
      persuade.push(place('persuade', { text: p.ask, if: p.if, once: p.once, check: { skill: 'rhetoric', difficulty: p.dc, kind: p.kind, pass: 'persuadePass', fail: 'persuadeFail' } }));
    }
    const extra = (spec.choices ?? []).map((ch, i) => place(`c${i}`, ch));
    const answers = (spec.answers ?? []).map((ch, i) => place(`a${i}`, ch));
    const bye: DialogueChoice = { text: spec.bye ?? 'Vale.', end: true };
    return spec.flow ? [...answers, ...trade, ...asked, ...extra, ...news, ...haggle, ...persuade, bye] : [...asked, ...news, ...trade, ...haggle, ...persuade, ...extra, bye];
  };
  const hub = hubChoices();
  // One node serves the greeting and every return to the hub: the effect runs before the text is
  // rendered, so it can tell the first visit from the later ones.
  nodes.hub = {
    text: (c) => (c.memory._hello ? say(spec.greet, c) : typeof again === 'function' ? again(c) : rotate(c, '_again', again)),
    effects: (c) => {
      c.memory._hello = !c.memory.met;
      c.memory.met = true;
    },
    choices: hub,
  };
  topics.forEach((t, i) => {
    nodes[`t${i}`] = { text: t.say, effects: t.effects, next: 'hub' };
  });
  Object.assign(nodes, spec.nodes);
  if (spec.news) nodes.news = { text: spec.newsSay ?? ((c) => rumor(c)), next: 'hub' };
  if (spec.trade && spec.trade.service === 'barter' && spec.trade.haggle !== false) {
    nodes.haggle = {
      text: (c) =>
        spec.haggleSay
          ? say(spec.haggleSay[c.memory._haggle === 'pass' ? 'pass' : c.memory._haggle === 'fail' ? 'fail' : 'done'], c)
          : c.memory._haggle === 'pass'
          ? 'Ha! You drive a hard bargain. All right: a friend’s price, today only. Don’t tell the others.'
          : c.memory._haggle === 'fail'
            ? 'Haggle? In my shop? The price is the price, and today it is a little more, for the insult.'
            : 'We have haggled once today, and my wife says that is plenty. Tomorrow.',
      next: 'hub',
    };
  }
  if (spec.persuade) {
    nodes.persuadePass = { text: spec.persuade.pass, effects: spec.persuade.reward, next: 'hub' };
    nodes.persuadeFail = { text: spec.persuade.fail, next: 'hub' };
  }
  if (spec.flow) {
    for (const [id, n] of Object.entries(nodes)) {
      if (id !== 'hub' && !n.choices && !n.end && (!n.next || n.next === 'hub')) nodes[id] = { ...n, next: undefined, choices: hub };
    }
  }
  return { id: spec.id, npcs: spec.npcs ?? [spec.id], priority: spec.priority, start: () => 'hub', nodes };
}
