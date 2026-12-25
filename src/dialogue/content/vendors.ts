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
 * Restitutus, Fadia's bees and Licinia's (street.ts), Zenon beside Arruns's liver.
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
  greet: 'Come in, come in, feel the balance of that. It’s been a wonderful spring! You’re not from the aediles, are you? You’d say, if you were?',
  again: ['Back again. I said so. I said, that one’ll be back for the long one! Don’t lean on that pile, it’s not tied.', 'You were looking at that one. You were. It’s got a bit of a bend, I won’t lie to you, but it’s a lovely bend, and it’s in just the right place!', 'Is it raining? They stick, in the rain. Not mine. Other people’s. That one does. Try this one!'],
  topics: [
    { ask: 'Is it the war that’s good for business?', say: 'I’m dead against it. It’s a dreadful thing, all those poor young men, and every one of them wanting a shield. Hold your arm out. Look at that. You’re made for the long one!', once: true },
    { ask: 'Do you sell army plate?', say: 'Army plate? No. It’s against the law, I’d never touch it, I wouldn’t know where to get it! What size are you?', once: true },
    { ask: 'Do you sell to the gladiator school?', say: 'I sent them nine of my best, in April. Beautiful things. And their man signed for nine, I’ve got it here in ink, and now he goes about telling people it was eight!', if: (c) => !c.flag('nine-swords'), effects: (c) => c.setFlag('nine-swords', 'asked') },
    { ask: 'Did nine swords get there?', say: 'Nine left here, I’ll swear to that. The boy had them on his shoulder, and a man stopped him in the road and asked was one for sale. And it was a very good price. I’d have done it myself!', if: (c) => !!c.flag('nine-counted') && c.flag('nine-swords') === 'asked', effects: (c) => c.setFlag('nine-swords', 'known') },
  ],
  trade: { ask: 'Show me your wares.', service: 'barter' },
  haggleSay: {
    pass: 'You’re robbing me. All right, all right, because it’s you, and because it’s nearly noon, and don’t you go telling the next one what you paid!',
    fail: 'I couldn’t, I couldn’t, I’ve a wife. And now you’ve made me look at it again, and do you know, it’s worth more than I said!',
    done: 'We’ve done that once today. Come back tomorrow. I’m a very weak man in the mornings!',
  },
  // Mending (life data: services/vendors.ts), and the arrow from the Column (mq-06, The Purse).
  choices: [...EUHODUS_SACCULUS.choices, ...lifeChoices('npc-euhodus').choices],
  nodes: { ...EUHODUS_SACCULUS.nodes, ...lifeChoices('npc-euhodus').nodes },
  persuade: {
    ask: 'I’m a friend of the school. Doesn’t that count for something?',
    dc: 25,
    pass: 'Are you? Then that’s different, then you’re family. A bit off everything! Only if they ask, you paid the lot, and you made a fuss.',
    fail: 'Then you can tell them from me that it was nine. Nine! And have you seen this one, while you’re here?',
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
  { text: 'What became of the two men who asked about the pig?', if: (c) => askedOnce('bill').if(c) && !!c.flag('mq06-bill'), effects: askedOnce('bill').effects, goto: 'bill' },
  { text: 'Could you spare a cup of wine?', if: askedOnce('cup').if, effects: askedOnce('cup').effects, check: { skill: 'rhetoric', difficulty: 25, pass: 'free', fail: 'notFree' } },
  { text: 'Goodbye.', end: true },
];

/** What she passes on over the counter: the same news as the street's rumours, as it touches her till. */
function chresteNews(c: DialogueContext): string {
  const out: string[] = [];
  if (notStarted(c, 'misc-lemuria-fabae') && lemuriaWindow(c)) out.push('You’ve a kind face, so I’ll tell you. It’s poor Florus, the cooper. He puts his beans out for the dead and they’re gone by morning, and he’s so upset that he’s stopped coming in for his dinner.');
  if (notStarted(c, 'misc-insula-nutans')) out.push('You’re a sensible person, my lovely, so don’t you ever rent off Prima’s landlord. There’s a crack you could put that nice hand in, and he’s put up one beam, and she’s still paying him the lot.');
  if (notStarted(c, 'misc-venus-cloacina')) out.push('Ianuarius was in, him that does the drains. Somebody’s been at the grating by Venus Cloacina, and he wants somebody brave to go down there with him. I thought of you straight away, my lovely.');
  out.push(columnEve(c) ? 'They’re doing the Column tomorrow, and I’ve ordered thirty loaves. You’ll come to me after, won’t you, my lovely? Bring your friends, if they’re all as nice as you. Two asses, with cheese.' : 'I had thirty loaves in for the Column, my lovely, and then they all ran home. So it’s fried bread. It’s an as to you, and it’s two to anybody else.');
  out.push('Mules have gone up again, it’s the army buying them, and my oil man’s got to come on foot. So if the lentils are dry, it isn’t you, you’re perfect, it’s the oil.');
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
          ? 'Sit down, my lovely, a face like yours wants a cup of something. It’s an as for the house wine, and two for the better, and you look to me like somebody who has the better.'
          : rotate(c, '_hub', ['Not that stool, my lovely, that’s Bucco’s, I like him where I can see him till he’s paid. You have this one, it’s in the light. An as for the house, two for the better.', 'There you are! I said to the girl, where’s that one with the good shoulders? The sausage is two asses, and I’ve kept you a straight one.', 'Come in out of the road, you look worn out, and it suits you. The house wine’s an as, my lovely, and the stool’s free till noon.']),
      effects: (c) => {
        c.memory.met = true;
      },
      choices: chresteChoices,
    },
    more: { text: 'What else can I get you, my lovely?', choices: chresteChoices },
    news: { text: chresteNews, next: 'more' },
    pallet: { text: 'That’s you settled for thirty days, my lovely, and I wouldn’t do it for just anybody. It’s behind the oven, so it’s warm. There’s the key to the chest. If the aedile’s man asks, you’re my cousin.', next: 'more' },
    palletHeld: { text: (c) => { const n = Math.max(0, Number(c.flag('pallet-until') ?? 0) - c.game.time.dayIndex); return `${n > 1 ? `You’ve ${n} days left` : n === 1 ? 'You’re paid till tomorrow' : 'You’re paid till tonight'}. Keep the door shut, the cat gets at the bread.`; }, next: 'more' },
    // She knows the family. By day on the 11th she has not dared to tell them.
    courier: {
      text: (c) =>
        c.flag('helpis-told') || completed(c, 'mq-03-lemuria')
          ? 'It was Helpis’s Festus. I sent a pot of lentils round, and she sent the pot back washed. No, put your money away a minute.'
          : 'They’re saying it’s one of the lamp-maker’s boys. Helpis was in for chickpeas this morning, and nobody had told her, and I couldn’t. I gave her extra.',
      next: 'more',
    },
    // Rufa's errand, "Ask what happened to the pig".
    pig: { text: 'Rufa? How is she? A lovely woman, Rufa, lovely hands. …Tell her it got out.', choices: [{ text: 'Did it get out?', goto: 'pig2' }, { text: 'I’ll tell her.', goto: 'more' }] },
    pig2: { text: 'It did get out, my lovely! It got out, and it got as far as here! And it was a feast day, and I had all those people in, and she’d have done the same!', effects: (c) => c.setFlag('pig-known', true), next: 'more' },
    // Her bill for two men, one stool and a pig (mq-06, 'mq06-bill': the player paid it, or left it to Pudens).
    bill: {
      text: (c) =>
        c.flag('mq06-bill') === 'paid'
          ? 'Three denarii, and you never said a word about it, you lovely thing. They’re still in. The one who stands won’t have a stool, he says nobody’s told him to sit. So he’s in my light, my lovely, and I put it on the wine.'
          : 'It came back, my lovely, with “not mine” on it. So I showed it to the two of them. Each of them’s paid me, so the other won’t hear of it. That’s six. Tell your friend I’m so sorry I troubled him.',
      next: 'more',
    },
    hideoutRumour: {
      text: (c) => `Who said to ask me? They’re in the burned shop, down the street, where the upstairs fell in. They pay, so I never said anything.${c.flag('mus-has-satchel') && !c.flag('mus-fate') ? ' One of them was in this morning with a sock on. Just the one.' : ''}`,
      effects: (c) => c.setFlag('hideout-known', true),
      next: 'more',
    },
    free: { text: 'Oh, go on, with eyes like that. Just the one. And have it out here at the front, my lovely, where people can see you enjoying it.', effects: (c) => c.giveItem('vinum'), next: 'more' },
    notFree: { text: 'I would, my lovely, I’d love to, and then I’d have all of them at me. It’s an as. It’s a very big cup.', next: 'more' },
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
      text: 'Hello, hello. We’re shut. It’s the nights of the dead, so nobody’s to come in, and I’ve done the whole floor, and nobody’s walked on it. Mind the step!',
      choices: [
        { text: 'I’m looking for the strongrooms.', goto: 'strongrooms' },
        { text: 'Can I make an offering anyway?', goto: 'n2' },
        { text: 'Ghosts? Do you believe that?', goto: 'n3' },
      ],
    },
    strongrooms: { text: 'Round the west side, under the steps, the little doors. Those are the bankers’, they don’t shut for anybody. And do go round, would you, and not across? That bit’s still wet!', end: true },
    n2: { text: 'You can at the crossroads, they never shut. Or come back tomorrow. I can’t take it in for you, no. I minded a cake for a lady last year, and it was on the shelf there all night, and I’m only human!', next: 'n0' },
    n3: { text: 'Well, I’m in there by myself with a lamp, last thing, so I always say good evening when I go in, and I tell them what I’ve washed. I’d want to know, if it was me!', next: 'n0' },
    shut: {
      text: 'Hello. Mind the step. We’re shut, it’s the dead tonight, and I’ve done the brass as well, and there’s only me to see it!',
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
          ? 'Hello, hello. Mind the step, I’ve just done the step. …Oh, that’s you, that is. That foot. Never mind, never mind, I’ll go over it!'
          : rotate(c, '_open', ['Hello. Did you come up the side? Nobody ever comes up the side, and I’d done it specially!', 'Mind the bucket. I’ve had a whole family across here since breakfast, and one of them had been standing in something, and he went all round Castor!', 'Hello, hello. I’ve done the step, I’ve done the rail, and now there’s a pigeon in with them again, and it’s sitting on Pollux!']),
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
    which: { text: 'Castor’s the one with the horse. …No, they’ve both got a horse, haven’t they? Castor’s this one. I do him first, because it’s easier with the bucket!', next: 'open' },
    thumb: { text: 'A thumb? Is there? Well, fancy that. That’ll be Castor. He’s always the first at them!', effects: (c) => c.setFlag('cake-thumb', 'castor'), next: 'open' },
    strongrooms2: { text: 'Round the west side, under the steps. And don’t say a number to the doorkeeper, he’s counting. I only told him I’d seen two pigeons, and he had to go back to the beginning!', next: 'open' },
    offer: {
      text: 'Lovely. What have you brought? There’s two of them, that’s the only thing, and people will bring the one cake, and then it’s me that has to cut it!',
      choices: [
        { text: 'A honey cake (libum).', enabled: (c) => c.hasItem('libum'), goto: 'cut', effects: (c) => void c.game.devotion?.prayAtTemple('temple-castor-pollux', { itemId: 'libum' }) },
        { text: 'A pinch of incense (tus).', enabled: (c) => c.hasItem('tus'), goto: 'blessed', effects: (c) => void c.game.devotion?.prayAtTemple('temple-castor-pollux', { itemId: 'tus' }) },
        { text: 'A denarius.', enabled: (c) => c.denarii() >= 1, goto: 'blessed', effects: (c) => void c.game.devotion?.prayAtTemple('temple-castor-pollux', { denarii: 1 }) },
        { text: 'Not now.', goto: 'open' },
      ],
    },
    cut: { speaker: 'narrator', text: 'He cuts it in two, holds the halves side by side, and eats a corner off the bigger one.', next: 'cut2' },
    cut2: { text: 'There, that’s even. They’ll look after you now. Go down by the edge, would you? It’s dry at the edge!', end: true },
    blessed: { speaker: 'narrator', text: 'He puts it down in front of the one on the left. Then he moves it to the middle.', next: 'blessed2' },
    blessed2: { text: 'There. Very nice. That’s cheered them up. And go down by the edge, would you, the middle’s still wet!', end: true },
  },
});

// ------------------------------------------------------------------ the rest of the trades

const demetrius = person({
  id: 'npc-demetrius',
  flow: true,
  greet: 'Come in, sit there, I’m just writing you down. “Patient, walking. Stairs.” It was stairs, was it?',
  again: ['Sit, sit. “Patient, again. Stairs, again.” Is it the same leg?', 'From next door? Hold the cloth on it. “Chin. Razor. Fourth today.” Don’t talk, please, it opens.', 'Not there, that’s wet. “Stool, wine on.” I have to write it all down, or I do everybody twice.'],
  topics: [
    { ask: 'No, somebody hit me.', say: 'I’ll put stairs. “Fell down stairs. Twice.” If I write that you were hit, I have to write who by, and then he comes in here and wants to see it.', once: true },
    { ask: 'Do most of them get better?', say: 'The ones who come back do. “Patient returned, much better.” There, and there, and there. …Oh. No, that’s not the right way to count it, is it? What happened to the others?', once: true },
    { ask: 'You’re busy, for a morning.', say: 'It’s the barber, next door. Look, this is only today. “Ear. Ear. Chin. Ear. Ear, same man.” And he’s asked me to let him have something for them!', once: true },
    { ask: 'What should I do for a cut?', say: 'Wash it in wine and tie it up clean. If it’s from the arena, somebody will want to put something on it. “Advised patient: don’t.” There, that’s down, so I did tell you.', once: true },
  ],
  trade: { ask: 'Show me your remedies.', service: 'barter' },
  haggleSay: {
    pass: '“Patient cannot pay the full price.” Well, I’ve written it now, so it must be so.',
    fail: 'No, I’m sorry. “Patient argued.” I have to charge for the time, you see, and that was quite a lot of it.',
    done: 'We’ve done that, look, it’s here. “Patient argued.” And I’ve a man through there with his hand in a bucket.',
  },
  // His mortar (world-life §4.6: an as a use) comes in through the life lines.
  choices: [{ text: 'Treat my wounds. (2 den.)', enabled: (c) => c.denarii() >= 2, goto: 'healed', effects: (c) => { if (c.pay(2)) treat(c); } }, ...lifeChoices('npc-demetrius').choices],
  nodes: { healed: sees('It takes him about as long as it took you to get it. You say one word, and he writes it down.', 'healed2'), healed2: { text: '“Dry till the day after tomorrow. No stairs.” That’s you, that’s today. Shall I read it back?' }, ...lifeChoices('npc-demetrius').nodes },
  bye: 'Goodbye.',
});

const tryphon = person({
  id: 'npc-tryphon',
  flow: true,
  greet: 'Morning, sit down, I shan’t be a minute, I was just telling him about my cousin’s boat, hold still, sir, and it sank, that’s what happened to it, and don’t turn round, I had one turn round this morning!',
  again: ['Oh, good, you’ll know this, hold that cloth for me, would you, no, press, not on me, on him, who was it married that Blue, was it Paulla? I said it was Paulla!', 'You’re next, he’s only popping next door for a minute, it’s nothing, it’s an ear, you’ve got the other one, haven’t you, sir? And how’s your mother?', 'Sit down, sit down, don’t look at that, that’s from yesterday, now where was I, I was telling somebody something, was it you? It was about a goat!'],
  topics: [
    { ask: 'Does he know he’s bleeding?', say: 'I’m going to tell him when I’ve done the other side, because if you tell them they look, and if they look they move, and then it’s the chin as well, and I’ve had three chins since the Nones!', once: true },
    { ask: 'Do you get on with the doctor next door?', say: 'A lovely man, very quiet! I send him four or five a day, and he’s never once said thank you, so I went round and I said, I don’t want half, I just want to know you’ve noticed, and he wrote it down!', once: true },
    { ask: 'Have you seen a lost dog?', say: 'That’s her on the notice, Hilara, it’s twenty sesterces, and she’s to come to me first because he can’t face it, poor man, he’s in here every day, and she won’t come to the name, but that’s the name!', if: (c) => !completed(c, 'mq-01-madida-capena'), once: true },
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
  greet: 'Good day. You are addressing one of the four ministers of the altar of this street. You will have noticed the toga. It has a border.',
  again: (c) => (todaysFestivals(c.game).length ? rotate(c, '_feast', ['It is a feast day today, so I am entirely within my rights. Anybody may ask to see the list. I carry the list.', 'Two people have asked me the way this morning, on account of the border, and I was able to direct them in my official capacity.']) : rotate(c, '_again', ['Strictly speaking, it is the day after a feast day. I take the view that the feast continues until one has been to bed, and I have not been to bed.', 'The cat is back on the altar. I have asked it to leave, twice, as minister. It has turned round, and I am treating that as a reply.'])),
  topics: [
    { ask: 'Do you always wear that?', say: 'On feast days only, by law. I have been through the whole calendar, and if one includes the day before, for preparation, and the day after, one scarcely has occasion to take it off.', once: true },
    { ask: 'How do I pray here?', say: 'One extends the hand over the altar, so, and one asks. There is no charge. The benefit lasts an hour or two. Once in the day only, please, as the Lares have the entire street to see to.', effects: (c) => c.setFlag('lares-explained', true) },
    { ask: 'What are the Lares?', say: 'They protect the street, from the fountain as far as the fig tree. Four of us were elected to attend on them. There were four candidates. I came fourth.', once: true },
    { ask: 'Who are the other three?', say: 'Cerdo the crier is one of them. He was given the prayers, and we have since received a letter from the Capitol. They had heard every word, and there was one that they wished to query.', if: (c) => !!c.memory['_once:t2'], once: true },
    { ask: 'There’s a cat asleep on the altar.', say: 'I am aware of the cat. I have looked it up, and there is nothing about cats. It was here before I was elected. I believe that it was here before the altar.', once: true },
    { ask: 'Why don’t you put one of those new lamps on the altar?', say: 'One of the new lamps, with the Column on it? I have examined one of those lamps, closely. There are children who pass this altar.', if: columnEve, once: true },
  ],
  trade: { ask: 'Teach me. (Rites)', service: 'train' },
  bye: 'Goodbye.',
});

const fortunata = person({
  id: 'npc-fortunata',
  flow: true,
  greet: 'Hot cakes! …Hello, my dear. You turn it over before you pay, look, and if there’s a thumb on the bottom it’s one of mine. Hot cakes!',
  again: (c) =>
    c.flag('cake-thumb') === 'done'
      ? rotate(c, '_again', ['Hot cakes. I did all that lot left-handed, so if he’s got any of those he’ll have to say it was Pollux! Hot cakes!', 'He’s had fourteen people bring them back to him. Fourteen. They all wanted to see the god’s hand. Hot cakes! Mind, they’re hot!'])
      : rotate(c, '_again', ['Hot cakes! Mind, now, hold it by the leaf. Hot cakes! Who’s next? Is it you again?', 'Hot cakes! Not that one, my dear, somebody sat on that one. It was me, I was tired. Have this one. Hot cakes!']),
  topics: [
    { ask: 'Who else sells them?', say: 'Him with the keys, up at the temple. They buy it off me, and they give it to the god, and he has it out on the side step before it’s cold, for the same money! Hot cakes!', if: (c) => !c.flag('cake-thumb'), effects: (c) => c.setFlag('cake-thumb', 'heard') },
    { ask: 'He says it’s Castor’s thumb.', say: 'Does he say that? Well, he’s got small hands, for a god. Hot cakes. Castor’s own cakes! …Ooh, look, that one’s stopped. Castor’s own!', if: (c) => c.flag('cake-thumb') === 'castor', effects: (c) => c.setFlag('cake-thumb', 'done') },
    { ask: 'Why don’t you tell somebody about him?', say: 'If I say a keeper’s a thief, it’s not him they’ll ask about it. I belong to somebody. They’re allowed to ask me hard.', if: (c) => !!c.flag('cake-thumb'), once: true },
    { ask: 'Do you keep any of the money?', say: 'One in eight’s mine. It’s for buying myself out, I’ve got it in a jar, and I’m at six hundred and four. Hot cakes!', once: true },
  ],
  trade: { ask: 'I’ll buy something.', service: 'barter' },
  haggleSay: {
    pass: 'Go on, quick, have it, and I’ll say it was the flat one! Hot cakes!',
    fail: 'I can’t, my dear. She counts the tray when I get in, and then she counts the money, and then she counts the tray again! Hot cakes!',
    done: 'I did you one this morning, my dear, and I’ve only got the one flat one! Hot cakes!',
  },
  bye: 'Goodbye.',
});

const cerinthus = person({
  id: 'npc-cerinthus',
  priority: 60,
  flow: true,
  greet: (c) =>
    completed(c, 'mq-01-madida-capena') && columnEve(c)
      ? 'Arms out. Mule. Lamp oil. Blood. Cold water for blood.'
      : 'Arms out. Wine. Lamp oil. Mule.',
  again: ['That’s egg.', 'Out of the vat.', 'Turn round. Grass.'],
  topics: [
    { ask: 'What’s in the vats?', say: 'Urine. I put jars out on the corner. People fill them.', once: true },
    { ask: 'There’s nothing on that big hook.', say: 'Senator’s toga. Vettius. Drying.', if: (c) => !c.flag('toga-known'), once: true },
    { ask: 'But there’s nothing on it.', say: 'Drying elsewhere. …It rained. I said to Talarius, put it on, run to the corner. That was on the Kalends. He’s on the law court steps. He’s sitting on it.', if: (c) => !!c.memory['_once:t1'] && !c.flag('toga-known'), effects: (c) => c.setFlag('toga-known', true) },
    { ask: 'They’ve asked him to come back and do another case.', say: 'In that toga? …I’ll go round and press it.', if: (c) => c.flag('toga-sat') === true, once: true },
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
  greet: 'I’m not saying anything about tomorrow, I want that understood, and if a person were to bring a cloak, that would be entirely that person’s own idea.',
  again: ['Who told you that I said that? I may have said that there are people who would say it, which is not the same thing, and I’d like it written down that it’s not.', 'It’s a brass ball with holes in, and it’s sold as a brass ball with holes in, for twelve asses, and what anybody does with it on a clear night is their own affair.', 'Would you mind standing on this side? I make no remark about my neighbour, or about what he has got on that table, or for how long.'],
  topics: [
    { ask: 'What will happen tomorrow?', say: 'The sun will come up, and I have it from the Prefect’s office that I’m allowed to tell you so. Beyond that, I should first want to know who sent you.', once: true },
    { ask: 'Is it true the stars rule us?', say: 'Certainly not, and I’ve signed a paper that says so. An officer came to watch me sign it, and I’ll only say that I was not in the least surprised when he told me his birthday.', once: true },
    { ask: 'Do you get on with him next to you?', say: 'I’ve nothing to say about his liver, except that he’s had it since the Nones. I used to read flies, in a small way, and I’ve had to give it up, as there are now more than anybody could honestly read.', once: true },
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
    leaf: { text: 'It’s the same leaf for everybody, and it says at the bottom that it’s the same leaf, so nobody can claim that they were told anything. One man comes back every day to say it was right.' },
  },
  bye: 'Goodbye.',
});

/** A paid hint (§7.2: a haruspex reading points at the next step of the tracked quest). It is the player's own journal, word for word, and he has no idea what it means. */
function haruspicy(c: DialogueContext): string {
  const q = c.game.quests;
  const id = q?.tracked;
  const next = id ? q!.objectives(id).find((o) => o.active && !o.done && !o.optional) : undefined;
  if (!next) return 'It is blank! …No, no, that is excellent, a blank is excellent! You may go home! It is still two denarii!';
  return `“${next.text}.” ${rotate(c, '_read', ['So it is written! All along the edge! What can it mean? No! Do not tell me!', 'Thirty years I have done this, and I have never seen one so clear! It is usually only “beware”!', 'It said the very same words to another man this morning! …Or was that you?'])}`;
}

const arruns = person({
  id: 'npc-arruns',
  priority: 60,
  flow: true,
  greet: 'Approach. This is the wisdom of the Etruscans, and it was old when Rome was a field. Shoo. It is yesterday’s liver, but that is of no importance! Shoo!',
  again: ['Stand to the east. The gods of good fortune dwell in the east! It is also out of the wind!', 'Do not point at it! My grandfather pointed at one, and he was in bed for a month!', 'Shoo. They signify nothing, the flies. Whatever that man with the ball may have told you! Shoo!'],
  topics: [
    { ask: 'How do you know what the marks mean?', say: 'My father had one in bronze, with the name of every god written in his own place. It was four hundred years old! And he lent it to a man at Placentia!', once: true },
    { ask: 'Is it ever wrong?', say: 'Never. Nine years ago it commanded me to flee from Rome, because of a terrible disaster! And I am still here, waiting for it!', once: true },
    { ask: 'What about the stars?', say: 'Stars. He has a ball. I asked him to his face what was in it, and he told me there was nothing in it. He admitted it! Shoo!', once: true },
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
  greet: 'Is that smoke? No. No, that’s meant to be there. Good morning, sixty-one, sixty-two, what would you like?',
  again: ['Has he gone past, the one with the bucket? Sixty-three. Is he coming back? He does sometimes come back!', 'Don’t talk to me, sixty-four, I’m not being rude, sixty-five, it’s only that if I lose it I’ve got to go down there and count them all again!', 'Sixty-six. That one’s caught a bit, underneath. It’s still bread. Sixty-seven!'],
  topics: [
    { ask: 'What are you counting?', say: 'Sacks. A hundred measures a day for three years, and they make you a citizen, it’s the emperor’s own rule! I’ve four months to go, and, oh, no, what did I say? Seventy? Did I say seventy?', once: true },
    { ask: 'Who’s the one with the bucket?', say: 'Restitutus, from the fire watch, and he’s a very nice man, he’s always so cheerful, and he’s put my oven out twice. “Better safe,” he says. He gets his whole arm in!', once: true },
    { ask: 'Couldn’t you ask him to stop?', say: 'I give him a loaf every morning, so that he’ll go round by the other street, and he takes it, and he thanks me, and he says, “See you tomorrow!”', if: (c) => !!c.memory['_once:t1'], once: true, effects: (c) => c.setFlag('baker-loaf', true) },
    { ask: 'Could a gladiator’s mother have a look at your oven?', say: 'Can he lift a sack? Can he? Then he’s a baker. He can be a baker all day long, if he likes! What time does he get up?', if: (c) => c.flag('pullus-oven') === 'asked', effects: (c) => c.setFlag('pullus-oven', 'yes') },
    { ask: 'He’ll be a citizen too, in the end.', say: 'He only has to stand about for six years. With a bucket. I’d do that. I’d do it now, I’d hold two buckets!', if: (c) => !!c.memory['_once:t1'], once: true },
  ],
  trade: { ask: 'I’d like some bread.', service: 'barter' },
  haggleSay: {
    pass: 'Take it, take it. It only counts if it goes out of the door!',
    fail: 'No, no, I’ve worked it all out, to the loaf, and now you’ve said a different number and I’ve got to work it all out again!',
    done: 'We did that once today, and I lost my place, and I was at eighty!',
  },
  bye: 'Goodbye.',
});

const fadia = person({
  id: 'npc-fadia',
  flow: true,
  greet: 'Don’t tell me, don’t tell me. Mules, and the Capena Gate, and somebody else’s breakfast, and you didn’t get any of it, you poor thing. Come in, and don’t touch the stoppers.',
  again: (c) => {
    const w = c.game.sky?.weather?.state;
    if (w === 'rain' || w === 'storm') return 'Oh, wet wool, no, no, stand by the door, would you, dear, you’re getting into the nard, and it’s sixteen denarii, and it never comes out.';
    if (todaysFestivals(c.game).includes('fest-mercuralia')) return 'I’ve been to the spring, I’m soaked, and he’s let me off the whole year, so I can tell you anything I like till about noon. It’s all real! It’s straight from India, every drop!';
    return rotate(c, '_again', ['That’s the same tunic, isn’t it, dear? And you’ve been near a goat, and somebody you live with does a lot of frying.', 'You’ve come from the fuller’s, haven’t you? Don’t sit on anything, not the cushion, dear, just stand there where there’s a bit of air.', 'Quick, shut the door, there’s one trying to get in! That’s Licinia’s! They’re all of them Licinia’s!']);
  },
  topics: [
    { ask: 'Is that real nard?', say: 'You’ve a nose, haven’t you? Most people don’t ask. Come round here, and I’ll tell you, dear, because I can see that you’re discreet: it’s been two years on the same shelf as some.', once: true },
    { ask: 'Licinia says these are your bees.', say: 'They come in here off her violets, and they walk about all over my stoppers, and they go home smelling of sixteen denarii, and then she sells the honey! And she says I should be grateful!', once: true },
    { ask: 'What are you writing?', say: 'It’s for the fifteenth, dear. You splash yourself at Mercury’s spring and he forgives you what you’ve told the customers, and I like to write it all out for him. I’ve only got as far as March.', if: (c) => !todaysFestivals(c.game).includes('fest-mercuralia'), once: true },
    { ask: 'Why aren’t you speaking to the barber?', say: 'I sold him rose oil, lovely stuff, two denarii the flask, for after a shave. And I went past last week, and I thought, I know that smell, and he was frying an egg in it!', once: true },
  ],
  trade: { ask: 'What do you stock?', service: 'barter' },
  haggleSay: {
    pass: 'Oh, go on, then, dear, that’s what it really costs. Now I’ll have to find where I wrote the other one, and cross it out.',
    fail: 'I can’t, dear, I really can’t, and I can tell that you’ve got it on you. Silver’s got a smell, it’s like a wet spoon.',
    done: 'We’ve had that talk once today, dear, and I’ve no room left on the page.',
  },
  bye: 'Goodbye.',
});

const dama = person({
  id: 'npc-dama',
  flow: true,
  greet: 'It’s four asses for the bed, or eight to yourself. Not that door, that’s the mule! …Sorry, he does that every time. Four asses.',
  again: ['You again! Was it the fleas or the singing? Quiet, up there! There you are, they’ve started already.', 'Don’t sit at that table, they’re waiting to hear how it ends. Who’s had the lid of this pot? Sextus! Has it got a lid on it, or hasn’t it?', 'If anybody asks, I’m full. For you there’s room. Whose boots are those? Well, get them off the table!'],
  topics: [
    { ask: 'That carter’s telling them about the murder.', say: 'They buy him a cup to hear how it ends, so he’s stopped telling them how it ends, and he’s had nine since noon. Dromo! Not on the floor!', if: (c) => completed(c, 'mq-01-madida-capena'), once: true },
    { ask: 'What’s it like here on a race day?', say: 'Full by dawn. I let them sleep on the stairs, and I charge for the stairs, and then the ones at the top can’t get down, and they shout, and I shout. Get off that, it’s only just been mended!', once: true },
  ],
  trade: { ask: 'What have you got to eat and drink?', service: 'barter' },
  haggleSay: {
    pass: 'Go on, then. Only have it with your back to them, or they’ll all want it. No, not you, Gaius! You’ve had yours!',
    fail: 'That’s the price on race days, and there’s always a race. Shut that door!',
    done: 'We’ve done that once today. Drink up. Who is that singing?',
  },
  news: 'Anything new?',
  choices: [{ text: 'A room for the night. (4 as.)', goto: 'room', effects: (c) => c.openService('rent') }],
  nodes: { room: { text: 'Up the stairs, on the left. There’s a man in it, but he’s going. You are going, aren’t you, Gaius? Yes. He’s going.', end: true } },
  bye: 'Goodbye.',
});

const hermogenes = person({
  id: 'npc-hermogenes',
  flow: true,
  greet: 'My dear friend! Sit down, sit down. You look as if you could do with some money. I was only thinking, just now, how well it would suit you.',
  again: ['There you are! I’ve kept the chair warm. I had a man in it an hour ago, but he’s gone to ask his brother.', 'Have a fig, they’re a present. That’s one fig. No, no, I only write it down so that I remember who my friends are.', 'How’s the family? Have you got one? You could have a very nice one, on two hundred.'],
  topics: [
    { ask: 'What do you charge on a loan?', say: 'One in the hundred, every month, it’s what the law allows. But don’t let’s talk about the end of it. Let’s have the beginning first. I’ve never seen anybody unhappy at the beginning.', once: true },
    { ask: 'Do you lend to soldiers?', say: 'I love soldiers! I gave a boy fifty this morning, and he cried, and he’s off to the Danube on the Ides. I said, now, you write to me. I do need him to write to me.', once: true },
    { ask: 'You look tired.', say: 'I was up all night with a friend. He can’t pay, poor man. So I sat with him. I sat on his step, and I said through the door, I’m not going anywhere.', once: true },
    { ask: 'Did he open the door?', say: 'He went out by the window! From the second floor, and he’s sixty! I sent him some figs.', if: (c) => !!c.memory['_once:t2'], once: true },
    { ask: 'Do senators borrow money?', say: 'Never! They have a friend. That box there’s all little notes from them, to their friend. I read them when I’m low.', once: true },
  ],
  trade: { ask: 'I have valuables to sell.', service: 'barter' },
  haggleSay: {
    pass: 'For you? Oh, go on. Don’t thank me, I shall only want to do it again.',
    fail: 'Now, that hurt. No, no, don’t you worry about me. It’s gone up.',
    done: 'We’ve had all that once today, dear friend. Come tomorrow. I’ll have got over it.',
  },
  // The Parthian drachm (mq-06, The Purse).
  choices: HERMOGENES_SACCULUS.choices,
  nodes: HERMOGENES_SACCULUS.nodes,
  bye: 'Goodbye.',
});

const tychicus = person({
  id: 'npc-tychicus',
  flow: true,
  greet: 'If I may. Would you be so very good as to stand there a moment, with your arms out? Thank you. You’re almost exactly his height. He was better in the chest, if you’ll forgive me.',
  again: ['Might I trouble you again? Arms out. Thank you so much. That was a pin, I do apologise.', 'Do forgive my mentioning it, but there is rather more of you than there was of him. If you’d be so kind as to breathe out, and to stay out.', 'His son has been in again, a charming man. I had the pleasure of telling him tomorrow. I had the same pleasure yesterday.'],
  topics: [
    { ask: 'Whose height?', say: 'The late Antistius, on the Caelian. He is to be buried in it tomorrow. He never cared to wear one, if I may say so. He used to send his brother.', once: true },
    { ask: 'How do I look?', say: 'It hangs beautifully on you. It also hung beautifully on the chair.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'Can anybody buy a toga?', say: 'Anybody at all may buy one, and welcome. It’s only the going outside in it. If you’re not a citizen, or it’s a stola and you’re not somebody’s wife, might I suggest that you keep it in the bag?', once: true },
    { ask: 'You were shut early last night.', say: 'We were counting the stock. …In the dark, yes, how very observant of you. One or two friends had brought their own lamps, and there was a little singing, to keep the count.', once: true },
  ],
  trade: { ask: 'Show me what you have.', service: 'barter' },
  haggleSay: {
    pass: 'With pleasure. It’s the least I can do, after the use of your shoulders.',
    fail: 'I’m desolated, but no. The late Antistius never mentioned money at all. Such a gentleman.',
    done: 'We did have that conversation, didn’t we, earlier? I so enjoyed it.',
  },
  bye: 'Goodbye.',
});

export default [euhodus, chreste, philetus, demetrius, tryphon, cerdo, zethus, fortunata, cerinthus, zenon, arruns, philadelphus, fadia, dama, hermogenes, tychicus];
