/**
 * The main quest's people in Act I (docs/STORY.md): Festus on the cart and dying in the road, the
 * carter Dromo, Chrysippus who keeps the strongrooms of Castor, Gratus (by day, at dusk and through
 * the Lemuria night, and at the Column), Mus in the burned taberna, and the optio Verecundus. They
 * follow the voice guide of docs/design/story-edit-2026-12.md. Quests react to node ids, not to texts:
 *
 *   npc-festus      cartEnd (talk-festus), d1 (the tablet), dyingEnd
 *   npc-dromo       sawIt (ask-dromo)
 *   npc-chrysippus  fetch (Gratus comes out)
 *   npc-gratus      gratusDay (mq-02 talk), delivered (mq-02 give), warnEnd (mq-03 warn),
 *                   postEnd (mq-04 briefing), w0 (mq-04 wounded)
 *   npc-mus         surrender (the key), attack
 *   npc-verecundus  report
 */
import { columnEve, completed, dusk, hourNow, origin, questVar, rotate, running, stage } from '../../content/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext } from '../types';
import { DROMO_FUNUS, dromoFunusStart } from './funus';
import { GRATUS_TABULA, gratusTabulaStart } from './tabula';

const MQ1 = 'mq-01-madida-capena';
const MQ2 = 'mq-02-tabella';
const MQ3 = 'mq-03-lemuria';
const MQ4 = 'mq-04-columna';
/** One as, in denarii. */
const AS = 1 / 16;

/** Gratus's questions are asked once each (saved in his memory); the hub choices hide once asked. */
const asked = (key: string) => (c: DialogueContext) => !c.memory[`q:${key}`];
const ask = (key: string) => (c: DialogueContext) => {
  c.memory[`q:${key}`] = true;
};

// ------------------------------------------------------------------ Festus

/**
 * On the cart he answers four questions, each once. He lies about the horse, the letter, being
 * frightened, and the bags: he has changed his for the player's while they slept, and the hooded man
 * takes the wrong one. He owns up in the road (d2b).
 */
const cartChoices: DialogueChoice[] = [
  { text: 'Is that my bag you’ve got?', if: asked('bag'), effects: ask('bag'), goto: 'bag1' },
  { text: 'What’s in your belt? You keep touching it.', if: asked('belt'), effects: ask('belt'), goto: 'n3' },
  { text: 'What do you keep looking at?', if: asked('road'), effects: ask('road'), goto: 'n4' },
  { text: 'Who have you got at home?', if: asked('home'), effects: ask('home'), goto: 'n5' },
  { text: 'Are you going in?', goto: 'ask' },
];

const askChoices: DialogueChoice[] = [
  { text: 'I’ll walk with you.', goto: 'cartEnd' },
  { text: 'A denarius, for that? What’s wrong?', if: asked('wrong'), effects: ask('wrong'), goto: 'askWhy' },
  { text: 'What if I’m the one who robs you?', if: asked('rob'), effects: ask('rob'), goto: 'askRob' },
  { text: 'Two denarii.', if: (c) => !c.flag('festus-owes'), goto: 'askTwo' },
  {
    text: 'Keep your money. I’ll walk with you.',
    goto: 'cartEnd',
    effects: (c) => {
      c.setFlag('festus-refused-pay', true);
      c.changeDisposition(5);
    },
  },
];

const festus = defineDialogue({
  id: 'npc-festus',
  npcs: ['npc-festus'],
  priority: 100,
  start: (c) => {
    const s = stage(c, MQ1);
    // Broken off while he was dying: go on from there, not from the top.
    if (s === 'dying') return c.memory.gone ? 'gone' : c.hasItem('quest-tabella-signata') ? 'd1b' : 'd0';
    if (s === 'ambush') return 'fighting';
    if (s === 'start') return c.memory.met ? 'again' : 'n0';
    if (s === 'gate') return 'walking';
    return 'dead';
  },
  nodes: {
    // ---- beside the cart, before dawn: they have just got down
    n0: {
      text: 'You slept, then. You had my half of the blanket. There’s a bit of cheese left. That’s the Capena Gate, where the lamps are. Have you been to Rome before?',
      effects: (c) => {
        c.memory.met = true;
      },
      choices: [
        { text: 'First time.', goto: 'n1' },
        { text: 'I was born here. In the Subura.', if: (c) => origin(c) === 'civis-suburanus', goto: 'n1s' },
        { text: 'I marched in the triumph, six years ago.', if: (c) => origin(c) === 'veteranus', goto: 'n1v' },
        { text: 'Once. They walked us in on a rope.', if: (c) => origin(c) === 'dacus', goto: 'n1d' },
        { text: 'First time. I’ve a letter for a lady from Corduba.', if: (c) => origin(c) === 'hispanus', goto: 'n1h' },
      ],
    },
    n1: { text: 'You’ll want better shoes than those, then. It’s all stone, and you’ll be walking in whatever they threw out last night.', next: 'n2' },
    n1s: { text: 'Whereabouts? We’re Velabrum people. We used to go up your way when we were boys and get stones thrown at us.', next: 'n2' },
    n1v: { text: 'What legion? My father was twenty-five years in the Fifth. He asks everybody that. He asks the man who brings the clay.', next: 'n2' },
    n1d: { text: 'Oh.', next: 'n1d2' },
    n1d2: { text: 'I only carried letters, in that war. Have the rest of the cheese.', effects: (c) => c.changeDisposition(5), next: 'n2' },
    n1h: { text: 'Don’t tell people you’ve got a letter. Somebody always offers to take it the last bit of the way.', next: 'n2' },
    n2: { text: 'I’m Festus. You’re the one Rufa caught, at the inn, with her shopping list. She tried me first. I told her I wasn’t going to Rome.', next: 'n2b' },
    n2b: { text: 'I’d be home by now, only my horse went lame at Bovillae. So, the wine cart.', choices: cartChoices },
    // The bags: a bad liar who has to keep going.
    bag1: {
      text: 'This? No, this one’s mine. They’re the same bag, yours and mine. I noticed that last night.',
      choices: [
        { text: 'Mine’s got a sock in it.', goto: 'bag2' },
        { text: 'All right.', goto: 'bag4' },
      ],
    },
    bag2: {
      text: 'So has mine. …It’s for my foot.',
      choices: [
        { text: '(Open the bag he’s left you.)', goto: 'bag3' },
        { text: 'All right.', goto: 'bag4' },
      ],
    },
    bag3: { text: 'Don’t open it out here, it’s the damp! It gets in them. We’ll look when we’re indoors.', next: 'bag4' },
    bag4: { text: 'I’ll hold this one and you hold that one, and then we’ve got one each.', choices: cartChoices },
    n3: { text: 'Am I? It’s a letter for my centurion, that’s all. I carry letters for the army. Talk about something else, would you? The driver can hear.', choices: cartChoices },
    n4: {
      text: 'There were two men on horses behind us at Bovillae. They stayed back there till the tombs started, and now I can’t see them. They’ll have turned off, I expect.',
      effects: (c) => c.setFlag('festus-followed', true),
      choices: cartChoices,
    },
    n5: {
      text: 'My mother. She’ll say I’m thin. My father makes lamps, in the Velabrum. And Gemellus, my brother, we’re twins. He copies books half the night, and he hums.',
      effects: (c) => c.setFlag('festus-mentioned-twin', true),
      choices: cartChoices,
    },
    ask: { text: 'Yes. Listen, will you walk in with me? Through the gate and down as far as my street. It’s dark, that’s all. I’ll give you a denarius.', choices: askChoices },
    askWhy: { text: 'Nothing’s wrong. It’s the cloak. People see it and think I’ve got something worth taking. They won’t look twice if there’s two of us.', choices: askChoices },
    askRob: { text: 'You’ve had all night to do it. You were asleep.', choices: askChoices },
    askTwo: {
      text: 'Two? I’ve the driver to pay. …One now, and one when we get to my mother’s. She keeps some in a pot.',
      effects: (c) => c.setFlag('festus-owes', true),
      choices: [{ text: 'All right. I’ll walk with you.', goto: 'cartEnd' }],
    },
    again: {
      text: 'There’s the gate. Will you walk in with me or not?',
      choices: [
        { text: 'What’s in your belt? You keep touching it.', if: asked('belt'), effects: ask('belt'), goto: 'n3' },
        { text: 'Let’s go.', goto: 'cartEnd' },
      ],
    },
    cartEnd: {
      text: (c) => `${c.flag('festus-refused-pay') ? 'You’re sure? Well,' : c.flag('festus-owes') ? 'Here, that’s the first one. And' : 'Here, take it now, or I’ll forget. And'} there’s room over my father’s shop, if you’ve nowhere to sleep. My brother won’t mind. Keep left under the arch, it leaks.`,
      effects: (c) => {
        c.setFlag('festus-room', true);
        if (c.flag('festus-refused-pay') || c.flag('festus-paid')) return;
        c.setFlag('festus-paid', true);
        c.receive(1);
      },
      end: true,
    },
    walking: { text: 'It’s not far. Through here, then along by the Circus, and that’s nearly home.', end: true },

    // ---- in the road, under the arch (the knife-men are on you)
    fighting: { text: 'Behind you! Look behind you!', end: true },

    // ---- dying
    d0: {
      text: 'Is it raining?',
      choices: [
        { text: 'It’s the aqueduct. Lie still.', goto: 'd1' },
        { text: 'Yes.', goto: 'd1' },
      ],
    },
    d1: {
      text: (c) => `${c.flag('festus-room') ? 'I did say keep left. ' : ''}…My belt. Round the back. There’s a tablet, and I can’t get my arm to it.`,
      effects: (c) => {
        if (!c.hasItem('quest-tabella-signata')) c.giveItem('quest-tabella-signata');
      },
      next: 'd1b',
    },
    d1b: {
      text: 'Take it to Gratus. He’s my centurion. The strongrooms under the Temple of Castor, in the Forum. Not the camp. It was only the camp that knew what road I’d be on.',
      choices: [
        { text: 'Who were they?', goto: 'd2' },
        { text: (c) => (asked('bag')(c) ? 'He got your bag.' : 'That was my bag he took.'), goto: 'd2b' },
        { text: 'I’ll find him. Don’t talk.', goto: 'd3' },
      ],
    },
    d2: {
      text: 'I don’t know. The one had his hood up. He had a bent knife, he came in low with it.',
      effects: (c) => c.setFlag('clue-curved-blade', true),
      next: 'd2b',
    },
    d2b: {
      text: 'It’s your bag they got. I changed them over, while you were asleep. I thought, if anybody came, they’d take the bag and leave us be.',
      effects: (c) => c.setFlag('festus-owned-up', true),
      next: 'd2c',
    },
    d2c: { text: 'There was nothing wrong with the horse, either. …There’s a jar in the one you’ve got. That’s for my mother.', next: 'd3' },
    d3: {
      text: 'Will you go and see my mother? It’s the lamp shop, in the Velabrum. The Marii. Tell her it was quick.',
      effects: (c) => c.setFlag('festus-family-known', true),
      choices: [
        { text: 'I’ll go and see her.', goto: 'd4', effects: (c) => c.setFlag('promised-festus', true) },
        { text: 'I can’t promise you that.', goto: 'd4no' },
        { text: 'Lie still. I’ll get somebody.', goto: 'd4help' },
      ],
    },
    d4: { text: 'There’s room over the shop. I said, didn’t I? Tell her I said you could have the…', next: 'gone' },
    d4no: { text: 'No. No, all right. …Don’t go yet, though.', next: 'gone' },
    d4help: { text: 'No, don’t. Don’t go off. Just till…', next: 'gone' },
    // The coin for the ferryman. His father asks about it that night (marii.ts, Fuscus).
    gone: {
      speaker: 'narrator',
      text: 'That is all he says. Water from the arch runs down his face, and he doesn’t blink.',
      effects: (c) => {
        c.memory.gone = true;
      },
      choices: [
        {
          text: '(Put his denarius in his mouth, for the ferryman.)',
          if: (c) => !!c.flag('festus-paid') && c.denarii() >= 1,
          goto: 'dyingEnd',
          effects: (c) => {
            if (c.pay(1)) c.setFlag('festus-coin', 'denarius');
          },
        },
        {
          text: '(Put an as in his mouth, for the ferryman.)',
          if: (c) => c.denarii() >= AS,
          goto: 'dyingEnd',
          effects: (c) => {
            if (c.pay(AS)) c.setFlag('festus-coin', 'as');
          },
        },
        { text: '(Close his eyes and go.)', goto: 'dyingEnd' },
      ],
    },
    dyingEnd: { speaker: 'narrator', text: 'It is getting light. Behind you the carter has come out from under his cart.', end: true },

    // ---- afterwards
    dead: { speaker: 'narrator', text: (c) => (c.flag('festus-coin') ? 'Festus is dead. The coin is where you put it.' : 'Festus is dead. Nobody has given him a coin for the ferryman.'), end: true },
  },
});

// ------------------------------------------------------------------ Dromo

/** A slave, and the only witness: a slave's evidence is taken under torture, so he saw nothing. */
const dromoWitness: DialogueChoice[] = [
  { text: 'I won’t say it came from you.', goto: 'n1b' },
  { text: (c) => (asked('fare')(c) ? '(Give him two denarii.)' : '(Give him the two denarii Festus owed him.)'), enabled: (c) => c.denarii() >= 2, goto: 'n1paid', effects: (c) => void (c.pay(2) && c.changeDisposition(8)) },
  { text: 'Forget I asked.', goto: 'n0b' },
];

const dromoChoices: DialogueChoice[] = [
  { text: 'Did you see who did it?', if: (c) => !c.flag('clue-hooded-fighter'), goto: 'n1' },
  { text: 'He’s still breathing. Help me lift him.', if: (c) => stage(c, MQ1) === 'dying' && asked('lift')(c), effects: ask('lift'), goto: 'n3' },
  { text: 'Which way is the Forum?', if: (c) => stage(c, MQ1) !== 'dying', goto: 'n2' },
  { text: 'Goodbye.', end: true },
];

const dromoNight: DialogueChoice[] = [
  { text: 'What happens at sunup?', if: asked('sunup'), effects: ask('sunup'), goto: 'carts' },
  { text: 'Do you know him, the other passenger?', if: asked('fare'), effects: ask('fare'), goto: 'fare' },
  { text: 'Why is it so wet here?', if: asked('wet'), effects: ask('wet'), goto: 'wet' },
  { text: 'Goodbye.', end: true },
];

const dromo = defineDialogue({
  id: 'npc-dromo',
  npcs: ['npc-dromo'],
  priority: 80,
  start: (c) => {
    const f = dromoFunusStart(c);
    if (f) return f;
    const s = stage(c, MQ1);
    if (s === 'dying') return 'n0';
    if (s === 'ambush') return 'hiding';
    if (s === 'start' || s === 'gate') return 'night';
    if (!completed(c, MQ1)) return 'greet';
    // The same morning he is still at the cart; later he is telling it in the caupona.
    return columnEve(c) && hourNow(c) < 8 ? 'atCart' : 'after';
  },
  nodes: {
    night: {
      text: 'Have you got your things off the cart? That’s forty jars for the Velabrum, and I’ve to be back outside the walls by sunup.',
      choices: dromoNight,
    },
    nightMore: {
      text: (c) => (c.memory.bags === 1 ? 'Is that your bag or his?' : 'What else?'),
      effects: (c) => {
        c.memory.bags = Number(c.memory.bags ?? 0) + 1;
      },
      choices: dromoNight,
    },
    carts: { text: 'No wheels in the streets by day, unless it’s stone for Caesar. This is wine. They fine my master, and then he sees to me.', next: 'nightMore' },
    fare: { text: 'He said he’d pay me at the gate. Two denarii. We’re at the gate.', next: 'nightMore' },
    wet: { text: 'It’s the aqueduct. They were going to mend it the year I was bought.', next: 'nightMore' },
    // Hiding is allowed. There is somebody there already.
    hiding: {
      text: 'Go away! Don’t stand there, they’ll see me!',
      choices: [
        { text: '(Get under the cart.)', if: (c) => !c.flag('under-the-cart'), goto: 'under1' },
        { text: '(Leave him there.)', end: true },
      ],
    },
    under1: {
      text: 'There’s no room! It’s only the one cart!',
      choices: [
        { text: '(Get under it anyway.)', goto: 'under2' },
        { text: '(Leave him there.)', end: true },
      ],
    },
    under2: { text: 'That’s my hand! …They can see your legs. They’re looking at your legs.', effects: (c) => c.setFlag('under-the-cart', true), end: true },
    n0: { text: 'Is he dead? I was under the cart. I’m telling you now, I was under the cart the whole time.', choices: dromoChoices },
    n0b: { text: 'Was there something else? I’ve got the oxen standing.', choices: dromoChoices },
    n1: { text: 'No. And if anybody comes asking, I said no. They don’t just ask, when it’s a slave. They use the ropes.', choices: dromoWitness },
    n1paid: { text: 'That’s what he owed me. He never even told me his name. All right.', next: 'n1b' },
    n1b: {
      text: 'Three of them, already waiting. They never asked him who he was. The one with the hood did it, up on his toes, like they do in the arena. Then off up the valley with the bag.',
      effects: (c) => c.setFlag('clue-hooded-fighter', true),
      next: 'sawIt',
    },
    sawIt: { text: 'That’s all of it. You never had a ride off me.', next: 'n0b' },
    n2: { text: 'Up the valley, with the Circus on your left. At the end go right, up the Vicus Tuscus. If you can smell cows you’ve gone too far.', next: 'n0b' },
    n3: { text: 'I can’t. If he dies on the cart, it’s my cart he died on.', next: 'n0b' },
    atCart: { text: 'I’ve forty jars to get in, and it’s light already. Somebody’ll come for him, won’t they?', choices: dromoChoices },
    greet: { text: 'Not now. I drive all night.', end: true },
    after: {
      text: (c) =>
        rotate(c, 'dromoAfter', [
          c.flag('under-the-cart')
            ? '…so there’s five of them, and I took the whip, and this one was with me! You tell them. We both went for them, didn’t we?'
            : '…so there’s five of them, and I took the whip, and I said, you leave that man be! Oh. It’s you. …It was dark. It might have been five.',
          'Has anybody been to ask you anything? Soldiers?',
          'It’s got into the wood of the cart. I’ve had cold water on it twice.',
        ]),
      choices: [
        { text: 'The one with the hood. What did you see?', if: (c) => !c.flag('clue-hooded-fighter'), goto: 'n1' },
        { text: 'Goodbye.', end: true },
      ],
    },
    ...DROMO_FUNUS,
  },
});

// ------------------------------------------------------------------ Chrysippus

const showSeal = (c: DialogueContext) => c.hasItem('quest-tabella-signata');

/**
 * He has a rule and he keeps it: he cannot say who has a box here. Gratus is standing behind him.
 * The seal, a check, a "bribe" (he takes it for six months' rent) or a locker of your own all get
 * you past him, to node 'fetch'. What you put in the locker is the flag 'locker': 'nothing' or
 * 'cheese' (Gratus sleeps next to it).
 */
const lockerChoices: DialogueChoice[] = [
  { text: '(The cheese from the cart.)', if: (c) => !!c.flag('festus-room'), goto: 'cheese' },
  { text: 'Nothing.', goto: 'nothing' },
];

const chrysippusHub: DialogueChoice[] = [
  { text: '(Show him the seal on the tablet.)', if: showSeal, goto: 'n4' },
  { text: 'That’s him. He’s standing behind you.', if: asked('behind'), effects: ask('behind'), goto: 'n1c' },
  { text: 'Who does get to talk to him?', if: asked('who'), effects: ask('who'), goto: 'n5' },
  { text: 'A man was killed this morning. He sent me here.', check: { skill: 'rhetoric', difficulty: 25, pass: 'n2', fail: 'n3' } },
  { text: 'For your trouble. (Bribe)', bribe: { amount: 6, goto: 'bribe' } },
  { text: 'I’ll have a box, then. (1 denarius.)', if: (c) => !!c.memory['q:who'], enabled: (c) => c.denarii() >= 1, effects: (c) => void c.pay(1), goto: 'n6' },
];

const chrysippus = defineDialogue({
  id: 'npc-chrysippus',
  npcs: ['npc-chrysippus'],
  priority: 70,
  start: (c) => {
    const s = stage(c, MQ2);
    return s === 'start' ? 'n0' : s || completed(c, MQ2) ? 'after' : 'idle';
  },
  nodes: {
    n0: {
      text: 'Putting in or taking out?',
      choices: [
        { text: 'I’m looking for Gratus. He’s a centurion.', goto: 'n1' },
        { text: '(Show him the seal on the tablet.)', if: showSeal, goto: 'n4' },
      ],
    },
    n1: { text: 'I can’t tell you who’s got a box here.', choices: [{ text: 'I don’t want a box. I want a man.', goto: 'n1b' }] },
    n1b: { text: 'I can’t tell you who hasn’t, either.', choices: chrysippusHub },
    n1c: { text: 'That gentleman is a depositor.', next: 'n1d' },
    n1d: { speaker: 'npc-gratus', text: 'I’m only putting something in.', next: 'n1e' },
    n1e: { text: 'He’s been putting something in since March.', choices: chrysippusHub },
    // The army's seal: he may know the man after all.
    n4: { speaker: 'narrator', text: 'He looks at the seal for some time, and then he looks at the wall.', next: 'n4b' },
    n4b: { text: 'That’s army post. That goes to the man I can’t tell you about.', next: 'fetch' },
    // Passed, and failed.
    n2: { text: 'Killed? …Was he a depositor?', choices: [{ text: 'No.', goto: 'n2b' }] },
    n2b: { text: 'Then I’m allowed to say I’m sorry. Go on through. Don’t lean on anything.', next: 'fetch' },
    n3: { text: 'That’s not putting in or taking out.', next: 'n3b' },
    n3b: { speaker: 'npc-gratus', text: 'Who’s been killed?', next: 'n3c' },
    n3c: { text: 'He can’t hear you. He isn’t here.', next: 'fetch' },
    // A box of your own.
    n5: { text: 'Depositors. It’s a denarius a month.', choices: chrysippusHub },
    bribe: { text: 'Six. That’s six months, then, in advance. What are you putting in it?', choices: lockerChoices },
    n6: { text: 'What are you putting in it?', choices: lockerChoices },
    nothing: {
      text: 'One nothing. …Small box or a large one?',
      effects: (c) => c.setFlag('locker', 'nothing'),
      choices: [
        { text: 'Small.', goto: 'nothing2' },
        { text: 'Large.', goto: 'nothingL' },
      ],
    },
    nothingL: { text: 'You’ve a lot of it, then.', next: 'nothing2' },
    nothing2: { text: 'Is it your own? I can’t take it if it’s somebody else’s.', choices: [{ text: 'It’s my own.', goto: 'sign' }] },
    cheese: {
      text: 'It’s in for the month. Is it the sort that keeps?',
      effects: (c) => c.setFlag('locker', 'cheese'),
      choices: [
        { text: 'Yes.', goto: 'sign' },
        { text: 'No.', goto: 'cheese2' },
      ],
    },
    cheese2: { text: 'I only have to write it down. I don’t have to smell it. He does.', next: 'sign' },
    sign: { text: 'Sign there. Depositors can go through.', next: 'fetch' },
    fetch: { speaker: 'narrator', text: 'He nods you past the desk and goes back to his list.', end: true },

    // ---- afterwards: his customer
    after: {
      text: 'Putting in or taking out?',
      choices: [
        { text: 'How’s my nothing?', if: (c) => c.flag('locker') === 'nothing' && asked('nothing')(c), effects: ask('nothing'), goto: 'a1' },
        { text: 'I’d like my nothing back.', if: (c) => c.flag('locker') === 'nothing', goto: 'a2' },
        { text: 'How’s my cheese?', if: (c) => c.flag('locker') === 'cheese', goto: 'a3' },
        { text: 'What do people keep here?', if: asked('what'), effects: ask('what'), goto: 'what' },
        { text: 'Neither. Goodbye.', end: true },
      ],
    },
    a1: { text: 'Nobody’s touched it.', next: 'after' },
    a2: { text: 'All of it?', choices: [{ text: 'All of it.', goto: 'a2b' }, { text: 'Leave it where it is.', goto: 'after' }] },
    a2b: { speaker: 'narrator', text: 'He goes and gets a box, opens it, and holds it out to you.', effects: (c) => c.setFlag('locker', 'withdrawn'), next: 'a2c' },
    a2c: { text: 'Count it, please. I can’t take complaints afterwards.', end: true },
    a3: { text: 'There’s been a complaint. I can’t tell you who from.', next: 'after' },
    what: { text: 'Boxes. I don’t open them.', next: 'after' },
    idle: { text: 'Putting in or taking out? …Then you’re in the way.', end: true },
  },
});

// ------------------------------------------------------------------ Gratus

/** The mq-04 briefing's questions (each asked once); the last one is the hook to the post. */
const d12Choices: DialogueChoice[] = [
  { text: 'What about your men on the roofs?', if: asked('d12plan'), effects: ask('d12plan'), goto: 'd12plan' },
  { text: 'Did you tell him about the message?', if: asked('d12who'), effects: ask('d12who'), goto: 'd12who' },
  { text: 'Is there anybody up there now?', if: asked('d12else'), effects: ask('d12else'), goto: 'd12else' },
  { text: 'So what am I doing here?', goto: 'd12post' },
];

/** What he asks, lying in the court with Crito's hands on him. Each once. */
const a0Choices: DialogueChoice[] = [
  { text: 'He’s alive. They’ve got him.', if: (c) => c.flag('bitus-fate') === 'spared', once: true, goto: 'a1' },
  { text: 'He’s dead.', if: (c) => c.flag('bitus-fate') === 'killed', once: true, goto: 'a2' },
  { text: 'He wasn’t shooting at Caesar. He was shooting at you.', if: (c) => c.flag('bitus-fate') === 'spared' && !!c.flag('mq04-bitus-target'), once: true, goto: 'a3' },
  { text: 'Lie still.', end: true },
];

/** What became of the Mouse. */
const gratusMusChoices: DialogueChoice[] = [
  { text: 'He’s dead.', if: (c) => c.flag('mus-fate') === 'killed', goto: 'dusk2k' },
  { text: 'He says Festus wouldn’t let go of the bag.', if: (c) => !!c.flag('mus-held-on'), goto: 'dusk2h' },
  { text: 'I let him go.', if: (c) => c.flag('mus-fate') !== 'killed', goto: 'dusk2l' },
];
const gratusReceipt: DialogueChoice[] = [
  { text: 'The list’s been sold. The man who bought it went white.', if: (c) => !!c.flag('list-known') && !c.flag('gratus-knows-list'), goto: 'pig1' },
  { text: 'What does the tablet say?', goto: 'dusk3' },
];
/** Leaving him at dusk; he shares the strongroom with your cheese, if you put one there. */
const gratusBye: DialogueChoice[] = [
  { text: 'All right.', if: (c) => c.flag('locker') !== 'cheese', goto: 'dusk8' },
  { text: 'All right.', if: (c) => c.flag('locker') === 'cheese', goto: 'cheese1' },
];
const gratusDayChoices: DialogueChoice[] = [
  { text: 'They took my bag.', if: asked('mybag'), effects: ask('mybag'), goto: 'day4' },
  { text: 'Why me?', if: asked('whyme'), effects: ask('whyme'), goto: 'day5' },
  { text: 'All right.', goto: 'day6' },
];

const gratus = defineDialogue({
  id: 'npc-gratus',
  npcs: ['npc-gratus'],
  priority: 90,
  start: (c) => {
    // mq-04 (the Column): the briefing, the post, the wounded centurion, the aftermath.
    const s4 = stage(c, MQ4);
    if (s4 === 'dawn' || s4 === 'post') return 'd12a';
    if (s4 === 'ceremony') return 'd12cer';
    if (s4 === 'climb' || s4 === 'archer') return c.memory.w0said ? 'w0again' : 'w0';
    if (s4 === 'aftermath' || s4 === 'aftermath-killed') return 'a0';
    // mq-05 (the Castra Peregrina): the infirmary.
    const t5 = gratusTabulaStart(c);
    if (t5) return t5;
    if (completed(c, MQ4)) return 'mq4after';
    const s2 = stage(c, MQ2);
    if (s2 === 'start') return 'notHere';
    if (s2 === 'gratus') return 'day0';
    if (s2 === 'ludus') return 'toLudus';
    if (s2 === 'mus' || s2 === 'satchel') return 'toMus';
    if (s2 === 'dusk') return !dusk(c) ? 'notYet' : c.hasItem('quest-tabella-signata') ? 'dusk0' : 'noTablet';
    const s3 = stage(c, MQ3);
    if (s3 === 'warn') return 'warn0';
    if (s3) return 'waitKey';
    return completed(c, MQ3) ? 'after' : 'idle';
  },
  nodes: {
    // ---- the morning of 12 May (mq-04): the briefing, the post, the wounded centurion. The guard
    // won't have his men near the place, so he has got you in as the door.
    d12a: { text: 'They’ve sent my men home. All of them. Similis has the guard, and he says it’s the guard’s Column.', choices: d12Choices },
    d12more: { text: 'What else?', choices: d12Choices },
    d12plan: { text: 'He’s put his own up there. I asked had they been told what to look for. He said, trouble.', next: 'd12more' },
    d12who: { text: 'I said there’d be a man with a bow. He asked who told me. I said a dead man, in a code he made up with his brother. He asked if I’d slept.', next: 'd12more' },
    d12else: { text: 'They went up and looked, and they came down and sealed the door with lead. There’s nobody up there but the statue.', next: 'd12more' },
    d12post: { text: 'I said I had somebody to see to the door. He said, what, a doorman? I said yes.', next: 'd12post2' },
    d12post2: { text: 'So stand in front of it. Nobody goes in and nobody comes out. If you don’t like the look of something, shout.', next: 'postEnd' },
    postEnd: { speaker: 'narrator', text: 'He walks you to the door, stands you in front of it, and moves you a foot to the left.', end: true },
    d12cer: {
      text: (c) => (questVar(c, MQ4, 'ceremonyStarted') ? 'Not while he’s reading.' : `Caesar comes at the second hour. You’re the door.${hourNow(c) < 6 ? ' It’s early yet. You can lean on it.' : ''}`),
      end: true,
    },
    w0: {
      text: 'On top. He’s on the top. …Go on. I want him able to talk.',
      effects: (c) => {
        c.memory.w0said = true;
      },
      end: true,
    },
    w0again: { speaker: 'npc-crito', text: 'He can’t talk to you. He’s told you once. Go.', end: true },
    a0: { text: 'Did you get him?', choices: a0Choices },
    a0more: { text: 'Go on.', choices: a0Choices },
    a1: { text: 'Good. …Is it still going on, out there? Did they finish it?', next: 'a0more' },
    a2: { text: 'I said able to talk.', next: 'a0more' },
    a3: { text: 'At me? What for?', choices: [{ text: 'You’ve been asking about pepper.', goto: 'a3b' }] },
    a3b: { text: 'I was a customer.', next: 'a3c' },
    a3c: {
      text: '…I only ever talked about it at the camp. Tell Pudens. Don’t tell anybody else there.',
      effects: (c) => c.setFlag('gratus-knows-target', true),
      end: true,
    },
    ...GRATUS_TABULA,
    mq4after: { text: 'I’m meant to be lying down. I’ve been taken ill in the sun, they tell me.', end: true },

    // ---- by day: he is hiding, and everybody says good morning to him. He asks about the tablet
    // first and about Festus last, because he sent him.
    notHere: { text: 'I’m not here. Ask at the desk.', end: true },
    day0: { text: 'Chrysippus says you’ve got something of mine. Don’t take it out. Nobody knows I’m here.', next: 'day0b' },
    day0b: { speaker: 'npc-philetus', text: 'Morning, Gratus. Mind the step, I’ve just done it.', next: 'day0c' },
    day0c: {
      text: '…Where’s the tablet?',
      choices: [
        { text: 'In my belt.', goto: 'day1' },
        { text: 'Don’t you want to know where Festus is?', goto: 'day1f' },
      ],
    },
    day1: { text: 'Leave it there, then. He was meant to bring it himself. Where’s he got to?', choices: [{ text: 'He’s dead.', goto: 'day1d' }] },
    day1f: { text: 'I was coming to that. Where is he?', choices: [{ text: 'He’s dead.', goto: 'day1d' }] },
    day1d: { speaker: 'narrator', text: 'He puts the lid on his ink.', next: 'day1e' },
    day1e: {
      text: 'I told him to come in at night. He’d have waited for the morning.',
      choices: [
        { text: 'There were three of them, under the arch.', goto: 'day2' },
        { text: 'He said two men had followed him from Bovillae.', if: (c) => !!c.flag('festus-followed'), goto: 'day1b' },
      ],
    },
    day1b: { text: 'Then they knew him by sight. …Go on.', choices: [{ text: 'There were three more, under the arch.', goto: 'day2' }] },
    day2: { text: 'There already? Only the camp knew what road he’d be on. …How was it done?', choices: [{ text: 'One had a bent knife. He came in low with it.', goto: 'day3' }] },
    day3: {
      text: 'That’s how a gladiator does it. Go and ask Glaucus, at the Ludus Magnus, past the Amphitheatre. He’ll know who.',
      choices: gratusDayChoices,
    },
    day3b: { text: 'What else?', choices: gratusDayChoices },
    // The list goes into the inquiry here.
    day4: { text: 'What was in it?', choices: [{ text: 'A shopping list.', goto: 'day4b' }, { text: 'A sock.', goto: 'day4s' }] },
    day4b: { text: 'What sort of shopping?', choices: [{ text: 'Nails. Forty of them.', goto: 'day4c' }] },
    day4c: { text: 'Forty. …What sort of nails?', choices: [{ text: 'Long ones.', goto: 'day4d' }] },
    day4s: { text: 'One sock?', choices: [{ text: 'With money in it.', goto: 'day4d' }] },
    day4d: { speaker: 'narrator', text: 'He writes that down.', next: 'day4e' },
    day4e: { text: 'I’ll want to see that bag. Find the man, and you’ll find it.', next: 'day3b' },
    day5: { text: 'Nobody here knows you. That’ll do.', next: 'day3b' },
    day6: { text: 'And bring me the tablet after sunset. I can’t take it off you now, half the Forum can see that door.', next: 'gratusDay' },
    gratusDay: { text: 'Don’t ask for me by name.', end: true },

    // ---- while you hunt
    toLudus: { text: 'I’m not here till sunset. Glaucus, at the Ludus Magnus.', end: true },
    toMus: { text: (c) => (c.hasItem('quest-sacculum-festi') ? 'Is that it? Put it away. After sunset, I said.' : 'You’ve got a name? Then go and find him, before he hears you’re asking.'), end: true },
    notYet: { text: 'It’s still light. I’m not here.', end: true },
    noTablet: { text: 'Where is it? …No, look again. Look round the back.', end: true },

    // ---- at dusk: the tablet, and the bag, which is evidence
    dusk0: { text: 'Did anybody see you?', next: 'dusk0b' },
    dusk0b: { speaker: 'npc-philetus', text: 'Evening, Gratus. I’ve left you the lamp.', next: 'dusk0c' },
    dusk0c: { text: '…Give it here, then.', choices: [{ text: '(Give him the tablet.)', goto: 'dusk1', effects: (c) => void c.takeItem('quest-tabella-signata') }] },
    dusk1: { speaker: 'narrator', text: 'He breaks the seal and reads it. Then he turns it the other way up and reads it again.', next: 'dusk2' },
    dusk2: {
      text: 'It’s in code. It isn’t even our code.',
      choices: [
        { text: 'I’ve got my bag back. This coin was with it.', if: (c) => c.hasItem('quest-sacculum-festi') && c.hasItem('quest-drachma-parthica'), goto: 'dusk2s' },
        { text: 'I’ve got my bag back.', if: (c) => c.hasItem('quest-sacculum-festi') && !c.hasItem('quest-drachma-parthica'), goto: 'dusk2n' },
        { text: 'Can you read it?', goto: 'dusk3' },
      ],
    },
    dusk2s: {
      text: 'That’s a Parthian king. What’s a thief in the Velabrum doing with one of those? …And him? The man who did it?',
      effects: (c) => {
        c.takeItem('quest-drachma-parthica');
        c.game.standing?.addFame('dist-forum-romanum', 5);
        c.setFlag('gratus-has-drachm', true);
      },
      choices: gratusMusChoices,
    },
    dusk2n: { text: 'Good. …And him? The man who did it?', choices: gratusMusChoices },
    dusk2k: { text: 'Good. …No. I’d have liked to ask him who paid.', next: 'dusk2b' },
    dusk2l: { text: 'You let him go. …Well. I know where he lives.', next: 'dusk2b' },
    dusk2h: { text: 'What was in it, that he’d do that?', choices: [{ text: 'Nothing of his. It was my bag.', goto: 'dusk2h2' }] },
    dusk2h2: { speaker: 'narrator', text: 'He has started to write this down. He stops.', next: 'dusk2b' },
    dusk2b: {
      text: 'I’ll have to keep the bag. It’s evidence.',
      choices: [
        { text: 'It’s my bag.', goto: 'dusk2c' },
        { text: '(Give him the bag.)', goto: 'dusk2r' },
      ],
    },
    dusk2c: { text: 'It was taken off a dead man.', choices: [{ text: 'There’s only a sock in it.', goto: 'dusk2d' }] },
    dusk2d: { text: 'One sock. …I’ll give you a receipt.', next: 'dusk2r' },
    dusk2r: {
      speaker: 'narrator',
      text: 'He writes out a receipt for one bag and one sock, signs it, and blows on it.',
      effects: (c) => {
        c.takeItem('quest-sacculum-festi');
        c.giveItem('quest-chirographum-gratti');
        c.setFlag('bag-is-evidence', true);
        c.receive(25);
      },
      next: 'dusk2e',
    },
    dusk2e: { text: 'You’ll get it back when it’s stopped being evidence. And that’s twenty-five denarii, for the day.', choices: gratusReceipt },
    // The shopping list enters the inquiry (it is on Pudens' board by Chapter 5).
    pig1: { text: 'White? …At the nails?', choices: [{ text: 'At the pig.', goto: 'pig2' }] },
    pig2: { text: 'What pig?', choices: [{ text: 'I was meant to find out.', goto: 'pig3' }] },
    pig3: { speaker: 'narrator', text: 'He gets his pen out again.', effects: (c) => c.setFlag('gratus-knows-list', true), next: 'pig4' },
    pig4: { text: 'If anybody else asks you about a pig, come and tell me. Come after sunset.', choices: gratusReceipt },
    dusk3: { text: 'I can’t read it. He and his brother had a code of their own, when they were boys. He’ll have used that.', next: 'dusk3b' },
    dusk3b: { text: 'The brother’s a copyist. Gemellus. Nobody’s seen him since the Ides of April.', next: 'dusk4' },
    dusk4: {
      text: 'The mother and father have a lamp shop, in the Velabrum. …Nobody’s told them yet.',
      choices: [
        { text: 'I said I’d go.', if: (c) => !!c.flag('promised-festus'), goto: 'dusk6' },
        { text: 'You haven’t told them?', goto: 'dusk4b' },
        { text: 'I’ll go.', goto: 'dusk5' },
      ],
    },
    dusk4b: { text: 'I was going to send a man.', next: 'dusk5' },
    dusk6: { text: 'Did he ask you to?', next: 'dusk5' },
    dusk5: {
      text: 'That’s for them. It’s twenty-five. Say it’s from the camp.',
      effects: (c) => {
        c.giveItem('quest-tessera-peregrina');
        c.receive(25);
      },
      next: 'dusk5b',
    },
    dusk5b: {
      text: 'And that’s to get you in at the camp, if I send for you. Don’t lose it. I have to account for those.',
      choices: [
        { text: 'Is the money from the camp?', goto: 'dusk5c' },
        ...gratusBye,
      ],
    },
    dusk5c: { text: 'Say it’s from the camp.', choices: gratusBye },
    cheese1: {
      text: 'Before you go. Somebody’s put a cheese in there. Do you know anything about that?',
      choices: [
        { text: 'No.', goto: 'cheese2' },
        { text: 'It’s mine.', goto: 'cheese3' },
      ],
    },
    cheese2: { text: 'I’ve asked at the desk. He says he can’t tell me.', next: 'dusk8' },
    cheese3: { text: 'I sleep in there.', next: 'dusk8' },
    dusk8: { speaker: 'narrator', text: 'He locks the tablet in a box, tries the lid, and steps back behind the pillar.', next: 'delivered' },
    delivered: { speaker: 'npc-philetus', text: 'Night, Gratus.', end: true },

    // ---- the Lemuria night: he reads the warning and takes it for an address
    waitKey: { text: 'Have you got the brother? …Then what have you come for?', end: true },
    warn0: { text: 'Well? What does he say?', choices: [{ text: '(Show him Festus’ message.)', goto: 'warn1' }] },
    warn1: { speaker: 'narrator', text: 'He holds it up close to the lamp. He reads the last line twice.', next: 'warn1b' },
    warn1b: {
      text: '“Warn Gratus.” That should go at the top.',
      choices: [
        { text: 'Warn you about what?', goto: 'warn1c' },
        { text: 'It says a high place. Which one?', goto: 'warn2' },
      ],
    },
    warn1c: { text: 'No, no. He means tell Gratus. He was always short of room.', choices: [{ text: 'It says a high place. Which one?', goto: 'warn2' }] },
    warn2: {
      text: 'It could be anywhere. It’s Rome. Every roof’s a high place.',
      choices: [
        { text: 'Where will Caesar be standing?', goto: 'warn2b' },
        { text: 'The Capitol?', if: asked('capitol'), effects: ask('capitol'), goto: 'warn2c' },
      ],
    },
    warn2c: { text: 'You couldn’t hit the Forum from there. I’ve seen men try, with a snowball. …Where will he be standing?', next: 'warn2b' },
    warn2b: { text: 'At the foot of the Column. In front of everybody.', choices: [{ text: 'How high is that?', goto: 'warn2d' }] },
    warn2d: { text: 'It’s a hundred feet. That’s the whole point of it.', next: 'warn2e' },
    warn2e: { speaker: 'narrator', text: 'He puts the message down, and starts looking for his boots.', next: 'warn3' },
    warn3: {
      text: 'And the pepper’s right. I’ve been asking round the pepper warehouses for a month. I’ve had to buy it, to look like a customer.',
      choices: [
        { text: 'How much have you got?', goto: 'pep1' },
        { text: 'What do you want me to do?', goto: 'warnEnd' },
      ],
    },
    pep1: {
      text: 'Four pounds. …Do you want some?',
      choices: [
        { text: 'All right.', goto: 'pep2', effects: (c) => c.giveItem('piper') },
        { text: 'No.', goto: 'pep3' },
      ],
    },
    pep2: { text: 'That’s three.', next: 'warnEnd' },
    pep3: { text: 'No. Nobody does.', next: 'warnEnd' },
    warnEnd: { text: 'Be in Trajan’s Forum when it gets light. I’ll have men on every roof, and two on the stair. Go and lie down somewhere.', end: true },

    // ---- around it
    idle: {
      text: (c) => rotate(c, 'gratusIdle', ['I’m not here.', 'Ask at the desk.', 'Don’t stand there. People will look.']),
      end: true,
    },
    after: { text: 'Trajan’s Forum. When it gets light.', end: true },
  },
});

// ------------------------------------------------------------------ Mus

/** His two men are down in the cellar, and hear everything. */
const UNDER = 'Voice under the floor';

/** What he wants for the player's own bag. He goes up. */
const musPrice = (c: DialogueContext) => Number(c.memory.price) || 20;
const musSells = (c: DialogueContext, price: number) => {
  if (c.pay(price)) c.memory.paid = price;
};
const wrongBag: DialogueChoice = { text: 'It’s my shopping. You robbed the wrong bag.', if: (c) => !!c.flag('mus-overheard'), goto: 'w0' };
const priceChoices: DialogueChoice[] = [
  { text: (c) => `(Give him ${musPrice(c) === 25 ? 'twenty-five' : 'twenty'} denarii.)`, enabled: (c) => c.denarii() >= musPrice(c), effects: (c) => musSells(c, musPrice(c)), goto: 'p4' },
  { text: 'Five.', if: (c) => musPrice(c) === 20, effects: (c) => { c.memory.price = 25; }, goto: 'p2' },
  { text: 'Thirty.', enabled: (c) => c.denarii() >= 30, effects: (c) => musSells(c, 30), goto: 'p5' },
  wrongBag,
  { text: '(Draw your sword.)', goto: 'attack' },
];
const musEnd: DialogueChoice[] = [
  { text: 'Why did you have to kill him?', if: (c) => !c.flag('mus-held-on'), goto: 'held1' },
  { text: '(Take the key.)', goto: 'surrender' },
];

const tellList = (c: DialogueContext) => {
  c.setFlag('list-known', true);
  c.setFlag('clue-piperataria', true);
};
const beatenChoices: DialogueChoice[] = [
  { text: 'There was a shopping list in that bag.', if: (c) => !c.flag('list-known'), goto: 'b1' },
  { text: 'Why did you have to kill him?', if: (c) => !c.flag('mus-held-on'), goto: 'b2' },
  { text: '(Leave him.)', end: true },
];

/**
 * He killed Festus for a bag, and it was the wrong bag. He can be paid (up), frightened, told whose
 * bag it was (if you stood and listened first), shown his elbow (Glaucus), or fought.
 * Every way that leaves him talking gives 'list-known' and 'clue-piperataria'; 'mus-held-on' is asked for.
 */
const mus = defineDialogue({
  id: 'npc-mus',
  npcs: ['npc-mus'],
  priority: 90,
  start: (c) => (c.memory.beaten || c.flag('mus-fate') ? 'beaten' : c.memory.met ? 'n0c' : 'n0'),
  nodes: {
    n0: {
      text: 'Stop there. There’s nine of us.',
      effects: (c) => {
        c.memory.met = true;
      },
      next: 'n0b',
    },
    n0b: { speaker: UNDER, text: 'Three.', next: 'n0c' },
    n0c: {
      text: '…What do you want?',
      choices: [
        { text: 'You’ve got my bag.', goto: 'bag0' },
        { text: 'You killed a man this morning. I was next to him.', if: asked('killed'), effects: ask('killed'), goto: 'k0' },
        { text: 'Glaucus asked after your elbow.', if: (c) => !!c.flag('mus-elbow'), goto: 'e0' },
        { text: 'Give me the bag, and run while you can.', check: { skill: 'rhetoric', difficulty: 25, kind: 'intimidate', label: 'Intimidate', pass: 'scared', fail: 'attack' } },
        { text: '(Draw your sword.)', goto: 'attack' },
      ],
    },
    k0: { text: 'Then you’ve seen what I can do.', next: 'k0b' },
    k0b: { speaker: UNDER, text: 'He was sick after.', next: 'n0c' },

    // ---- your own bag, and what he wants for it
    bag0: {
      text: 'That’s not yours. I took it off the soldier myself.',
      choices: [
        { text: 'It’s got a sock in it.', goto: 'bag1' },
        { text: 'How much?', goto: 'p0' },
        wrongBag,
        { text: 'Glaucus asked after your elbow.', if: (c) => !!c.flag('mus-elbow'), goto: 'e0' },
      ],
    },
    bag1: { speaker: UNDER, text: 'Not now it hasn’t.', next: 'bag2' },
    bag2: { text: 'Shut up, Bassus.', next: 'bag3' },
    bag3: { speaker: UNDER, text: 'My foot was cold.', next: 'p0' },
    p0: { text: 'Twenty denarii. For the bag. I’ll see about the sock.', choices: priceChoices },
    p2: { text: 'Twenty-five, then.', choices: [{ text: 'That’s more.', goto: 'p3' }] },
    p3: { text: 'I had thirty-one fights. I don’t go down.', choices: priceChoices },
    p4: { text: 'There. Nobody had to get hurt.', next: 't0' },
    p5: { text: '…Thirty?', next: 'p5b' },
    p5b: { speaker: UNDER, text: 'Take it! Take the thirty!', next: 'p5c' },
    p5c: {
      text: 'Thirty. And you can have this with it. It’s a good cloak. It’s hardly been worn.',
      effects: (c) => {
        c.giveItem('cucullus');
        c.setFlag('mus-cloak', true);
      },
      next: 't0',
    },
    scared: { text: 'All right! All right. There’s only three of us.', next: 't0' },

    // ---- the elbow
    e0: { text: 'There’s nothing wrong with my elbow.', next: 'e1' },
    e1: { speaker: 'narrator', text: 'He gets up and does the stroke, twice, at nobody.', next: 'e2' },
    e2: { text: 'Bassus! Put your head out. Does that stick out?', next: 'e3' },
    e3: { speaker: UNDER, text: '…It does a bit.', next: 'e4' },
    e4: { text: 'Thirty-one fights. You’d think somebody would have said.', choices: [{ text: 'He says he told you for eleven years.', goto: 'e5' }] },
    e5: { text: 'I thought he was shouting at Auctus.', next: 'e6' },
    e6: { text: 'Go on. Have your bag.', next: 't0' },

    // ---- the wrong bag (you listened)
    w0: { text: 'It can’t be shopping.', next: 'w1' },
    w1: { speaker: UNDER, text: 'I said it was nails.', next: 'w2' },
    w2: { text: 'He went white. He read it through and he went white, and he said, who else knows about the pig?', effects: tellList, choices: [{ text: 'Who did?', goto: 'w3' }] },
    w3: { text: 'The man who wanted it. He had rings on, and he smelled of pepper. He gave me forty denarii for that list. …Which bag had the soldier’s things in?', choices: [{ text: 'This one.', goto: 'w4' }] },
    w4: { text: 'Put it away. I never saw it. You take yours, and it was always the right bag. If he finds out he’s paid forty for somebody’s nails, I’m dead.', next: 't2' },

    // ---- where the list went
    t0: { text: 'There’s no list in it, mind. I sold that.', choices: [{ text: 'You sold my shopping list?', goto: 't1' }] },
    t1: { text: 'A man with rings on. He smelled of pepper. He read it through and he went white, and he said, who else knows about the pig?', effects: tellList, next: 't2' },
    t2: { speaker: UNDER, text: 'Do I have to give the sock back?', next: 't3' },
    t3: { text: 'Yes!', choices: musEnd },

    // ---- and this
    held1: { text: 'I was told, get the bag and look in his belt. That’s all I was told. I had hold of it, and he wouldn’t let go.', next: 'held2' },
    held2: {
      text: 'He could have let go.',
      effects: (c) => c.setFlag('mus-held-on', true),
      choices: [
        { text: 'It wasn’t his bag.', goto: 'held3' },
        { text: '(Say nothing.)', goto: 'back' },
      ],
    },
    held3: { text: 'What was he holding on to it for, then?', next: 'back' },
    back: { speaker: 'narrator', text: 'He holds the key out to you without looking up.', next: 'surrender' },

    surrender: {
      text: 'It’s the box in the corner.',
      effects: (c) => {
        if (!c.hasItem('clavis-cellae-muris')) c.giveItem('clavis-cellae-muris');
        c.memory.beaten = true;
      },
      end: true,
    },
    attack: { text: 'Bassus! Both of you! Up here!', effects: (c) => c.attack(), end: true },

    // ---- beaten, or on another day
    beaten: {
      speaker: 'narrator',
      text: 'He’s sitting against the wall with his hands where you can see them.',
      effects: (c) => {
        if (!c.hasItem('clavis-cellae-muris') && !c.memory.beaten) c.giveItem('clavis-cellae-muris');
        c.memory.beaten = true;
      },
      choices: beatenChoices,
    },
    beaten2: { text: 'What else?', choices: beatenChoices },
    b1: { text: 'A man with rings on. He smelled of pepper. He read it through and he went white, and he said, who else knows about the pig?', effects: tellList, next: 'beaten2' },
    b2: { text: 'I was told, get the bag and look in his belt. That’s all I was told. I had hold of it, and he wouldn’t let go. …He could have let go.', effects: (c) => c.setFlag('mus-held-on', true), next: 'beaten2' },
  },
});

// ------------------------------------------------------------------ Verecundus

/**
 * He is proud of his figures, and a murder at a gate is not in them. What he says about the body is
 * true and matters: Festus' own people came for him before anyone had been sent to tell them.
 */
const verecundus = defineDialogue({
  id: 'npc-verecundus',
  npcs: ['npc-verecundus'],
  priority: 60,
  start: () => 'idle',
  nodes: {
    idle: {
      text: (c) => rotate(c, 'verecundusIdle', ['Nineteen purses since breakfast. That’s down on yesterday.', 'You can’t sit there. …You can stand there.', 'Have you lost something, or are you about to?', 'No wheels till sunset. Not you. Him.']),
      choices: [
        { text: 'I want to report a murder. At the Capena Gate.', if: (c) => completed(c, MQ1) && !c.flag('mq01-reported'), goto: 'report' },
        { text: 'My bag’s been stolen.', if: (c) => completed(c, MQ1) && asked('bag')(c), effects: ask('bag'), goto: 'bag1' },
        { text: 'What happens tomorrow?', if: (c) => columnEve(c) && asked('tomorrow')(c), effects: ask('tomorrow'), goto: 'tomorrow' },
        { text: 'Goodbye.', end: true },
      ],
    },
    report: { text: 'Inside the gate or outside it?', choices: [{ text: 'Underneath.', goto: 'report2' }] },
    report2: { text: 'I’ve only got two columns. …Was he one of the couriers? They’ve had him already.', choices: [{ text: 'Who have?', goto: 'report3' }] },
    report3: { text: 'His own lot, from the camp. They were here for him before we’d sent to tell them. I remember, I had the boy still looking for his shoes.', effects: (c) => c.setFlag('mq01-reported', true), next: 'report4' },
    report4: { text: 'So he’s not one of mine. That’s the murders at nought.', next: 'idle' },
    bag1: { text: 'When?', choices: [{ text: 'This morning.', goto: 'bag2' }, { text: 'Yesterday.', goto: 'bag2' }] },
    bag2: { speaker: 'narrator', text: 'He makes a mark on his tablet, and counts along the row.', next: 'bag3' },
    bag3: { text: 'That’s twenty. Thank you.', next: 'idle' },
    tomorrow: { text: 'The Column. We had fifty-two purses for the last triumph. I’ve told the lads I want to see sixty.', next: 'idle' },
  },
});

export default [festus, dromo, chrysippus, gratus, mus, verecundus];
