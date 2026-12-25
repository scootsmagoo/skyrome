/**
 * Dialogue of the QUESTS II crew's side quests (docs/design/world-life.md §4.8 Q4-Q6). Quests react to
 * node ids (the first line is the dialogue id, then the nodes):
 *
 *   dlg-tess-eutychus   eAccept                                   (misc-tesserae-falsae)
 *   dlg-tess-curator    cAccept, cGive, cFurPaid, cRufusPaid      the curator of the dole (a keeper)
 *   dlg-tess-lucrio     lPersuaded, lStakeWin, lFollow
 *   dlg-tess-caught     kSack, kTold                              Pothinus, caught
 *   dlg-tess-yard       yTake, yFur, yRuf                         the heap of lead (nobody speaks)
 *   dlg-tess-crispina   sSell                                     the fence (the QUESTS I crew's keeper, if she exists)
 *   dlg-merc-clerk      mAccept, mTold, mGive, mReport            (misc-mercuralia)
 *   dlg-merc-lucius     lShort, lSqueezed, lWarned                Lucius Septimius (a keeper)
 *   dlg-daos            dAccept, dFree                            (misc-servus-aesculapii)
 *   dlg-daos-witnesses  aProof, pProof, cProof
 *   dlg-daos-steward    sPersuaded, sBribed, sFight
 *
 * The keepers' own conversations (src/life/keepers.ts, priority 10) stay underneath: a quest dialogue
 * here, at a higher priority, answers only while its quest has something to say and returns '' the
 * rest of the time, so the shop and the small talk are never lost.
 */
import { between } from '../../content/hours';
import { LIFE } from '../../life/registry';
import { completed, hourNow, notStarted, outcome, questVar, rotate, stage } from '../../content/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext } from '../types';

const TESS = 'misc-tesserae-falsae';
const MERC = 'misc-mercuralia';
const SERVUS = 'misc-servus-aesculapii';
const OPENING = 'mq-01-madida-capena';

const CURATOR = 'keeper-minucia-curator';
const LUCRIO = 'npc-lucrio-plumbarius';
const EUTYCHUS = 'npc-eutychus-libertus';
const RUFUS = 'npc-rufus-pistor';
const CRISPINA = 'keeper-subura-receptatrix';
const CLERK = 'npc-clericus-aedilium';
const LUCIUS = 'keeper-boarium-olearius';
const DAOS = 'npc-daos';
const STEWARD = 'npc-stichus-actor';
const MEN = ['npc-daos-man-a', 'npc-daos-man-b'];

const MOULDS = 'forma-tesserarum';
const MEASURE = 'mensura-aedilicia';

const opened = (c: DialogueContext) => completed(c, OPENING);
/** Throws lost at Pothinus's table today (the count starts again with each game day). */
const lostToday = (c: DialogueContext): number => (c.memory._lostDay === c.game.time.dayIndex ? Number(c.memory._lost) || 0 : 0);
const proofs = (c: DialogueContext): string[] => {
  const v = questVar(c, SERVUS, 'proofs');
  return typeof v === 'string' && v ? v.split(',') : [];
};

// ------------------------------------------------------------------ Forged Tokens: Eutychus

const eutychus = defineDialogue({
  id: 'dlg-tess-eutychus',
  npcs: [EUTYCHUS],
  priority: 80,
  start: (c) => {
    const s = stage(c, TESS);
    if (s === 'start') return 'e0';
    if (s === 'minted' && questVar(c, TESS, 'read')) return 'eRead';
    if (s === 'rufus') return 'eRufus';
    if (s) return 'eWait';
    const o = outcome(c, TESS);
    if (o === 'done-curator') return 'eNew';
    if (o === 'done-sold') return 'eSold';
    if (o === 'done-fur') return 'eRead';
    if (o === 'done-rufus') return 'eAfterRufus';
    return opened(c) ? 'e0' : 'eIdle';
  },
  nodes: {
    e0: {
      text: 'He said it was false. I said, what’s wrong with it? He said, nothing. So I said, give me the grain, then.',
      choices: [
        { text: 'Show me the token.', goto: 'eToken' },
        { text: 'Who sold it to you?', goto: 'eWho' },
        { text: 'I’ll find out who is making these.', goto: 'eAccept' },
        { text: 'I can’t help you.', end: true },
      ],
    },
    eToken: {
      text: 'Look at it. It’s got a little ear of wheat on it. It says FRVMENTVM. My neighbour’s looks like something off a drain, and he’s gone home with five modii.',
      next: 'e0',
    },
    eWho: {
      text: 'Pothinus. He dices in the Subura after dark, down from the cookshop. He’s got a grey thumb. He said it was the last one he had, and then he took it off a string of them.',
      next: 'e0',
    },
    eAccept: {
      text: 'Would you? Then take it, I can’t look at it any more. Ask that man at the table what’s wrong with it. He won’t tell me.',
      effects: (c) => {
        if (!c.memory._given && !c.hasItem('tessera-falsa')) c.giveItem('tessera-falsa');
        c.memory._given = true;
      },
      end: true,
    },
    eWait: {
      text: (c) => (stage(c, TESS) === 'curator' ? 'Has he told you what’s wrong with it?' : 'Six denarii. I could have bought the grain.'),
      end: true,
    },
    eNew: {
      text: 'I’m the only man on the list with a good one now. It’s the same one. He gave it back to me. There are four hundred people behind me who want to know what’s wrong with theirs.',
      end: true,
    },
    eSold: {
      text: (c) => rotate(c, 'eSold', ['He’s stopped looking at them. He just asks if there’s an N in it. People have started saying no.', 'My wife has bought one now. She got it for four.']),
      end: true,
    },
    eRead: { text: 'Mine doesn’t say it. I bought mine before. I went all round the edge twice with my thumb.', end: true },
    eRufus: { text: 'They’ve got the man who did it. He’s a baker. You’d think he had enough to do.', end: true },
    eAfterRufus: { text: 'They let that baker go. He signed them! With his own name!', end: true },
    eIdle: {
      text: (c) => rotate(c, 'eIdle', ['I’m just sitting here. He can’t say that I can’t sit here.', 'Six denarii.']),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Forged Tokens: the curator of the dole

const curator = defineDialogue({
  id: 'dlg-tess-curator',
  npcs: [CURATOR],
  priority: 60,
  start: (c) => {
    const s = stage(c, TESS);
    if (s === 'curator') return 'c0';
    if (s === 'choose') return 'cChoose';
    if (s === 'start') return 'cEutychus';
    if (s === 'minted' && questVar(c, TESS, 'read')) return 'cFur';
    if (s === 'rufus') return 'cRufus';
    if (s) return 'cWait';
    const o = outcome(c, TESS);
    if (o === 'done-curator') return 'cAfter';
    if (o === 'done-sold') return 'cAfterSold';
    if (o === 'done-fur') return 'cAfterFur';
    if (o === 'done-rufus') return 'cAfterRufus';
    return '';
  },
  nodes: {
    cEutychus: { text: 'If it’s about the man on the step, talk to the man on the step. I’ve got four hundred people behind you.', end: true },
    c0: {
      text: 'Name, number, token.',
      choices: [
        { text: '(Put Eutychus’s token on the table.) What’s wrong with it?', goto: 'cToken' },
        { text: 'Never mind.', end: true },
      ],
    },
    cToken: { speaker: 'narrator', text: 'He covers it with his hand. He looks at who is behind you, and who is behind them.', next: 'cRight' },
    cRight: {
      text: 'Keep your voice down. It’s spelled right!',
      choices: [
        { text: 'And the real ones?', goto: 'cReal' },
        { text: 'Then why is it false?', goto: 'cReal' },
      ],
    },
    cReal: { text: 'Ours say FRVMETVM. There’s an N left out. Two hundred thousand had gone out before anybody read one.', choices: [{ text: 'Who left it out?', goto: 'cWho' }, { text: 'Tell the aediles that somebody is forging them.', goto: 'cWhy' }] },
    cWho: { text: 'My sister’s boy. He’d cut a whole tray that morning, and it was hot, and I’d told him to hurry! I had told him to hurry!', choices: [{ text: 'Tell the aediles that somebody is forging them.', goto: 'cWhy' }] },
    cWhy: { text: 'And they’ll say, how can you tell? And I’ll have to stand there and tell them!', next: 'cAsk' },
    cAsk: {
      text: 'There’s a man in the Subura with a mould who can spell. I want it. I’ll give you twenty denarii, and you needn’t say what it’s for.',
      choices: [
        { text: 'I’ll get you the mould.', goto: 'cAccept' },
        { text: 'You could put the N in.', goto: 'cPutIn', once: true },
        { text: 'It’s not my business.', end: true },
      ],
    },
    cPutIn: { text: 'Then two hundred thousand people have a false one. I’ve thought about it. I’ve thought about it at night.', next: 'cAsk' },
    cAccept: { text: 'He’s called Pothinus. Don’t say anything to him about an N. Next!', end: true },
    cWait: { text: 'Have you got it? Then don’t stand there. People will think there’s something wrong.', end: true },
    cChoose: {
      text: 'Name, number, token.',
      choices: [
        { text: '(Put the moulds on the table.)', if: (c) => c.hasItem(MOULDS), goto: 'cLooks' },
        { text: 'Not yet.', end: true },
      ],
    },
    cLooks: { speaker: 'narrator', text: 'He fits the two halves together, and opens them, and looks inside for some time.', next: 'cWheat' },
    cWheat: { text: 'Look at that. He’s done every whisker! Ours looks like a fish.', choices: [{ text: 'Weren’t you going to break it?', goto: 'cBreak' }, { text: 'Twenty denarii.', goto: 'cBreak' }] },
    cBreak: { speaker: 'narrator', text: 'He says yes. He puts it in the box with his seals, and moves the seals over to make room.', next: 'cBreak2' },
    cBreak2: { text: 'From next month, these are the real ones.', choices: [{ text: 'And everybody who has the old ones?', goto: 'cGive' }] },
    cGive: { text: 'Well, theirs will be false. Here’s your twenty.', end: true },
    // FVR on every token.
    cFur: {
      text: 'I’ve had a whole row of them on this table since it opened, and they all say thief.',
      choices: [
        { text: 'I wrote it in his mould.', goto: 'cFur2' },
        { text: 'Then you can tell people what’s wrong with them.', goto: 'cFur2' },
      ],
    },
    cFur2: { speaker: 'narrator', text: 'He turns one round to face the woman at the front of the queue, and puts his finger under the word. She takes it off him and throws it across the portico.', next: 'cFur3' },
    cFur3: { text: 'Nobody’s asked me about the N.', choices: [{ text: 'You said twenty for the mould.', goto: 'cFurPaid' }, { text: 'What N?', goto: 'cFurPaid' }] },
    cFurPaid: { text: 'Twenty. Take it. I slept last night, and I didn’t even know yet.', end: true },
    // RVF on every token.
    cRufus: {
      text: 'We’ve got him. He signed them.',
      choices: [
        { text: 'He’s a baker.', goto: 'cBaker' },
        { text: 'I wrote it. It prints backwards.', goto: 'cBack' },
        { text: '(Leave him to it.)', end: true },
      ],
    },
    cBaker: { text: 'Of course he is. Who else would want the grain?', next: 'cRufus' },
    cBack: { text: 'You wrote Ruf?', choices: [{ text: 'I wrote fur.', goto: 'cBack2' }] },
    cBack2: { speaker: 'narrator', text: 'He turns the token over. He says it under his breath one way, and then the other way.', next: 'cBack3' },
    cBack3: { text: 'I did that once. On a wedding present!', next: 'cRufusPaid' },
    cRufusPaid: { text: 'I’ll let him go, then. Here’s ten. Would you mind not helping me again?', end: true },
    cAfter: { text: (c) => rotate(c, 'cAfter', ['No, that’s an old one. It’s false. I know I gave it to you.', 'There’s an N in it now. Look for the N. If there’s no N, it’s one of ours.']), end: true },
    cAfterSold: { text: 'Don’t show it to me. Is there an N in it? Just tell me.', end: true },
    cAfterFur: { text: 'I had a man this morning with one that says thief on it. He said that it was his name. I gave him the grain. I hadn’t the heart.', end: true },
    cAfterRufus: { text: 'If they say RVF, they’re false. People ask me what’s wrong with it and I say, it’s one of the Rufuses.', end: true },
  },
});

// ------------------------------------------------------------------ Forged Tokens: Rufus, who said yes

const rufus = defineDialogue({
  id: 'dlg-tess-rufus',
  npcs: [RUFUS],
  start: (c) => (stage(c, TESS) === 'rufus' ? 'r0' : 'rIdle'),
  nodes: {
    r0: {
      text: 'I only said yes. She said Rufus, and I said yes.',
      choices: [
        { text: 'What do they want with you?', goto: 'rWant' },
        { text: 'I’ll talk to him.', goto: 'rTalk' },
      ],
    },
    rWant: { text: 'They want to know how I did it. A man over there has asked me what I’d charge for ten.', choices: [{ text: 'What did you say?', goto: 'rSaid' }, { text: 'I’ll talk to him.', goto: 'rTalk' }] },
    rSaid: { text: 'I said I’d have to ask my wife. I’ve got loaves in!', next: 'r0' },
    rTalk: { text: 'Tell him there are three of us called Rufus in our street alone.', end: true },
    rIdle: { text: 'I don’t answer to it now. I wait and see who wants me.', end: true },
  },
});

// ------------------------------------------------------------------ Forged Tokens: Pothinus and the fence

const lucrio = defineDialogue({
  id: 'dlg-tess-lucrio',
  npcs: [LUCRIO],
  priority: 80,
  start: (c) => {
    const s = stage(c, TESS);
    // By day he is on his back beside his lead.
    if ((s === 'lucrio' || s === 'yard') && !between(hourNow(c), 'v1', 'v3')) return 'lAsleep';
    if (s === 'lucrio') return 'l0';
    if (s) return 'lWatch';
    const o = outcome(c, TESS);
    if (o === 'done-sold') return 'lAfter';
    if (o === 'done-rufus') return 'lRufus';
    return 'lIdle';
  },
  nodes: {
    l0: {
      text: 'Two in, two out. Are you playing? You’re in the light.',
      choices: [
        {
          text: 'The curator has one of your tokens on his table. He can’t find anything wrong with it.',
          check: { skill: 'rhetoric', difficulty: 40, kind: 'persuade', label: 'Praise', pass: 'lPraise', fail: 'lRefuse' },
        },
        {
          text: 'I’m playing. (2 denarii. If I win, you talk.)',
          if: (c) => lostToday(c) < 2,
          enabled: (c) => c.denarii() >= 2,
          goto: 'lThrow',
          effects: (c) => {
            c.pay(2);
            // Four tali, an even throw: the table is as honest as the cup (Augustus' rules, Suet. Aug. 71).
            c.memory._win = c.game.dialogue.rng.next() < 0.5;
            if (!c.memory._win) {
              c.memory._lost = lostToday(c) + 1;
              c.memory._lostDay = c.game.time.dayIndex;
            }
          },
        },
        { text: '(Sit against the wall and wait for him to go home.)', goto: 'lFollow' },
        { text: '(Leave him to his game.)', end: true },
      ],
    },
    lPraise: { text: 'Nothing? Did he say that? Did he see the wheat?', choices: [{ text: 'He’d like to see the mould.', goto: 'lPersuaded' }] },
    lPersuaded: { text: 'He would, wouldn’t he? Up the street, the lead-workers’ yards, the one with the heap of pigs. It’s underneath. Tell him I did the whiskers with a pin.', end: true },
    lThrow: {
      speaker: 'narrator',
      text: (c) => (c.memory._win ? 'A one, a three, a four and a six. Nobody at the table says anything. Pothinus counts them again.' : 'Four ones. Pothinus has your two denarii in his hand before the last bone has stopped.'),
      choices: [
        { text: 'You owe me a word.', if: (c) => !!c.memory._win, goto: 'lStakeWin' },
        { text: 'Another throw.', if: (c) => !c.memory._win && lostToday(c) < 2 && c.denarii() >= 2, goto: 'l0' },
        { text: 'I’m done.', if: (c) => !c.memory._win, end: true },
      ],
    },
    lStakeWin: { text: 'I haven’t got any money. I’ve got seventeen tokens. All right, all right. They’re under the pigs in my yard, up with the lead-workers. Don’t drop them. They’re only clay.', end: true },
    lRefuse: { text: 'What token? I make pipes. Who’s been saying there’s something wrong with it?', end: true },
    lFollow: { text: 'Sit there, then. I don’t care. I’m only going home.', end: true },
    lAsleep: { speaker: 'narrator', text: 'He is asleep on his back, with one hand on the heap.', end: true },
    lWatch: { text: 'I make pipes.', end: true },
    lAfter: { text: 'Somebody’s been under my pigs. I’ll have to cut the whole thing again, and I can’t remember how I did the whiskers.', end: true },
    lRufus: { text: 'There’s a man called Rufus going about saying he made mine.', end: true },
    lIdle: {
      text: (c) => rotate(c, 'lIdle', ['You’re in the light.', 'It’s only lead. It comes off if you leave it.', 'I’m two down. I was four down.']),
      end: true,
    },
  },
});

/** Caught: with the sack, in the street on his way to it, or outside the dole. */
const caught = defineDialogue({
  id: 'dlg-tess-caught',
  npcs: [LUCRIO],
  priority: 85,
  start: (c) => {
    const s = stage(c, TESS);
    if (s === 'follow' || s === 'run') return questVar(c, TESS, 'ran') ? 'k0' : 't0';
    return s === 'minted' && questVar(c, TESS, 'read') ? 'f0' : '';
  },
  nodes: {
    k0: { speaker: 'narrator', text: 'He lets go of the sack. It lands on his foot. It is some time before he can talk.', next: 'k1' },
    k1: {
      text: 'You weren’t even running!',
      choices: [
        { text: 'The moulds.', goto: 'kSack' },
        { text: 'Do you want a hand with that?', goto: 'kHand' },
      ],
    },
    kHand: { text: 'Would you? Take that end. Not that end, that’s got the...', next: 'kSack' },
    kSack: { text: 'Mind the wheat! That took me a whole night!', end: true },
    t0: { text: 'I make pipes.', choices: [{ text: 'You make tokens.', goto: 't1' }] },
    t1: { text: 'And what’s wrong with them?', choices: [{ text: 'Nothing. He says there’s nothing wrong with them.', goto: 'kTold' }, { text: 'They’re spelled right.', goto: 't2' }] },
    t2: { text: 'Well, I should hope so! I asked a schoolmaster!', next: 'kTold' },
    kTold: { text: 'They’re under the pigs in my yard, just up there. Are you going to show him the mould? Show him the wheat.', end: true },
    f0: { text: 'What does it say? I can’t read it that way round. What does it say?', choices: [{ text: 'Thief.', goto: 'f1' }] },
    f1: { text: 'On all of them?', choices: [{ text: 'On all of them.', goto: 'f2' }] },
    f2: { speaker: 'narrator', text: 'He takes the string of tokens off his neck and hangs it on you. Then he goes on, toward the river, at a walk.', end: true },
  },
});

/** Under the heap of lead: nobody is talking. */
const yard = defineDialogue({
  id: 'dlg-tess-yard',
  npcs: [LUCRIO],
  priority: 0,
  // Opened by the heap only (never by talking to him).
  start: (c) => (stage(c, TESS) === 'yard' || stage(c, TESS) === 'lucrio' ? 'y0' : ''),
  nodes: {
    y0: { speaker: 'narrator', text: 'Under the last of the pigs there is a sack, and in the sack are two halves of a clay mould. An ear of wheat. Round it, backwards, MVTNEMVRF.', next: 'y1' },
    y1: {
      speaker: 'narrator',
      text: 'There is a nail on the bench. There is room on the edge for three letters.',
      choices: [
        { text: '(Take the moulds.)', goto: 'yTake' },
        { text: '(Scratch FVR in the mould, for thief, and put it back.)', goto: 'yRuf' },
        { text: '(Scratch RVF in the mould, and put it back.)', goto: 'yFur' },
        { text: '(Put it all back as it was.)', end: true },
      ],
    },
    yTake: { speaker: 'narrator', text: 'They are heavier than they look, and your hands are grey.', end: true },
    yRuf: { speaker: 'narrator', text: 'FVR. The clay takes it well. You put the pigs back in the order they came off.', end: true },
    yFur: { speaker: 'narrator', text: 'RVF. The clay takes it well. You put the pigs back in the order they came off.', end: true },
  },
});

/** The fence's line in Forged Tokens (exported for tests; registered only when she exists, below). */
export const crispina = defineDialogue({
  id: 'dlg-tess-crispina',
  npcs: [CRISPINA],
  priority: 60,
  start: (c) => (stage(c, TESS) === 'choose' && c.hasItem(MOULDS) && !(Number(c.memory._tessLater ?? -1) > c.game.time.totalHours) ? 'sOffer' : ''),
  nodes: {
    sOffer: {
      text: 'What’s that? Is it for biscuits?',
      choices: [
        { text: 'It’s for grain tokens.', goto: 'sGood' },
        {
          text: 'It’s nothing. I came about something else.',
          end: true,
          effects: (c) => {
            c.memory._tessLater = c.game.time.totalHours + 0.5;
          },
        },
      ],
    },
    sGood: { text: 'Are they any good?', choices: [{ text: 'There’s nothing wrong with them.', goto: 'sThirty' }, { text: 'They’re spelled right.', goto: 'sSpell' }] },
    sSpell: { text: 'I wouldn’t know. Does it matter?', next: 'sThirty' },
    sThirty: { text: 'Thirty.', choices: [{ text: 'Thirty.', goto: 'sSell' }, { text: 'I’ll think about it.', end: true }] },
    sSell: { text: 'If anybody asks you, it was for biscuits.', end: true },
  },
});

// ------------------------------------------------------------------ Mercury's Water: the aediles' clerk

// Naevius loves a short measure and never catches one: every loaf in the street grows when he turns the corner.
const clerk = defineDialogue({
  id: 'dlg-merc-clerk',
  npcs: [CLERK],
  priority: 80,
  start: (c) => {
    const s = stage(c, MERC);
    if (s === 'start') return 'mWait';
    if (s === 'spring') return 'mSpring';
    if (s === 'clerk') return 'mClerk';
    if (s === 'test') return 'mTest';
    if (s === 'choose') return 'mChoose';
    if (outcome(c, MERC)) return 'mAfter';
    return notStarted(c, MERC) && opened(c) ? 'm0' : 'mIdle';
  },
  nodes: {
    m0: {
      text: 'You! Have you ever worked in a market? Does anybody in a market know your face? No? Oh, that’s good. That’s very good.',
      choices: [
        { text: 'What do you want?', goto: 'mWhat' },
        { text: 'I’m busy.', end: true },
      ],
    },
    mWhat: {
      text: 'I check the measures. I come round the corner, and somebody shouts “Naevius!”, and every loaf in the street is suddenly the right size. I’ve never caught one! I’ve been doing this since Nerva!',
      choices: [
        { text: 'And they don’t know me.', goto: 'mAlbum' },
        { text: 'Maybe they’re honest.', goto: 'mHonest', once: true },
      ],
    },
    mHonest: { text: 'I weighed a loaf the other day that had a stone in it. He’d heard I was coming and he’d run out of dough!', next: 'mAlbum' },
    mAlbum: {
      text: 'On the Ides they all go down to Mercury’s spring at dawn, to be forgiven for the year. Out loud! Stand near somebody and listen. Then come and tell me who.',
      choices: [
        { text: 'I’ll be there on the Ides.', goto: 'mAccept' },
        { text: 'You want me to listen to people praying?', goto: 'mPray', once: true },
        { text: 'No.', end: true },
      ],
    },
    mPray: { text: 'I’d go myself. I went last year. They all prayed for me.', next: 'mAlbum' },
    mAccept: { text: 'By the Capena Gate, before the third hour. Don’t mention me! If they ask you, you sell string.', end: true },
    mWait: { text: 'It’s not the Ides yet. I’ve counted. Dawn, by the Capena Gate!', end: true },
    mSpring: {
      text: 'Why are you here? They’re all down there now, confessing!',
      choices: [
        { text: 'Did you hear anything yourself?', goto: 'mTold' },
        { text: 'I’m going.', end: true },
      ],
    },
    mTold: { text: 'Only what my wife says, she does eggs. She was next to Septimius, the oil man from the cattle market. He asked to be let off a short measure. She didn’t catch how short.', next: 'mClerk' },
    mClerk: {
      text: 'Septimius? He gave me a jar of olives at new year! It wasn’t full. I thought he’d had one.',
      choices: [
        { text: 'How do I prove it?', goto: 'mGive' },
        { text: 'I’ll come back for this.', end: true },
      ],
    },
    mGive: { text: 'With her. She’s the real one, she’s the one all the others are copied from. Have him fill her up in front of people. And don’t put her down on anything wet!', end: true },
    mTest: { text: 'Have you done it? Is she all right? You haven’t left her with him?', end: true },
    mChoose: {
      text: 'Well? Don’t tell me. No, tell me.',
      choices: [
        { text: 'He’s a sixth short.', if: (c) => !!c.flag('merc-short'), goto: 'mReport' },
        { text: 'I haven’t finished.', end: true },
      ],
    },
    mReport: { text: 'A sixth! Oh, that’s beautiful! That’s not a mistake, a sixth, you have to have a jar made! Ten denarii, that’s your part of the fine. I’m going to walk there. I’m going to walk there slowly.', end: true },
    mAfter: {
      text: (c) =>
        outcome(c, MERC) === 'done-report'
          ? rotate(c, 'mAfterR', ['I put the seal on it myself. He cried. I’ve still got the wax on my thumb, look.', 'My wife says I’m to stop telling people. A sixth!'])
          : outcome(c, MERC) === 'missed'
            ? 'You missed it. So did I. My wife says there was a man there who took an hour.'
            : 'She came back dry, and you say he was honest. Well. I’m glad. I’m very glad. Septimius!',
      end: true,
    },
    mIdle: { text: (c) => rotate(c, 'mIdle', ['Is that loaf yours? May I hold it? No, it’s all right. It’s a good loaf.', 'If it’s short, bring it to me. Don’t eat any first. People always eat some first.']), end: true },
  },
});

const merchants = defineDialogue({
  id: 'dlg-merc-merchants',
  npcs: ['npc-mercurialis-a', 'npc-mercurialis-b', 'npc-mercurialis-c'],
  priority: 80,
  start: () => 'w0',
  nodes: {
    w0: {
      text: (c) => rotate(c, 'w0', ['I’m not finished. I’m only up to March.', 'Would you hold my laurel? I need both hands for the next one.', 'I said the fish was from today. It was from a today.']),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Mercury's Water: Lucius Septimius

// Septimius cannot stop talking when he is frightened, and each reason he gives is a new one.
const lucius = defineDialogue({
  id: 'dlg-merc-lucius',
  npcs: [LUCIUS],
  priority: 60,
  start: (c) => {
    const until = Number(c.flag('merc-sealed-until')) || 0;
    if (until > c.game.time.totalHours) return 'lSealed';
    const s = stage(c, MERC);
    if (s === 'test') return 'l0';
    if (s === 'choose') return 'lChoose';
    return '';
  },
  nodes: {
    lSealed: { text: 'I’m shut. Eight days. He’s been past four times this morning to look at it, and he waves.', end: true },
    l0: {
      text: 'Come in, come in, smell that! That’s Venafrum, that is, I know the tree! How much do you want? Have you brought something to put it in?',
      choices: [
        { text: 'This.', if: (c) => c.hasItem(MEASURE), goto: 'lFill' },
        { text: 'Show me what you’ve got.', end: true, effects: (c) => c.openService('barter') },
        { text: 'Not today.', end: true },
      ],
    },
    lFill: { text: 'Of course! That’s a nice little... where did you get that? It’s got a stamp on it. No, no, I’ll fill it. One measure. Everybody can see it’s one measure.', next: 'lShort' },
    lShort: { speaker: 'narrator', text: 'He pours in his whole measure and shakes out the last drop. The oil stops a finger and a half below the rim. The woman behind you leans over to look, and then looks at her own jar.', next: 'lChoose' },
    lChoose: {
      text: 'It’s the cold. Oil goes down in the cold. Or that’s a big one, they do come big. It was my mother’s, this measure! What do you want? Do you want some olives?',
      choices: [
        { text: 'Fifteen denarii, and it was the cold.', goto: 'lSqueezed' },
        {
          text: 'I was at the spring. I heard you tell him how short it was.',
          check: { skill: 'rhetoric', difficulty: 40, label: 'Persuade', pass: 'lWarned', fail: 'lWarnFail' },
        },
        { text: 'I’m taking this back to Naevius.', goto: 'lClerk' },
        { text: 'Show me what you’ve got.', end: true, effects: (c) => c.openService('barter') },
        { text: 'I’ll think about it.', end: true },
      ],
    },
    lSqueezed: { text: 'Fifteen? I only make that in... ten, eleven, that’s a bad one, sorry, fifteen. You’re not from the aediles at all, are you? You’re just like me!', end: true },
    lWarned: { text: 'He told you? No. You heard. Did he hear? He must have, if you did! I’ll use the big one. I’ve got a big one, it’s under here. And yours at what it cost me. Is he still listening?', end: true },
    lWarnFail: { text: 'That’s between me and him! I’ve paid for that! I gave him a whole jar. Nearly.', next: 'lChoose' },
    lClerk: { text: 'Naevius? Oh, not Naevius. He’ll be so happy!', end: true },
  },
});

// ------------------------------------------------------------------ Free by the God's Hand: Daos

// Forty years a cook: he minds the porridge here more than he minds having died.
const daos = defineDialogue({
  id: 'dlg-daos',
  npcs: [DAOS],
  priority: 80,
  start: (c) => {
    const s = stage(c, SERVUS);
    if (s === 'start') return 'd0';
    if (s === 'proofs' || s === 'bridge') return 'dWait';
    if (s === 'fight') return 'dFight';
    if (s === 'report') return 'dFree';
    if (outcome(c, SERVUS) === 'done') return 'dAfter';
    if (outcome(c, SERVUS) === 'fail') return 'dGone';
    return completed(c, 'mq-03-lemuria') ? 'd0' : 'dIdle';
  },
  nodes: {
    d0: {
      text: 'Taste that. No, don’t, you’ve got your health. They boil it with the lid on. I’m a cook, I was forty years a cook in one house, and I lie here and I can hear the lid.',
      choices: [
        { text: 'How did you get here?', goto: 'dNow' },
        { text: 'You’re free. It’s the law, if they left you here and you lived.', goto: 'dEdict' },
        { text: 'I’ll help you.', goto: 'dAccept' },
        { text: 'I have to go.', end: true },
      ],
    },
    dNow: {
      text: 'I had the fever. The master doesn’t like illness in a kitchen, so they put me on a cart and left me at the door. I was meant to die. I was going to, and then somebody brought me that.',
      next: 'dSteward',
    },
    dSteward: { text: 'Now Stichus wants me back. He’s the steward. He’s coming over the bridge at the third hour with two men, to carry me. I can walk!', next: 'd0' },
    dEdict: { text: 'So they tell me. Claudius said it. It’s no good my saying it, I’m the cook. It wants somebody who saw me come in, and I was the only one lying down.', next: 'd0' },
    dAccept: {
      text: 'You want two who saw it. Philo, he looks after the temple. Cleon, in the porch, with the leg. And Bato drove the cart, he’s at the end of the bridge. Eat before you go. Not here.',
      end: true,
    },
    dWait: {
      text: (c) => {
        const n = proofs(c).length;
        return n >= 3
          ? 'All three? Even Bato? I threw up in his cart!'
          : n === 2
            ? 'That’s two. He comes to the bridge at the third hour. He’s never late. I used to do his breakfast by him.'
            : n === 1
              ? 'That’s one. It wants another. There’s Philo at the temple, Cleon in the porch, Bato at the bridge.'
              : 'Philo at the temple, Cleon in the porch, Bato at the bridge. I’d come with you, but they count us at noon.';
      },
      end: true,
    },
    dFight: { text: 'Not their heads! I’ve known those boys since they were on milk! Hit them lower down!', end: true },
    dFree: {
      text: 'He’s gone? He’s just gone? What did he say about the eggs? The master has them soft, and nobody there knows how long.',
      choices: [{ text: 'It isn’t your job now.', goto: 'dStone' }],
    },
    dStone: { speaker: 'narrator', text: 'He thinks about that. Then he takes the black stone off his neck and puts it in your hand, and closes your fingers over it, hard, the way you’d shut a pie.', next: 'dKitchen' },
    dKitchen: { text: 'That got me through the fever. You have it. I’m going to go in there and take the lid off.', end: true },
    dAfter: { text: (c) => rotate(c, 'dAfter', ['They’ve given me the kitchen. Two people got up and walked this morning, and Philo’s put it down to the god.', 'I had an egg today. I did it for myself. I like them hard! All that time!']), end: true },
    dGone: { speaker: 'narrator', text: 'He is rolling up his mat. He does not look round.', end: true },
    dIdle: { text: (c) => rotate(c, 'dIdle', ['Is there a smell of burning? It’s from in there. It’s been burning since the Nones.', 'I’m better. I’m not well, with that food, but I’m better.']), end: true },
  },
});

// ------------------------------------------------------------------ Free by the God's Hand: the witnesses

const WITNESS_OF: Record<string, { key: string; offer: string; done: string; idle: string }> = {
  'npc-philo-aedituus': { key: 'attendant', offer: 'aOffer', done: 'aDone', idle: 'aIdle' },
  'npc-cleon-aegrotus': { key: 'patient', offer: 'pOffer', done: 'pDone', idle: 'pIdle' },
  'npc-bato-carter': { key: 'carter', offer: 'cOffer', done: 'cDone', idle: 'cIdle' },
};

const witnesses = defineDialogue({
  id: 'dlg-daos-witnesses',
  npcs: Object.keys(WITNESS_OF),
  priority: 80,
  start: (c) => {
    const w = WITNESS_OF[c.npcId];
    const s = stage(c, SERVUS);
    if (!w) return '';
    if (s === 'proofs' || s === 'bridge') return proofs(c).includes(w.key) ? w.done : w.offer;
    return w.idle;
  },
  nodes: {
    // Philo, the attendant: whispers, because they are asleep, and wants to know what everybody dreamt.
    aOffer: {
      text: 'Sh. They’re dreaming. The cook? Yes, I’ve got him here. “Before the Nones. One Syrian, hot. A purse. Two men, who ran.” I write it all down, in case it turns out to be the god.',
      choices: [
        { text: 'Would you say that to the steward, on the bridge?', goto: 'aProof' },
        { text: 'I’ll let them sleep.', end: true },
      ],
    },
    aProof: { text: 'Out loud? I haven’t talked out loud since the winter. Yes. Yes, all right. I’ll bring the tablet, and if I can’t do it, you hold it up.', end: true },
    aDone: { text: 'The third hour. I’ve been practising, down by the water. Hello! Like that.', end: true },
    aIdle: {
      text: (c) =>
        rotate(c, 'aIdle', [
          'Sh. That one’s nearly there, look at his feet.',
          'If you want to be cured, you sleep here, and then you tell me what you saw. Don’t tell me about falling. Everybody falls.',
          'The old cook on the bench got better, and he says he dreamt about onions. I don’t know what I’m supposed to do with onions.',
        ]),
      end: true,
    },
    // Cleon, with the leg: nine nights, and everybody else gets the snake.
    pOffer: {
      text: 'Has the god sent you? Oh. No, I saw it, I see everything, I don’t sleep. They put him down there and then they took his sandals off him. He was still in them!',
      choices: [
        { text: 'Come and say that to the steward.', check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'pProof', fail: 'pRefuse' } },
        { text: 'There’s a denarius in it.', bribe: { amount: 1, goto: 'pProof' } },
        { text: 'I hope you sleep.', end: true },
      ],
    },
    pProof: { text: 'It’d get me off this mat. I’m a slow walker, I’ll start now. If anybody dreams anything while I’m out, tell them it’s mine.', end: true },
    pRefuse: { text: 'And lose my place? The man on this side got the snake last night. It’s working its way along.', end: true },
    pDone: { text: 'I’m coming. I am coming. This is me coming.', end: true },
    pIdle: { text: (c) => rotate(c, 'pIdle', ['Nine nights. Everybody else gets a snake. I got my brother-in-law, and he wanted his ladder.', 'Do I look asleep to you? I was trying to look asleep.']), end: true },
    // Bato, the carter: half of it is to the mule.
    cOffer: {
      text: 'Stand still. Not you. Yes, I had him in the back. Two asses, and “don’t wait.” So I didn’t wait. Stand still! He was sick on the sacks and he said sorry to the mule.',
      choices: [
        { text: 'Say so to the steward. He’s coming here for him.', check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'cProof', fail: 'cRefuse' } },
        { text: 'Here’s two denarii for the sacks.', bribe: { amount: 2, goto: 'cProof' } },
        { text: 'Mind the mule.', end: true },
      ],
    },
    cProof: { text: 'He did say sorry. Not many do. All right, I drove him, and I’ll say I drove him. Will you give over! That’s my sleeve!', end: true },
    cRefuse: { text: 'I’ve got that house every month, for the slops. I can’t. Don’t look at me like that. She’s looking at me like that as well.', end: true },
    cDone: { text: 'I said I would. I’ll stand her across the end, and then he can’t get by without hearing it.', end: true },
    cIdle: { text: (c) => rotate(c, 'cIdle', ['Up on the island? You can walk that. I’d walk it, if I hadn’t got her.', 'Don’t stand behind her. Don’t stand in front of her either.']), end: true },
  },
});

// ------------------------------------------------------------------ Free by the God's Hand: the steward

// Stichus has a list, and it has to come out right by the end of the month.
const steward = defineDialogue({
  id: 'dlg-daos-steward',
  npcs: [STEWARD, ...MEN],
  priority: 80,
  start: (c) => {
    const s = stage(c, SERVUS);
    if (MEN.includes(c.npcId)) return s === 'bridge' ? 'mMan' : s === 'fight' ? 'mFighting' : '';
    if (s === 'bridge') return between(hourNow(c), 'h3', 'h5') ? 's0' : 'sLate';
    if (s === 'fight') return 'mFighting';
    return '';
  },
  nodes: {
    mMan: { text: (c) => rotate(c, 'mMan', ['Is he better? Is he cooking? It’s been cold beans since he went.', 'Talk to Stichus. I’m only here for the feet end.']), end: true },
    mFighting: { text: 'I don’t even want to!', end: true },
    sLate: { text: 'The third hour. I’ve got you down for the third hour. This isn’t it.', end: true },
    s0: {
      text: 'I’m doing the list for the end of the month. Kitchen: pots, nineteen. Knives, eight. Cook, one. I’ve got the pots and I’ve got the knives. Will you let us past?',
      choices: [
        {
          text: 'You left him at the temple to die. By Claudius’s law he’s free. Two people saw you do it.',
          if: (c) => proofs(c).length === 2,
          check: { skill: 'rhetoric', difficulty: 25, label: 'Persuade', pass: 'sColumn', fail: 'sPersuadeFail' },
        },
        {
          text: 'You left him at the temple to die. By Claudius’s law he’s free. There are three people behind me who saw it.',
          if: (c) => proofs(c).length >= 3,
          check: { skill: 'rhetoric', difficulty: 10, label: 'Persuade', pass: 'sColumn', fail: 'sPersuadeFail' },
        },
        {
          text: 'You left him at the temple to die. By Claudius’s law he’s free.',
          if: (c) => proofs(c).length < 2,
          check: { skill: 'rhetoric', difficulty: 55, label: 'Persuade', pass: 'sColumn', fail: 'sPersuadeFail' },
        },
        { text: 'Ten denarii, and you couldn’t find him.', bribe: { amount: 10, goto: 'sBribed' } },
        { text: 'No.', goto: 'sFight' },
        { text: 'I’ll come back.', end: true },
      ],
    },
    sColumn: {
      text: 'You saw? He saw? Then what do I put? I can’t put “free”. There isn’t a column for it.',
      choices: [
        { text: 'Put “dead”. You were sure enough at the time.', goto: 'sPersuaded' },
        { text: 'Put “cook, none”.', goto: 'sPersuaded' },
      ],
    },
    sPersuaded: { text: 'None. Then it comes out. Pots, nineteen, knives, eight, and I’ll have to tell him about the eggs. Come on, you two. Leave the hurdle.', end: true },
    sPersuadeFail: { text: 'I dare say. I don’t do laws. I do pots, knives, cook.', next: 's0' },
    sBribed: { text: 'Ten. Received. No, I won’t write that down. Then he died, poor old man, and I was very upset. Look upset, you two.', end: true },
    sFight: { text: 'It’s on the list! Boys! Boys, it’s on the list!', end: true },
  },
});

// Crispina is the QUESTS I crew's keeper: the quest works without her (the curator is the other ending),
// so her line is part of the content only when she is in the life data.
const hasCrispina = LIFE.keepers.some((k) => k.id === CRISPINA);

export default [eutychus, curator, rufus, lucrio, caught, yard, ...(hasCrispina ? [crispina] : []), clerk, merchants, lucius, daos, witnesses, steward];
