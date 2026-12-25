/**
 * Quest items — docs/CONTENT.md §4.14 (all `type: 'quest'`, weightless, `questItem: true`: they
 * cannot be dropped, sold or stolen). Items that carry writing keep it in `text` (readable through
 * Inventory.use and the reader; see src/content/texts.ts bookViewFor).
 */
import { T12_GENITURA, T1_DECODED, T1_TABELLA, T2_EPISTULA } from '../../../content/texts';
import type { ItemDef } from '../../types';

function q(id: string, name: string, latin: string, description: string, extra: Partial<ItemDef> = {}): ItemDef {
  return { id, name, latin, type: 'quest', questItem: true, weight: 0, value: 0, icon: '◈', description, ...extra };
}

export const QUEST_ITEMS: ItemDef[] = [
  q('quest-tabella-signata', 'The Courier’s Sealed Tablet', 'tabella signata', 'Two hinged wax tablets bound with linen thread, sealed with a horseman: Festus’s ring. Nobody’s opened it. It’s what they were looking for.', { icon: '▭', text: T1_TABELLA, tags: ['tablet', 'sealed'] }),
  q('quest-epistula-festi', 'Festus’s Letter Home', 'epistula', 'A letter to his mother, never sent. It was in his bag, which he had given you instead of your own.', { icon: '✉', text: T2_EPISTULA, tags: ['letter'] }),
  q('quest-lagoena-falerni', 'Small Jar of Falernian', 'lagoena Falerni', 'A small wine jar, stopped with pitch and rolled up in a spare tunic. It was in Festus’s bag. It’s for his mother.', { icon: '◫' }),
  q('quest-sacculum-festi', 'Your Bag', 'sacculus', 'Your own bag, with the strap cut. The shopping list is gone. So are the nine denarii. There is one sock.', { icon: '◫' }),
  q('quest-chirographum-gratti', 'Receipt for a Bag', 'chirographum', 'What you have instead of your bag.', { icon: '✉', tags: ['note'], text: '“Received from the bearer on the fifth day before the Ides of May: one bag, leather, wet. In it, one sock. Held as evidence. To be given back to the owner on proof that it is theirs.”\n\n*A. Vettulenus Gratus, centurion.*' }),
  q('quest-tabula-rasa', 'Scraped Wax Tablet', 'tabula rasa', 'Somebody’s scraped this, and not very well. If you hold it under a lamp you can still see three names: “…NARIVS AVIT…”, “…VHOD…”, “HERMOG…”.', { icon: '▭', tags: ['tablet', 'clue'] }),
  q('quest-drachma-parthica', 'Parthian Drachm', 'drachma Parthica', 'A silver coin, with a king on it, in a tall hat. It’s Parthian. You can’t spend it here.', { icon: '◉', tags: ['coin-foreign', 'clue'] }),
  q('quest-tessera-peregrina', 'Gratus’s Token', 'tessera', 'A piece of bone, with a spear on it, and PEREG. It gets you into the Castra Peregrina, and it helps with soldiers (+10).', { icon: '◆', tags: ['token'] }),
  // The twins' game: the 21-letter alphabet shifted four along (X wraps to D), CONTENT.md T1.
  q('quest-clavis-cifrae', 'Gemellus’s Key', 'clavis litterarum', 'A child’s wax tablet: two alphabets, the second moved four letters along.', { icon: '▭', tags: ['tablet', 'cipher'], text: 'A B C D E F G H I K L M N O P Q R S T V X\nE F G H I K L M N O P Q R S T V X A B C D\n\n*(Four is still the number.)*' }),
  q('quest-nuntius-festi', 'Festus’s Message, Read', 'nuntius', 'Festus’s message, copied out, letter by letter.', { icon: '✉', text: T1_DECODED, tags: ['letter'] }),
  q('quest-tabella-drachmae', 'Tablet Sealed with a Drachm', 'tabella', 'It’s been sealed with a coin, and the coin was Parthian. There’s nothing in it but a tally.', { icon: '▭', text: 'XII · XII · XXIV', tags: ['tablet', 'clue'] }),
  q('quest-zona-lurconis', 'Lurco’s Purse', 'zona', 'Lurco’s purse. It’s fat, and most of that’s a bill of sale, folded up.', { icon: '◫' }),
  q('quest-titulus-onesimi', 'Bill of Sale for Onesimus', 'titulus', 'A bill of sale for a slave, crossed through.', { icon: '✉', tags: ['note'], text: 'A bill of sale for a man. It’s been crossed out.' }),
  q('quest-testimonium-sorani', 'Soranus’s Statement', 'testimonium', 'A note from a doctor, in Greek and in Latin. It says that the man was very ill, and he got better.', { icon: '✉', tags: ['note'] }),
  q('quest-genitura', 'The Sealed Nativity', 'genitura', 'Somebody’s horoscope, folded and sealed. If it’s found on you, it’s treason.', { icon: '✉', text: T12_GENITURA, tags: ['note', 'treason'] }),
  q('quest-formae-nummariae', 'Coin Moulds', 'formae nummariae', 'Clay moulds, for making denarii. They were inside a puppet.', { icon: '◫', tags: ['forgery'] }),
  q('quest-panni-picati', 'Pitch-soaked Rags', 'panni picati', 'Rags, stiff with pitch, from under the burned stair. Nobody cooks with pitch.', { icon: '◫', tags: ['evidence'] }),
  q('quest-hordeum-corruptum', 'Spoiled Barley', 'hordeum', 'Barley. Somebody’s chopped up oleander, and put it in.', { icon: '◫', tags: ['evidence'] }),
  q('quest-epistula-patroni', 'The Patron’s Note', 'epistula', 'A sealed note, from a big house.', { icon: '✉', tags: ['letter', 'sealed'] }),
  q('quest-penna-corvi', 'Raven Feather', 'penna', 'A black feather. It’s an invitation.', { icon: '◆' }),
  q('quest-nardus-falsum', 'False Nard', 'nardus adulteratus', 'A flask of “nard”. It smells like a field.', { icon: '⚱', tags: ['evidence'] }),
  // mq-04 (docs/design/mq-04-columna.md §2.1): the archer's token, and the arrow Crito takes from Gratus's shoulder.
  q('quest-tessera-mucaporis', 'Bone Token', 'tessera ossea', 'A bone counter, from a game. Somebody’s scratched a curved sword on it, and MVCAPOR.', { icon: '◆', tags: ['clue'] }),
  // mq-06-sacculus, The Purse (docs/STORY.md chapter 6).
  q('quest-saccus-frumenti', 'Sack of Wheat', 'saccus frumenti', 'It says wheat on it. You can’t run with it or jump.', { icon: '◫', tags: ['heavy', 'carry:sack'] }),
  q('quest-saccus-argenti', 'Another Sack of Wheat', 'saccus frumenti', 'It says wheat on it. It’s a small sort of wheat, and it clinks. You can’t run with it or jump.', { icon: '◫', tags: ['heavy', 'carry:sack'] }),
  q('quest-rationes-euhodi', 'Page from Euhodus’s Ledger', 'pagina rationum', '“To P. A., at Agrippa’s, in wheat sacks: 200 sicae, 6 bows, 300 arrows. Paid through H.” On the back somebody has drawn a horse.', { icon: '▤', tags: ['clue'] }),
  q('quest-tabulae-lyci', 'Lycus’s Tablets', 'tabellae', '“Silver, by weight. Silver, by weight. Silver, by weight.” It is every Nones since March. If you hold it to the light there is a name beside each one.', { icon: '▭', tags: ['clue'] }),
  q('quest-chartae-aviti', 'Avitus’s Papers', 'chartae', 'Everything he paid for, and what he thinks it should have cost. “To M. Ulpius Chrysogonus, of the chancery, for the fine hand: 2,000 sesterces.”', { icon: '▤', tags: ['clue'] }),
  // mq-07-aurum, The Eastern Gold (docs/STORY.md chapter 7).
  q('quest-rationes-malchi', 'Malchus’s Ledger', 'rationes', 'In Greek. “To H., silver, by weight. To the Lion, 500, for the road.” Most of it is presents.', { icon: '▤', tags: ['clue'] }),
  q('quest-tabula-siderum', 'A Star Table', 'tabula siderum', 'Where the planets are, in columns. The sun is in it twice.', { icon: '✶', tags: ['clue'] }),
  q('quest-genitura-caesaris', 'Caesar’s Nativity', 'genitura', 'Caesar’s stars, with October marked and two words in Greek: “the departure”. You can be drowned for having one of these.', { icon: '✶', tags: ['clue', 'contraband'] }),
  q('quest-epistula-mardonii', 'Mardonius’s Letter', 'epistula', '“Festus comes by the Appian Way on the eleventh, at dawn, to the Capena gate.” It is a neat hand, and there is a ring of oil on it.', { icon: '✉', tags: ['clue'] }),
  q('quest-sagitta-dacica', 'Dacian Arrow', 'sagitta', 'Crito pulled it out of Gratus. It has red bands on the shaft, and there never was one.', { icon: '➶' }),
  // mq-05 (docs/STORY.md chapter 5): what the sicarius under the Arch of Dolabella carried.
  q('quest-tabula-sicarii', 'The Knife-Man’s Tablet', 'tabella', 'A small wax tablet from the man in the dark cloak. THE NEW ONE. AT THE LAMPS, OR BEFORE THE CAMP. The wax is red, and there is a horseman with a spear stamped on the frame.', { icon: '▭', tags: ['clue'] }),
];
