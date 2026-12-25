/**
 * Generic dialogue: the night watch and the urban cohorts, and the '*' dialogue for every unnamed
 * person in the crowd. Each of those is somebody (content/folk/persona.ts): a slave, a fuller, a
 * senator, a beggar by the bridge, a Greek doctor, a countrywoman with her basket. They greet you
 * in their own way, tell you who they are and what they do, and talk about their own life and the
 * city (content/folk/topics.ts), besides rumors, directions in the Roman manner and a Rhetoric
 * check. Greetings follow the hour and the festival: on the Lemuria people are jumpy after dark.
 * They are plain people having an ordinary day: most of what they say is not funny and isn't meant to
 * be. Crescens (nights), Valens (the gate, by day) and Severus (new, lost) have names and their own
 * trouble: whose watch the dead man at the gate belongs to.
 * Sources for the lines: docs/CONTENT.md §8.1 (barks and rumours), Juvenal 3.
 */
import { todaysFestivals } from '../../content/director';
import { askText, groupOf, topicsFor, TOPICS, voiceOf, type Group, type TopicContext, type Voice } from '../../content/folk/topics';
import { makePersona, vary, type Persona } from '../../content/folk/persona';
import { columnEve, completed, hourNow, rotate, rumors } from '../../content/talk';
import { defineDialogue, type DialogueContext } from '../types';

const night = (c: DialogueContext) => {
  const h = hourNow(c);
  return h >= 20 || h < 5;
};

const vigiles = defineDialogue({
  id: 'npc-vigiles',
  npcs: ['npc-crescens'],
  start: (c) => (night(c) ? 'halt' : 'asleep'),
  nodes: {
    asleep: { speaker: 'narrator', text: 'He is asleep on the bench with a bucket in his lap. One eye opens, looks for smoke, and shuts.', end: true },
    halt: {
      text: (c) => rotate(c, '_halt', ['Who’s that? Come where I can see you. …Oh, you’re all right. Where do you live? Which floor? And you’ve come out and left a lamp lit up there, have you?', 'Oh, it’s you again. Is it out? The lamp? Go back and look. People always think they’ve put it out.', 'Don’t do that! I’ve got a full bucket here, you nearly had it. What are you creeping about for?']),
      choices: [
        { text: 'I’m on my way home.', goto: 'pass' },
        { text: 'Any trouble tonight?', goto: 'trouble' },
        { text: 'A man was killed at your gate.', if: (c) => !!c.flag('festus-dead') && !c.memory.gate, goto: 'gate' },
        { text: 'Where do the knife-men sleep, round the Vicus Tuscus?', goto: 'knifemen', once: true },
        { text: 'Goodnight.', end: true },
      ],
    },
    pass: { text: 'Straight home, then, and keep a bucket by the bed. With water in. You’d be surprised what people keep in the bucket.', end: true },
    trouble: {
      text: (c) => rotate(c, 'trouble', [
        'Somebody left a brazier on the stairs, by the Circus. Five floors and only the one stair! I’ve carried it down, and now I’m going back up to knock on every door till I find out whose it is.',
        'A kitchen on the Vicus Iugarius, but it’s out, they’d put the soup on it. I had to go in and turn everything over, and she stood there the whole time saying it was lentil.',
        'No, quiet. I don’t like it quiet. You start smelling smoke, and you go up, and it’s somebody’s feet by the fire, and they’re not pleased.',
      ]),
      next: 'halt',
    },
    gate: { text: 'That was before the gate opened, so that’s Valens’s watch. He says it was after the last bell, so that’s mine. We’ve both had to write to the tribune, and I can’t write, so I had to pay a man.', effects: (c) => { c.memory.gate = true; }, next: 'halt' },
    knifemen: {
      text: 'The burned shop, off the Vicus Tuscus, up from the Velabrum. I was there the night it went. There’s nothing left in it to burn, so I’ve no reason to go in, and I’ve told them so, through the door.',
      effects: (c) => c.setFlag('hideout-known', true),
      next: 'halt',
    },
  },
});

const isValens = (c: DialogueContext) => c.npcId === 'npc-miles-valens';

const urbaniciani = defineDialogue({
  id: 'npc-urbaniciani',
  npcs: ['npc-miles-valens', 'npc-miles-severus'],
  start: () => 'greet',
  nodes: {
    greet: {
      text: (c) =>
        isValens(c)
          ? rotate(c, '_greet', ['Wait. “Item. One mule, brown.” Right. Name? And how are you spelling that?', 'You’re down already, look, there. “On foot, no goods.” Have you got goods now? Because I’d have to cross that out.', 'In, or out? You’re standing in the middle. I’ve got a list for in, and I’ve got a list for out.'])
          : rotate(c, '_greet', ['Move along there, please! …Sorry. You don’t happen to know where this one comes out?', 'Excuse me, were you here before? When I came past that fountain? It’s only that I think it may be a different fountain.', 'Move along, please. Which way are you going? Would you mind if I moved along with you, as far as the corner?']),
      choices: [
        { text: 'I want to report a murder. A courier, at the Capena Gate.', if: (c) => completed(c, 'mq-01-madida-capena') && !c.flag('mq01-reported'), goto: 'report' },
        { text: 'What do you do with all the names?', if: (c) => isValens(c) && !c.memory.names, goto: 'names' },
        { text: 'Are you lost?', if: (c) => !isValens(c) && !c.memory.lost, goto: 'lost' },
        { text: 'What happens tomorrow?', if: columnEve, goto: 'tomorrow', once: true },
        { text: 'Goodbye.', end: true },
      ],
    },
    names: { text: 'They go in the box, and when the box is full it goes up to the camp, and somebody up there reads it. …Somebody must. They send back the box.', effects: (c) => { c.memory.names = true; }, next: 'greet' },
    lost: { text: 'No! …I’m from Ariminum, you see, and it’s got the two streets, and they cross. And they said, “Go up and down by the Circus,” and nobody’s come to say stop. That was yesterday.', effects: (c) => { c.memory.lost = true; }, next: 'greet' },
    report: {
      text: (c) =>
        isValens(c)
          ? '“Courier, tall.” That’s as far as I got. His own officers had him away before the second hour, and they had the page off me too. If you know anything about it, don’t tell me. I’ve got two days’ leave coming.'
          : 'A courier? Oh, no. I’m so sorry. Nobody’s told me anything about that. I could ask, only the last time I asked the centurion something he asked me why I wanted to know. I’d leave it, if I were you.',
      effects: (c) => c.setFlag('mq01-reported', true),
      end: true,
    },
    tomorrow: { text: (c) => (isValens(c) ? 'The Column. All of us on, from dawn, and every pickpocket in Italy has come up for it. I’ve got a good many of them down here, under “visitors”.' : 'It’s the Column! I’m to stand at the north-east corner of the new Forum. I’ve written to my mother. I’ve been to look for it twice, and I’ve found the other three corners.'), end: true },
  },
});

const PLACES: { id: string; label: string; how: string }[] = [
  { id: 'forum', label: 'The Forum?', how: 'Up the Vicus Tuscus, all the way. You come out between the temple of Castor and the Basilica Julia, and that’s it, you’re in it.' },
  { id: 'ludus', label: 'The gladiators’ school?', how: 'Through the Forum and up past the Colossus. Go round the amphitheatre, and it’s the long building on the other side. You’ll hear the wood.' },
  { id: 'castor', label: 'The temple of Castor?', how: 'In the Forum, on the south side. It’s the high one, with eight columns along the front and a lot of steps.' },
  { id: 'popina', label: 'Somewhere to eat?', how: 'The Silver Pig, on the Vicus Tuscus. The chickpeas are good. Pay first, she likes that.' },
  { id: 'capena', label: 'The Capena Gate?', how: 'Along the valley, with the Circus on your side, till you come to the old gate with the water on top. It drips.' },
  { id: 'meta', label: 'The Meta Sudans?', how: 'It’s the fountain between the Colossus and the amphitheatre. It looks like a big wet cone.' },
];

// ------------------------------------------------------------------ the crowd: everyone else

/** Each person in the crowd is somebody (content/folk): their persona, kept for as long as they live. */
const personas = new WeakMap<object, Persona>();
const byId = new Map<string, Persona>();

interface CrowdNpc {
  role?: { id: string };
  name: string;
  barkTable?: string;
  humanoid?: { appearance?: { sex?: string; age?: string } };
}

function personaOf(c: DialogueContext): Persona {
  const npc = (c.game as unknown as { population?: { get?(id: string): CrowdNpc | undefined } }).population?.get?.(c.npcId);
  const hit = npc ? personas.get(npc) : byId.get(c.npcId);
  if (hit) return hit;
  const app = npc?.humanoid?.appearance;
  const p = makePersona({
    id: c.npcId,
    role: npc?.role?.id ?? 'citizen',
    female: app?.sex === 'female',
    age: app?.age as 'child' | 'young' | 'adult' | 'middle' | 'old' | undefined,
    label: npc?.name,
    barks: npc?.barkTable,
  });
  if (npc) personas.set(npc, p);
  else byId.set(c.npcId, p);
  return p;
}

const tctx = (c: DialogueContext): TopicContext => ({ hour: hourNow(c), lemuria: todaysFestivals(c.game).includes('fest-lemuria'), columnEve: columnEve(c) });
const offered = (c: DialogueContext, id: string) => topicsFor(personaOf(c), tctx(c)).some((t) => t.id === id);
const group = (c: DialogueContext) => groupOf(personaOf(c));

/** Met again, and "anything else?", for ordinary citizens: each in their own voice (topics.ts, VOICE). */
const AGAIN: Record<Voice, readonly string[]> = {
  curt: ['You again.', 'What now?', 'Yes?'],
  talker: ['There you are! You’ll never guess! No, you go first.', 'Oh, good, it’s you, I’ve been wanting to tell somebody!', 'Did you find it? Whatever it was? Did you?'],
  scared: ['Oh! It’s you. Were you behind me?', 'Did anybody see you come over?', 'What’s happened?'],
  boaster: ['Back for more advice? People generally are.', 'I was just telling them about you. …I told them I knew you.', 'You’ve caught me at a busy time. I’m always busy. What is it?'],
  bored: ['Oh. Hello.', 'Is it noon yet?', 'Still here. Yes.'],
  kind: ['Hello again.', 'Oh, it’s you. Did you find it?', 'You’re still about, then.'],
};
const MORE: Record<Voice, readonly string[]> = {
  curt: ['And?', 'Is that all?', 'What else?'],
  talker: ['What else? Go on, I’ve got all day! I haven’t, but go on!', 'And? What else?', 'Ask me another one!'],
  scared: ['Is that it? Can I go?', 'Why, what else have you heard?', 'What do you want to know that for?'],
  boaster: ['Ask me anything.', 'I know about most things.', 'What else can I help you with?'],
  bored: ['Mm?', 'Was there more?', 'Go on, then.'],
  kind: ['Was there anything else?', 'What else?', 'Go on.'],
};

/** The greeting: by who they are, their mood, and the hour. */
function greeting(c: DialogueContext): string {
  const p = personaOf(c);
  const g = groupOf(p);
  const h = hourNow(c);
  const dark = h >= 20 || h < 5;
  const lemures = dark && todaysFestivals(c.game).includes('fest-lemuria');
  const met = !!c.memory.met;
  c.memory.met = true;
  if (met) {
    if (g === 'plebs') return vary(p, `again:${rotate(c, '_again', ['a', 'b', 'c'])}`, AGAIN[voiceOf(p)]);
    return vary(p, `again:${rotate(c, '_again', ['a', 'b', 'c'])}`, ['Hello again.', 'Oh, it’s you. Did you find it?', 'Yes? I can’t stop long.', 'You’re still about, then.']);
  }
  if (lemures && g !== 'reveler' && g !== 'soldier') return vary(p, 'lemures', ['Oh! Don’t come up behind people. Not tonight.', 'Who’s there? …Say something, so I know. All right. What is it?', 'You made me drop my beans. What is it?']);
  if (dark && ['plebs', 'slave', 'foreign', 'rural', 'child'].includes(g)) {
    return vary(p, 'night', ['Who’s that? …What do you want? I’m nearly home.', 'Stay over there, please. I can hear you from there.', 'Keep your voice down. There’s people asleep.']);
  }
  const lines: Record<Group, Record<string, readonly string[]> & { all: readonly string[] }> = {
    elite: { all: ['Yes? I’m sorry, have we been introduced?', 'You’ll have to walk with me, I’m late.', 'Speak to my secretary, would you? He’s just… Where has he gone? He was carrying my other shoes. Well, what is it?'], gossip: ['Good day. You haven’t come from the Senate side, have you? What are they saying?'] },
    plebs: {
      all: ['Yes? What is it?', 'Good day. Are you looking for somebody?', 'I can’t stop long. I’ve got something on the fire.', 'Hello. Is it always this busy, or is there something on?'],
      cheerful: ['Good day! It’s warm, isn’t it?', 'Hello! No, you’re not in my way. What is it?'],
      grumpy: ['What?', 'If you’re selling, no.', 'You’re in my light.'],
      weary: ['Mm? …Sorry. What did you say?', 'Nothing’s happened. I’ve been here all day, and nothing’s happened.', 'Do you mind if I don’t get up?'],
      gossip: ['Did you see that, just now? No? Oh, you’ve missed it! She threw the whole pot!', 'Good day! Are you from this street? You’re not, are you? I know everybody! Whose are you?'],
      wary: ['Do I know you? …I’ve got nothing on me.', 'Yes? …I’m waiting for somebody. He’ll be here in a minute. He’s big.', 'Did somebody send you?'],
      pious: ['Good day. I was only going up to the shrine. What is it?'],
      proud: ['Good day. You’ll have been told to ask for me.', 'You’re looking at the shoes. Everybody does. They’re Spanish. …They’re like Spanish.'],
    },
    slave: {
      all: ['Yes? I’m on an errand.', 'Can it be quick? They know how long it takes.', 'Yes? I’ve got to have this back by noon.'],
      cheerful: ['Hello. I’ve got till noon, for once. What is it?'],
      wary: ['Is it me you want? …What have I done?', 'I’m not supposed to stop.'],
      weary: ['Yes? Let me just get this on the other shoulder.'],
    },
    poor: { all: ['Have you got anything? Bread would do.', 'Could you spare something? I’ve not eaten since yesterday.', 'Mind my blanket. …Have you got an as?'] },
    foreign: { all: ['Yes? You must say it slowly, please.', 'Good day. You are the first person who has stopped.', 'Good day. I am looking for the house of my cousin, he is a glass-blower. It is a big city.'] },
    rural: { all: ['Good day. Is it always as loud as this?', 'Mind the basket, it’s eggs. What is it?'] },
    soldier: { all: ['Yes? Be quick.', 'What is it? I’m on duty.', 'If it’s about a purse, you’ll have to go to the station. What is it?'] },
    religious: { all: ['Yes? You can talk, we haven’t started.', 'Good day. Are you here for the shrine?'] },
    child: { all: ['Are you a gladiator?', 'Have you got any nuts? We’ve lost ours.', 'I’m not allowed to talk to people. What do you want?'] },
    reveler: { all: ['I know you! …No. I don’t. Sit down anyway.', 'Is it morning? Don’t tell me.', 'Have you seen my brother? He was here. He was holding me up.'] },
    gladiator: { all: ['Yes? I’ve got to be back for the count.', 'What is it? I don’t sign anything.'] },
  };
  const L = lines[g];
  return vary(p, 'greet', L[p.mood] ?? L.all);
}

/** Once the Column is dedicated (mq-04 done): the omen of the hawk, as the city tells it. */
function omenRumors(c: DialogueContext): string[] {
  if (!completed(c, 'mq-04-columna')) return [];
  // It does whatever the player told Pudens it did (columna.ts, hawk-saw), and a bit more.
  const saw = c.flag('hawk-saw');
  const out = [
    saw === 'lamb'
      ? 'A hawk flew over the Column with a lamb in its feet. My neighbour got some of the wool.'
      : saw === 'east'
        ? 'A hawk flew over the Column and went off east, just as he was speaking. So that’s the war settled.'
        : 'A hawk flew over the Column, just as he was speaking. The priests say it’s good.',
  ];
  if (['slave', 'poor'].includes(group(c))) out.push('There was a hawk, yes. And there was a centurion on his back on the steps, and they had to carry him. Nobody mentions him.');
  return out;
}

/** Things people of each kind hear first (then the city's talk, talk.ts). */
function groupRumors(p: Persona): string[] {
  switch (groupOf(p)) {
    case 'slave':
      return ['The steward next door ran off last week. He’d been there nineteen years. They’ve had all of us in, one at a time, to ask what he said.', 'There’s a sale at the Saepta on the Nones. It’s mostly Dacians. I don’t go down that way when it’s on.'];
    case 'elite':
      return ['Caesar will go east in the autumn, and he’ll want young men with him. My sister has three sons, and she’s giving a great many dinners.', 'Pliny’s dead, out in Bithynia. So the letters say. I owe him a reply.'];
    case 'poor':
      return ['They’re giving out bread at the temple of Ceres, on the Aventine. You’ve got to be there before it’s light.', 'They want us out of the Forum before the Column. They came round last night with sticks. I’ve been here since the winter, I don’t know where they think we go.'];
    case 'foreign':
      return ['A ship came in at Puteoli, from Alexandria, with glass and paper. My cousin has gone down to meet it. He will be away four days.', 'The king of Parthia sent presents, and they say Caesar sent them back. In my town everybody has a brother on the other side of that river.'];
    case 'soldier':
      return ['Two of the Guard’s cohorts are down for Syria. There’s a lad off my corridor going. They’ve been told to buy hats.', 'Somebody’s paying the street gangs in silver, and it’s foreign. The tribune wants to know whose.'];
    case 'child':
      return ['There’s a dead dog by the big drain! Lucius touched it.', 'My brother saw a man get caught in a net at the games, and he couldn’t get out, and he was only little, my brother, so he had to go home.'];
    case 'rural':
      return ['The army’s buying mules, up at the Campus. They offered me ninety for this one. I need him, though, I’ve got to get home.'];
    case 'gladiator':
      return ['Nereus has thirty-one wins now. They say he’ll be given the wooden sword this year, and then he can go.'];
    default:
      return [];
  }
}

// A question asked is not offered again (kept in the NPC's memory: the same choice sits on two nodes).
const TOPIC_CHOICES = TOPICS.map((t) => ({
  text: (c: DialogueContext) => askText(t, personaOf(c)),
  if: (c: DialogueContext) => !c.memory[`asked:${t.id}`] && offered(c, t.id),
  effects: (c: DialogueContext) => {
    c.memory[`asked:${t.id}`] = true;
  },
  goto: `t-${t.id}`,
}));

const HUB_CHOICES = [
  ...TOPIC_CHOICES,
  { text: 'What’s the news?', if: (c: DialogueContext) => personaOf(c).status !== 'vestal', goto: 'news' },
  { text: 'Which way to…', if: (c: DialogueContext) => personaOf(c).status !== 'vestal', goto: 'directions' },
  {
    text: 'What are people saying about the man killed at the Capena Gate?',
    if: (c: DialogueContext) => !c.memory['asked:courier'] && (completed(c, 'mq-01-madida-capena') || !!c.flag('festus-dead')) && ['plebs', 'poor', 'reveler', 'slave'].includes(group(c)),
    check: { skill: 'rhetoric', difficulty: 25, pass: 'secret', fail: 'clam' },
    effects: (c: DialogueContext) => {
      c.memory['asked:courier'] = true;
    },
  },
  {
    text: (c: DialogueContext) => (personaOf(c).female ? '(Give her an as.)' : '(Give him an as.)'),
    if: (c: DialogueContext) => group(c) === 'poor' && !c.memory['asked:alms'],
    enabled: (c: DialogueContext) => c.denarii() >= 0.0625,
    effects: (c: DialogueContext) => {
      c.memory['asked:alms'] = true;
      if (c.pay(0.0625)) c.game.devotion?.gainPietas(1);
    },
    goto: 'alms',
  },
  { text: 'Goodbye.', end: true },
];

const citizen = defineDialogue({
  id: 'citizens',
  npcs: ['*'],
  priority: -50,
  start: () => 'greet',
  nodes: {
    greet: { text: greeting, choices: HUB_CHOICES },
    more: {
      text: (c) => {
        const p = personaOf(c);
        if (groupOf(p) === 'plebs') return vary(p, `more:${rotate(c, '_more', ['a', 'b', 'c'])}`, MORE[voiceOf(p)]);
        return vary(p, `more:${rotate(c, '_more', ['a', 'b', 'c'])}`, p.status === 'slave' ? ['Is that all? I ought to go.', 'Was there anything else?'] : groupOf(p) === 'elite' ? ['Was that it?', 'Is there more?'] : ['Was there anything else?', 'What else?', 'Go on.', 'Yes?']);
      },
      choices: HUB_CHOICES,
    },
    ...Object.fromEntries(
      TOPICS.map((t) => [
        `t-${t.id}`,
        {
          text: (c: DialogueContext) => t.answer(personaOf(c), tctx(c)),
          // Once they've told you who they are, the prompt shows their name.
          effects: t.id === 'who' ? (c: DialogueContext) => nameThem(c) : undefined,
          next: 'more',
        },
      ]),
    ),
    news: {
      text: (c) => rotate(c, '_rumor', [...groupRumors(personaOf(c)), ...omenRumors(c), ...rumors(c)]),
      choices: [
        { text: 'Anything else?', goto: 'news' },
        { text: 'Let’s talk about something else.', goto: 'more' },
        { text: 'Goodbye.', end: true },
      ],
    },
    directions: {
      text: 'Where to?',
      choices: [...PLACES.map((p) => ({ text: p.label, goto: `to-${p.id}` })), { text: 'Never mind.', goto: 'more' }],
    },
    ...Object.fromEntries(PLACES.map((p) => [`to-${p.id}`, { text: p.how, next: 'more' }])),
    secret: {
      text: 'Not so loud. They’re hired men. One of them used to fight, with one of those bent swords. They sleep in the burned shop, off the Vicus Tuscus. I take the bread in next door to it, so please, you didn’t get it from me.',
      effects: (c) => (c.setFlag('hideout-known', true), c.setFlag('clue-curved-blade', true)),
      next: 'more',
    },
    clam: { text: 'I don’t know anything about it. I was in bed. I told the soldiers that as well.', next: 'more' },
    alms: {
      text: (c) => vary(personaOf(c), 'alms', ['Thank you. That’s bread.', 'Thank you. I’ll get some for her as well.', 'That’s kind. Go carefully, it’s wet along there.']),
      next: 'more',
    },
  },
});

/** After "Who are you?": the prompt shows their name from then on ("Hilarus", "Gaius Julius Felix"). */
function nameThem(c: DialogueContext) {
  const p = personaOf(c);
  if (p.status === 'vestal' || (p.status === 'poor' && !p.short)) return;
  const npc = (c.game as unknown as { population?: { get?(id: string): CrowdNpc | undefined } }).population?.get?.(c.npcId);
  if (npc) npc.name = p.status === 'elite' || p.status === 'citizen' || p.status === 'freed' || p.status === 'elder' ? p.name : p.short;
}

export default [vigiles, urbaniciani, citizen];
