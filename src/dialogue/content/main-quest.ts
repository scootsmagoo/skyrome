/**
 * The main quest's people in Act I (docs/STORY.md): Festus on the cart and dying in the road, the
 * carter Dromo, Chrysippus who keeps the strongrooms of Castor, Gratus (by day, at dusk and through
 * the Lemuria night), Mus in the burned taberna, and the optio Verecundus. Festus and Dromo follow the
 * voice guide of docs/design/story-edit-2026-12.md; the others wait for the rewrite. Quests react to
 * node ids, not to texts:
 *
 *   npc-festus      cartEnd (talk-festus), d1 (the tablet), dyingEnd
 *   npc-dromo       sawIt (ask-dromo)
 *   npc-chrysippus  fetch (Gratus comes out)
 *   npc-gratus      gratusDay (mq-02 talk), delivered (mq-02 give), warnEnd (mq-03 warn),
 *                   postEnd (mq-04 briefing), w0 (mq-04 wounded)
 *   npc-mus         surrender, tellAll, attack
 *   npc-verecundus  report
 */
import { columnEve, completed, dusk, hourNow, origin, rotate, running, stage } from '../../content/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext } from '../types';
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
 * On the cart he answers three questions, each once. He lies about the horse, about the letter and
 * about being frightened; the player may notice, and may say so when it is too late (d2b).
 */
const cartChoices: DialogueChoice[] = [
  { text: 'What’s in your belt? You keep touching it.', if: asked('belt'), effects: ask('belt'), goto: 'n3' },
  { text: 'What do you keep looking at?', if: asked('road'), effects: ask('road'), goto: 'n4' },
  { text: 'Who have you got at home?', if: asked('home'), effects: ask('home'), goto: 'n5' },
  { text: 'Are you going in?', goto: 'ask' },
];

const askChoices: DialogueChoice[] = [
  { text: 'I’ll walk with you.', goto: 'cartEnd' },
  { text: 'A denarius, for that? What’s wrong?', if: asked('wrong'), effects: ask('wrong'), goto: 'askWhy' },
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
    n2: { text: 'I’m Festus. I’d be home by now, only my horse went lame at Bovillae. So, the wine cart.', choices: cartChoices },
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
    again: {
      text: 'There’s the gate. Will you walk in with me or not?',
      choices: [
        { text: 'What’s in your belt? You keep touching it.', if: asked('belt'), effects: ask('belt'), goto: 'n3' },
        { text: 'Let’s go.', goto: 'cartEnd' },
      ],
    },
    cartEnd: {
      text: (c) => `${c.flag('festus-refused-pay') ? 'You’re sure? Well,' : 'Here, take it now, or I’ll forget. And'} there’s room over my father’s shop, if you’ve nowhere to sleep. My brother won’t mind. Keep left under the arch, it leaks.`,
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
        { text: 'There was nothing wrong with your horse.', if: (c) => !!c.flag('festus-room'), goto: 'd2b' },
        { text: 'I’ll find him. Don’t talk.', goto: 'd3' },
      ],
    },
    d2: {
      text: 'I don’t know. The one had his hood up. He had a bent knife, he came in low with it. Have they got my bag? There’s a jar in it.',
      effects: (c) => c.setFlag('clue-curved-blade', true),
      next: 'd3',
    },
    d2b: {
      text: 'No. I left him in a field. I thought, on a cart, sitting next to somebody, they wouldn’t look twice. I should have told you.',
      effects: (c) => c.setFlag('festus-owned-up', true),
      next: 'd3',
    },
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
    nightMore: { text: 'Is that your bag or his?', choices: dromoNight },
    carts: { text: 'No wheels in the streets by day, unless it’s stone for Caesar. This is wine. They fine my master, and then he sees to me.', next: 'nightMore' },
    fare: { text: 'He said he’d pay me at the gate. Two denarii. We’re at the gate.', next: 'nightMore' },
    wet: { text: 'It’s the aqueduct. They were going to mend it the year I was bought.', next: 'nightMore' },
    hiding: { text: 'Go away! Don’t stand there, they’ll see me!', end: true },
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
          '…so I took the whip, and I said, you leave that man be! Oh. It’s you. Well, I was going to.',
          'Has anybody been to ask you anything? Soldiers?',
          'It’s got into the wood of the cart. I’ve had cold water on it twice.',
        ]),
      choices: [
        { text: 'The one with the hood. What did you see?', if: (c) => !c.flag('clue-hooded-fighter'), goto: 'n1' },
        { text: 'Goodbye.', end: true },
      ],
    },
  },
});

// ------------------------------------------------------------------ Chrysippus

const showSeal = (c: DialogueContext) => c.hasItem('quest-tabella-signata');

const chrysippus = defineDialogue({
  id: 'npc-chrysippus',
  npcs: ['npc-chrysippus'],
  priority: 70,
  start: (c) => (stage(c, MQ2) === 'start' ? 'n0' : completed(c, MQ2) || running(c, MQ3) ? 'after' : 'idle'),
  nodes: {
    n0: {
      text: '(A thin man with a ring of keys at his belt looks up from a ledger.) The strongrooms of Castor. Deposits on the left, withdrawals on the right. Which are you?',
      choices: [
        { text: 'I’m looking for a man called Gratus. A centurion.', goto: 'n1' },
        { text: '(Show him the seal on Festus’ tablet.)', if: showSeal, goto: 'n4' },
      ],
    },
    n1: {
      text: 'Then you’re asking the wrong man. Who keeps a box down here, and who doesn’t, is between them and me. That’s what they pay me for.',
      choices: [
        { text: '(Show him the seal on Festus’ tablet.)', if: showSeal, goto: 'n4' },
        { text: 'A courier was killed at the Capena Gate this morning. With his last breath he sent me to Gratus.', check: { skill: 'rhetoric', difficulty: 25, pass: 'n2', fail: 'n3' } },
        { text: 'For your trouble. (Bribe)', bribe: { amount: 6, goto: 'n2' } },
      ],
    },
    n2: { text: '(He looks at you for a long moment.) …Wait here. Touch nothing.', next: 'fetch' },
    n3: { text: 'People die in Rome every morning, friend. Good day.', next: 'n3b' },
    n3b: { speaker: 'player', text: '(A door opens behind him. A grey-haired man with a soldier’s belt steps out of the dark.) “Who said courier?”', next: 'fetch' },
    n4: { speaker: 'player', text: '(Chrysippus looks at the wax: a horseman with a raised spear, the couriers’ seal. He goes pale.) “Wait here.”', next: 'fetch' },
    fetch: { speaker: 'player', text: '(He hurries into the back, his keys jangling like a goat’s bells. Gratus is coming.)', end: true },
    after: {
      text: 'Lockers by the month, a denarius a month, paid in advance. The keepers answer for the lockers, not for what’s in them. Mind the step. Eleven steps. I counted them in the year of Nerva.',
      choices: [
        { text: 'What is kept here?', goto: 'what', once: true },
        { text: 'Vale.', end: true },
      ],
    },
    what: { text: 'Bankers’ cash. Widows’ wills. Men’s secrets they don’t want at home. The temple shuts for the Lemuria. The money doesn’t. Money never sleeps.', next: 'after' },
    idle: {
      text: 'Deposits on the left, withdrawals on the right, complaints to the gods. (He doesn’t look up from his ledger.) Eleven steps. Mind them.',
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Gratus

/** The mq-04 briefing's questions (each asked once); the last one is the hook to the post. */
const d12Choices: DialogueChoice[] = [
  { text: 'What’s the plan?', if: asked('d12plan'), effects: ask('d12plan'), goto: 'd12plan' },
  { text: 'Who else knows what the message said?', if: asked('d12who'), effects: ask('d12who'), goto: 'd12who' },
  { text: 'What if the bow isn’t on the Column?', if: asked('d12else'), effects: ask('d12else'), goto: 'd12else' },
  { text: 'Where do you want me?', goto: 'd12post' },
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
    // ---- the morning of 12 May (mq-04): the briefing, the post, the wounded centurion
    d12a: {
      text: 'You came. Good. Nobody in my camp slept, and I trust half of them.',
      choices: d12Choices,
    },
    d12more: { text: 'Anything else?', choices: d12Choices },
    d12plan: {
      text: 'Men on both library roofs and in the gallery. The praetorians round Caesar, thirty paces deep: Similis wouldn’t let me nearer. Apollodorus had the Column’s door sealed with lead at first light, after his men swept the stair. There’s nobody up there but the statue.',
      next: 'd12more',
    },
    d12who: {
      text: 'You, me, Pudens: he’s my chief, the princeps of the Peregrini. And whoever sold Festus’s road. I told Pudens last night. He said, “Then let them shoot, and we’ll see who hands them the bow.” He has a sense of humour, Pudens.',
      next: 'd12more',
    },
    d12else: {
      text: 'Then I’m a fool on the wrong roof. The message said a high place. Look up. There’s nothing higher in Rome today.',
      next: 'd12more',
    },
    d12post: {
      text: 'Stand at the Column’s door. Nobody goes in or out. You know the faces of the Mouse’s kind now. If anything feels wrong, shout, and don’t wait for my leave.',
      next: 'postEnd',
    },
    postEnd: { speaker: 'player', text: '(You take the centurion’s meaning.)', end: true },
    d12cer: {
      text: (c) => `Caesar comes at the second hour. Your post is the door.${hourNow(c) < 6 ? ' Wait. Watch. It’s early yet.' : ''}`,
      end: true,
    },
    w0: {
      text: 'On top. He’s on the top. The seal… Go! Alive if you can. I want the hand that paid him.',
      effects: (c) => {
        c.memory.w0said = true;
      },
      end: true,
    },
    w0again: {
      speaker: 'npc-crito',
      text: '(Crito looks up from his knees without letting go of the pressure.) He can’t talk. Go and do what he told you.',
      end: true,
    },
    a0: {
      text: 'Did you get him?',
      choices: [
        { text: 'He’s alive, and Pudens’s men have him.', if: (c) => c.flag('bitus-fate') === 'spared', once: true, goto: 'a1' },
        { text: 'He’s dead.', if: (c) => c.flag('bitus-fate') === 'killed', once: true, goto: 'a2' },
        { text: 'He wasn’t aiming at Caesar. He was aiming at you.', if: (c) => c.flag('bitus-fate') === 'spared' && !!c.flag('mq04-bitus-target'), once: true, goto: 'a3' },
        { text: 'Rest.', end: true },
      ],
    },
    a1: { text: 'Good. A dead man tells nothing.', end: true },
    a2: { text: 'Then he can’t tell us who paid. Pity.', end: true },
    a3: {
      text: 'At me? … Then someone in my own camp told them which centurion was asking about pepper. Tell Pudens. Tell him exactly that.',
      end: true,
    },
    ...GRATUS_TABULA,
    mq4after: {
      text: 'The Column is dedicated, and I am still on my feet. Pudens will send for you when he is ready. Walk on.',
      end: true,
    },

    // ---- by day: Festus' news, and what to do about it
    day0: {
      text: '(A grey-haired man in a soldier’s belt comes out of the back, wiping ink from his fingers.) Chrysippus says you have something with Festus’ seal on it. Don’t take it out. Where’s Festus?',
      choices: [{ text: 'Dead. Knifed under the Capena Gate before dawn. He sent me to you with his tablet.', goto: 'day1' }],
    },
    day1: {
      text: '(He is quiet for a moment.) Nine days on the road, and they kill him at the gate. How?',
      choices: [
        { text: 'Three men were waiting under the arch. A hooded one with a curved blade stabbed him once, up from under, and ran off with his satchel.', goto: 'day2' },
        { text: 'He said two riders had followed his cart since Bovillae.', if: (c) => !!c.flag('festus-followed'), once: true, goto: 'day1b' },
      ],
    },
    day1b: { text: 'Then they knew he was coming, and from where. That makes it worse, not better. Go on: how did he die?', next: 'day1' },
    day2: {
      text: 'Waiting for him. Under the arch. At the very hour he came in. (He says the next part slowly.) Festus’ road and his hour were known in one place only: our camp, on the Caelian. Someone there sold him.',
      next: 'day3',
    },
    day3: {
      text: 'So I can’t take that tablet from you here. Half the informers in Rome drink on these steps. If they see me take it, whoever paid for Festus knows it reached me. Keep it in your belt. Bring it back after sunset, when the Forum is empty and the lamps are lit.',
      choices: [
        { text: 'Who are you, exactly?', once: true, goto: 'who' },
        { text: 'And until sunset?', goto: 'day4' },
      ],
    },
    who: { text: 'Aulus Vettulenus Gratus, centurion of the frumentarii. Caesar’s couriers: we carry his letters, and sometimes we read other people’s. Festus was one of mine. The best rider in the camp.', next: 'day3' },
    day4: {
      text: 'Until sunset, do something for Festus. A curved blade, up from under: that’s how a thraex finishes a man on his knees. A gladiator’s stroke. The Ludus Magnus, the gladiator school beside the Amphitheatre, trains Caesar’s thraeces. Ask for Glaucus, their chief trainer. He knows every man who ever held a curved sword in this city. Get me a name.',
      choices: [
        { text: 'Why me?', goto: 'day5' },
        { text: 'I’ll go to the Ludus.', goto: 'gratusDay' },
      ],
    },
    day5: { text: 'Because nobody in Rome knows your face yet. Because you stayed with him when anyone else would have run. And because I’ll pay you.', next: 'gratusDay' },
    gratusDay: { speaker: 'player', text: '(Gratus turns back into the dark of the strongrooms. Next: Glaucus, at the Ludus Magnus beside the Amphitheatre.)', end: true },

    // ---- while you hunt
    toLudus: { text: 'Not here, not now. The Ludus Magnus, past the Amphitheatre: ask for Glaucus. Come back after sunset.', end: true },
    toMus: {
      text: (c) =>
        c.hasItem('quest-sacculum-festi')
          ? 'You have his satchel. Good. Keep it, and the tablet, until the lamps are lit.'
          : 'The Mouse? Then find him before he hears you’re asking. And bring back what he took from Festus. After sunset, here.',
      end: true,
    },
    notYet: { text: 'The lamps aren’t lit. Wait until the Forum empties; I’ll be here. (Press T to wait until after sunset.)', end: true },
    noTablet: { text: 'Where is the tablet? …You didn’t lose it. Tell me you didn’t lose it.', end: true },

    // ---- at dusk: the tablet
    dusk0: {
      text: 'You came back. Most don’t. Give it here.',
      choices: [{ text: '(Give him the tablet.)', goto: 'dusk1', effects: (c) => void c.takeItem('quest-tabella-signata') }],
    },
    dusk1: { speaker: 'player', text: '(He checks the seal against the lamp, breaks it, and reads. His face doesn’t change, which tells you something.)', next: 'dusk2' },
    dusk2: {
      text: 'Addressed to our chief, Pudens, and written in Festus’ own cipher: letters that make no words. He didn’t trust the camp’s codes either. He was right not to.',
      choices: [
        { text: 'I have his satchel. Mus had it, and there’s a coin in it you should see.', if: (c) => c.hasItem('quest-sacculum-festi'), goto: 'dusk2s' },
        { text: 'Can you read it?', goto: 'dusk3' },
      ],
    },
    dusk2s: {
      text: '(He turns the coin over under the lamp.) A drachm of King Osroes. Parthian silver, in a Roman knife-man’s bag. So that’s who paid for Festus. Or who paid the men who paid.',
      effects: (c) => {
        c.takeItem('quest-sacculum-festi');
        c.takeItem('quest-drachma-parthica');
        c.receive(25);
        c.game.standing?.addFame('dist-forum-romanum', 5);
        c.setFlag('gratus-has-drachm', true);
      },
      next: 'dusk3',
    },
    dusk3: {
      text: 'No. Festus had a twin, Gemellus, a copyist. As boys they wrote each other notes in a cipher of their own, and Festus used it for anything he didn’t want the camp to read. Only Gemellus can read this. And Gemellus has been missing since the Ides of April.',
      next: 'dusk4',
    },
    dusk4: {
      text: 'Tonight is the Lemuria. At midnight every family in Rome throws black beans to send its dead away, and Festus’ family will be up for it: the Marii, lamp-makers, in the Velabrum. Go to them. Somebody has to tell his mother. And find out where his brother has gone. When you have the key, bring it here. I’ll wait all night.',
      next: 'dusk5',
    },
    dusk5: {
      text: 'Take this: my token. It will get you into our camp on the Caelian when the time comes. And this, for Festus’ family. See that they get some of it.',
      effects: (c) => {
        c.giveItem('quest-tessera-peregrina');
        c.receive(25);
      },
      choices: [
        { text: 'I promised him I’d tell his mother.', if: (c) => !!c.flag('promised-festus'), goto: 'dusk6' },
        { text: 'I’ll go to the Marii.', goto: 'delivered' },
      ],
    },
    dusk6: { text: 'Then keep your promise. Tonight of all nights.', next: 'delivered' },
    delivered: { speaker: 'player', text: '(Gratus locks the tablet in a strongbox and turns the key. Next: the Marii’s house in the Velabrum.)', end: true },

    // ---- the Lemuria night
    waitKey: { text: 'Have you found the brother? Find Gemellus, find the key. The dedication is at dawn.', end: true },
    warn0: {
      text: 'You’re back, and you look like a man who’s read something. Well?',
      choices: [{ text: '(Show him Festus’ message, read with Gemellus’ key.)', goto: 'warn1' }],
    },
    warn1: {
      text: '(He reads it twice under the lamp.) “At the dedication, a bow in the high place.” Tomorrow Caesar dedicates his Column and stands at its foot before all Rome. The high place is the Column itself: there’s a viewing platform at the top, a hundred feet up.',
      next: 'warn2',
    },
    warn2: {
      text: (c) =>
        c.flag('gratus-has-drachm')
          ? '“Money from the East, through the Pepper Warehouses.” The same Parthian silver that paid your Mouse. Somebody on the Via Sacra is changing it into Roman knives.'
          : '“Money from the East, through the Pepper Warehouses.” Parthian silver, changed into Roman knives somewhere on the Via Sacra.',
      next: 'warn3',
    },
    warn3: {
      text: 'I’ll have men on every roof around Trajan’s Forum, and two on the Column’s stair. And you: be in the Forum of Trajan at dawn. You’ve earned the right to see this through.',
      next: 'warnEnd',
    },
    warnEnd: { speaker: 'player', text: '(Gratus pinches out the lamp. “Tomorrow, the Column.”)', end: true },

    // ---- around it
    idle: {
      text: (c) => rotate(c, 'gratusIdle', ['Walk on. If you need me you’ll know where.', 'Every seal in Rome tells a story. Most of them lie.', 'Daylight is for honest men and fools.', 'Festus was the best rider in the camp. Remember that, if anyone asks.']),
      end: true,
    },
    after: { text: 'Tomorrow will want everyone’s eyes. Festus was the best rider in the camp. Remember that, if anyone asks.', end: true },
  },
});

// ------------------------------------------------------------------ Mus

const mus = defineDialogue({
  id: 'npc-mus',
  npcs: ['npc-mus'],
  priority: 90,
  start: (c) => (c.memory.beaten || c.flag('mus-fate') ? 'beaten' : 'n0'),
  nodes: {
    n0: {
      text: '(A wiry man with a torn ear sits on an upturned amphora, a curved sica across his knees.) Who sent you? Glaucus? Tell him the Mouse still bites. Thirty-one bouts, and he threw me out for a cloak.',
      choices: [
        { text: 'You knifed a courier at the Capena Gate this morning. I was there.', goto: 'n1' },
        { text: 'Hand over the courier’s satchel, and run while you still can.', check: { skill: 'rhetoric', difficulty: 25, kind: 'intimidate', label: 'Intimidate', pass: 'surrender', fail: 'attack' } },
        { text: 'Somebody paid you for that courier. Who?', check: { skill: 'rhetoric', difficulty: 40, pass: 'tellAll', fail: 'attack' } },
        { text: '(Draw steel.)', goto: 'attack' },
      ],
    },
    n1: { text: 'You? (He laughs and stands.) Then you saw how it’s done. The bag’s in my box, and the box is mine. Come and take it.', next: 'attack' },
    surrender: {
      text: '…All right! All right. (He throws you a key.) For the box in the corner. The bag’s in it. I was never here.',
      effects: (c) => {
        if (!c.hasItem('clavis-cellae-muris')) c.giveItem('clavis-cellae-muris');
        c.memory.beaten = true;
      },
      end: true,
    },
    tellAll: {
      text: 'A man paid me in strange silver, at the Pepper Warehouses on the Via Sacra. He wanted the courier dead and his letters burned. He never gave a name; men like that never do. Now take the key and get out of my cellar.',
      effects: (c) => c.setFlag('clue-piperataria', true),
      next: 'surrender',
    },
    attack: { text: 'Up from under, then.', effects: (c) => c.attack(), end: true },
    beaten: {
      text: '(Dizas sits against the wall with his hands up.) The mice eat what the lions leave. Go on. The key’s yours, and the box with it.',
      effects: (c) => {
        if (!c.hasItem('clavis-cellae-muris')) c.giveItem('clavis-cellae-muris');
      },
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Verecundus

const verecundus = defineDialogue({
  id: 'npc-verecundus',
  npcs: ['npc-verecundus'],
  priority: 60,
  start: () => 'idle',
  nodes: {
    idle: {
      text: (c) => rotate(c, 'verecundusIdle', ['Move along. Rome’s big enough for everyone if everyone moves.', 'Dice? On the basilica steps? I see nothing. I see everything.', 'No fighting in the Forum. Fight in the Subura like civilised people.', 'Before the Column, everyone’s a suspect. After it, everyone’s a hero.']),
      choices: [
        { text: 'I want to report a murder. A courier, at the Porta Capena.', if: (c) => completed(c, MQ1), goto: 'report', once: true },
        { text: 'What happens tomorrow?', goto: 'tomorrow', once: true },
        { text: 'Vale.', end: true },
      ],
    },
    report: { text: '(He writes on a tablet without looking at you.) A courier. A soldier’s courier, they say. Not our business: his own people took the body before the second hour. If you know something, citizen, keep it to yourself. That’s advice.', effects: (c) => c.setFlag('mq01-reported', true), next: 'idle' },
    tomorrow: { text: 'The Column. The Forum of Trajan closed from dawn, double watches on every street, and every pickpocket in Italy here for the crowd. Watch your purse.', next: 'idle' },
  },
});

export default [festus, dromo, chrysippus, gratus, mus, verecundus];
