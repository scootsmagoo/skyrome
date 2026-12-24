/**
 * The conspiracy board (*Tabula Coniuratorum*, GDD §10.2; docs/STORY.md chapter 5): four groups
 * of plotters ("cells"), three hidden members in each, and the clues the player carries pinned
 * under them. Pudens opens it in mq-05-tabula (flag `board-open`); from then on it is a page of
 * the journal.
 *
 * Pure: the view is computed from what the player has and the saved flags. Act II unmasks a member
 * by setting the flag `board:<member id>` (and `board-how:<member id>`, a line on how the player
 * proved it) and breaks a cell when all three are unmasked; breaking three cells is the goal
 * ("unmask enough of them to break three groups").
 */

export type CellId = 'purse' | 'aurum' | 'falx' | 'toga';

export interface BoardMember {
  id: string;
  /** Their name, shown once unmasked. */
  name: string;
  /** What they are, shown once unmasked. */
  role: string;
}

export interface BoardCell {
  id: CellId;
  title: string;
  latin: string;
  /** One line: who these people are. */
  blurb: string;
  members: [BoardMember, BoardMember, BoardMember];
  /** Pudens's first lead: where to start on this cell. */
  lead: string;
}

/** What the board reads from the game. */
export interface BoardState {
  hasItem(id: string): boolean;
  flag(name: string): number | string | boolean | undefined;
}

export interface BoardClue {
  id: string;
  /** The cell it is pinned under, or null for the note about the camp. */
  cell: CellId | null;
  title: string;
  text: string;
  /** Is it on the board? */
  known(s: BoardState): boolean;
}

/** The flag mq-05 sets when Pudens shows the board. */
export const BOARD_FLAG = 'board-open';
/** Cells to break before October (GDD §10.2: three of four unlock Act III). */
export const CELLS_NEEDED = 3;

export const CELLS: BoardCell[] = [
  {
    id: 'purse',
    title: 'The Purse',
    latin: 'Sacculus',
    blurb: 'Who pays for it.',
    members: [
      { id: 'pinarius-avitus', name: 'Sextus Pinarius Avitus', role: 'contractor for the army’s grain' },
      { id: 'euhodus', name: 'Tiberius Claudius Euhodus', role: 'freedman, dealer in arms' },
      { id: 'hermogenes', name: 'Hermogenes', role: 'banker at the Basilica Aemilia' },
    ],
    lead: 'There’s half a name there that buys wheat for the army. I’d begin with him. He has bays at Agrippa’s warehouse.',
  },
  {
    id: 'aurum',
    title: 'The Eastern Gold',
    latin: 'Aurum Parthicum',
    blurb: 'Where the money comes from.',
    members: [
      { id: 'mercator-piperis', name: 'Malchus son of Iarhai', role: 'of Palmyra, dealer in pepper and silk at the Horrea Piperataria' },
      { id: 'asclepiodotus', name: 'Asclepiodotus', role: 'Chaldaean astrologer' },
      { id: 'mardonius', name: 'Mardonius', role: 'a courier of the Castra Peregrina' },
    ],
    lead: 'Gratus went and asked questions at the pepper warehouse. A week later he had his sunstroke.',
  },
  {
    id: 'falx',
    title: 'The Dacian Blades',
    latin: 'Falx',
    blurb: 'Who would do it.',
    members: [
      { id: 'mucapor', name: 'Mucapor', role: 'falx champion' },
      { id: 'daizus', name: 'Daizus', role: 'a freed builder on the Baths of Trajan' },
      { id: 'tarbus', name: 'Tarbus', role: 'a trainer at the Ludus Dacicus' },
    ],
    lead: 'There’s a Mucapor fights out of the Dacian school. They’ve shut the gate to visitors. Leave him till I find you a way in.',
  },
  {
    id: 'toga',
    title: 'The Toga',
    latin: 'Toga',
    blurb: 'Somebody I’ve had dinner with.',
    members: [
      { id: 'valerius-asper', name: 'Quintus Valerius Asper', role: 'a disgraced senator' },
      { id: 'naevius-vitulus', name: 'Sextus Naevius Vitulus, “Vitis”', role: 'a praetorian centurion gone rogue' },
      { id: 'chrysogonus', name: 'Marcus Ulpius Chrysogonus', role: 'a freedman scribe of the imperial chancery' },
    ],
    lead: 'He knew where Caesar would be standing, and where the guard would be. I’ve nothing I can give you yet.',
  },
];

export const CLUES: BoardClue[] = [
  {
    id: 'tabula-rasa',
    cell: 'purse',
    title: 'The scraped tablet',
    text: 'From the Mouse’s box. Somebody has scraped it, and not very well. “…NARIVS AVIT…”, “…VHOD…”, “HERMOG…”.',
    known: (s) => s.hasItem('quest-tabula-rasa'),
  },
  {
    id: 'drachma',
    cell: 'aurum',
    title: 'A Parthian drachm',
    text: 'It was in with the Mouse’s wages.',
    known: (s) => s.hasItem('quest-drachma-parthica'),
  },
  {
    id: 'pepper',
    cell: 'aurum',
    title: 'The man who smelled of pepper',
    text: 'He has rings on. He paid the Mouse forty denarii for my list, and he paid the archer.',
    known: () => true,
  },
  {
    id: 'tessera',
    cell: 'falx',
    title: 'The bone token',
    text: 'It has a curved knife scratched on it, and MVCAPOR. The archer had it on him.',
    known: (s) => s.hasItem('quest-tessera-mucaporis'),
  },
  {
    id: 'sagitta',
    cell: 'falx',
    title: 'The Dacian arrow',
    text: 'Red bands and grey goose. There wasn’t one, so somebody has written “hawk” on the string.',
    known: (s) => s.hasItem('quest-sagitta-dacica'),
  },
  // mq-06-sacculus, The Purse (docs/STORY.md chapter 6).
  {
    id: 'rationes-euhodi',
    cell: 'purse',
    title: 'Euhodus’s order-book',
    text: 'One page. “To P. A., at Agrippa’s, in wheat sacks: 200 sicae, 6 bows, 300 arrows. Paid through H.” There’s a horse on the back.',
    known: (s) => s.hasItem('quest-rationes-euhodi'),
  },
  {
    id: 'tabulae-lyci',
    cell: 'purse',
    title: 'Lycus’s tablets',
    text: 'Silver changed by weight for Pinarius, every Nones since March. The names are in, but you have to hold it to the light.',
    known: (s) => s.hasItem('quest-tabulae-lyci'),
  },
  {
    id: 'knives-in-wheat',
    cell: 'purse',
    title: 'Knives in the wheat',
    text: 'Avitus has two hundred knives and six bows in with the army’s wheat, in his bays at Agrippa’s warehouse.',
    known: (s) => s.flag('mq06-knives-found') === true,
  },
  {
    id: 'avitus-fate',
    cell: 'purse',
    title: 'Avitus',
    text: '',
    known: (s) => typeof s.flag('mq06-avitus-fate') === 'string',
  },
  {
    id: 'scribe',
    cell: 'toga',
    title: 'A scribe paid for fine work',
    text: '“To M. Ulpius Chrysogonus, of the chancery, for the fine hand: 2,000 sesterces.” It was in with the wheat.',
    known: (s) => s.hasItem('quest-chartae-aviti'),
  },
  // mq-07-aurum, The Eastern Gold (docs/STORY.md chapter 7).
  {
    id: 'silver-in-pepper',
    cell: 'aurum',
    title: 'Silver under the pepper',
    text: 'There are Parthian drachms in Malchus’s pepper, about as far down as your elbow. The customs men weigh the sacks. They don’t put their arms in.',
    known: (s) => s.flag('mq07-silver-found') === true,
  },
  {
    id: 'rationes-malchi',
    cell: 'aurum',
    title: 'Malchus’s ledger',
    text: '“To H., silver, by weight. To the Lion, 500, for the road.”',
    known: (s) => s.hasItem('quest-rationes-malchi'),
  },
  {
    id: 'tabula-siderum',
    cell: 'aurum',
    title: 'The star tables',
    text: 'Gemellus read one. “October. The courier will say which gate.” He says there’s a mistake in “courier”.',
    known: (s) => s.flag('mq07-cipher-read') === true,
  },
  {
    id: 'genitura',
    cell: 'aurum',
    title: 'Caesar’s nativity',
    text: 'October is marked, and “the departure”. You can be drowned for having one of these, so it’s under a dish.',
    known: (s) => s.hasItem('quest-genitura-caesaris') || s.flag('mq07-saw-nativity') === true,
  },
  {
    id: 'epistula-mardonii',
    cell: 'aurum',
    title: 'Mardonius’s letter',
    text: '“Festus comes by the Appian Way on the eleventh, at dawn, to the Capena gate.”',
    known: (s) => s.hasItem('quest-epistula-mardonii'),
  },
  {
    id: 'mardonius-fate',
    cell: 'aurum',
    title: 'Mardonius',
    text: '',
    known: (s) => typeof s.flag('mq07-mardonius-fate') === 'string',
  },
  {
    id: 'praetorian',
    cell: 'toga',
    title: 'The praetorian with the plan',
    text: 'Mardonius says it was a centurion of the guard who told them where Caesar would stand. He says he only knows him to nod to.',
    known: (s) => s.flag('mq07-mardonius-fate') === 'taken',
  },
  {
    id: 'bitus',
    cell: 'falx',
    title: 'Bitus',
    text: 'He’s in the cell across the yard. He isn’t eating.',
    known: (s) => s.flag('bitus-fate') === 'spared',
  },
  // In the middle, with a thread to everything (mq-05: what Pudens calls it, the player knows better).
  {
    id: 'list',
    cell: null,
    title: 'Rufa’s shopping list',
    text: '“Nails, forty, long ones. Blue thread. Something for my husband’s foot. Ask what happened to the pig. Do not trust the man with the fish. The money is in the sock.” All the threads go to this one.',
    known: (s) => typeof s.flag('pudens-list') === 'string',
  },
  {
    id: 'leak',
    cell: null,
    title: 'Somebody here',
    text: 'Somebody in the camp told them Festus’s road, and the hour.',
    known: () => true,
  },
  {
    id: 'tabula-sicarii',
    cell: null,
    title: 'The knife-man’s tablet',
    text: '“THE NEW ONE. AT THE LAMPS, OR BEFORE THE CAMP.” It’s the couriers’ own red wax.',
    known: (s) => s.hasItem('quest-tabula-sicarii'),
  },
];

export interface BoardMemberView {
  id: string;
  unmasked: boolean;
  /** "Unknown" until unmasked. */
  name: string;
  role: string | null;
  /** How the player proved it (once unmasked), e.g. "His own fletching, on the Column’s arrow." */
  how: string | null;
}

export interface BoardCellView {
  id: CellId;
  title: string;
  latin: string;
  blurb: string;
  members: BoardMemberView[];
  clues: { id: string; title: string; text: string }[];
  lead: string;
  broken: boolean;
}

export interface BoardView {
  cells: BoardCellView[];
  /** Clues about the camp itself (not pinned under a cell). */
  notes: { id: string; title: string; text: string }[];
  broken: number;
  needed: number;
}

/** The board's line on Mardonius, by what the player did with him (mq-07). */
const MARDONIUS_FATE: Record<string, string> = {
  taken: 'He’s in the cell across the yard. He’s made friends with the guard.',
  father: 'The old man in the cave has him. Pudens has asked twice, and been told to mind the third step.',
  killed: 'Dead, in the cave.',
};

/** And on Avitus (mq-06). */
const AVITUS_FATE: Record<string, string> = {
  arrested: 'He’s in the camp. He has asked what they charge for the room.',
  ran: 'He went down the river in the dark. They’ll all have heard by now.',
  killed: 'Dead, in his counting-room.',
};

export const isBoardOpen = (s: BoardState): boolean => s.flag(BOARD_FLAG) === true;
export const isUnmasked = (s: BoardState, memberId: string): boolean => s.flag(`board:${memberId}`) === true;
/** The flag naming how a member was unmasked (a short line for the board). */
export const howFlag = (memberId: string): string => `board-how:${memberId}`;

/** The board as the player knows it (null until Pudens has shown it). */
export function boardView(s: BoardState): BoardView | null {
  if (!isBoardOpen(s)) return null;
  const text = (c: BoardClue): string => {
    if (c.id === 'avitus-fate') return AVITUS_FATE[String(s.flag('mq06-avitus-fate'))] ?? '';
    if (c.id === 'mardonius-fate') return MARDONIUS_FATE[String(s.flag('mq07-mardonius-fate'))] ?? '';
    // What the player told Pudens about the list (mq-05).
    if (c.id === 'list') return `${c.text}${s.flag('pudens-list') === 'mine' ? ' Under it he has written “Aricia”.' : s.flag('pudens-list') === 'pig' ? ' He has two men in the Silver Pig.' : ''}`;
    // The leak, found (mq-07): it has a name now.
    if (c.id === 'leak' && isUnmasked(s, 'mardonius')) return 'It was Mardonius who told them Festus’s road, and the hour.';
    return c.text;
  };
  const pin = (c: BoardClue) => ({ id: c.id, title: c.title, text: text(c) });
  const cells = CELLS.map((cell): BoardCellView => {
    const members = cell.members.map((m) => {
      const unmasked = isUnmasked(s, m.id);
      const how = s.flag(howFlag(m.id));
      return { id: m.id, unmasked, name: unmasked ? m.name : 'Unknown', role: unmasked ? m.role : null, how: unmasked && typeof how === 'string' ? how : null };
    });
    return {
      id: cell.id,
      title: cell.title,
      latin: cell.latin,
      blurb: cell.blurb,
      members,
      clues: CLUES.filter((c) => c.cell === cell.id && c.known(s)).map(pin),
      lead: cell.lead,
      broken: members.every((m) => m.unmasked),
    };
  });
  return {
    cells,
    notes: CLUES.filter((c) => c.cell === null && c.known(s)).map(pin),
    broken: cells.filter((c) => c.broken).length,
    needed: CELLS_NEEDED,
  };
}
