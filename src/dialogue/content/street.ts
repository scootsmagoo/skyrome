/**
 * The people of the golden path (src/npc/content/corridor.ts), from the beggar under the Capena
 * arch to the garlands on the Vicus Tuscus. Each is in the middle of one small thing when you
 * arrive, and several are in the middle of the same thing from the other side
 * (docs/design/story-street-2026-12.md):
 *
 *   the cow on the sixth floor     Sabinus → Postumius (and Lurco and Juvenal, in romans.ts)
 *   the goat and the book          Chaerea ↔ Dorcas, Aufidia pays for the lessons
 *   the shoe                       Latinus lost it, Niger was paid with it
 *   the fig leaves                 Caunea ↔ Niger
 *   the wall                       Lucrio ↔ Sabellus
 *   the heap                       Gaudens, the next sweeper, and Cornix's cart in the way
 *
 * Flags: cow-known, cow-told · goat-ill, goat-vinegar · aufidia-fees ('told' | 'kept'), chaerea-unpaid ·
 * latinus-shoe ('bought' | 'returned') · fig-leaf ('asked' | 'offered' | 'done') · cornix-wheel ·
 * chair-capito ('told' | 'done') · trophimus-ask. Node ids quests may care about: npc-capito 'sawIt' (a witness to the ambush, and a
 * second source of the "hooded fighter" clue).
 */
import { completed, columnEve, hourNow, lemuriaWindow, notStarted, origin, rotate, stage } from '../../content/talk';
import { between } from '../../content/hours';
import { person, sees } from '../../content/people';
import type { DialogueContext } from '../types';

const MQ1 = 'mq-01-madida-capena';
const AS = 1 / 16;
const buy = (c: DialogueContext, price: number, item: string, count = 1) => {
  if (c.pay(price)) c.giveItem(item, count);
};
const raining = (c: DialogueContext) => {
  const w = c.game.sky?.weather?.state;
  return w === 'rain' || w === 'storm';
};

/** He sits on the ground all day: he knows people by their feet. */
const capito = person({
  id: 'npc-capito',
  greet: (c) =>
    origin(c) === 'veteranus'
      ? 'You walk like the army. Have you got an as? I was in the Thirteenth.'
      : origin(c) === 'dacus'
        ? 'Have you got an as? You’re a Dacian. No, you’re all right. I’ll ask the next one.'
        : 'Have you got an as? It doesn’t have to be a good one.',
  again: ['Have you got an as?', 'It’s the left knee. It’s bad when there’s wind.', 'Is there anybody coming with a basket?'],
  topics: [
    { ask: '(Give him an as.)', say: 'That’s kind. That’s today’s bread.', if: (c) => c.denarii() >= 1 / 16, effects: (c) => { c.pay(1 / 16); c.changeDisposition(8); } },
    // Asked the other way round, he takes you at your word.
    { ask: 'Have you got an as?', say: 'Me? …Is it as bad as that? Go on, then. That’s a lend.', if: (c) => !c.flag('capito-lent'), effects: (c) => { c.setFlag('capito-lent', 'owing'); c.receive(1 / 16); } },
    { ask: '(Give him back his as.)', say: 'I’d forgotten about that. I hadn’t, really.', if: (c) => c.flag('capito-lent') === 'owing' && c.denarii() >= 1 / 16, effects: (c) => { if (c.pay(1 / 16)) { c.setFlag('capito-lent', 'paid'); c.changeDisposition(8); } } },
    { ask: 'Did you know him, the man who was killed?', say: 'That was Helpis’s boy. He always stopped. He said there was room at theirs, if I was ever stuck. I’ve been meaning to go round. It’d be eight years.', if: (c) => completed(c, MQ1), once: true },
    { ask: 'Did you see what happened here this morning?', say: 'I got in behind the wall and kept my head down. I saw feet. One of them had no shoes on, and he went by me on his toes, off towards the Circus.', if: (c) => completed(c, MQ1) || stage(c, MQ1) === 'dying', effects: (c) => c.setFlag('clue-hooded-fighter', true), once: true },
    { ask: 'How long have you been sitting here?', say: 'Since the wife’s sister got married and they needed the bed. Eight years? It’s dry this side, if you don’t lean back.', once: true },
    { ask: 'What did the army give you?', say: 'A chair. No, they did, a folding one, when I came out. My brother-in-law’s got it.', once: true },
    { ask: 'Does it always leak?', say: 'It’s worse in winter.' },
  ],
  bye: 'Goodbye.',
});

const gaudens = person({
  id: 'npc-gaudens',
  flow: true,
  greet: 'It comes off the fourth floor, mostly. Watch that one, it’s wet.',
  again: (c) =>
    c.flag('chair-capito') === 'told'
      ? (c.setFlag('chair-capito', 'done'), 'It was his chair! He sat down in it, and with that knee he couldn’t get up again. It took two of us. So I’m sitting on it till he’s better.')
      : rotate(c, '_again', [
      raining(c) ? 'It’s heavier in the rain. It goes further, though.' : 'Can you lift your foot? …Thank you.',
      'That heap was over there when I went for my bread.',
      'Don’t stand on the crack, please. People will think it’s one heap.',
    ]),
  topics: [
    { ask: 'Why are you pushing it over there?', say: 'That side’s Syrus’s. It’s his from the crack.', once: true },
  ],
  choices: [
    { text: 'He’s pushing it back.', if: (c) => !!c.memory['_once:t0'], once: true, goto: 'back' },
    { text: 'What’s the best thing that ever came down?', once: true, goto: 'chair' },
    { text: 'An old soldier under the gate lost a chair like that.', if: (c) => !!c.memory.chair && !c.flag('chair-capito'), goto: 'capito' },
    { text: 'You must sweep up a lot of beans, these nights.', if: (c) => lemuriaWindow(c) && notStarted(c, 'misc-lemuria-fabae'), once: true, goto: 'beans' },
  ],
  nodes: {
    back: { text: 'He does that.', next: 'back2' },
    back2: { text: (c) => (c.flag('cornix-wheel') ? 'The rubbish cart got through, now that marble’s moved. It took mine and left his. He hasn’t looked at me since.' : 'The cart’s meant to take it. The cart can’t get by, there’s a man up there with a wheel off. So it’s his or it’s mine.') },
    chair: { text: 'A chair. It was a good one, it folds. It’s got a number burned on the bottom, thirteen. If the aedile’s man asks, it broke.', effects: (c) => { c.memory.chair = true; } },
    capito: { text: 'Did he? What floor’s he on?', choices: [{ text: 'He lives under the gate.', goto: 'capito2' }] },
    capito2: { text: 'It can’t have come off him, then. …I’ll go down and ask.', effects: (c) => { c.setFlag('chair-capito', 'told'); } },
    beans: { text: 'Every doorstep. They throw them out for the dead at midnight and I have them by breakfast. All but Florus’s, the cooper, down in the Velabrum. He throws nine handfuls, and I’ve never swept up one.' },
  },
  bye: 'Goodbye.',
});

const mancinus = person({
  id: 'npc-mancinus',
  flow: true,
  greet: 'We’re just off.',
  again: ['We’re off in a minute.', 'He moved an ear, before you came.', 'Don’t stand in front of him, he’ll think that’s why.'],
  topics: [
    { ask: 'Where are you going?', say: 'The Esquiline. My customers are up there. He stopped here for a rest, six years ago in March.', once: true },
    { ask: 'What have you been selling them since?', say: 'Nothing. I’ve got customers here now. I should think the Esquiline ones are cold.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'How do you get home at night?', say: 'Oh, he’ll go home. He goes home like a horse.', if: (c) => !!c.memory.pulled, once: true },
    { ask: 'Is it all right indoors, charcoal?', say: 'With a shutter open. They don’t, it lets the warm out. I lost a whole second floor two winters ago, on the Vicus Longus. Five of them, in their beds. I tell everybody now.', once: true },
  ],
  choices: [{ text: '(Pull the donkey.)', if: (c) => !c.memory.pulled, goto: 'pull' }],
  nodes: {
    pull: sees('You pull. The donkey leans the same way, to help, and stays where it is.', 'pull2'),
    pull2: { text: 'He likes you. He sat down on the last one.', effects: (c) => { c.memory.pulled = true; } },
  },
  bye: 'Goodbye.',
});

const epagathus = person({
  id: 'npc-epagathus',
  flow: true,
  greet: (c) => (columnEve(c) ? 'What does that look like to you? The lamp. Say the first thing you think of.' : 'It’s got pictures going round it! The real one! Nobody said. Mine are all plain.'),
  again: (c) =>
    columnEve(c)
      ? rotate(c, '_again', ['It’s clearer from the side.', 'Two more people have laughed. One of them was a priest.'])
      : rotate(c, '_again', ['I’m telling people it’s the back.', 'I’ve started scratching some soldiers on with a nail. It’s two hundred lamps.']),
  topics: [
    { ask: 'It’s the Column.', say: 'Thank you! It is. It’s the Column, and that’s him, standing on the top. I had them made before anybody could see it, from a man who’d met a mason.', if: columnEve, once: true },
    { ask: 'I’d rather not say.', say: 'A lady wouldn’t say yesterday. Then she bought six.', if: columnEve, once: true },
    { ask: 'How many have you got?', say: 'I had two hundred made. I’ve got a hundred and ninety-four.', if: columnEve, once: true },
    { ask: 'Buy a lamp. (1 as.)', say: (c) => rotate(c, '_lamp', ['That’s a gladiator, he’s plain enough. Oil in the top. I’ve wrapped it, but only because it’s clay.', 'Same again? You’re not dropping them, are you?']), if: (c) => c.denarii() >= AS, effects: (c) => buy(c, AS, 'lucerna') },
    { ask: 'Do you do well on the ghost nights?', say: 'Not on the night. They’ve every lamp in the house lit already. It’s next morning, when they’ve run about in the dark and trodden on them.', if: lemuriaWindow, once: true },
  ],
  bye: 'Goodbye.',
});

const cornix = person({
  id: 'npc-cornix',
  flow: true,
  greet: 'If you’re going to say it’s the wheel, I know it’s the wheel.',
  again: (c) => (c.flag('cornix-wheel') ? 'I’m going. I’m only letting my hands stop shaking.' : rotate(c, '_again', ['That’s eleven now. One of them had never seen a cart.', 'It was only the one wheel when I started.'])),
  topics: [
    { ask: 'It’s the wheel.', say: 'Nine. That’s nine people.', if: (c) => !c.flag('cornix-wheel'), once: true },
    { ask: 'What have you got in there?', say: (c) => (columnEve(c) ? 'A foot. Marble, the left. The rest of him went up to the new Forum on the Nones. He’s being looked at by the emperor tomorrow, and he’s standing on a brick.' : 'A foot. Marble, the left. The rest of him’s up at the new Forum. The emperor walked right past him, and he was standing on a brick.'), once: true },
    { ask: 'I thought carts had to be out by sunrise.', say: 'I came in at night, like it says. It’s not my fault it got light.', once: true },
    { ask: 'Do you know a carter called Dromo?', say: 'He passed me at the milestone that morning. His mules were running. I’ve known those mules nine years and I didn’t think they’d been told how.', if: (c) => completed(c, MQ1), once: true },
  ],
  choices: [{ text: '(Get your shoulder under the axle.)', if: (c) => !c.memory.wheelDone && !c.flag('cornix-wheel'), check: { skill: 'athletics', difficulty: 10, pass: 'lifted', fail: 'dropped' } }],
  nodes: {
    lifted: { speaker: 'narrator', text: 'The cart comes up. The wheel goes on. Neither of you says anything until the pin is in.', effects: (c) => { c.receive(2); c.memory.wheelDone = true; c.setFlag('cornix-wheel', true); }, next: 'lifted2' },
    lifted2: { text: 'That’s two denarii, it’s what the fine would have been. Only don’t say you lifted it by yourself. I’ve been telling everybody it can’t be done.' },
    dropped: sees('The cart comes up a hand’s breadth, and goes down again. Something inside it breaks off and rolls.', 'dropped2'),
    dropped2: { text: 'How many toes does he want, do you think? From below?' },
  },
  bye: 'Goodbye.',
});

const PRAYERS: Record<string, string> = {
  money: 'Money. That’s forty-one, for money.',
  life: 'With the knees, or without? There’s a man on the Vicus Longus who only said “a long life”, and he’s in here every week now to ask about it.',
  nothing: '“Nothing.” …You’d be surprised how many get it.',
};

const trophimus = person({
  id: 'npc-trophimus',
  flow: true,
  greet: 'You don’t have to give your name. Just what it’s for.',
  again: (c) => {
    const asked = c.flag('trophimus-ask');
    if (asked === 'money' || asked === 'life') return rotate(c, '_again', ['Did you get it? …I’ll put “not yet”.', 'Still “not yet”? I’ll leave a space.']);
    return rotate(c, '_again', ['Another cough this morning. That’s five.', 'Mind the ink.']);
  },
  topics: [
    { ask: 'What are you writing?', say: 'What people ask them for. I thought, if somebody wrote it down, we’d know how often it works.', once: true },
    { ask: 'And how often does it work?', say: 'Hierax to win the race, nineteen people. Aquilo to win the same race, nineteen. So that was no help. The coughs are doing well.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'How do I ask them for something?', say: 'Go up to the altar, put your hand out, and say it so I can’t hear. Once a day. They don’t like to be kept at.', once: true },
  ],
  choices: [
    { text: 'Put me down for something.', if: (c) => !c.flag('trophimus-ask'), goto: 'ask' },
  ],
  nodes: {
    ask: {
      text: 'Go on.',
      choices: [
        { text: 'Money.', goto: 'wrote', effects: (c) => c.setFlag('trophimus-ask', 'money') },
        { text: 'A long life.', goto: 'wrote', effects: (c) => c.setFlag('trophimus-ask', 'life') },
        { text: 'It’s for somebody who’s died.', goto: 'name', effects: (c) => c.setFlag('trophimus-ask', 'name') },
        { text: 'Nothing. I was only passing.', goto: 'wrote', effects: (c) => c.setFlag('trophimus-ask', 'nothing') },
      ],
    },
    wrote: { text: (c) => PRAYERS[String(c.flag('trophimus-ask'))] ?? PRAYERS.nothing },
    name: {
      text: 'What was the name?',
      choices: [
        { text: 'Festus.', if: (c) => completed(c, MQ1), goto: 'festus' },
        { text: 'I’d sooner not say it.', goto: 'noname' },
      ],
    },
    festus: { text: (c) => (c.flag('helpis-told') ? 'He’s down already. There was a woman, first thing. She did the lamp as well, I hadn’t to touch it.' : 'Festus. I’ve put it on a line by itself.') },
    noname: { text: 'That’s all right. They’ll know who’s meant.' },
  },
  bye: 'Goodbye.',
});

const latinus = person({
  id: 'npc-latinus',
  flow: true,
  greet: 'Have you seen a shoe? A left one, yellow. I can’t do the husband without it.',
  again: (c) =>
    c.flag('latinus-shoe') === 'returned'
      ? rotate(c, '_again', ['Are you stopping? I could do with a wife.', 'They laughed this morning. A man had to sit down on the kerb.'])
      : rotate(c, '_again', ['Any shoe?', 'I tried it with a sandal. They said it wasn’t the same.']),
  topics: [
    { ask: 'What’s the husband?', say: 'He comes home, and he finds a man’s shoe under the bed. That’s all it is. They used to cry laughing. Since the Nones he’s been looking under the bed and there’s nothing there, and they say it’s got very sad.', if: (c) => c.flag('latinus-shoe') !== 'returned', once: true },
  ],
  choices: [
    { text: '(Throw him an as.)', if: (c) => c.denarii() >= AS, goto: 'husband', effects: (c) => { c.pay(AS); c.changeDisposition(4); } },
    { text: 'Can you do the emperor?', once: true, goto: 'trajan' },
    { text: 'Is this it?', if: (c) => c.flag('latinus-shoe') === 'bought', goto: 'shoe' },
  ],
  nodes: {
    husband: sees((c) =>
      c.flag('latinus-shoe') === 'returned'
        ? 'He comes home. He whistles. He bends down to take off his shoes, and there are three. Somebody at the back is already gone.'
        : 'He comes home. He looks under a bed that isn’t there, for a long time. A woman at the front says, “Poor man.”'),
    trajan: sees('He stands up straight, sneezes once, and wipes his nose on the back of his hand.', 'trajan2'),
    trajan2: { text: 'That’s him. That’s all he did. I was quite a long way back.' },
    shoe: sees('He takes it in both hands, and then he smells it.', 'shoe2'),
    shoe2: { text: 'Why’s it been with a sausage? …No. Stand there. Don’t do anything. You’re the wife.', effects: (c) => c.setFlag('latinus-shoe', 'returned'), next: 'play' },
    play: {
      speaker: 'narrator',
      text: 'He comes home. He whistles. He bends down, and he finds the shoe. He looks at you. So do eleven other people.',
      choices: [
        { text: 'It isn’t mine.', goto: 'notMine' },
        { text: 'It’s your shoe.', goto: 'yours' },
        { text: '(Look at the ceiling.)', goto: 'ceiling' },
      ],
    },
    notMine: { speaker: 'A woman in the crowd', text: 'That’s what I said!', next: 'laugh' },
    yours: sees('He looks at the shoe. He looks at his feet, and counts them. He is so relieved that he kisses you on both cheeks and goes to work.', 'laugh'),
    ceiling: sees('There isn’t a ceiling. Eleven people look up to see what you’re looking at, and he puts the shoe on his head and looks up as well.', 'laugh'),
    laugh: { text: 'Four asses! That’s your half. What are you doing tomorrow?', effects: (c) => { c.receive(4 * AS); c.changeDisposition(8); } },
  },
  bye: 'Goodbye.',
});

const caunea = person({
  id: 'npc-caunea',
  flow: true,
  greet: 'Don’t look round. Is he wrapping it in one of mine?',
  again: (c) => (c.flag('fig-leaf') === 'done' ? rotate(c, '_again', ['Have you had one of his? It’s pork!', 'He’s asked me if I’ve any bigger ones. Leaves.']) : rotate(c, '_again', ['Has he got one out now?', 'He picks the big ones. He thinks I don’t see.'])),
  topics: [
    { ask: 'Buy figs. (2 as.)', say: 'It’s twelve for two. I’ve given you thirteen, there’s one that’s moving.', if: (c) => c.denarii() >= 2 * AS, effects: (c) => buy(c, 2 * AS, 'ficus', 2) },
    { ask: 'He is, yes.', say: 'That’s fifteen since the Kalends. They’re off my baskets. They drop, and he’s there. Two asses for the sausage, and he tells people the leaf’s free!', if: (c) => !c.flag('fig-leaf'), once: true, effects: (c) => { c.memory.leaf = true; } },
    { ask: 'It’s only a leaf.', say: 'You ask him what he’d do without one. He’d have to hand it to them, that’s what. Hot.', if: (c) => !c.flag('fig-leaf'), once: true, effects: (c) => { c.memory.leaf = true; } },
    { ask: 'What would you take for them?', say: 'For the leaves? …An as each. That’s what I’d say, if he asked. He won’t ask.', if: (c) => !!c.memory.leaf && !c.flag('fig-leaf'), effects: (c) => c.setFlag('fig-leaf', 'asked') },
    { ask: 'He says you can have a sausage.', say: 'Does he? …In a leaf?', if: (c) => c.flag('fig-leaf') === 'offered', effects: (c) => c.setFlag('fig-leaf', 'done') },
    { ask: 'Is Caunea your name?', say: 'That’s the basket. It says they’re from Caunus. I’m Fulvia. No, don’t start, nobody’d know who you meant.', once: true },
    { ask: 'Are you for the Greens or the Blues?', say: 'It’s the same to me. They throw them at each other.', once: true },
  ],
  bye: 'Goodbye.',
});

const niger = person({
  id: 'npc-niger',
  flow: true,
  greet: 'It’s pork.',
  again: (c) => rotate(c, '_again', c.flag('fig-leaf') === 'done' ? ['She had two. She came back and had two.', 'Still pork.'] : ['Still pork.', 'My own brother did it this morning. The wink.']),
  topics: [
    { ask: 'Buy a sausage. (2 as.)', say: (c) => rotate(c, '_buy', ['There. The leaf’s free. …You’re looking inside it. It’s pork!', 'Mind, it spits.', 'Same again? See, you wouldn’t come back if it was cat.']), if: (c) => c.denarii() >= 2 * AS, effects: (c) => buy(c, 2 * AS, 'botulus') },
    { ask: 'No, but what’s in it?', say: 'Pork and pepper. And then they all go like this at me, with the one eye. What do they think I’ve got? I know the pig. I know the man who had the pig.', once: true },
    { ask: '(Wink.)', say: 'No! You see? I put up a board once that said PORK, and they came from the Aventine to have a look at it, and nobody’d eat.', if: (c) => !!c.memory['_once:t1'], once: true },
    { ask: 'Whose is the shoe?', say: 'A dog’s. She put it down there, took a sausage and went off. A big dog. I didn’t like to say it wasn’t enough.', if: (c) => !c.flag('latinus-shoe'), once: true },
    { ask: 'I’ll buy the shoe. (2 as.)', say: 'That’s what she had off me, so that’s fair. If she wants it back, I’m saying it was you.', if: (c) => !c.flag('latinus-shoe') && !!c.memory['_once:t3'] && c.denarii() >= 2 * AS, effects: (c) => { if (c.pay(2 * AS)) c.setFlag('latinus-shoe', 'bought'); } },
    { ask: 'She wants an as for every leaf.', say: 'An as! The sausage is only two! They fall on the floor! …Tell her she can have a sausage.', if: (c) => c.flag('fig-leaf') === 'asked', effects: (c) => c.setFlag('fig-leaf', 'offered') },
  ],
  bye: 'Goodbye.',
});

/** He writes it wrong and Sabellus won't rub it out until it's right. They are both there from h2 to h8. */
const lucrio = person({
  id: 'npc-lucrio',
  flow: true,
  greet: (c) => (between(hourNow(c), 'h1', 'h2') ? 'I’ve done it twice already, and nobody’s rubbed it out. You haven’t seen a man in blue?' : 'Does that look right to you? There’s something the matter with the end of it.'),
  again: ['That’s my third wall today.', 'I’m doing it bigger. Then it doesn’t matter so much.', 'He says there’s a rule. I said not on a wall there isn’t.'],
  choices: [{ text: '(Read the wall.)', once: true, goto: 'wall' }],
  topics: [
    { ask: 'I’m for the Greens.', say: 'Are you? Stand here, then, and when he looks, be more than one person.', effects: (c) => c.setFlag('circus-leaning', 'prasina'), if: (c) => c.flag('circus-leaning') !== 'prasina' },
    { ask: 'I’m for the Blues.', say: 'You can hold the chalk. I’m not letting you write.', effects: (c) => c.setFlag('circus-leaning', 'veneta'), if: (c) => c.flag('circus-leaning') !== 'veneta' },
    { ask: 'I just like the horses.', say: 'So does he. We don’t talk about it.', once: true },
    { ask: 'What if he stopped rubbing it out?', say: 'Then there’d be no room. …He’s not ill, is he? He looked all right.', once: true },
  ],
  nodes: {
    wall: { speaker: 'narrator', text: 'GREENS WINN, in letters as high as your knee.', choices: [{ text: 'There’s an N too many.', goto: 'spell' }, { text: 'It looks fine to me.', goto: 'fine' }] },
    spell: { text: 'That’s what he said. I thought he was only saying it because he’s Blue.' },
    fine: { text: 'Then I’m telling him so, and I’m telling him who said it.' },
  },
  bye: 'Goodbye.',
});

const sabellus = person({
  id: 'npc-sabellus',
  flow: true,
  greet: (c) => (hourNow(c) >= 13.18 && hourNow(c) < 14.37 ? 'He’s gone home. I might leave it up tonight. It’s not a bad G, that.' : 'I’m waiting for him to spell it. I’m not rubbing it out till it’s right.'),
  again: ['He’s got one N off. It’s the wrong one.', 'My rag’s green. You can’t get it out.', 'Have you seen the letters on the other side? No, you can’t, I did them. I mean I did them off.'],
  topics: [
    { ask: 'Why does it matter how he spells it?', say: 'Because I’m the one they see, with the rag. They’ll think it’s me that can’t.', once: true },
    { ask: 'Why don’t you write one of your own?', say: 'I did, in March. BLUES WIN. He didn’t rub it out. He just stood there and looked at it. I had to do it myself in the end.', once: true },
    { ask: 'I’m for the Blues.', say: 'Good. There’s nothing to do. You only have to mind, that’s all, when they lose.', effects: (c) => c.setFlag('circus-leaning', 'veneta'), if: (c) => c.flag('circus-leaning') !== 'veneta' },
    { ask: 'I’m for the Greens.', say: 'Are you? Can you spell?', effects: (c) => c.setFlag('circus-leaning', 'prasina'), if: (c) => c.flag('circus-leaning') !== 'prasina' },
    { ask: 'I just like the horses.', say: 'There’s one of theirs, a grey, the near-side trace. I’d never say it to him.', once: true },
  ],
  bye: 'Goodbye.',
});

const unpaid = (c: DialogueContext) => !!c.flag('chaerea-unpaid') && !c.flag('aufidia-fees');

const chaerea = person({
  id: 'npc-chaerea',
  flow: true,
  greet: '“And the tired men ran for the nearest beach.” Good. Again, from “tired”.',
  again: (c) => (c.flag('aufidia-fees') === 'told' && !c.memory.paidSaid ? ((c.memory.paidSaid = true), 'I was paid! He counted it out in front of the class. His wife was standing behind him.') : rotate(c, '_again', ['“…the nearest beach.” Good. And once more.', 'Quietly, please. Half of them are asleep and it’s the better half.'])),
  choices: [
    { text: 'And what happens after the beach?', once: true, goto: 'beach' },
    { text: 'The goat’s not well.', if: (c) => c.flag('goat-ill') === true && !c.flag('goat-vinegar'), goto: 'ill' },
  ],
  topics: [
    { ask: 'Couldn’t you buy another copy?', say: 'With eight asses a month? And I’ve not seen that since January, from most. One pays me in eggs. One says his father’s dead, and I get my bread from his father.', if: (c) => !!c.memory.goat, once: true, effects: (c) => c.setFlag('chaerea-unpaid', true) },
    { ask: 'Was there any milk this morning?', say: 'There was a jar on the step. Nobody’s said anything about it, and I’m not going to be the first.', if: (c) => c.flag('goat-vinegar') === 'given', once: true },
  ],
  nodes: {
    beach: { text: 'They have dinner.', choices: [{ text: 'And after dinner?', goto: 'dinner' }] },
    dinner: { text: 'It’s… a long dinner. There’s venison. They wash up.', next: 'boy' },
    boy: { speaker: 'A boy on the bench', text: 'A goat ate the rest, sir. In March.', next: 'boy2' },
    boy2: { text: 'Thank you, Lucius. Half of book one! I’d put it on that wall for as long as it takes to sneeze. She wants paying for the goat.', effects: (c) => { c.memory.goat = true; c.setFlag('goat-ill', true); } },
    ill: { text: 'How not well? …Vinegar in her water. A little. My father kept goats. You needn’t say who told you.', effects: (c) => c.setFlag('goat-vinegar', 'told') },
  },
  bye: 'Goodbye.',
});

const sabinus = person({
  id: 'npc-sabinus',
  flow: true,
  greet: 'Mind out, I’m full. That’s nine jars today to the one door.',
  again: (c) =>
    c.flag('cow-told') && !c.memory.staff
      ? ((c.memory.staff = true), 'There’s an old man up there with a bent stick. He’s asking her to say it again.')
      : rotate(c, '_again', [raining(c) ? 'It’s running down the walls, look at it, and they still want it carried up.' : 'That’s ten.', 'Is it noon? It’s only my knees that think it’s noon, then.']),
  choices: [{ text: 'Who drinks nine jars of water?', if: (c) => !c.flag('cow-known'), goto: 'cow' }],
  topics: [
    { ask: 'Could I have a drink?', say: (c) => rotate(c, '_drink', ['It’s from the Marcia. It’ll make your teeth hurt. …I need the cup back.', 'Go on, then. It’s one less for upstairs.']), effects: (c) => c.giveItem('aqua') },
    { ask: 'How is she?', say: 'She’s found the window. She looks out. People wave.', if: (c) => !!c.flag('cow-known') && !c.flag('cow-told'), once: true },
    { ask: 'Do you go up every stair in the street?', say: 'All but the widow Prima’s, by the Vicus Tuscus. I put my hand on the wall there and my fingers went in. I leave hers at the bottom now, and she comes down for it.', if: (c) => notStarted(c, 'misc-insula-nutans'), once: true },
  ],
  nodes: {
    cow: { text: 'Sextus, on the sixth floor. It’s not him. He’s got a cow up there.', choices: [{ text: 'How did he get a cow up six floors?', goto: 'cow2' }, { text: 'What does he want with a cow?', goto: 'cowMilk' }] },
    cowMilk: { text: 'Milk. She’s never had a calf, so there isn’t any. He’s waiting.', next: 'cow2' },
    cow2: { text: 'She was a calf. He carried her up in March. And now she’s a cow, and she’s seen the stairs, and she won’t.', next: 'cow3' },
    cow3: { text: 'He’s told the landlord it’s his mother-in-law. So the landlord’s put the rent up.', effects: (c) => c.setFlag('cow-known', true) },
  },
  bye: 'Goodbye.',
});

const dorcas = person({
  id: 'npc-dorcas',
  flow: true,
  greet: 'Stand still. …No, you’re all right, I was talking to her.',
  again: (c) => (c.flag('goat-vinegar') === 'given' ? rotate(c, '_again', ['Eat your hay. …She’s much better.', 'Leave that alone, it’s somebody’s. …Not you.']) : rotate(c, '_again', ['Don’t pull. …She’s pulling.', 'Come away from there. …She can’t read, she just likes the taste.'])),
  topics: [
    { ask: 'A cup of milk, please.', say: (c) => (c.flag('goat-vinegar') === 'given' ? 'Drink it here, I want the cup. The first jar went to somebody this morning. It doesn’t matter who.' : 'She’s not giving any. She’s been off colour since the book.'), effects: (c) => { if (c.flag('goat-vinegar') === 'given') c.game.player?.sheet?.vitals?.restore('stamina', 30); else c.memory.book = true; } },
    { ask: 'What book?', say: 'The schoolmaster’s. He left it on a wall, where anybody could eat it. He wants paying for it, and I want paying for her. It had ink on it!', if: (c) => !!c.memory.book && c.flag('goat-vinegar') !== 'given', once: true, effects: (c) => c.setFlag('goat-ill', true) },
    { ask: 'How much of it did she eat?', say: 'The end. He should be glad it wasn’t the beginning, or he’d not know who anybody was.', if: (c) => !!c.memory['_once:t1'], once: true },
  ],
  choices: [{ text: 'Try vinegar in her water. Only a little.', if: (c) => c.flag('goat-vinegar') === 'told', goto: 'vinegar' }],
  nodes: {
    vinegar: {
      text: 'Who says?',
      choices: [
        { text: 'Somebody whose father kept goats.', goto: 'who' },
        { text: 'The schoolmaster.', goto: 'who' },
      ],
    },
    who: { text: 'Him? …He never said his father kept goats. He just stood there and shouted at us in Greek.', effects: (c) => { c.setFlag('goat-vinegar', 'given'); c.changeDisposition(5); } },
  },
  bye: 'Goodbye.',
});

const postumius = person({
  id: 'npc-postumius',
  flow: true,
  greet: 'Don’t say any— That’s done it. No, it was me. It still counts.',
  again: (c) => (c.flag('cow-told') ? rotate(c, '_again', ['I’ve been up. A hundred and twelve steps. She looked straight at me.', 'I’ve written to the other augurs. One of them’s written back to ask if I’m well.']) : rotate(c, '_again', ['No. …No, it’s gone behind the hill.', 'I’d just got the left side quiet.'])),
  topics: [
    { ask: 'What are you waiting for?', say: 'An eagle, from the left, in silence. Any noise and I have to begin again. I began at the second watch. Then there was a man with a wheel.', once: true },
    { ask: 'Has it ever come?', say: 'I’ve had thirty years of this, and it’s been pigeons. They must be from somebody. I’ve written every one of them down.', if: (c) => !!c.memory['_once:t0'], once: true },
  ],
  choices: [
    { text: 'Did you see the hawk, at the Column?', if: (c) => completed(c, 'mq-04-columna'), once: true, goto: 'hawk' },
    { text: '(Stand still and say nothing.)', if: (c) => !c.memory.stood && !c.flag('cow-told'), goto: 'still' },
    { text: '(Ask his slave, quietly.)', once: true, goto: 'slave' },
    { text: 'There’s a cow on the sixth floor, up the road.', if: (c) => !!c.flag('cow-known') && !c.flag('cow-told'), goto: 'cow' },
  ],
  nodes: {
    hawk: { text: (c) => `I was here. I’ve stood here for thirty years, and it goes over there.${c.flag('hawk-saw') === 'lamb' ? ' With a lamb!' : c.flag('hawk-saw') === 'east' ? ' And east! It must have gone right past me.' : ''}` },
    slave: { speaker: 'His slave', text: 'He had one at the first hour. It was a kite, but he was so pleased I left it.' },
    still: { speaker: 'narrator', text: 'The three of you look at the sky. A long time goes by, on the left.', choices: [{ text: '(Go on saying nothing.)', goto: 'still2' }, { text: 'Is that something?', goto: 'spoke' }] },
    still2: { speaker: 'narrator', text: 'A pigeon.', choices: [{ text: '(Say nothing.)', goto: 'still3' }, { text: 'It’s a pigeon.', goto: 'spoke2' }] },
    still3: { text: 'You didn’t say it. Everybody says it. …That’s the longest I’ve had since the consulship of Sura.', effects: (c) => { c.memory.stood = true; c.changeDisposition(10); c.game.devotion?.gainPietas(5); } },
    spoke: { text: 'It was going to be.' },
    spoke2: { text: 'I know what it is!' },
    cow: { text: 'Which floor?', choices: [{ text: 'The sixth.', goto: 'cow2' }] },
    cow2: { text: 'In the year Hannibal crossed the Alps it was the third.', next: 'cow3' },
    cow3: sees('He sits down on the step. His slave has never seen him do that, and doesn’t know where to stand.', 'cow4'),
    cow4: { text: 'Did she speak?', choices: [{ text: 'Not that I heard.', goto: 'cowNo' }, { text: 'She said “moo”.', goto: 'cowMoo' }] },
    cowNo: { text: 'No. No, she’d wait for somebody from the college. …Philo, my good stick.', effects: (c) => c.setFlag('cow-told', true) },
    cowMoo: { text: 'Once? Or more than once? …Philo, write down “moo”.', effects: (c) => c.setFlag('cow-told', true) },
  },
  bye: '(Tiptoe away.)',
});

const aufidia = person({
  id: 'npc-aufidia',
  flow: true,
  greet: 'Gaius, put it back. It’s for the god. …He’s not hungry, he’s had one.',
  again: (c) => (c.flag('aufidia-fees') === 'told' ? rotate(c, '_again', ['My husband’s at his brother’s. He’ll be there till the Ides, he says. I say longer.', 'Gaius. The god can see you.']) : rotate(c, '_again', ['Gaius. The god can see you.', 'That’s the third cake. I’ll have to tell them it’s a small one but it’s meant.'])),
  topics: [
    { ask: 'May I have a cake for the shrine?', say: 'Have half of this. Put it straight on the altar, don’t walk about with it. He’ll have it off you.', if: (c) => !c.flag('aufidia-cake'), effects: (c) => { c.giveItem('libum'); c.setFlag('aufidia-cake', true); }, once: true },
    { ask: 'What are you asking for?', say: 'For my husband to keep away from the dice. I asked last year as well, but I didn’t bring anything. I think that was the trouble.', once: true },
  ],
  choices: [{ text: 'Isn’t he at school?', if: (c) => !c.memory.school, goto: 'school' }, { text: 'About the schoolmaster’s money.', if: (c) => !!c.memory.school && unpaid(c), goto: 'tell' }],
  nodes: {
    school: { text: 'He is at school. He’s… Gaius, why aren’t you at school?', effects: (c) => { c.memory.school = true; }, next: 'gaius' },
    gaius: { speaker: 'Gaius', text: 'We’ve done it. He’s on a beach.', next: 'school2' },
    school2: { text: 'He’s been on that beach since March! Eight asses a month I send. My husband takes it round himself, on the Kalends.', effects: (c) => { c.memory.fees = true; } },
    tell: {
      speaker: 'narrator',
      text: 'Behind her back the boy is shaking his head at you. He holds out a walnut.',
      choices: [
        { text: 'He hasn’t been paid since January.', goto: 'told', effects: (c) => c.setFlag('aufidia-fees', 'told') },
        { text: '(Take the walnut.)', goto: 'nut', effects: (c) => c.setFlag('aufidia-fees', 'kept') },
      ],
    },
    told: sees('She puts the cake down, very carefully. Gaius eats it.', 'told2'),
    told2: { text: 'He’ll be home at the sixth hour. He’ll sit down, and he’ll say, “What a day I’ve had.”' },
    nut: { speaker: 'Gaius', text: 'He wins sometimes. He won a duck.' },
  },
  bye: 'Goodbye.',
});

const hilarus = person({
  id: 'npc-hilarus',
  flow: true,
  greet: 'Is that one supposed to be on or off? I’ve been told both.',
  again: ['The barber says on.', 'I’ve put it half way. Now they’re both cross.', 'Can you hold the ladder? Only don’t tell the baker, he says I’m not to ask.'],
  topics: [
    { ask: 'Who told you both?', say: 'The baker says off, it’s daylight. The barber says on, it’s dark in his shop. They own me. The whole street does, they put in together. There’s forty-one of them.', once: true },
    { ask: 'Couldn’t they put in together and free you?', say: 'They’d all have to say yes, on the one day. We had a vote in January. It was forty, and Florus was ill.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'And now he’s better?', say: 'He’s better. Now the perfume lady’s not speaking to the barber.', if: (c) => !!c.memory['_once:t1'], once: true },
    { ask: 'Do you do the lamps right down to the river?', say: 'To the burned shop. There’s nobody owns that end. There was a light on in it, two nights, and I went to put it out, and a man said leave it. So I left it. I do what I’m told.', effects: (c) => c.setFlag('hideout-known', true), once: true },
  ],
  bye: 'Goodbye.',
});

const licinia = person({
  id: 'npc-licinia',
  flow: true,
  greet: 'Wedding or funeral? It’s the same leaves. It’s only so I know what face to do.',
  again: (c) => rotate(c, '_again', columnEve(c) ? ['He’s been back. He says he said eighteen.', 'Keep still, there’s one on your collar. …It’s gone. It’s on the other side.'] : ['I’ve sixty-two left. Has anybody died?', 'They’ve gone a bit brown. That’s laurel. It’s meant to look serious.']),
  topics: [
    { ask: 'Why have you got so many?', say: (c) => (columnEve(c) ? 'Eighty, for the Column, by tonight. The man from the aediles stood there and said eighty. I was up all night. I had my mother doing leaves.' : 'They said eighty, for the Column. Then they said they’d said eighteen. I was up all night! I had my mother doing leaves.'), once: true },
    { ask: 'What are you flapping at?', say: 'Bees. They’re not mine. They come for Fadia’s bottles, and then they sit on me. She says it’s the other way about.', once: true },
    { ask: 'Who’s the statue?', say: 'Vortumnus. He can turn himself into anything. He’s been that since before my grandmother, so he must like it.', once: true },
  ],
  bye: 'Goodbye.',
});

export default [hilarus, licinia, capito, gaudens, mancinus, epagathus, cornix, trophimus, latinus, caunea, niger, lucrio, sabellus, chaerea, sabinus, dorcas, postumius, aufidia];
