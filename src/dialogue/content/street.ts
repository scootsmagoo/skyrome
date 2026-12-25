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
      ? 'Those are army feet. You put the heel down as if somebody’s counting. I was in the Thirteenth, I had good knees then, it’s this wall that’s done for them, it sweats. Have you got an as?'
      : origin(c) === 'dacus'
        ? 'Now those are Dacian boots, that’s how they lace them, I’ve seen a lot of those from underneath. Have you got an as? No? Well, no, I dare say you haven’t. It’s going to be wet again.'
        : 'You’ve come a long way in those, that’s Appian dust, that’s the yellow sort, and you’re coming down on the outside of the left one. It’ll be your knee next. Have you got an as?',
  again: ['There’s those boots again. You want to get that strap seen to. It’s dry this side of the arch till about noon, and then it comes round, and then it’s down my neck. Have you got an as?', 'It’s the left knee, it knows before the birds do. If it’s that knee it’s rain, if it’s the other one it’s only wind, off the marsh. Have you got an as, while you’re stood there?', 'Is that anybody with a basket, coming up? I can only see as far as people’s belts from here. Good shoes? If they’re good shoes, don’t stand in front of me.'],
  topics: [
    { ask: '(Give him an as.)', say: 'That’s a new one, that is, look, you can see his nose. Some people drop it from right up there and it rolls. You bent down. It’s the bending down does the knees, though, mind that.', if: (c) => c.denarii() >= 1 / 16, effects: (c) => { c.pay(1 / 16); c.changeDisposition(8); } },
    // Asked the other way round, he takes you at your word.
    { ask: 'Have you got an as?', say: 'Me? Is it as bad as that? With those boots? Well, here, take it, it’s got a bit of a bend in it. And that’s a lend. I know your feet, now.', if: (c) => !c.flag('capito-lent'), effects: (c) => { c.setFlag('capito-lent', 'owing'); c.receive(1 / 16); } },
    { ask: '(Give him back his as.)', say: 'That’s the one! That’s the same one, with the bend in it! I said to that wall, that left heel’ll be back.', if: (c) => c.flag('capito-lent') === 'owing' && c.denarii() >= 1 / 16, effects: (c) => { if (c.pay(1 / 16)) { c.setFlag('capito-lent', 'paid'); c.changeDisposition(8); } } },
    { ask: 'Did you know him, the man who was killed?', say: 'That was Helpis’s boy, with the good sandals, he always stopped. He said there was a bed at theirs if I was ever stuck. I’ve been meaning to go round. It’d be eight years now that he’s been saying it.', if: (c) => completed(c, MQ1), once: true },
    { ask: 'Did you see what happened here this morning?', say: 'I got down behind the wall there and kept my head in. So it was feet. Boots, boots, boots, and then one with no shoes on at all, and he went by me on his toes, off towards the Circus.', if: (c) => completed(c, MQ1) || stage(c, MQ1) === 'dying', effects: (c) => c.setFlag('clue-hooded-fighter', true), once: true },
    { ask: 'How long have you been sitting here?', say: 'Eight years, since my wife’s sister got married and they needed the bed. You get to know a wall. It’s warm till noon, that one, and you mustn’t lean on it after, and never on that brick.', once: true },
    { ask: 'What did the army give you?', say: 'A chair! They did, a folding one, for sitting on, when I came out, with my number on the bottom. It was the only thing I ever had that was good for this knee. My brother-in-law’s got it.', once: true },
    { ask: 'Does it always leak?', say: 'That’s nothing, that’s only the drip. In the winter it comes down there like a rope, and I move over to that side, and then the carts splash me. Have you got an as?' },
  ],
  bye: 'Goodbye.',
});

const gaudens = person({
  id: 'npc-gaudens',
  flow: true,
  greet: 'You’ll want to come in a bit from that wall. You get your slops from the fourth about now, and then it’s fish bones off the second, and there’s a lady up there on the fifth who just throws.',
  again: (c) =>
    c.flag('chair-capito') === 'told'
      ? (c.setFlag('chair-capito', 'done'), 'It was his chair! He sat straight down in it, and he laughed, and then with that knee he couldn’t get out of it, and it took two of us. So I’ve brought it back here, till he’s better.')
      : rotate(c, '_again', [
      raining(c) ? 'It’s a different thing altogether, in the rain! It goes further, and it’s all in the one place by the evening, down by the grating. Would you lift that foot? Lovely.' : 'Would you lift your foot? And the other one? Lovely. That’s onion, so that’ll be the third floor, they’re always early.',
      'That heap was over there when I went for my bread! I put a bit of blue pot on the top of it, so I’d know, and there it is, look, there’s my bit of pot!',
      'Don’t stand on the crack, would you? It’s just that then it joins up, and people will think it’s all the one heap, and that’s how it starts.',
    ]),
  topics: [
    { ask: 'Why are you pushing it over there?', say: 'Because that side’s Syrus’s! It’s his from the crack. We had a man come down from the aediles with a string, in the year of the big snow, and he said the crack.', once: true },
  ],
  choices: [
    { text: 'He’s pushing it back.', if: (c) => !!c.memory['_once:t0'], once: true, goto: 'back' },
    { text: 'What’s the best thing that ever came down?', once: true, goto: 'chair' },
    { text: 'An old soldier under the gate lost a chair like that.', if: (c) => !!c.memory.chair && !c.flag('chair-capito'), goto: 'capito' },
    { text: 'You must sweep up a lot of beans, these nights.', if: (c) => lemuriaWindow(c) && notStarted(c, 'misc-lemuria-fabae'), once: true, goto: 'beans' },
  ],
  nodes: {
    back: { text: 'He does do that. He waits until I’m bending down.', next: 'back2' },
    back2: { text: (c) => (c.flag('cornix-wheel') ? 'The rubbish cart got through, now that the marble’s shifted, and it took all mine, and it was full up when it came to his! He hasn’t looked at me since!' : 'It’s meant to go on the rubbish cart, but the cart can’t get by, because there’s a man up there with his wheel off. So until he moves it’s either going to be his or it’s going to be mine.') },
    chair: { text: 'Oh, a chair! Off the fourth, in a high wind! It folds, it’s a beautiful thing, it’s got a number thirteen burned on the bottom. If the aedile’s man asks, it broke.', effects: (c) => { c.memory.chair = true; } },
    capito: { text: 'Did he? An army one? Which floor is he on?', choices: [{ text: 'He lives under the gate.', goto: 'capito2' }] },
    capito2: { text: 'Then it can’t have come off him, can it? Unless somebody threw it up there first. I’ll go down and ask him, when I’ve done this bit.', effects: (c) => { c.setFlag('chair-capito', 'told'); } },
    beans: { text: 'Every doorstep there is! They throw them out for the dead at midnight, and I’ve swept them up by breakfast. All but Florus’s, the cooper, in the Velabrum. Nine handfuls, and I’ve never found one.' },
  },
  bye: 'Goodbye.',
});

const mancinus = person({
  id: 'npc-mancinus',
  flow: true,
  greet: 'You’ve just caught us. We’re just off! Aren’t we? We’re off up the Esquiline, me and him, any minute now. He’s only getting his breath.',
  again: ['Any minute now. He’s got that look. I said to him this morning, today’s the day, and he didn’t say no!', 'You should have been here just now. He moved an ear. This one. I’d got the basket on my back and everything!', 'Would you come round this side? Only he can see you there, and he’ll think that’s why we’re not going. There. Come on, lad! …Well, that’s him thinking about it.'],
  topics: [
    { ask: 'Where are you going?', say: 'The Esquiline! I’ve got customers up there, lovely people, they’ll be wondering where I am. He just stopped here for a rest. It was six years ago in March, and you could see that he needed it.', once: true },
    { ask: 'What have you been selling them since?', say: 'Well, nothing, up there! But I’ve picked up some very nice ones down here, while we’ve been waiting. It’s a good spot. I’d never have found it by myself.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'How do you get home at night?', say: 'Oh, he’ll go home. He goes home like a racehorse. I have to run! It’s only the mornings that he’s not so sure about.', if: (c) => !!c.memory.pulled, once: true },
    { ask: 'Is it all right indoors, charcoal?', say: 'With a shutter open, it is. They don’t, because it lets the warm out. I lost a whole second floor, two winters ago, on the Vicus Longus. Five of them, in their beds. So I tell everybody now.', once: true },
  ],
  choices: [{ text: '(Pull the donkey.)', if: (c) => !c.memory.pulled, goto: 'pull' }],
  nodes: {
    pull: sees('You pull. The donkey leans the same way, to help, and stays where it is.', 'pull2'),
    pull2: { text: 'He likes you. He does, he likes you. He sat down on the last one!', effects: (c) => { c.memory.pulled = true; } },
  },
  bye: 'Goodbye.',
});

const epagathus = person({
  id: 'npc-epagathus',
  flow: true,
  greet: (c) => (columnEve(c) ? 'What does that look like to you? The lamp. No, be honest. No, hold it up the other way. Is it that? Is it just me? Say the first thing you think of!' : 'It’s got pictures going round it! The real one! Did you know that? Did everybody know? Why didn’t anybody say? Mine are all plain!'),
  again: (c) =>
    columnEve(c)
      ? rotate(c, '_again', ['Is it better from the side? What if I put them in a row? No? Is it worse in a row?', 'Did you see her laughing? Why do they all laugh? That’s nine of them since breakfast, and one was a priest! Have I got something on my face?'])
      : rotate(c, '_again', ['What if I say that’s the back of it? Could you see the back of it, from where you stood? Would anybody know?', 'Can you draw a horse? Can you draw anything? I’ve been scratching soldiers on them with a nail, and do you know how many soldiers there are on that thing? And I’ve got two hundred lamps!']),
  topics: [
    { ask: 'It’s the Column.', say: 'Thank you! It is! Isn’t it? And that’s him, on the top, do you see him? I had to have them made before anybody’d been let in to look, so I had it off a man who’d met a mason. Is it very wrong?', if: columnEve, once: true },
    { ask: 'I’d rather not say.', say: 'Why not? What is it? A lady wouldn’t tell me yesterday, either, and then she went and bought six! What does she want with six?', if: columnEve, once: true },
    { ask: 'How many have you got?', say: 'Two hundred! What was I thinking? I’ve sold six, and who do you think is going to have the rest?', if: columnEve, once: true },
    { ask: 'Buy a lamp. (1 as.)', say: (c) => rotate(c, '_lamp', ['That’s a gladiator, he’s all right, isn’t he? You can tell that he’s a gladiator? Oil goes in at the top. Are you sure you wouldn’t like a Column?', 'Another one? Was there something wrong with it? You’re not dropping them, are you?']), if: (c) => c.denarii() >= AS, effects: (c) => buy(c, AS, 'lucerna') },
    { ask: 'Do you do well on the ghost nights?', say: 'On the night itself? No, who’d go out? It’s the morning after! They’ve all been running about in the dark with no shoes on, haven’t they, and what do you think they’ve been treading on?', if: lemuriaWindow, once: true },
  ],
  bye: 'Goodbye.',
});

const cornix = person({
  id: 'npc-cornix',
  flow: true,
  greet: 'IT’S THE WHEEL! I know it’s the wheel! Tell them down the back there that I know it’s the wheel!',
  again: (c) => (c.flag('cornix-wheel') ? 'I’m going! I’m going, stop pushing! I’ve only got to get my breath, I thought that was my leg under there!' : rotate(c, '_again', ['That’s another one of you! And the last one had never even seen a cart! He asked me if it was meant to have two!', 'It was only the one wheel when I started! Now there’s a crack in the other, and that’s from people leaning on it to tell me about this one! GO ROUND! GO ROUND BY THE CIRCUS!'])),
  topics: [
    { ask: 'It’s the wheel.', say: 'Nine! You’re the ninth! What do you think I’m doing down here, looking for my mother?', if: (c) => !c.flag('cornix-wheel'), once: true },
    { ask: 'What have you got in there?', say: (c) => (columnEve(c) ? 'A foot! Marble, a left one! The rest of him went up to the new Forum on the Nones, and the emperor’s coming to look at him tomorrow, and he’s standing up there on a brick!' : 'A foot! Marble, a left one! The rest of him’s up at the new Forum, and the emperor walked right past him, and he was standing on a brick! And nobody’s paid me!'), once: true },
    { ask: 'I thought carts had to be out by sunrise.', say: 'I did come in at night! I came in at night, like it says, and then it got light! What was I meant to do about that? GO ROUND!', once: true },
    { ask: 'Do you know a carter called Dromo?', say: 'Dromo? He went past me at the milestone that morning with his oxen running! Running! I’ve known those oxen since they were bought, and I’d never seen all their feet off the ground!', if: (c) => completed(c, MQ1), once: true },
  ],
  choices: [{ text: '(Get your shoulder under the axle.)', if: (c) => !c.memory.wheelDone && !c.flag('cornix-wheel'), check: { skill: 'athletics', difficulty: 10, pass: 'lifted', fail: 'dropped' } }],
  nodes: {
    lifted: { speaker: 'narrator', text: 'The cart comes up. The wheel goes on. Neither of you says anything until the pin is in.', effects: (c) => { c.receive(2); c.memory.wheelDone = true; c.setFlag('cornix-wheel', true); }, next: 'lifted2' },
    lifted2: { text: 'Two denarii! Take it! It’s what the fine would have been! Only don’t go telling them you did it on your own, because I’ve been shouting all morning that it can’t be done!' },
    dropped: sees('The cart comes up a hand’s breadth, and goes down again. Something inside it breaks off and rolls.', 'dropped2'),
    dropped2: { text: 'That was a toe. THAT WAS A TOE! How many does he need? From below, would you count?' },
  },
  bye: 'Goodbye.',
});

const PRAYERS: Record<string, string> = {
  money: 'Money! That’s forty-one for money, and the month’s hardly begun. I should think we’ll have three hundred by the Kalends!',
  life: 'With knees, or without? I do ask everybody now. There’s a gentleman on the Vicus Longus who only said “a long life”, and he comes in every week to tell me what he should have said.',
  nothing: '“Nothing.” Oh, that’s very useful, I haven’t enough of those! I need them to compare! Would you come back and tell me if you get it?',
};

const trophimus = person({
  id: 'npc-trophimus',
  flow: true,
  greet: 'Do come in, you needn’t give your name, it’s only what it’s for. I’m making a table of it, look, all the prayers down that side, and whether it worked down this side. It’s going to be extremely long.',
  again: (c) => {
    const asked = c.flag('trophimus-ask');
    if (asked === 'money' || asked === 'life') return rotate(c, '_again', ['Ah, now, you’re one of mine! Did you get it? Not yet? Then I put a little circle, and when it comes I fill the circle in. Do tell me on the day, if you can.', 'Still an empty circle? Don’t be discouraged, there’s a lady who waited till she was forty-six, and then it was twins!']);
    return rotate(c, '_again', ['Another cough this morning, that’s five, and four of the five have cleared up! I’m rather excited about the coughs. I don’t want to say anything too soon.', 'Mind the ink! I’ve just ruled up a new sheet for “lost property”. It was all in with “husbands”, and it was making the husbands look much better than they are.']);
  },
  topics: [
    { ask: 'What are you writing?', say: 'Everything that people ask them for! I thought, nobody’s ever counted. People have been asking for hundreds of years, and nobody has ever once written down how often it works!', once: true },
    { ask: 'And how often does it work?', say: 'Well, I had nineteen people for Hierax to win the race, and nineteen for Aquilo to win the same race, so that came out as exactly half, which is a very interesting figure!', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'How do I ask them for something?', say: 'You go up to the altar, and put your hand out, and say it so that I can’t hear. Once in the day. And would you mind telling me afterwards which sort it was? Only the sort!', once: true },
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
    festus: { text: (c) => (c.flag('helpis-told') ? 'He’s down already. There was a woman came, first thing, and she did the lamp as well. She wouldn’t let me help.' : 'Festus. I’ll put it on a line by itself, and I shan’t put a circle.') },
    noname: { text: 'You needn’t. I can leave the line empty, and they’ll know who’s meant.' },
  },
  bye: 'Goodbye.',
});

const latinus = person({
  id: 'npc-latinus',
  flow: true,
  greet: 'My friend. My dear friend. You haven’t, by any chance, about your person, seen a shoe? A left one, yellow? I am ruined without it. I cannot do The Husband!',
  again: (c) =>
    c.flag('latinus-shoe') === 'returned'
      ? rotate(c, '_again', ['Ah. My wife. My dear, will you be stopping for the second house? The last one had no feeling, he worked in lead!', 'Did you hear them? Did you hear them this morning? A man had to be helped to the kerb. He was weeping. He begged me to stop, and I would not!'])
      : rotate(c, '_again', ['Any news? Of the shoe? No, don’t tell me, I see it in your face. I read faces, you know. It’s my living.', 'I went on this morning with a sandal. A sandal, my friend, like an amateur. I could hear them not laughing. It’s a noise like a tide going out!']),
  topics: [
    { ask: 'What’s the husband?', say: 'He comes home, and he finds a man’s shoe under his bed. It’s my masterpiece. And since the Nones he looks, and there’s nothing there, and they say to me, “Oh, Latinus, it’s so sad now!”', if: (c) => c.flag('latinus-shoe') !== 'returned', once: true },
  ],
  answers: [{ text: 'Is this it?', if: (c) => c.flag('latinus-shoe') === 'bought', goto: 'shoe' }],
  choices: [
    { text: '(Throw him an as.)', if: (c) => c.denarii() >= AS, goto: 'husband', effects: (c) => { c.pay(AS); c.changeDisposition(4); } },
    { text: 'Can you do the emperor?', once: true, goto: 'trajan' },
  ],
  nodes: {
    husband: sees((c) =>
      c.flag('latinus-shoe') === 'returned'
        ? 'He comes home. He whistles. He bends down to take off his shoes, and there are three. Somebody at the back is already gone.'
        : 'He comes home. He looks under a bed that isn’t there, for a long time. A woman at the front says, “Poor man.”'),
    trajan: sees('He stands up straight, sneezes once, and wipes his nose on the back of his hand.', 'trajan2'),
    trajan2: { text: 'Trajan. To the life. I once stood as near to him as that fish stall, and he did that, and I thought, Latinus, you will never need to work again!' },
    shoe: sees('He takes it in both hands, and then he smells it.', 'shoe2'),
    shoe2: { text: 'Why does it smell of sausage? No. Don’t tell me. It’s an artist’s shoe, it has lived. Stand there. Don’t do anything at all, you’re wonderful, you’re the wife!', effects: (c) => c.setFlag('latinus-shoe', 'returned'), next: 'play' },
    play: {
      speaker: 'narrator',
      text: 'He comes home. He whistles. He bends down, and he finds the shoe. He looks at you. So does everybody at the counter.',
      choices: [
        { text: 'It isn’t mine.', goto: 'notMine' },
        { text: 'It’s your shoe.', goto: 'yours' },
        { text: '(Look at the ceiling.)', goto: 'ceiling' },
      ],
    },
    notMine: { speaker: 'A woman in the crowd', text: 'That’s what I said!', next: 'laugh' },
    yours: sees('He looks at the shoe. He looks at his feet, and counts them. He is so relieved that he kisses you on both cheeks and goes to work.', 'laugh'),
    ceiling: sees('There isn’t a ceiling. Everybody looks up to see what you’re looking at, and he puts the shoe on his head and looks up as well.', 'laugh'),
    laugh: { text: 'Eight asses. Four for you, my dear, four for me. You have a gift. You stood there like a door! What are you doing tomorrow?', effects: (c) => { c.receive(4 * AS); c.changeDisposition(8); } },
  },
  bye: 'Goodbye.',
});

const caunea = person({
  id: 'npc-caunea',
  flow: true,
  greet: 'Don’t look round. He’s got one out. He’s putting it on the board. Now he’s wrapping it. Is that one of mine? That’s one of mine! Is it? You look, I can’t look.',
  again: (c) => (c.flag('fig-leaf') === 'done' ? rotate(c, '_again', ['Have you had one? They’re pork! They’re lovely! He’s looking over. Don’t wave. Oh, well, you’ve waved now.', 'He’s asked if I’ve any bigger ones. Leaves. He came right over here to ask. He’d washed his hands. Did you see that? Is he looking?']) : rotate(c, '_again', ['What’s he doing now? Is he bending down? He’s bending down. That’s another one. That’s sixteen!', 'He goes for the big ones, look, he’s stepping over the little ones. There. He’s got it. He’s wiping it on his apron. He thinks I’m doing my figs.'])),
  topics: [
    { ask: 'Buy figs. (2 as.)', say: 'Twelve for two, my dear, hold your hands out, ten, eleven, twelve, is he looking? and there’s one over, eat that one first, it won’t wait.', if: (c) => c.denarii() >= 2 * AS, effects: (c) => buy(c, 2 * AS, 'ficus', 2) },
    { ask: 'He is, yes.', say: 'I knew it! That’s fifteen since the Kalends! They drop off my baskets, and he’s there before they’ve stopped moving, and then he tells people that the leaf’s free!', if: (c) => !c.flag('fig-leaf'), once: true, effects: (c) => { c.memory.leaf = true; } },
    { ask: 'It’s only a leaf.', say: 'It isn’t only a leaf! You watch him with a customer. There. See? He’d have to put it straight in her hand, wouldn’t he? Hot! Now is it only a leaf?', if: (c) => !c.flag('fig-leaf'), once: true, effects: (c) => { c.memory.leaf = true; } },
    { ask: 'What would you take for them?', say: 'For the leaves? I’d say an as each. That’s what I’d say, if he came over here and asked me like a person. Is he coming over? No. He’s doing his onions.', if: (c) => !!c.memory.leaf && !c.flag('fig-leaf'), effects: (c) => c.setFlag('fig-leaf', 'asked') },
    { ask: 'He says you can have a sausage.', say: 'Does he? Did he say that? What was his face doing when he said it? …In a leaf?', if: (c) => c.flag('fig-leaf') === 'offered', effects: (c) => c.setFlag('fig-leaf', 'done') },
    { ask: 'Is Caunea your name?', say: 'That’s the basket, my dear! It says where the figs are from. I’m Fulvia. Only don’t shout it, there’s a whole street of people round here who’d not know who you meant.', once: true },
    { ask: 'Are you for the Greens or the Blues?', say: 'Whichever’s buying! They throw them at each other, look, you can see on the wall there. It’s a very good week, a race week.', once: true },
  ],
  bye: 'Goodbye.',
});

const niger = person({
  id: 'npc-niger',
  flow: true,
  greet: 'It’s pork. Before you say anything. It’s pork, it’s been pork since I opened, and it’ll be pork tomorrow!',
  again: (c) => rotate(c, '_again', c.flag('fig-leaf') === 'done' ? ['She had two. She stood there and ate it, and she came back and had another one. And she never once asked me what was in it!', 'Pork. Pork. I saw your face. You were going to do the face!'] : ['Pork. Pork. I saw you coming, I saw your face, you were going to do the face!', 'My own brother did it this morning. The wink. He was there when I bought the pig. He was holding the rope!']),
  topics: [
    { ask: 'Buy a sausage. (2 as.)', say: (c) => rotate(c, '_buy', ['There you are, and the leaf’s free. What are you looking inside it for? What do you think’s in there, a collar? It’s pork!', 'Mind, it spits. That’s fat. That’s what pork does!', 'You see? You’ve come back. You’d not come back if it was cat! Would you tell people that? Would you just tell one person?']), if: (c) => c.denarii() >= 2 * AS, effects: (c) => buy(c, 2 * AS, 'botulus') },
    { ask: 'No, but what’s in it?', say: 'Pork, and pepper, and a bit of rue, and then they all go like that at me, with the one eye. What do they think I’ve got back here? I know the pig. I know the man who had the pig!', once: true },
    { ask: '(Wink.)', say: 'No. That. That’s what I mean. I put up a board that said PORK, and they came over from the Aventine to look at the board, and they stood there and nudged each other, and nobody bought a thing!', if: (c) => !!c.memory['_once:t1'], once: true },
    { ask: 'Whose is the shoe?', say: 'A dog’s. She walks up here, she puts that down, she takes a sausage and off she goes, as if we’d shaken hands on it. A great big dog! What was I going to say to her?', if: (c) => !c.flag('latinus-shoe'), once: true },
    { ask: 'I’ll buy the shoe. (2 as.)', say: 'Take it, take it. It’s two asses, that’s what she had off me. And if she comes back for it, I’m telling her it was you!', if: (c) => !c.flag('latinus-shoe') && !!c.memory['_once:t3'] && c.denarii() >= 2 * AS, effects: (c) => { if (c.pay(2 * AS)) c.setFlag('latinus-shoe', 'bought'); } },
    { ask: 'She wants an as for every leaf.', say: 'An as? For a leaf? The sausage is only two. They fall on the floor. They blow over here. …Tell her she can have a sausage. And tell her that it’s pork!', if: (c) => c.flag('fig-leaf') === 'asked', effects: (c) => c.setFlag('fig-leaf', 'offered') },
  ],
  bye: 'Goodbye.',
});

/** He writes it wrong and Sabellus won't rub it out until it's right. They are both there from h2 to h8. */
const lucrio = person({
  id: 'npc-lucrio',
  flow: true,
  greet: (c) => (between(hourNow(c), 'h1', 'h2') ? 'I’ve done it twice since it got light, massive, both times, and nobody’s even rubbed it out! Where is he? You haven’t seen a great long fellow in blue? He’s not scared, is he?' : 'Look at that! You can see that from the river! That’ll show them! …Does it look all right to you, at the end there? I ran out of wall.'),
  again: ['Three walls! Three, since breakfast! They’ll be sick! They’ll come down here and they’ll have to sit down!', 'I’m going to do it bigger! I’m going to do it so big he’ll have to fetch a ladder to rub it out! Have you got a ladder?', 'He says there’s a rule! I said, not on a wall there isn’t! It’s a wall! It’s for writing on!'],
  choices: [{ text: '(Read the wall.)', once: true, goto: 'wall' }],
  topics: [
    { ask: 'I’m for the Greens.', say: 'Yes! I knew it! I knew it when you came round the corner! Get over here, and when he looks round, shout, and wave your arms about, and be more than one person!', effects: (c) => c.setFlag('circus-leaning', 'prasina'), if: (c) => c.flag('circus-leaning') !== 'prasina' },
    { ask: 'I’m for the Blues.', say: 'What? And you walked up to me and said that? To my face? In front of my wall? …You can hold the chalk. But you’re not writing anything!', effects: (c) => c.setFlag('circus-leaning', 'veneta'), if: (c) => c.flag('circus-leaning') !== 'veneta' },
    { ask: 'I just like the horses.', say: 'The horses? Oh, the horses! That Hierax, with his ears! Don’t! I’ll cry! He’s the same about them, Sabellus is, he goes all quiet!', once: true },
    { ask: 'What if he stopped rubbing it out?', say: 'Stopped? Why, what’s the matter with him? He’s not ill, is he? He looked all right this morning! Did he say something to you?', once: true },
  ],
  nodes: {
    wall: { speaker: 'narrator', text: 'GREENS WINN, in letters as high as your knee.', choices: [{ text: 'There’s an N too many.', goto: 'spell' }, { text: 'It looks fine to me.', goto: 'fine' }] },
    spell: { text: 'That’s exactly what he said! Word for word! I thought he was only saying it because he’s Blue! Are you Blue?' },
    fine: { text: 'Ha! I’m telling him that! I’m telling him you said that, and I’m going to point at you!' },
  },
  bye: 'Goodbye.',
});

const sabellus = person({
  id: 'npc-sabellus',
  flow: true,
  greet: (c) => (hourNow(c) >= 13.18 && hourNow(c) < 14.37 ? 'He’s gone home for his supper. I ought to be rubbing it out, really, while there’s nobody about. But he’s taken such trouble over that G, and I thought that I might leave it up until the morning.' : 'I’m not going to rub it out until he has spelled it properly. I’ve told him so, quite kindly. It has to be right first, and then I’ll rub it out, and then he can go home, and so can I.'),
  again: ['He has taken one N away, you see, so he does listen. It was the N in GREENS. But we’ll get there. I think that shouting only confuses him.', 'I’ve washed this rag, and I’ve boiled it, and it’s still green, and my wife won’t have it in the house. I’m afraid that some of our own people have begun to ask me about it.', 'There were some very nice ones round the other side, but of course you can’t see them now, because I did them this morning. I mean that I did them off.'],
  topics: [
    { ask: 'Why does it matter how he spells it?', say: 'Because it’s me that they see with the rag, isn’t it? They come round that corner, and there’s the wall, and there’s me. And I should hate anybody to think that I’d taught him.', once: true },
    { ask: 'Why don’t you write one of your own?', say: 'I did do one, in March. BLUES WIN. I was rather pleased with it. And he came along, and he just stood and looked, and I could see that he was reading it. So I took it down again myself.', once: true },
    { ask: 'I’m for the Blues.', say: 'Oh, are you? That’s nice. There isn’t anything that you need to do. We meet at the fountain when they’ve lost, and somebody generally brings some soup.', effects: (c) => c.setFlag('circus-leaning', 'veneta'), if: (c) => c.flag('circus-leaning') !== 'veneta' },
    { ask: 'I’m for the Greens.', say: 'Oh. Well, never mind, I’m sure you have your reasons. May I ask, can you spell? Because if you could just stand near him for an hour or two?', effects: (c) => c.setFlag('circus-leaning', 'prasina'), if: (c) => c.flag('circus-leaning') !== 'prasina' },
    { ask: 'I just like the horses.', say: 'There’s a grey of theirs that I would walk to Capua to look at. I’ve never told him, of course. He’d only be kind about it.', once: true },
  ],
  bye: 'Goodbye.',
});

const unpaid = (c: DialogueContext) => !!c.flag('chaerea-unpaid') && !c.flag('aufidia-fees');

const chaerea = person({
  id: 'npc-chaerea',
  flow: true,
  greet: '“And the tired men ran for the nearest beach.” All together, please. Not “bench”, Marcus. “Beach.” Good day to you, do stand at the back. And again, from “tired”.',
  again: (c) => (c.flag('aufidia-fees') === 'told' && !c.memory.paidSaid ? ((c.memory.paidSaid = true), 'I have been paid! From January! He counted it out in front of the entire class, with his wife standing behind him! We did it as a sum! And again, boys, from “tired”.') : rotate(c, '_again', ['“…the nearest beach.” Yes. Now, who can tell me what a beach is? Not you, Quintus, you’ve been. And again, from “tired”.', 'Good day. May I ask you to keep your voice down? Several of them are asleep, and I’ve arranged them so that they prop each other up. And again, please, the rest of you, from “tired”.'])),
  choices: [
    { text: 'And what happens after the beach?', once: true, goto: 'beach' },
    { text: 'The goat’s not well.', if: (c) => c.flag('goat-ill') === true && !c.flag('goat-vinegar'), goto: 'ill' },
  ],
  topics: [
    { ask: 'Couldn’t you buy another copy?', say: 'On eight asses a month from each, when I see it? One pays me in eggs. One has told me that his father’s dead, and I buy my bread from his father. Sit down, Quintus. I haven’t said which one.', if: (c) => !!c.memory.goat, once: true, effects: (c) => c.setFlag('chaerea-unpaid', true) },
    { ask: 'Was there any milk this morning?', say: 'There was a jar of it on the step, with a cloth over it, tied. I have not mentioned it to her. I returned the jar, washed, with the cloth folded. I think that was correct? Marcus, was it correct?', if: (c) => c.flag('goat-vinegar') === 'given', once: true },
  ],
  nodes: {
    beach: { text: 'After the beach they have dinner. That is a perfectly good question, and that is the answer to it.', choices: [{ text: 'And after dinner?', goto: 'dinner' }] },
    dinner: { text: 'It’s a very full account of a dinner. There’s venison. There’s, ah, bread. They wash up. It’s considered one of the finest passages in the whole of the… Yes, Lucius, what is it?', next: 'boy' },
    boy: { speaker: 'A boy on the bench', text: 'A goat ate the rest, sir. In March.', next: 'boy2' },
    boy2: { text: 'Thank you, Lucius. Half of book one! I had put it on that wall, there, for as long as it takes to sneeze! And she tells me that I owe her for the goat!', effects: (c) => { c.memory.goat = true; c.setFlag('goat-ill', true); } },
    ill: { text: 'Unwell? In what way, unwell? I mean, I’m sure I don’t mind. Vinegar, in the water, a spoonful. My father kept goats. You needn’t say where you heard it. And again, boys, from “tired”!', effects: (c) => c.setFlag('goat-vinegar', 'told') },
  },
  bye: 'Goodbye.',
});

const sabinus = person({
  id: 'npc-sabinus',
  flow: true,
  greet: 'Mind out. Full. Nine. That’s nine jars. Up there. Same door. Every day. Hold on. Let me just. Hold on.',
  again: (c) =>
    c.flag('cow-told') && !c.memory.staff
      ? ((c.memory.staff = true), 'There’s an old man up there now. With a stick. A bent one. On the sixth. He’s on his knees to her. I had to. Step over him.')
      : rotate(c, '_again', [raining(c) ? 'Look at it. It’s running down the walls. It’s in my ears. And they want it. Carried. Up.' : 'Ten. That was. Ten. Don’t talk to me. Till I’ve put it. Down.', 'Is it noon yet? It’s not? What is it, then? …No. No, don’t tell me.']),
  choices: [{ text: 'Who drinks nine jars of water?', if: (c) => !c.flag('cow-known'), goto: 'cow' }],
  topics: [
    { ask: 'Could I have a drink?', say: (c) => rotate(c, '_drink', ['Help yourself. Please. It’s the Marcia. It’s cold. That’s one cup less. Have two. Have you got. A friend?', 'Go on. Go on. Drink up. Every drop of that. Is a drop I don’t. Carry.']), effects: (c) => c.giveItem('aqua') },
    { ask: 'How is she?', say: 'She’s well. She’s found. The window. She’s got her chin on it. People wave.', if: (c) => !!c.flag('cow-known') && !c.flag('cow-told'), once: true },
    { ask: 'Do you go up every stair in the street?', say: 'All but the widow Prima’s. By the Vicus Tuscus. I put my hand on the wall there. To get my breath. And my fingers went in. I leave hers at the bottom now.', if: (c) => notStarted(c, 'misc-insula-nutans'), once: true },
  ],
  nodes: {
    cow: { text: 'Sextus does. On the sixth. Only it’s not. It’s not him. He’s got. Hold on. He’s got a cow up there.', choices: [{ text: 'How did he get a cow up six floors?', goto: 'cow2' }, { text: 'What does he want with a cow?', goto: 'cowMilk' }] },
    cowMilk: { text: 'Milk. He wanted the milk. Only she’s never. Had a calf. So there isn’t any. I told him. He said, “Give her time.”', next: 'cow2' },
    cow2: { text: 'She was a calf. He carried her up himself. In March. In his arms. And now she’s a cow. And she’s looked down the stairs. And she won’t.', next: 'cow3' },
    cow3: { text: 'And he’s told the landlord. It’s his mother-in-law. So he’s put. The rent up.', effects: (c) => c.setFlag('cow-known', true) },
  },
  bye: 'Goodbye.',
});

const dorcas = person({
  id: 'npc-dorcas',
  flow: true,
  greet: 'Stand still. Not you, my dear, her. Stand still, or you’ll have it over! Good morning. She’s in one of her moods, and she’s had my sleeve.',
  again: (c) => (c.flag('goat-vinegar') === 'given' ? rotate(c, '_again', ['Eat your hay. She’s ever so much better, bless her. That’s my shawl. That’s not hay, that’s my shawl!', 'Leave that alone, it’s somebody’s! Not you, my dear, you carry on. She’s herself again, she’s had two notices off that wall this morning.']) : rotate(c, '_again', ['Don’t you pull me! Oh, she’s pulling. Hold her horn, would you? The other one. She doesn’t like that one touched.', 'Come away from that wall! It’s got writing on it, and she can’t leave writing alone, not since she’s had a taste of it. Good morning, my dear.'])),
  topics: [
    { ask: 'A cup of milk, please.', say: (c) => (c.flag('goat-vinegar') === 'given' ? 'Drink it here, my dear, I want the cup back. The first jar’s gone. It went to somebody. I’m not saying who it went to. Stand still!' : 'There isn’t any, my dear, and I’m sorry. She’s not given a drop since she had that book. Look at her. Look at her eye.'), effects: (c) => { if (c.flag('goat-vinegar') === 'given') c.game.player?.sheet?.vitals?.restore('stamina', 30); else c.memory.book = true; } },
    { ask: 'What book?', say: 'The schoolmaster’s. He went and left it on a wall, where anybody could eat it, and now he wants paying for the book. And who’s going to pay me for her? It had ink on it!', if: (c) => !!c.memory.book && c.flag('goat-vinegar') !== 'given', once: true, effects: (c) => c.setFlag('goat-ill', true) },
    { ask: 'How much of it did she eat?', say: 'Only the end part. I got the beginning off her. I said to him, you’ve still got the beginning! And he sat down on the wall and put his hands over his face.', if: (c) => !!c.memory['_once:t1'], once: true },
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
    who: { text: 'Him? He knows about goats? He never said. He stood there and shouted at us in Greek, the both of us, and she was sick on his foot, and he never said a word about his father!', effects: (c) => { c.setFlag('goat-vinegar', 'given'); c.changeDisposition(5); } },
  },
  bye: 'Goodbye.',
});

const postumius = person({
  id: 'npc-postumius',
  flow: true,
  greet: 'Hush, I beg of you, not a word, not a sound, or the whole of the rite is… Ah. No. That was I. I spoke. It counts, whoever speaks. We begin again.',
  again: (c) => (c.flag('cow-told') ? rotate(c, '_again', ['I have ascended. A hundred and twelve steps. I stood before her, and she looked upon me, and I may say that I have been looked at by three emperors and it was nothing to it.', 'I have written to my colleagues of the sacred college. One of them has replied. He asks whether I am sleeping, and whether my sister knows.']) : rotate(c, '_again', ['Stay! Do not move! There, above the hill! It is… it is circling… It has gone behind the hill. It was, I believe, a leaf.', 'I had at that very moment obtained silence upon the left. It had taken me since before the dawn. No, no. You were not to know.'])),
  topics: [
    { ask: 'What are you waiting for?', say: 'An eagle, out of the left-hand quarter of the heavens, in perfect silence. At any noise whatever I am bound to begin afresh. I began at the second watch, and then there was a man with a wheel.', once: true },
    { ask: 'Has it ever come?', say: 'In thirty years I have been sent pigeons. I do not complain. They are from somebody. I have recorded each one of them, with the hour, and which way it was walking.', if: (c) => !!c.memory['_once:t0'], once: true },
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
    still3: { text: 'You did not say it. They always say it. That is the longest silence I have been granted since the consulship of Sura, and I shall mention you to Jupiter.', effects: (c) => { c.memory.stood = true; c.changeDisposition(10); c.game.devotion?.gainPietas(5); } },
    spoke: { text: 'It was about to be! It was on the very point of being something!' },
    spoke2: { text: 'I am aware of what it is! I have been aware of what they are for thirty years!' },
    cow: { text: 'A cow. Upon which floor?', choices: [{ text: 'The sixth.', goto: 'cow2' }] },
    cow2: { text: 'In the year that Hannibal crossed the Alps, an ox went up of its own accord to the third. It is in the books. The third! And they lost sixty thousand men!', next: 'cow3' },
    cow3: sees('He sits down on the step. His slave has never seen him do that, and doesn’t know where to stand.', 'cow4'),
    cow4: { text: 'The ox, in the books, spoke. Tell me truly. Did she speak?', choices: [{ text: 'Not that I heard.', goto: 'cowNo' }, { text: 'She said “moo”.', goto: 'cowMoo' }] },
    cowNo: { text: 'No. No, she would wait for one of the college. That is quite proper. Philo! My good staff! And my other shoes!', effects: (c) => c.setFlag('cow-told', true) },
    cowMoo: { text: 'Once? Or more than once? With what emphasis? Philo! Your tablet! Write down “moo”!', effects: (c) => c.setFlag('cow-told', true) },
  },
  bye: '(Tiptoe away.)',
});

const aufidia = person({
  id: 'npc-aufidia',
  flow: true,
  greet: 'Good morning! Gaius, put it back, it’s for the god. I’m so sorry, he’s had his breakfast, he’s had a very big breakfast, he’s a growing boy, he’s doing wonderfully with his lessons. Put it back!',
  again: (c) => (c.flag('aufidia-fees') === 'told' ? rotate(c, '_again', ['My husband’s stopping with his brother for a few days. He thinks it’s till the Ides! Gaius, not with your fingers. I’m very well, thank you, I’ve never felt better, I’ve moved the bed!', 'Gaius, the god can see you! And so can I! And so can this nice person, and what are they going to think of us?']) : rotate(c, '_again', ['Gaius, the god can see you! And so can I! And so can this nice person, and what are they going to think of us?', 'That’s the third cake I’ve bought this morning, and look at it, it’s got a bite out of it, and I shall have to turn it round so that he gets the good side. Gaius!'])),
  topics: [
    { ask: 'May I have a cake for the shrine?', say: 'Oh, have half of this one, do, there’s plenty! Put it straight on the altar, and don’t walk about with it, or he’ll have it off you. He’s so quick! His teacher must be delighted.', if: (c) => !c.flag('aufidia-cake'), effects: (c) => { c.giveItem('libum'); c.setFlag('aufidia-cake', true); }, once: true },
    { ask: 'What are you asking for?', say: 'It’s for my husband. He’s such a good man, and it’s only the dice. I did ask last year as well, but I didn’t bring anything with me, and I think that they were a little hurt.', once: true },
  ],
  choices: [{ text: 'Isn’t he at school?', if: (c) => !c.memory.school, goto: 'school' }, { text: 'About the schoolmaster’s money.', if: (c) => !!c.memory.school && unpaid(c), goto: 'tell' }],
  nodes: {
    school: { text: 'He is at school! He’s there every day, he loves it, he’s… Gaius? Why aren’t you at school?', effects: (c) => { c.memory.school = true; }, next: 'gaius' },
    gaius: { speaker: 'Gaius', text: 'We’ve done it. He’s on a beach.', next: 'school2' },
    school2: { text: 'He’s been on that beach since March! And I send eight asses, every month, without fail! My husband takes it round himself, on the Kalends. He insists on it.', effects: (c) => { c.memory.fees = true; } },
    tell: {
      speaker: 'narrator',
      text: 'Behind her back the boy is shaking his head at you. He holds out a walnut.',
      choices: [
        { text: 'He hasn’t been paid since January.', goto: 'told', effects: (c) => c.setFlag('aufidia-fees', 'told') },
        { text: '(Take the walnut.)', goto: 'nut', effects: (c) => c.setFlag('aufidia-fees', 'kept') },
      ],
    },
    told: sees('She puts the cake down, very carefully. Gaius eats it.', 'told2'),
    told2: { text: 'I see. Thank you. Well, he’ll be home at the sixth hour, and he’ll sit down in that chair, and he’ll tell me what a day he’s had, and I shall ask him about it. All of it. From January.' },
    nut: { speaker: 'Gaius', text: 'He wins sometimes. He won a duck.' },
  },
  bye: 'Goodbye.',
});

const hilarus = person({
  id: 'npc-hilarus',
  flow: true,
  greet: 'Good morning! Is that lamp supposed to be on, or off? Only I’ve been told on, and I’ve been told off, and I’ve been told not to ask. I didn’t ask you. You don’t have to say.',
  again: ['The barber says on, the baker says off, and the lady with the cakes says would I leave it alone, I’m dripping. What do you say? No, please don’t say, then there’d be four.', 'I’ve turned it down to half, so that everybody would be happy, and now they’ve all come out to tell me about it. They were very nice. They were all talking at once.', 'Would you hold the ladder? The baker says I’m not to ask people, and the barber says I’m not to go up without. So if you’d just happen to be standing there?'],
  topics: [
    { ask: 'Who told you both?', say: 'The baker says off, because it’s daylight, and the barber says on, because it’s dark in his shop. And they both own me, you see. The whole street does. They put in together, there’s forty-one of them.', once: true },
    { ask: 'Couldn’t they put in together and free you?', say: 'They’d all have to say yes on the same day. We had a vote about it in January, and they were ever so kind, and it was forty for, and Florus was ill.', if: (c) => !!c.memory['_once:t0'], once: true },
    { ask: 'And now he’s better?', say: 'He’s quite better, thank you. Only now the perfume lady’s not speaking to the barber, and she says she won’t sit in a room with him, not even for that.', if: (c) => !!c.memory['_once:t1'], once: true },
    { ask: 'Do you do the lamps right down to the river?', say: 'As far as the burned shop. Nobody owns that end. There was a light on in there, two nights running, and I went to put it out, and a man said leave it, so I left it. Was that wrong? Will they say it was me?', effects: (c) => c.setFlag('hideout-known', true), once: true },
  ],
  bye: 'Goodbye.',
});

const licinia = person({
  id: 'npc-licinia',
  flow: true,
  greet: 'Congratulations! …Or I’m so very sorry for your loss. Which is it? It’s the same leaves, only I like to have the right face on.',
  again: (c) => rotate(c, '_again', columnEve(c) ? ['He’s been back, the man from the aediles, and he says that he said eighteen! Eighteen! Many congratulations, madam, that’s two asses. I could kill him! With all my deepest sympathy, sir.', 'Keep quite still, there’s a bee on your collar. It’s gone. It’s round the other side. Were you wanting the happy sort, or the other sort?'] : ['I’ve still got sixty-two left! You’re not getting married, are you? Is anybody? You’ve not had bad news at all? Not even an uncle?', 'They’ve gone a bit brown at the edges, so I’m only doing funerals. My deepest sympathy. If it’s a wedding, you could hold it in the evening.']),
  topics: [
    { ask: 'Why have you got so many?', say: (c) => (columnEve(c) ? 'Eighty of them, for the Column, by tonight! He stood there and he said it, eighty! I’ve been up all night, and my mother’s been doing leaves, and she’s eighty herself!' : 'Eighty, they said, for the Column! And when I’d done them, they said that they’d said eighteen! I was up all night! I had my mother doing leaves!'), once: true },
    { ask: 'What are you flapping at?', say: 'Bees! And they’re not mine, whatever she’s told you! They come for Fadia’s bottles, and then they come here for a sit down, and I had a widow stung the other day, in the middle of choosing!', once: true, effects: (c) => { if (!c.flag('licinia-bees')) c.setFlag('licinia-bees', 'asked'); } },
    { ask: 'I know whose bees they are. She’ll walk past slowly, about noon.', say: 'Walk past slowly? And they just go with her? I’ve been hitting them with a wreath since the Nones! I’ve sold that wreath!', if: (c) => c.flag('licinia-bees') === 'known', effects: (c) => c.setFlag('licinia-bees', 'done') },
    { ask: 'Who’s that man waiting?', say: 'He had two off me, one for his wife and one for another lady, and I wrote the cards. I may have got them the wrong way round. He hasn’t said anything. He’s just stood there, looking at me, with leaves on him.', once: true },
    { ask: 'Who’s the statue?', say: 'That’s Vortumnus. He can turn himself into anything he likes, they say, and that’s what he’s picked. People hang things on him. I sell a lot of the small ones, for the arm.', once: true },
  ],
  bye: 'Goodbye.',
});

export default [hilarus, licinia, capito, gaudens, mancinus, epagathus, cornix, trophimus, latinus, caunea, niger, lucrio, sabellus, chaerea, sabinus, dorcas, postumius, aufidia];
