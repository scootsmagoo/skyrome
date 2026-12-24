/**
 * The Ludus Magnus (docs/CONTENT.md §3.2.1, lud-01-sacramentum): Glaucus the doctor (sign on as a
 * guest or swear the oath), Successus at the armory (kit), Asiaticus the referee (calls the three
 * bouts), Auctus the thraex (the Mus topic), Nereus (after the bout, and the missio at its end),
 * Hermippus the physician (patches you up and tells you to rest until the lamps are lit), the
 * procurator Celer and the tiro Pullus. Node ids the quest reacts to:
 *
 *   npc-glaucus      n1 (the offer; starts the quest), signedGuest, signedOath; named (mq-02's clue)
 *   npc-successus    issueScutum, issueParmula, issueOwn
 *   npc-asiaticus    begin1, begin2, begin3; lusioBegin (job-ludus-lusio, the daily practice bout)
 *   npc-auctus       mus (the clue; also completes mq-02 'ask')
 *   npc-nereus       spared, struck (the missio choice)
 *   npc-hermippus    patched
 *
 * Small things that carry: what Asiaticus shouts for you (ludus-name, content/ringname.ts), where Celer
 * sends word if you die (ludus-send-to 'pig' | 'mother' | 'nowhere'; ludus-boy-sent when you lose a bout),
 * the nine swords (Euhodus, vendors.ts; nine-swords, nine-counted), Pullus's mother and Philadelphus's
 * oven (pullus-oven 'asked' | 'yes' | 'done'), the cloak the Mouse stole (mus-cloak → cloak-returned).
 *
 * After lud-01 Asiaticus offers the daily practice bout (job-ludus-lusio, world-life §4.7), and
 * Hermippus' talk carries the life lines of src/life/talk.ts (his mortar, when the CRAFT crew's
 * bench is there).
 */
import { between } from '../../content/hours';
import { completed, female, hourNow, outcome, questVar, rotate, running, stage, treat } from '../../content/talk';
import { person } from '../../content/people';
import { lusioFoe } from '../../life/jobs/lusio';
import { jobKey } from '../../life/jobs/defineJob';
import { jobRuntime, lifeChoices } from '../../life/talk';
import { defineDialogue, type DialogueChoice, type DialogueContext } from '../types';

const LUD = 'lud-01-sacramentum';
const MQ2 = 'mq-02-tabella';
const LUSIO = 'job-ludus-lusio';

/** Why the practice bout can't be had now (shown on the disabled choice), or '' when it can. */
const lusioWhy = (c: DialogueContext) => {
  const rt = jobRuntime(LUSIO);
  if (!rt || rt.offerable(c.game)) return '';
  return (c.game.life?.store.today(jobKey(LUSIO)) ?? 0) > 0 ? 'One bout a day for guests.' : 'Only in drill hours.';
};
const STAGES = ['start', 'kit', 'bout1', 'bout2', 'bout3', 'missio', 'done', 'done-half'];
/** How far lud-01 has got (−1 before it starts; the end stages count as the last). */
const reached = (c: DialogueContext, s: string) => {
  const q = c.quest(LUD);
  if (!q || (!q.running && !q.done)) return false;
  return STAGES.indexOf(q.stage) >= STAGES.indexOf(s);
};
const boutOn = (c: DialogueContext) => Number(questVar(c, LUD, 'bout')) || 0;
/** Pullus is at drill and the sand is free: the murder can be shown (mq-02). */
const sandClear = (c: DialogueContext) => !boutOn(c) && (between(hourNow(c), 'h1', 'h6') || between(hourNow(c), 'h8', 'h10'));

// ------------------------------------------------------------------ Glaucus

const glaucus = defineDialogue({
  id: 'npc-glaucus',
  npcs: ['npc-glaucus'],
  priority: 80,
  start: (c) => {
    // The main quest first: Gratus sent the player for a name (mq-02 'ludus').
    if (stage(c, MQ2) === 'ludus' && !c.flag('clue-mus')) return questVar(c, MQ2, 'demo') ? 'mqOn' : c.flag('glaucus-demo') ? 'mqAfter' : 'mq0';
    const q = c.quest(LUD);
    if (q?.done) return 'd0';
    if (q?.running && q.stage !== 'start') return boutOn(c) ? 'fighting' : 'g0';
    return 'n0';
  },
  nodes: {
    // ---- mq-02: whose stroke was it? He does not mind the murder. He minds the elbow.
    mq0: {
      text: 'Stop there. Whose foot is that, the left one? Is that yours? Put it with the other one.',
      choices: [{ text: 'A man was killed this morning, at the Capena Gate.', goto: 'mq1' }],
    },
    mq1: { text: 'Where did it go in?', choices: [{ text: 'Low. Under the ribs, and up.', goto: 'mq1b' }] },
    mq1b: {
      text: 'And the elbow? Was it in or out?',
      choices: [
        { text: 'I wasn’t looking at his elbow.', goto: 'mqShow' },
        { text: 'Out. It stuck out.', goto: 'mqOut' },
        { text: 'In.', goto: 'mqIn' },
      ],
    },
    mqIn: { text: 'In? Then he was good. I don’t know anybody good who’d do it in a gateway. …Are you sure it was in?', choices: [{ text: 'I wasn’t looking at his elbow.', goto: 'mqShow' }] },
    // In drill hours Pullus can show it, on the player: a practice bout (mq-02 'demo').
    mqShow: {
      text: (c) => (sandClear(c) ? 'Nobody ever does. Pullus! Put that down, and come and murder this visitor.' : 'Nobody ever does. Think. He’s come in low, he’s pushed. Where’s his arm?'),
      choices: [
        { text: '(Wait for Pullus.)', if: sandClear, goto: 'mqPullus' },
        { text: 'Out. His elbow stuck out.', goto: 'mqOut' },
      ],
    },
    mqPullus: { speaker: 'npc-pullus', text: 'What, properly?', next: 'mqHow' },
    mqHow: {
      text: 'With the wooden one. Low, and up. And you, stand like he stood. Tell me when it looks right.',
      choices: [
        { text: '(Let him try.)', goto: 'demo' },
        { text: 'I remember now. His elbow stuck out.', goto: 'mqOut' },
      ],
    },
    demo: { text: 'Go on, then, Pullus. Kill him.', end: true },
    mqOn: { text: 'Don’t talk to me. You’re being murdered.', choices: [{ text: 'It was the elbow. It stuck out.', goto: 'mqOut' }, { text: '(Go on being murdered.)', end: true }] },
    mqAfter: {
      text: (c) => (c.flag('glaucus-demo') === 'won' ? 'You weren’t meant to win. You were meant to be murdered. …Well? Was that how he did it?' : 'That was very good. You went down just right. …Well? Was that how he did it?'),
      choices: [{ text: 'No. The other man’s elbow stuck out.', goto: 'mqOut' }],
    },
    mqOut: { speaker: 'narrator', text: 'He walks off a little way across the sand, and comes back.', next: 'mqOut2' },
    mqOut2: { text: 'Eleven years I told him about that elbow.', next: 'named' },
    named: {
      text: 'Dizas. He calls himself the Mouse. He had thirty-one fights with that elbow, and then he stole a cloak out of the sick-room. There was a man under it.',
      effects: (c) => c.setFlag('clue-mus', true),
      next: 'mq2',
    },
    mq2: { text: 'He’s in the burned shop, off the Vicus Tuscus. He sends a boy round here for liniment.', next: 'mq2b' },
    mq2b: {
      text: 'If it comes to it, stay on his left. And tell him I asked after the elbow.',
      effects: (c) => c.setFlag('mus-elbow', true),
      end: true,
    },
    n0: {
      text: 'Don’t move. …No, leave it there, I want to remember that. Who taught you to stand? What do you want?',
      choices: [
        { text: 'To fight on your sand.', goto: 'n1' },
        { text: 'To fight. Does that bother you?', if: female, goto: 'n0f' },
        { text: 'Just looking.', end: true },
      ],
    },
    n0f: { text: 'Does what bother me? …Oh. No. You’ve a better hip for it than that boy has. It’s your thumb that bothers me.', next: 'n1' },
    n1: {
      text: 'As a guest, it’s three fights, you’re paid, and you go home. Or you swear, and then you’re the school’s and you don’t go home. It’s the same sand. Take your thumb off the top.',
      choices: [
        { text: 'As a guest.', goto: 'n2' },
        { text: 'Tell me exactly what the oath costs.', goto: 'n3' },
        { text: 'I’ll swear the oath.', goto: 'n4' },
      ],
    },
    n2: { text: 'Three denarii a bout, and more for the last. Successus has the swords. Don’t take the heavy one. Everybody takes the heavy one.', next: 'signedGuest' },
    signedGuest: { speaker: 'narrator', text: 'He writes “guest” on the roll, and next to it, “feet”.', effects: (c) => c.setFlag('ludus-status', 'guest'), end: true },
    n3: { text: 'They can burn you, tie you up, beat you, and kill you with a sword. That’s the words. There’s people who won’t sit at a table with you after. You do get your own hook.', next: 'n3b' },
    n3b: {
      speaker: 'narrator',
      text: 'The oath: Infamia +20 now, and never below 10 again; +2 for every public bout. Above 20, no equestrian’s ring. In return: the ranks of the Ludus, a name the benches know, and better purses.',
      next: 'n1',
    },
    n4: {
      text: 'Stand up straight for it, then. Heels together. Uri, vinciri, verberari, ferroque necari.',
      choices: [
        { text: '“Uri, vinciri, verberari, ferroque necari.”', goto: 'n5', effects: (c) => void c.game.factions?.join('ludus-magnus') },
        { text: 'As a guest, I think.', goto: 'n2' },
      ],
    },
    n5: { text: 'To be burned, bound, beaten, and killed by the sword. …You dropped your shoulder on “killed”.', next: 'signedOath' },
    signedOath: { speaker: 'narrator', text: 'He writes your name on the roll, under forty-one others. Nine of them have a line through.', effects: (c) => c.setFlag('ludus-status', 'auctoratus'), end: true },
    // ---- while the bouts are on
    g0: { text: 'Get a sword off Successus, and tell Asiaticus when you’re ready. And come up off your heels, you’re not waiting for a cart.', end: true },
    fighting: { text: 'Don’t look at me! Look at him! Look at his hip!', end: true },
    // ---- afterwards
    d0: {
      text: (c) =>
        rotate(c, '_after', [
          questVar(c, LUD, 'halfPurse') ? 'You were doing it right, and then you stopped. Why did you stop? It was the back foot. Come here.' : 'You did it all wrong, and he fell over. I’ve been awake about it. It was the back foot. Come here.',
          'Show me your hands. …No. Tomorrow. They’re shaking, and you’re standing there hoping I won’t say so.',
          'Is that the same thumb?',
        ]),
      choices: [
        { text: 'The man with the curved blade. Who?', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), goto: 'named' },
        { text: 'Train me.', end: true, effects: (c) => c.openService('train') },
        { text: 'Goodbye.', end: true },
      ],
    },
  },
});

// ------------------------------------------------------------------ Successus (kit and arena stock)

const successusAsk: DialogueChoice[] = [
  { text: 'What do you keep for sale?', if: (c) => completed(c, LUD) || !!c.game.player?.inventory?.count('rudis'), end: true, effects: (c) => c.openService('barter') },
  { text: 'Euhodus says you signed for nine swords.', if: (c) => c.flag('nine-swords') === 'asked' && !c.flag('nine-counted'), goto: 'nine' },
  { text: 'His boy sold one on the way here.', if: (c) => c.flag('nine-swords') === 'known', goto: 'eight' },
  { text: 'Goodbye.', end: true },
];

const successus = defineDialogue({
  id: 'npc-successus',
  npcs: ['npc-successus'],
  priority: 80,
  start: (c) => (stage(c, LUD) === 'kit' ? 'k0' : 'hub'),
  nodes: {
    k0: {
      text: 'Sign there for the sword. There for the shield. And there, that’s to say you’ve signed. Which shield is it?',
      choices: [
        { text: 'The scutum.', goto: 'issueScutum' },
        { text: 'The parmula.', goto: 'issueParmula' },
        { text: 'I’ll bring my own shield.', if: (c) => !!c.game.player?.inventory?.equipped('offHand'), goto: 'issueOwn' },
      ],
    },
    issueScutum: { text: 'The big one. It’s got nineteen on the back. If it comes back without a nineteen, it’s not mine and I don’t want it.', end: true },
    issueParmula: { text: 'The little one. People like the little one, till somebody hits them. It’s number six. I’ve written down that you smiled.', end: true },
    issueOwn: { text: 'Your own shield, then, and I’ve never seen it. The sword’s mine, it’s wood. You can’t take iron in there.', end: true },
    hub: {
      text: (c) =>
        c.flag('nine-swords') === 'told'
          ? rotate(c, '_eight', ['Eight. Go on, ask me how many.', 'Turn it over. There’s a number on it. …That’s right, that’s one of mine.'])
          : rotate(c, '_hub', ['Is that one of mine? Turn it over.', 'Don’t lean there. That’s thirty-one shields on twenty-six hooks.', 'Wait. Wait. …Eight. Yes?']),
      choices: successusAsk,
    },
    nine: { text: 'I did. I’ve got eight. I’ve counted them every night since April, in case it was me. I count everything. And that one day I had a tooth, and I just signed.', effects: (c) => c.setFlag('nine-counted', true), choices: successusAsk },
    eight: { speaker: 'narrator', text: 'He sits down on the shields. It is some time before he says anything.', next: 'eight2' },
    eight2: { text: 'So it was eight. It was eight the whole time! …I’d started on my wife’s spoons.', effects: (c) => { c.setFlag('nine-swords', 'told'); c.changeDisposition(10); }, choices: successusAsk },
  },
});

// ------------------------------------------------------------------ Asiaticus (the referee)

/** Who it is today, as he tells it (the regulars themselves: src/life/jobs/lusio.ts). */
const LUSIO_CALLS: Record<string, string> = {
  'npc-pullus': 'It’s Pullus. He’s learned to keep his shield up, and he’s very proud of it, so don’t go under it straight away.',
  'npc-auctus': 'It’s Auctus. He asked for you. He says he can hear in that ear again.',
  'lusio-ursio': 'It’s Ursio. He’s got a long spear, and a short knife. Far off, he’s got you. Close up, he’s got you. There’s a bit in the middle.',
  'lusio-callinicus': 'It’s Callinicus. He can hardly see out of that helmet, so he just keeps walking. Don’t be where he gets to.',
};

const asiaticus = defineDialogue({
  id: 'npc-asiaticus',
  npcs: ['npc-asiaticus'],
  priority: 80,
  start: (c) => {
    const s = stage(c, LUD);
    if (s === 'bout1' || s === 'bout2' || s === 'bout3') {
      if (boutOn(c)) return 'calls';
      // After a refused missio the doctor keeps the player off the sand for an hour.
      if (Number(questVar(c, LUD, 'retryAfter')) > (c.game.time?.totalHours ?? 0)) return 'rest';
      return `ready${s.slice(4)}`;
    }
    if (s === 'kit') return 'needKit';
    // The daily practice bout (after lud-01): the call, then "Ready."; while it runs, the bout.
    if (c.quest(LUSIO)?.running) return Number(questVar(c, LUSIO, 'bout')) ? 'calls' : 'lusio';
    return 'hub';
  },
  nodes: {
    lusio: {
      text: (c) => {
        const foe = lusioFoe(c.game.time?.dayIndex ?? 0);
        return LUSIO_CALLS[foe.id] ?? foe.call;
      },
      choices: [{ text: 'Ready.', goto: 'lusioBegin' }, { text: 'One moment.', end: true }],
    },
    lusioBegin: { text: 'Wait for the horn. …That was it. Go on!', end: true },
    // What does he shout? Whatever he's told (content/ringname.ts).
    ready1: {
      text: (c) =>
        c.flag('ludus-name')
          ? 'It’s Pullus. He’s new. If you see it coming, shield. If it’s too late for the shield, move. And look at him, he gets lonely.'
          : 'It’s Pullus first. What do I call you? I’ve got to shout something. I’ve got “Pullus”, and then I’ve got nothing.',
      choices: [
        { text: 'Ready.', goto: 'begin1' },
        { text: 'Nobody.', if: (c) => !c.flag('ludus-name'), goto: 'callNobody' },
        { text: 'The Terror of the Appian Way.', if: (c) => !c.flag('ludus-name'), goto: 'callTerror' },
        { text: 'One moment.', end: true },
      ],
    },
    callNobody: { text: '“Pullus, against Nobody.” …They’ll think I’m giving him the day off. All right. It’s your name.', effects: (c) => c.setFlag('ludus-name', 'nobody'), next: 'ready1' },
    callTerror: { text: 'Which part of it?', choices: [{ text: 'From Bovillae to the gate.', goto: 'callTerror2' }, { text: 'All of it.', goto: 'callTerror2' }] },
    callTerror2: { text: 'I’ll need to breathe in for that.', effects: (c) => c.setFlag('ludus-name', 'terror'), next: 'ready1' },
    ready2: {
      text: 'It’s Auctus. He’s won eighteen. He comes in low, and he comes round the side of your shield, so don’t stand behind it feeling safe.',
      choices: [{ text: 'Ready.', goto: 'begin2' }, { text: 'One moment.', end: true }],
    },
    ready3: {
      text: (c) => `It’s Nereus. When the net goes round, get out sideways. If you’re in it, shield up, and pull. And if he puts a finger up, you stop.${female(c) ? ' There’s a lot of them in. They heard it was a woman. They’ve brought cushions.' : ' You stop right then.'}`,
      choices: [{ text: 'Ready.', goto: 'begin3' }, { text: 'One moment.', end: true }],
    },
    begin1: { text: 'Wait for the horn. …No, that’s a man selling eels. Wait. …That’s it!', end: true },
    begin2: { text: 'When I put the stick in, you stop. Both of you. I’m looking at you, Auctus. …Horn!', end: true },
    begin3: { text: 'Sit down at the front! They can’t see! …Horn.', end: true },
    calls: { text: 'Apart! When the stick goes in, you stop! Whose tooth is that?', end: true },
    rest: { text: 'The doctor says an hour. Sit down. …Not there. That’s where people land.', end: true },
    needKit: { text: 'With what? You’re not bringing that in here, it’s got an edge on it. Successus has wooden ones.', end: true },
    hub: {
      text: (c) => rotate(c, '_hub', c.flag('ludus-name') === 'nobody' ? ['Nobody! Come in! …You see, it doesn’t work indoors, either.', 'A man asked me who was on next. I said Nobody. He went home.'] : ['I’m resting my voice. What is it?', 'He’s up! He’s fine. …He’s not fine. He’s up, though.', 'Mind the stick. It’s had two eyes out, and one of them was mine.']),
      choices: [
        {
          text: (c) => {
            const why = lusioWhy(c);
            return `Put me on the sand. (A practice bout)${why ? ` — ${why}` : ''}`;
          },
          if: (c) => completed(c, LUD) && !!c.game.life && !!jobRuntime(LUSIO) && !c.quest(LUSIO)?.running,
          enabled: (c) => !!jobRuntime(LUSIO)?.offerable(c.game),
          effects: (c) => c.startQuest(LUSIO),
          goto: 'lusio',
        },
        { text: 'Teach me to hold a shield.', if: (c) => completed(c, LUD), end: true, effects: (c) => c.openService('train') },
        { text: 'Goodbye.', end: true },
      ],
    },
  },
});

// ------------------------------------------------------------------ Auctus (the thraex)

const auctus = defineDialogue({
  id: 'npc-auctus',
  npcs: ['npc-auctus'],
  priority: 80,
  start: (c) => (reached(c, 'bout3') ? 'a0' : 'b0'),
  nodes: {
    b0: {
      text: 'Have I hit you? …Then I don’t know you. Come back when I’ve hit you.',
      choices: [
        { text: 'A man was killed at the Capena Gate. Low, and up, with a bent knife.', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), check: { skill: 'rhetoric', difficulty: 25, pass: 'mus', fail: 'b1' } },
        { text: 'All right. Later.', end: true },
      ],
    },
    b1: { text: 'I don’t know. I don’t know you, either.', end: true },
    a0: {
      text: (c) => rotate(c, '_a0', ['That one on the ear was good. I can still hear it. Sit down.', 'Come round this side. It’s that ear.']),
      choices: [
        { text: 'A man was killed at the Capena Gate. Low, and up, with a bent knife.', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), goto: 'mus' },
        { text: 'How do I beat Nereus?', goto: 'a1' },
        { text: 'Goodbye.', end: true },
      ],
    },
    a1: { text: 'He’s polite. When he’s being polite to you, look for the net. If it’s on you, shield up and pull. He got me lying there thinking about it.', choices: [{ text: 'A man was killed at the Capena Gate. Low, and up, with a bent knife.', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), goto: 'mus' }, { text: 'Goodbye.', end: true }] },
    mus: {
      text: 'With his elbow out? That’s Dizas. The Mouse. He’s in the burned shop, off the Vicus Tuscus. Don’t tell Glaucus about the elbow. He takes it personally.',
      effects: (c) => c.setFlag('clue-mus', true),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Nereus

const nereusAsk: DialogueChoice[] = [
  { text: 'You were holding back.', if: (c) => !c.memory.r1, goto: 'r1' },
  { text: 'Thirty-one wins. Why are you still here?', if: (c) => !c.memory.r3, goto: 'r3' },
  { text: 'Teach me the spear.', goto: 'r2' },
  { text: 'Goodbye.', end: true },
];

const nereus = defineDialogue({
  id: 'npc-nereus',
  npcs: ['npc-nereus'],
  priority: 80,
  start: (c) => {
    const q = c.quest(LUD);
    if (q?.running && q.stage === 'missio') return 'm0';
    if (q?.done) return 'r0';
    return 'idle';
  },
  nodes: {
    // ---- the missio (a lusio: nobody dies, and the winner decides)
    m0: {
      speaker: 'narrator',
      text: (c) =>
        `Nereus is down on one knee, with one finger up. Asiaticus has put his stick between you, and everybody is looking at you.${c.flag('ludus-name') === 'nobody' ? ' At the back a man is asking why, if nobody’s beaten him, he’s on the floor.' : ' The benches are shouting, and it isn’t all the same word.'}`,
      choices: [
        { text: 'Spare him.', goto: 'spared' },
        { text: 'Strike the yielded man.', goto: 'struck' },
      ],
    },
    spared: {
      text: 'Thank you. It was the shield, wasn’t it? I’d have sworn you were going to go left. …Could you give me a hand up? It’s this knee.',
      effects: (c) => {
        c.game.devotion?.sparedYielded();
        c.game.standing?.addFame('dist-vallis-colossei', 2);
        c.game.factions?.addReputation('plebs', 2);
        c.setFlag('nereus-spared', true);
      },
      end: true,
    },
    struck: {
      speaker: 'npc-asiaticus',
      text: 'Get back! It’s wood! They get up again, that’s what it’s for! …Give me that. Give it to me. Look at your hands.',
      effects: (c) => {
        c.game.factions?.addReputation('ludus-magnus', -5);
        c.setFlag('nereus-spared', false);
      },
      end: true,
    },
    // ---- after the bout (dlg-lud01-nereus)
    r0: {
      text: (c) => {
        const hello = c.flag('ludus-name') === 'nobody' ? 'Good day, Nobody.' : c.flag('ludus-name') === 'terror' ? 'Good day, Terror.' : 'Good day.';
        return `${hello} ${c.flag('nereus-spared') === false && !c.memory._met ? ((c.memory._met = 1), 'No, don’t apologise. People get carried away. I only wish you’d used the flat.') : rotate(c, '_met', ['I’ve been thinking about your shield. People don’t put the shield in it. They run.', 'Would you hold that end? Thank you. No, a bit tighter.', 'Is the shoulder better? You were holding it, when you went out.'])}`;
      },
      choices: nereusAsk,
    },
    r1: { text: 'A little. If you can hear the net, it’s missed you. I let you hear it twice.', effects: (c) => { c.memory.r1 = true; }, choices: nereusAsk },
    r2: { text: 'Gladly. Hold it further back. It wants to go where you’re looking, so do look.', effects: (c) => c.openService('train'), end: true },
    r3: { text: 'They offered me the wooden sword in the spring. I said, when the nets are mended. …There’s always a bit more to do on a net.', effects: (c) => { c.memory.r3 = true; }, choices: nereusAsk },
    idle: {
      text: (c) => rotate(c, '_idle', ['Good day. I’m sorry, I can’t get up. If I let go of this, I’ll never find the end.', 'It’ll be Pullus first. He’s left-handed. He hasn’t noticed.', 'Forgive me. Were you waiting long?']),
      end: true,
    },
  },
});

// ------------------------------------------------------------------ Hermippus (the physician)

const hermippusLife = lifeChoices('npc-hermippus');

const hermippus = defineDialogue({
  id: 'npc-hermippus',
  npcs: ['npc-hermippus'],
  priority: 80,
  start: (c) => (completed(c, LUD) && !c.flag('hermippus-patched') ? 'patch' : 'hub'),
  nodes: {
    patch: {
      text: 'Does that hurt? …No, that’s the table. Does that? Good. Lie down till they light the lamps. If Glaucus comes in, shut your eyes, or he’ll want to show you what you did.',
      effects: (c) => {
        treat(c);
        c.setFlag('hermippus-patched', true);
        c.game.events.emit('rpg:notify', { text: 'Hermippus patches you up. Press T to wait until the lamps are lit.', kind: 'info' });
      },
      next: 'patched',
    },
    patched: { speaker: 'narrator', text: 'He puts a cup in your hand. It was wine once, and then something was done to it.', end: true },
    hub: {
      text: (c) => rotate(c, '_hub', ['Is that yours, or is it somebody else’s? The blood.', 'Don’t sit on that one. He’s only asleep.', 'Show me the thumbs first. It’s nearly always thumbs.']),
      choices: [
        { text: 'Wasn’t this cloak taken from here?', if: (c) => !!c.flag('mus-cloak') && !c.flag('cloak-returned') && c.hasItem('cucullus'), goto: 'cloak' },
        { text: 'Treat my wounds. (2 den.)', enabled: (c) => c.denarii() >= 2, effects: (c) => { if (c.pay(2)) treat(c); }, goto: 'treated' },
        { text: 'What do you sell?', end: true, effects: (c) => c.openService('barter') },
        { text: 'Teach me. (Medicina)', end: true, effects: (c) => c.openService('train') },
        // His mortar and anything else the life of the city gives him (src/life/talk.ts).
        ...hermippusLife.choices,
        { text: 'Goodbye.', end: true },
      ],
    },
    cloak: { text: 'That one? There was a man under that. He’s asked me for it every day since the winter.', choices: [{ text: '(Give it back.)', goto: 'cloak2', effects: (c) => { if (c.takeItem('cucullus')) c.setFlag('cloak-returned', true); } }, { text: 'I’ll hang on to it for now.', goto: 'hub' }] },
    cloak2: { speaker: 'narrator', text: 'He takes it behind the curtain. There is some talk, and he comes out again without it.', next: 'cloak3' },
    cloak3: { text: 'He says it’s been worn.', effects: (c) => c.changeDisposition(8), next: 'hub' },
    treated: { text: 'There. You can use it, but don’t use it for anything.', next: 'hub' },
    ...hermippusLife.nodes,
  },
});

// ------------------------------------------------------------------ the rest of the school

const SEND: Record<string, string> = {
  pig: 'The Silver Pig. He’ll be pleased. We won’t see him again tonight.',
  mother: 'How far’s that? …He’ll want the mule, then.',
  nowhere: 'That’s what I’ve got down for all of them. No, it is. Look, all the way down.',
};
const BOY: Record<string, string> = {
  pig: 'You’re all right, then. The boy’d gone. He’s told the whole of the Silver Pig you’re dead. They’ve had a collection.',
  mother: 'You’re all right, then. The boy’d gone to your mother. I’ve sent another boy after him, and he’s the slower one.',
  nowhere: 'You’re all right? I’d ruled you off. I’ll have to do the whole page again.',
};

const celer = person({
  id: 'npc-celer',
  flow: true,
  greet: 'Where do we send word, if you die? It’s only so that the boy knows which way to run.',
  again: (c) => {
    if (c.flag('ludus-boy-sent')) {
      c.setFlag('ludus-boy-sent', false);
      return BOY[String(c.flag('ludus-send-to'))] ?? BOY.nowhere;
    }
    return rotate(c, '_again', ['Two bronze lamps, one boar. …No, we haven’t got a boar. Who’s written “boar”?', 'If it’s about the barley, I know about the barley.', 'Are you today’s, or are you yesterday’s?']);
  },
  choices: [
    { text: 'To the Silver Pig.', if: (c) => !c.flag('ludus-send-to'), goto: 'send', effects: (c) => c.setFlag('ludus-send-to', 'pig') },
    { text: 'To my mother.', if: (c) => !c.flag('ludus-send-to'), goto: 'send', effects: (c) => c.setFlag('ludus-send-to', 'mother') },
    { text: 'I’m not going to die.', if: (c) => !c.flag('ludus-send-to'), goto: 'send', effects: (c) => c.setFlag('ludus-send-to', 'nowhere') },
  ],
  topics: [
    { ask: 'Does the school make any money?', say: 'They eat barley for two years, and then it’s all over in an afternoon. I’ve asked if we could have longer afternoons.', once: true },
    { ask: 'I’m looking for a man who hires out knives.', say: 'Half of them could do it, and none of them’d tell me. Ask Glaucus. He doesn’t know their names, but he knows their arms.', if: (c) => stage(c, MQ2) === 'ludus' && !c.flag('clue-mus'), once: true },
    { ask: 'Why hasn’t Nereus been let go?', say: 'We offered him in the spring! He said, when the nets are mended. I went down there and counted the nets. There’s one.', once: true },
  ],
  nodes: { send: { text: (c) => SEND[String(c.flag('ludus-send-to'))] ?? SEND.nowhere } },
  bye: 'Goodbye.',
});

const tirones = person({
  id: 'npc-ludus-tirones',
  npcs: ['npc-pullus'],
  flow: true,
  greet: 'You’re the guest. I’m supposed to hit you. Is that all right?',
  again: (c) => {
    if (c.flag('pullus-oven') === 'yes') {
      c.setFlag('pullus-oven', 'done');
      return 'She came! She cried. She said I’d got thin. I carried sixty sacks for that man, and my arms won’t go up. Don’t tell Glaucus.';
    }
    return rotate(c, '_again', reached(c, 'bout2') ? ['I nearly had you. Did it look as if I nearly had you? From outside?', 'I’ve been practising that. It’s the same as before, but I shout.'] : ['Which hand do you hold yours in? …Oh.', 'I’ve been hitting the post. I think I’ve hurt it.']);
  },
  topics: [
    { ask: 'Does your mother know you’re here?', say: 'She thinks I’m at a baker’s. She’s coming up for the games, and she says she wants to see the oven.', if: (c) => !c.flag('pullus-oven'), once: true },
    { ask: 'There’s a baker in the Velabrum. You could borrow his.', say: 'Would he let me stand in it? …By it. Would you ask him? I’d ask, but they count us.', if: (c) => !!c.memory['_once:t0'] && !c.flag('pullus-oven'), effects: (c) => c.setFlag('pullus-oven', 'asked') },
    { ask: 'Why did you sign on?', say: 'My father owed fifteen hundred. It’s only for the year. There were five of us came in. They don’t say anything, you just notice there’s a hook.', once: true },
    { ask: 'How’s the training?', say: 'Glaucus says I always look at where I’m going to hit. So now I look somewhere else. And now I miss.', once: true },
  ],
  bye: 'Goodbye.',
});

export default [glaucus, successus, asiaticus, auctus, nereus, hermippus, celer, tirones];
