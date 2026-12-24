/**
 * Vendors and service people (docs/CONTENT.md §2.D): the arms dealer, the popina keeper and the
 * aedituus (the three v0.1 vendors), then the physician, barber, crier, vicomagister, cake-seller,
 * fuller, diviners, baker, perfumer, innkeeper, banker and clothier. The goods come first
 * (`openService('barter')` is the top choice); the rest is whatever they are in the middle of.
 *
 * What runs between the shops (docs/design/story-street-2026-12.md): Euhodus and Successus's nine
 * swords (ludus.ts; flag nine-swords 'asked' | 'known' | 'told'), Fortunata's thumb on Philetus's cakes
 * (cake-thumb 'heard' | 'castor' | 'done'), Tryphon's cuts and Demetrius next door, the senator's
 * toga (Cerinthus, then Talarius and Vettius in romans.ts; toga-known, toga-sat), Philadelphus and
 * Primigenius, Fadia's bees and Licinia's (street.ts), Zenon beside Arruns's liver.
 *
 * Node ids quests react to: npc-philetus 'strongrooms' (mq-02: Castor's keeper sends you to the
 * loculi); npc-chreste 'hideoutRumour' (mq-01: reveals the knife-men's hideout).
 */
import { person, sees } from '../../content/people';
import { todaysFestivals } from '../../content/director';
import { columnEve, completed, lemuriaWindow, notStarted, rotate, shut, stage, treat } from '../../content/talk';
import { lifeChoices } from '../../life/talk';
import { EUHODUS_SACCULUS, HERMOGENES_SACCULUS } from './sacculus';
import { ZENON_AURUM } from './aurum';
import { defineDialogue, type DialogueChoice, type DialogueContext } from '../types';

const MQ2 = 'mq-02-tabella';

// ------------------------------------------------------------------ Euhodus (arms)

const euhodus = person({
  id: 'npc-euhodus',
  flow: true,
  greet: 'It’s been a good spring. You’re not from the aediles, are you?',
  again: ['Don’t touch that pile, it’s not tied.', 'You were looking at that one. You were. It’s got a bend in it, but it’s in the right place.', 'Is it raining? They stick, if it’s raining.'],
  topics: [
    { ask: 'Is it the war that’s good for business?', say: 'I’m against it, you understand. It’s a dreadful thing. What’s your reach? That one’s made for somebody with your reach.', once: true },
    { ask: 'Do you sell army plate?', say: 'No. …What size?', once: true },
    { ask: 'Do you sell to the gladiator school?', say: 'I sent them nine swords in April, and their man signed for nine. Now he says it was eight. He signed! I’ve got it here, it’s in ink.', if: (c) => !c.flag('nine-swords'), effects: (c) => c.setFlag('nine-swords', 'asked') },
    { ask: 'Did nine swords get there?', say: 'Nine left here. The boy had them on his shoulder, and he met a man on the way who wanted one. He’s a good boy. It was a very good price.', if: (c) => !!c.flag('nine-counted') && c.flag('nine-swords') === 'asked', effects: (c) => c.setFlag('nine-swords', 'known') },
  ],
  trade: { ask: 'Show me your wares.', service: 'barter' },
  haggleSay: {
    pass: 'That’s what I’d charge myself. …All right. Quickly, before I hear what I said.',
    fail: 'No. And it’s gone up. You wanted it so much, I started wanting it.',
    done: 'We’ve done that once today, and I had to sit down after. Tomorrow.',
  },
  // Mending (life data: services/vendors.ts), and the arrow from the Column (mq-06, The Purse).
  choices: [...EUHODUS_SACCULUS.choices, ...lifeChoices('npc-euhodus').choices],
  nodes: { ...EUHODUS_SACCULUS.nodes, ...lifeChoices('npc-euhodus').nodes },
  persuade: {
    ask: 'I’m a friend of the school. Doesn’t that count for something?',
    dc: 25,
    pass: 'Are you? …All right, a bit off. But if they ask you, you paid the lot, and you complained.',
    fail: 'Good. Then you can tell them from me that it was nine.',
    reward: (c) => c.changeDisposition(8),
    once: true,
  },
  bye: 'Goodbye.',
});

// ------------------------------------------------------------------ Chreste (the Silver Pig)

/** The chest's key (CITY VOICE's items/life.ts); given only once that item exists. */
const PALLET_KEY = 'clavis-pergulae';

/** The pallet is rented while today is no later than the day in `pallet-until`. */
const palletRented = (c: DialogueContext) => Number(c.flag('pallet-until') ?? -1) >= c.game.time.dayIndex;

const askedOnce = (key: string) => ({ if: (c: DialogueContext) => !c.memory[`q:${key}`], effects: (c: DialogueContext) => void (c.memory[`q:${key}`] = true) });

const chresteChoices: DialogueChoice[] = [
  { text: 'What have you got?', end: true, effects: (c) => c.openService('barter') },
  { text: 'Any news?', goto: 'news' },
  // The pallet behind the Pig (life: act.silver-pig.pallet): 2 den. for 30 days; `pallet-until` is the last day.
  { text: 'Have you a bed? (A pallet out back, 2 denarii for 30 days.)', if: (c) => !palletRented(c), enabled: (c) => c.denarii() >= 2, goto: 'pallet', effects: (c) => { if (c.pay(2)) { c.setFlag('pallet-until', c.game.time.dayIndex + 30); if (c.game.items?.get(PALLET_KEY) && !c.hasItem(PALLET_KEY)) c.giveItem(PALLET_KEY); } } },
  { text: 'About my bed.', if: palletRented, goto: 'palletHeld' },
  { text: 'What are they saying about the man killed at the Capena Gate?', goto: 'courier', if: (c) => askedOnce('courier').if(c) && (completed(c, 'mq-01-madida-capena') || !!c.flag('festus-dead')), effects: askedOnce('courier').effects },
  { text: 'Are there knife-men living round here?', goto: 'hideoutRumour', ...askedOnce('knives') },
  { text: 'Rufa at Aricia wants to know what happened to the pig.', if: (c) => askedOnce('pig').if(c) && completed(c, 'mq-01-madida-capena'), effects: askedOnce('pig').effects, goto: 'pig' },
  { text: 'Could you spare a cup of wine?', if: askedOnce('cup').if, effects: askedOnce('cup').effects, check: { skill: 'rhetoric', difficulty: 25, pass: 'free', fail: 'notFree' } },
  { text: 'Goodbye.', end: true },
];

/** What she passes on over the counter: the same news as the street's rumours, as it touches her till. */
function chresteNews(c: DialogueContext): string {
  const out: string[] = [];
  if (notStarted(c, 'misc-lemuria-fabae') && lemuriaWindow(c)) out.push('Florus the cooper’s losing his beans again. He puts them out for the dead and they’re gone by morning. It’s upset him, so don’t go laughing at him.');
  if (notStarted(c, 'misc-insula-nutans')) out.push('There’s a crack in Prima’s building you could get your hand in. They’ve put a beam against it. She’s still paying full rent.');
  if (notStarted(c, 'misc-venus-cloacina')) out.push('Somebody’s been at the grating by Venus Cloacina. Ianuarius told me, he does the drains. He wants somebody to go down there with him.');
  out.push(columnEve(c) ? 'They’re doing the Column tomorrow. I’ve ordered forty loaves, and if it rains I’m stuck with them.' : 'I had forty loaves in for the Column and then everybody ran home. I’ve been frying bread ever since.');
  out.push('Mules are up again. It’s the army buying. My oil man has to come on foot now, so I’m short till he gets here.');
  return rotate(c, '_rumor', out);
}

const chreste = defineDialogue({
  id: 'npc-chreste',
  npcs: ['npc-chreste'],
  priority: 60,
  start: () => 'hub',
  nodes: {
    hub: {
      text: (c) =>
        !c.memory.met
          ? 'You can sit there if you’re buying. It’s an as for the wine, two for the better.'
          : rotate(c, '_hub', ['Not that stool, that’s Bucco’s. I want him where I can see him till he’s paid.', 'What is it? I’ve got bread in.', 'An as for the wine, two for the better. The sausage is from yesterday.']),
      effects: (c) => {
        c.memory.met = true;
      },
      choices: chresteChoices,
    },
    more: { text: 'Anything else?', choices: chresteChoices },
    news: { text: chresteNews, next: 'more' },
    pallet: { text: 'That’s thirty days. It’s out behind the oven, so it’s warm. This is the key to the chest and there isn’t another. If the aedile’s man asks, you’re my cousin.', next: 'more' },
    palletHeld: { text: (c) => { const n = Math.max(0, Number(c.flag('pallet-until') ?? 0) - c.game.time.dayIndex); return `${n > 1 ? `You’ve ${n} days left` : n === 1 ? 'You’re paid till tomorrow' : 'You’re paid till tonight'}. Keep the door shut, the cat gets at the bread.`; }, next: 'more' },
    // She knows the family. By day on the 11th she has not dared to tell them.
    courier: {
      text: (c) =>
        c.flag('helpis-told') || completed(c, 'mq-03-lemuria')
          ? 'It was Helpis’s Festus. I sent a pot of lentils round. She sent the pot back washed.'
          : 'They’re saying it’s one of the lamp-maker’s boys. Helpis was in for chickpeas this morning and nobody had told her. I didn’t like to say.',
      next: 'more',
    },
    // Rufa's errand, "Ask what happened to the pig".
    pig: { text: 'Is she still on about that? …Tell her it got out.', choices: [{ text: 'Did it get out?', goto: 'pig2' }, { text: 'I’ll tell her.', goto: 'more' }] },
    pig2: { text: 'It did get out. It got as far as here. Look, she’d have done the same, it was a feast day.', effects: (c) => c.setFlag('pig-known', true), next: 'more' },
    hideoutRumour: {
      text: (c) => `Who said to ask me? They’re in the burned shop, down the street, where the upstairs fell in. They pay, so I never said anything.${c.flag('mus-has-satchel') && !c.flag('mus-fate') ? ' One of them was in this morning with a sock on. Just the one.' : ''}`,
      effects: (c) => c.setFlag('hideout-known', true),
      next: 'more',
    },
    free: { text: 'One. And drink it out here, where people can see you.', effects: (c) => c.giveItem('vinum'), next: 'more' },
    notFree: { text: 'No.', next: 'more' },
  },
});

// ------------------------------------------------------------------ Philetus (aedituus of Castor)

const closedGreeting = (c: DialogueContext) => shut(c) && stage(c, MQ2) !== undefined && ['start', 'loculi'].includes(stage(c, MQ2)!);

const philetus = defineDialogue({
  id: 'npc-philetus',
  npcs: ['npc-philetus'],
  priority: 70,
  start: (c) => (shut(c) ? (closedGreeting(c) ? 'n0' : 'shut') : 'open'),
  nodes: {
    // ---- the Lemuria: the doors are shut (AC-18); the strongrooms are not (dlg-mq02-philetus)
    n0: {
      text: 'We’re shut. It’s the nights of the dead, nobody comes in. …Mind the step, I’ve only just done it.',
      choices: [
        { text: 'I’m looking for the strongrooms.', goto: 'strongrooms' },
        { text: 'Can I make an offering anyway?', goto: 'n2' },
        { text: 'Ghosts? Do you believe that?', goto: 'n3' },
      ],
    },
    strongrooms: { text: 'Round the west side, under the steps, the little doors. Those are the bankers’. They don’t shut for the dead. They’d want to see it in writing.', end: true },
    n2: { text: 'At the crossroads, yes, they never shut. Here, come back tomorrow. I can’t even mind a cake for you. I did that once, and I ate it.', next: 'n0' },
    n3: { text: 'I’m in there by myself with a lamp, last thing. I say good evening when I go in. It doesn’t cost anything.', next: 'n0' },
    shut: {
      text: 'Mind the step. We’re shut, it’s the dead tonight.',
      choices: [
        { text: 'The strongrooms?', goto: 'strongrooms' },
        { text: 'Make an offering?', goto: 'n2' },
        { text: 'Goodbye.', end: true },
      ],
    },
    // ---- an ordinary day: the temple is open
    open: {
      text: (c) =>
        !c.memory.met
          ? 'Mind the step, I’ve just done it. …That’s you, that is. That foot.'
          : rotate(c, '_open', ['Did you come up the side? Nobody comes up the side. I do the side for nobody.', 'I’ve done the step.', 'There’s a pigeon in with them again. It’s on Pollux.']),
      effects: (c) => {
        c.memory.met = true;
      },
      choices: [
        { text: 'I’d like to make an offering.', goto: 'offer' },
        { text: 'What do you sell?', end: true, effects: (c) => c.openService('barter') },
        { text: 'Teach me. (Rites)', end: true, effects: (c) => c.openService('train') },
        { text: 'Which one’s Castor?', if: (c) => !c.memory.which, goto: 'which', effects: (c) => { c.memory.which = true; } },
        { text: 'There’s a thumb on the bottom of these cakes.', if: (c) => c.flag('cake-thumb') === 'heard', goto: 'thumb' },
        { text: 'Where are the strongrooms?', goto: 'strongrooms2' },
        { text: 'Goodbye.', end: true },
      ],
    },
    which: { text: 'The one with the horse. …They’ve both got a horse. Pollux is the other one.', next: 'open' },
    thumb: { text: 'Is there? …That’ll be Castor.', effects: (c) => c.setFlag('cake-thumb', 'castor'), next: 'open' },
    strongrooms2: { text: 'Round the west side, under the steps. The doorkeeper counts out loud. Don’t say a number to him.', next: 'open' },
    offer: {
      text: 'There’s two of them, mind. People will bring the one cake, and then I have to cut it.',
      choices: [
        { text: 'A honey cake (libum).', enabled: (c) => c.hasItem('libum'), goto: 'cut', effects: (c) => void c.game.devotion?.prayAtTemple('temple-castor-pollux', { itemId: 'libum' }) },
        { text: 'A pinch of incense (tus).', enabled: (c) => c.hasItem('tus'), goto: 'blessed', effects: (c) => void c.game.devotion?.prayAtTemple('temple-castor-pollux', { itemId: 'tus' }) },
        { text: 'A denarius.', enabled: (c) => c.denarii() >= 1, goto: 'blessed', effects: (c) => void c.game.devotion?.prayAtTemple('temple-castor-pollux', { denarii: 1 }) },
        { text: 'Not now.', goto: 'open' },
      ],
    },
    cut: { speaker: 'narrator', text: 'He cuts it in two, holds the halves side by side, and eats a corner off the bigger one.', next: 'cut2' },
    cut2: { text: 'That’s even. They’ll see you right.', end: true },
    blessed: { speaker: 'narrator', text: 'He puts it down in front of the one on the left. Then he moves it to the middle.', next: 'blessed2' },
    blessed2: { text: 'There. You can go down the steps now, but go down the edge.', end: true },
  },
});

// ------------------------------------------------------------------ the rest of the trades

const demetrius = person({
  id: 'npc-demetrius',
  flow: true,
  greet: 'Come in, sit down. Stairs, was it?',
  again: ['Stairs again?', 'If it’s from next door, hold the cloth on it and wait.', 'Don’t sit there, that’s wet. It’s only wine. Most of it’s wine.'],
  topics: [
    { ask: 'No, somebody hit me.', say: 'I’ll put stairs. If I write down that you were hit, I’ve got to write down who by, and then he comes in and wants to see it.', once: true },
    { ask: 'Do most of them get better?', say: 'The ones who come back do. …No. That’s not the right way to work it out, is it?', once: true },
    { ask: 'You’re busy, for a morning.', say: 'It’s the barber. He sends them round with a cloth on it. Then he comes in himself and asks how it’s healing, and whether I’ve got anything for him.', once: true },
    { ask: 'What should I do for a cut?', say: 'Wash it in wine and tie it up clean. If it’s from the arena, they’ll want to put something on it. Whatever it is, don’t.', once: true },
  ],
  trade: { ask: 'Show me your remedies.', service: 'barter' },
  haggleSay: {
    pass: 'All right, all right. When I trained, they told me there’d be no selling.',
    fail: 'It’s more if you argue. I’ve got to charge for the time.',
    done: 'We’ve done that once today, and I’ve a man through there with his hand in a bucket.',
  },
  // His mortar (world-life §4.6: an as a use) comes in through the life lines.
  choices: [{ text: 'Treat my wounds. (2 den.)', enabled: (c) => c.denarii() >= 2, goto: 'healed', effects: (c) => { if (c.pay(2)) treat(c); } }, ...lifeChoices('npc-demetrius').choices],
  nodes: { healed: sees('It takes him about as long as it took you to get it. You say one word, and he writes it down.', 'healed2'), healed2: { text: 'Keep it dry till the day after tomorrow. And keep off the stairs.' }, ...lifeChoices('npc-demetrius').nodes },
  bye: 'Goodbye.',
});

const tryphon = person({
  id: 'npc-tryphon',
  flow: true,
  greet: 'Don’t turn round. …Not you. I had one turn round this morning.',
  again: ['Hold this cloth, would you? Press. Not on me, on him.', 'You’re next. He’s only going next door for a minute.', 'Sit down. That’s old, that’s not from today.'],
  topics: [
    { ask: 'Does he know he’s bleeding?', say: 'I’m going to tell him when I’ve done the other side.', once: true },
    { ask: 'Do you get on with the doctor next door?', say: 'I send him four a day! He’s never said thank you. I said to him, I don’t want half. Just something, so I’d know he’d noticed.', once: true },
    { ask: 'Have you seen a lost dog?', say: 'She’s on the notice there. Hilara. It’s twenty sesterces, and she comes to me first. She won’t come to the name, but that’s the name.', if: (c) => !completed(c, 'mq-01-madida-capena'), once: true },
  ],
  news: 'What’s everybody saying?',
  // A haircut or a shave (life data: services/vendors.ts), free once Hilara is home.
  choices: [...lifeChoices('npc-tryphon').choices],
  nodes: { ...lifeChoices('npc-tryphon').nodes },
  bye: 'Goodbye.',
});

/** Three of today's cries in the crier's own voice (src/life rumours of kind 'cry'; the day picks them). */
function crierNews(c: DialogueContext): string {
  const cries = c.game.life?.rumours({ kind: 'cry' }, 3) ?? [];
  if (!cries.length) return 'There’s nothing today. …There’s a bucket. SOMEBODY’S FOUND A BUCKET.';
  return `HEAR, ROMANS!\n\n${cries.map((r) => r.text).join('\n\n')}`;
}

const cerdo = person({
  id: 'npc-cerdo',
  flow: true,
  greet: 'HEAR, ROMANS! …You’re just there, aren’t you. I’m sorry. That’s as low as it goes.',
  again: ['LOST! …Sorry. Good day. LOST!', 'WHAT WAS THAT? …No, I can’t hear anything much before noon.', 'I went home for my dinner, and next door told me what we were having.'],
  topics: [
    { ask: 'What does it cost to have something cried?', say: 'An as a time. TWO WITH A NAME IN IT. A man gave me four this morning to say he’s not looking for his wife.', once: true },
    { ask: 'Doesn’t your wife mind?', say: 'She’s at her sister’s. It’s only for the nights, she says. She says I ASK HER THINGS.', once: true },
    { ask: 'Who was that you were arguing with?', say: 'That’s a poet. He stands at the front and puts my grammar right. I can’t go back and do it again! They’ve all walked past.', once: true },
  ],
  // The crier reads the day's cries (life: the 'cry' rumours), three of them.
  choices: [
    { text: 'Cry the news for me.', goto: 'cries' },
    { text: 'Can you whisper?', once: true, goto: 'whisper' },
  ],
  nodes: {
    cries: { text: (c) => crierNews(c), next: 'hub' },
    whisper: sees('He bends down and whispers. On the other side of the Forum two senators turn round.', 'whisper2'),
    whisper2: { text: 'Did you get that? Or shall I do it properly?' },
  },
  bye: 'GOODBYE.',
});

const zethus = person({
  id: 'npc-zethus',
  priority: 60,
  flow: true,
  greet: 'It’s a feast day. That’s why I’ve got it on.',
  again: (c) => (todaysFestivals(c.game).length ? rotate(c, '_feast', ['It is today, it really is. You can ask anybody.', 'Two people have asked me the way. They thought I was somebody.']) : rotate(c, '_again', ['It’s the day after one. That’s still the feast, if you’ve not gone to bed.', 'It’s nearly one. I’m getting it straight.'])),
  topics: [
    { ask: 'You’ve got what on?', say: 'The toga. With the border. I’m only let wear it on the feast days. I’ve been through the list, and if you count the day before, it’s hardly worth taking off.', once: true },
    { ask: 'How do I pray here?', say: 'Put your hand out over the altar and ask. It’s free, and you’ll feel the good of it for an hour or two. Once a day, though. They’ve got the whole street to do.', effects: (c) => c.setFlag('lares-explained', true) },
    { ask: 'What are the Lares?', say: 'They look after the street. There’s them, and there’s four of us. Out of the four, I’m the one who comes.', once: true },
    { ask: 'Who are the other three?', say: 'Cerdo the crier’s one. He does the prayers. We had a priest come all the way down from the Capitol to ask what we’d said about him.', if: (c) => !!c.memory['_once:t2'], once: true },
    { ask: 'Why don’t you put one of those new lamps on the altar?', say: 'With the Column on? Have you seen them? There’s children come past here.', if: columnEve, once: true },
  ],
  trade: { ask: 'Teach me. (Rites)', service: 'train' },
  bye: 'Goodbye.',
});

const fortunata = person({
  id: 'npc-fortunata',
  flow: true,
  greet: 'Turn it over before you pay. If there’s a thumb on the bottom, it’s one of mine.',
  again: (c) =>
    c.flag('cake-thumb') === 'done'
      ? rotate(c, '_again', ['I did that lot with the left hand. If he’s got those, that’ll be Pollux.', 'He’s had eleven back out today. Eleven!'])
      : rotate(c, '_again', ['Hot. Mind. Hold it by the leaf.', 'That one’s a bit flat. Somebody sat on it. It was me.']),
  topics: [
    { ask: 'Who else sells them?', say: 'Him with the keys, up at the temple. They buy it off me, they give it to the god, and he has it out on the side step before it’s cold. Same money!', if: (c) => !c.flag('cake-thumb'), effects: (c) => c.setFlag('cake-thumb', 'heard') },
    { ask: 'He says it’s Castor’s thumb.', say: 'Does he? …He’s got small hands, then, for a god.', if: (c) => c.flag('cake-thumb') === 'castor', effects: (c) => c.setFlag('cake-thumb', 'done') },
    { ask: 'Why don’t you tell somebody about him?', say: 'If I say a keeper’s a thief, it’s not him they’ll ask about it. I belong to somebody. They’re allowed to ask me hard.', if: (c) => !!c.flag('cake-thumb'), once: true },
    { ask: 'Do you keep any of the money?', say: 'One in eight. It’s for buying myself out. I worked out once how many cakes that is. I don’t do that any more.', once: true },
  ],
  trade: { ask: 'I’ll buy something.', service: 'barter' },
  haggleSay: {
    pass: 'Go on, then. I’ll say it was the flat one.',
    fail: 'I can’t. She counts the tray, and then she counts me.',
    done: 'We did that once today. I’ve only got the one flat one.',
  },
  bye: 'Goodbye.',
});

const cerinthus = person({
  id: 'npc-cerinthus',
  priority: 60,
  flow: true,
  greet: (c) =>
    completed(c, 'mq-01-madida-capena') && columnEve(c)
      ? 'Hold your arms out. That’s mule. That’s lamp oil. That’s blood, you want cold water for that. Not hot. Everybody does hot.'
      : 'Hold your arms out. That’s wine. That’s lamp oil. That’s mule.',
  again: ['You’ve got something new on there. Is that egg?', 'Don’t stand in that. …It’s all right, it’s good for them.', 'I can’t smell it. Can you smell it? I’ve not smelled anything since I was fourteen.'],
  topics: [
    { ask: 'What’s in the vats?', say: 'It’s what people leave me in the jars on the corner. I put the jars out empty and they fill them up for nothing. You tell me another trade like that.', once: true },
    { ask: 'There’s nothing on that big hook.', say: 'That’s the senator’s toga. Vettius. It’s drying.', if: (c) => !c.flag('toga-known'), once: true },
    { ask: 'But there’s nothing on it.', say: 'It’s drying somewhere else. …It was raining! I said to Talarius, put it on, just to the corner. That’s nine days ago. He’s on the steps of the law court. He won’t get up.', if: (c) => !!c.memory['_once:t1'] && !c.flag('toga-known'), effects: (c) => c.setFlag('toga-known', true) },
    { ask: 'They’ve asked him to come back and do another case.', say: 'In that toga? …It’ll want pressing.', if: (c) => c.flag('toga-sat') === true, once: true },
  ],
  trade: { ask: 'What do you buy?', service: 'barter', haggle: false },
  // Laundry for 3 as (life data: services/vendors.ts).
  choices: [...lifeChoices('npc-cerinthus').choices],
  nodes: { ...lifeChoices('npc-cerinthus').nodes },
  bye: 'Goodbye.',
});

const zenon = person({
  id: 'npc-zenon',
  priority: 60,
  flow: true,
  greet: 'I’m not saying anything about tomorrow. I’m only saying, bring a cloak.',
  again: ['Who says I said that?', 'It’s a brass ball with holes in. It’s for decoration. That’s twelve asses.', 'Come round this side. You don’t want to be downwind of him.'],
  topics: [
    { ask: 'What will happen tomorrow?', say: 'The sun will come up. I’m allowed that one.', once: true },
    { ask: 'Is it true the stars rule us?', say: 'No. That’s what I told the Prefect’s man, and he wrote it down. He was a Scorpion, you could tell the minute he came in.', once: true },
    { ask: 'Do you get on with him next to you?', say: 'He’s had that liver since the Nones. I’ve had to stop doing flies. I used to do flies, you can tell a good deal from them. Now there’s too many to read.', once: true },
  ],
  choices: [
    // The nativity, 12 as, once a day (life data: services/vendors.ts).
    ...lifeChoices('npc-zenon').choices,
    ...ZENON_AURUM.choices,
    { text: 'A cheap leaf of predictions. (1 as.)', enabled: (c) => c.denarii() >= 1 / 16, goto: 'leaf', effects: (c) => { if (c.pay(1 / 16)) c.giveItem('tabella-mathematici'); } },
  ],
  nodes: {
    ...lifeChoices('npc-zenon').nodes,
    ...ZENON_AURUM.nodes,
    leaf: { text: 'It’s the same leaf everybody gets, that’s why it’s an as. Somebody comes back every day and says it was right.' },
  },
  bye: 'Goodbye.',
});

/** A paid hint (§7.2: a haruspex reading points at the next step of the tracked quest). It is the player's own journal, word for word, and he has no idea what it means. */
function haruspicy(c: DialogueContext): string {
  const q = c.game.quests;
  const id = q?.tracked;
  const next = id ? q!.objectives(id).find((o) => o.active && !o.done && !o.optional) : undefined;
  if (!next) return 'It’s blank. …No, that’s not bad. It means you can go home. It’s still two denarii.';
  return `“${next.text}.” ${rotate(c, '_read', ['That’s what it says. It’s got it written right along the edge. What’s that supposed to mean? No, don’t tell me.', 'It’s never been as clear as that! It’s usually only “beware”.', 'It said that to somebody else this morning. No, it was you.'])}`;
}

const arruns = person({
  id: 'npc-arruns',
  priority: 60,
  flow: true,
  greet: 'It’s the same liver as yesterday. That doesn’t matter. It’s you that’s different.',
  again: ['Stand that side. The wind’s on this side.', 'Don’t point at it.', 'Shoo! …They don’t mean anything, the flies. Whatever he tells you.'],
  topics: [
    { ask: 'How do you know what the marks mean?', say: 'My father had one in bronze, with it all written on, who lives in which bit. He lent it to a man at Placentia. If you’re ever up that way.', once: true },
    { ask: 'Is it ever wrong?', say: 'It told me to get out of Rome. That was nine years ago, so I expect it’s still coming.', once: true },
    { ask: 'What about the stars?', say: 'He’s got a ball. I asked him what was in it. Nothing! He admitted it! At least mine’s got something in it.', once: true },
  ],
  choices: [
    { text: 'Read the liver. (2 den.)', enabled: (c) => c.denarii() >= 2, goto: 'read', effects: (c) => void c.pay(2) },
    // The day's omen, 1 den., once a day (life data: services/vendors.ts).
    ...lifeChoices('npc-arruns').choices,
  ],
  nodes: { read: { text: (c) => haruspicy(c) }, ...lifeChoices('npc-arruns').nodes },
  bye: 'Goodbye.',
});

const philadelphus = person({
  id: 'npc-philadelphus',
  flow: true,
  greet: 'Is that smoke? …No. No, that’s meant to be there. Good morning.',
  again: ['Has he gone past? The one with the bucket?', 'Sixty-three. Don’t talk to me. Sixty-four.', 'It’s burned a bit underneath. It’s better burned a bit than wet.'],
  topics: [
    { ask: 'What are you counting?', say: 'Sacks. If I bake a hundred modii a day for three years, I’m a citizen. It’s the emperor’s own rule. I’ve got four months to go, and I’ve not sat down since the Parilia.', once: true },
    { ask: 'Who’s the one with the bucket?', say: 'Primigenius, of the fire watch. A very cheerful man. He’s put my oven out twice. “Better safe,” he says, and he’s in it up to the elbow.', once: true },
    { ask: 'Couldn’t you ask him to stop?', say: 'I give him a loaf every morning so he’ll go round by the other street. He takes it, and he says, “See you tomorrow!”', if: (c) => !!c.memory['_once:t1'], once: true, effects: (c) => c.setFlag('baker-loaf', true) },
    { ask: 'Could a gladiator’s mother have a look at your oven?', say: 'Can he lift a sack? …Then he’s a baker. He can be a baker all day, if he likes. What time does he get up?', if: (c) => c.flag('pullus-oven') === 'asked', effects: (c) => c.setFlag('pullus-oven', 'yes') },
    { ask: 'He’ll be a citizen too, in the end.', say: 'He only has to stand about for six years! With a bucket! I’d do that. I’d do it now.', if: (c) => !!c.memory['_once:t1'], once: true },
  ],
  trade: { ask: 'I’d like some bread.', service: 'barter' },
  haggleSay: {
    pass: 'Take it, take it. It only counts if it goes.',
    fail: 'No! I’ve worked it out to the loaf. Now I’ve got to work it out again.',
    done: 'We did that once today, and I lost my place. Sixty… sixty…',
  },
  bye: 'Goodbye.',
});

const fadia = person({
  id: 'npc-fadia',
  flow: true,
  greet: 'Don’t tell me. Mules, the Capena Gate, and somebody’s breakfast. You didn’t get any.',
  again: (c) => {
    const w = c.game.sky?.weather?.state;
    if (w === 'rain' || w === 'storm') return 'Wet wool. Stand by the door, you’re getting into the nard.';
    if (todaysFestivals(c.game).includes('fest-mercuralia')) return 'I’ve been to the spring, I’m soaked, and he’s let me off the lot. I can say anything I like till about noon.';
    return rotate(c, '_again', ['That’s the same tunic.', 'You’ve been at the fuller’s. Don’t sit on anything.', 'Shut the door, there’s one trying to get in.']);
  },
  topics: [
    { ask: 'Is that real nard?', say: 'It’s been in the same room as some.', once: true },
    { ask: 'Licinia says these are your bees.', say: 'They come in here off her violets, they walk about on my stoppers, and they go home smelling of forty denarii. I ought to charge them.', once: true },
    { ask: 'What are you writing?', say: 'It’s for the fifteenth. You splash yourself at Mercury’s spring and he forgives you what you’ve told the customers. I like to have it written down. I’m only up to March.', if: (c) => !todaysFestivals(c.game).includes('fest-mercuralia'), once: true },
    { ask: 'Why aren’t you speaking to the barber?', say: 'I sold him rose oil, for their faces. It’s two denarii the flask. I went past last week and he was frying an egg in it.', once: true },
  ],
  trade: { ask: 'What do you stock?', service: 'barter' },
  haggleSay: {
    pass: 'Oh, all right. That’s the true price, then. I’ll have to cross something off.',
    fail: 'It’s gone up. I can smell when people are worried.',
    done: 'We did that once today. There’s no room left on the page.',
  },
  bye: 'Goodbye.',
});

const dama = person({
  id: 'npc-dama',
  flow: true,
  greet: 'It’s four asses for the bed. If you want it to yourself it’s eight.',
  again: ['You again. Was it the fleas or the singing?', 'Don’t sit at that table, they’re waiting to hear how it ends.', 'If anybody asks, there’s no room. If it’s you, there’s room.'],
  topics: [
    { ask: 'That carter’s telling them about the murder.', say: 'They buy him a cup to hear the end. He’s not stupid. He’s stopped getting to the end.', if: (c) => completed(c, 'mq-01-madida-capena'), once: true },
    { ask: 'What’s it like here on a race day?', say: 'Full by dawn. I let them sleep on the stairs. Then I had to charge the ones upstairs for coming down.', once: true },
  ],
  trade: { ask: 'What have you got to eat and drink?', service: 'barter' },
  haggleSay: {
    pass: 'Go on. Eat it with your back to them.',
    fail: 'That’s the race price now. …There’s always a race.',
    done: 'We did that once today. Drink up.',
  },
  news: 'Anything new?',
  choices: [{ text: 'A room for the night. (4 as.)', goto: 'room', effects: (c) => c.openService('rent') }],
  nodes: { room: { text: 'Up the stairs, on the left. There’s a man in it, but he’s going out.', end: true } },
  bye: 'Goodbye.',
});

const hermogenes = person({
  id: 'npc-hermogenes',
  flow: true,
  greet: 'Is it to borrow, to change, or to complain? It’s different ends of the table.',
  again: ['One moment. Forty-one, forty-two. …It was forty-three before you came in.', 'Don’t lean on that, please. That’s the Moesian silver.', 'I close at the ninth hour. I start saying so at the eighth.'],
  topics: [
    { ask: 'What do you charge on a loan?', say: 'One in the hundred, by the month. It’s the most the law allows, so it’s what it is. People ask if I can do any better, and I have to say no, I’d be arrested.', once: true },
    { ask: 'Do you lend to soldiers?', say: 'If they’re coming back. I ask to see the orders.', once: true },
    { ask: 'You look tired.', say: 'I’m eleven asses out since the Nones. It isn’t the eleven asses.', once: true },
    { ask: 'Do senators borrow money?', say: 'That’s the box on the left. I don’t open it when there’s a customer in. I don’t much like opening it when there isn’t.', once: true },
  ],
  trade: { ask: 'I have valuables to sell.', service: 'barter' },
  haggleSay: {
    pass: 'I can go to there. That’s the end of the column, there’s nowhere below it to write.',
    fail: 'No. And I’ve put the other figure down now, and that’s ink.',
    done: 'We did that once today. It’s entered.',
  },
  // The Parthian drachm (mq-06, The Purse).
  choices: HERMOGENES_SACCULUS.choices,
  nodes: HERMOGENES_SACCULUS.nodes,
  bye: 'Goodbye.',
});

const tychicus = person({
  id: 'npc-tychicus',
  flow: true,
  greet: 'Stand there a moment. Arms out. You’re about his height.',
  again: ['Arms out. …There’s a pin in that side.', 'You’re wider than he was. Breathe out.', 'His son’s been in again. I said tomorrow. I said it yesterday as well.'],
  topics: [
    { ask: 'Whose height?', say: 'Antistius, on the Caelian. They’re burying him in it tomorrow. He never would wear one. He used to send his brother.', once: true },
    { ask: 'How do I look?', say: 'It’s hard to say, with you moving.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'Can anybody buy a toga?', say: 'Anybody can buy one. It’s going outside in it. If you’re not a citizen, or it’s a stola and you’re not a wife, the aedile’s men will want a word. I just say, keep it in the bag till you’re home.', once: true },
    { ask: 'You were shut early last night.', say: 'We were counting the stock. …In the dark, yes. Some of them brought their own lamps. It’s a lot of stock.', once: true },
  ],
  trade: { ask: 'Show me what you have.', service: 'barter' },
  haggleSay: {
    pass: 'All right. That’s for the loan of your shoulders.',
    fail: 'He never argued. He’s been no trouble at all.',
    done: 'We did that once today. I’ve pins in my mouth.',
  },
  bye: 'Goodbye.',
});

export default [euhodus, chreste, philetus, demetrius, tryphon, cerdo, zethus, fortunata, cerinthus, zenon, arruns, philadelphus, fadia, dama, hermogenes, tychicus];
