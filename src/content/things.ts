/**
 * "Every tier-1 landmark has a thing" (GDD §12.3, AC-23): a note or inscription to read, or a vista
 * to look at, so that seeing a place and walking to it always pays off. One entry per landmark of the
 * nine v0.1 districts (src/content/barks.ts DISTRICTS). The installer puts a "Read" or "Look" point
 * in front of each landmark's façade.
 *
 * The facts are the ones a Roman of AD 113 could know and the research docs attest (Pliny, Suetonius,
 * Livy, Josephus, Frontinus); the inscriptions are original or paraphrased, never copied, and nothing
 * is later than 113 (no Hadrianic Pantheon, no Temple of Venus and Roma, no Arch of Septimius). Texts
 * that put words on a wall are labelled invented [G] in the Lexicon.
 */
export type ThingKind = 'inscription' | 'vista' | 'note';

export interface Thing {
  /** Atlas landmark id. */
  at: string;
  kind: ThingKind;
  title: string;
  latin?: string;
  text: string;
  /** Source and confidence. */
  source: string;
  /** Where it stands from the landmark's centre, game m out along the façade normal and sideways along the façade (default: before the façade, thingPoint). */
  place?: { forward: number; side: number };
}

const t = (at: string, kind: ThingKind, title: string, text: string, source: string, latin?: string, place?: Thing['place']): Thing => ({ at, kind, title, text, source, latin, place });

export const THINGS: Thing[] = [
  // ---- dist-forum-romanum
  t('miliarium-aureum', 'note', 'The Golden Milestone', 'A pillar of gilded bronze that Augustus put up. All the roads in Italy are measured from it. The gilding has come off at the height where people lean.', 'Plutarch Galba 24, Dio 54.8 [A]; the letters unknown [U]'),
  t('rostra', 'note', 'The beaks of Antium', 'The prows of the ships taken from Antium, four hundred and fifty years ago. They were bolted on to the platform and never taken down. Anybody who makes a speech makes it from on top of them.', 'Livy 8.14 [A]; 338 BC'),
  t('basilica-julia', 'vista', 'The courts of the Hundred', 'Four courts sit in there at once, and there are only curtains between them. The Hundred Judges do wills. Each lawyer talks until his water-clock runs out, and the crowd moves over to whoever’s shouting.', 'Pliny Epist. 6.33, Quintilian 12.5.6 (four courts at once) [A]; the curtains [P]'),
  t('basilica-aemilia', 'note', 'Phrygian marble', 'The columns are Phrygian marble, with purple veins in it. It’s one of the handsomest halls in Rome. There’s a barber along the front of it, and a money-changer, and a doctor, in that order.', 'Pliny NH 36.102 [A]; the shops [P]'),
  t('temple-castor-pollux', 'inscription', 'The Twins’ rebuilt house', 'Tiberius rebuilt it, and put his brother’s name on as well as his own. There are strongrooms in the base, where people leave their money. It’s shut today, for the Lemuria.', 'Suetonius Tib. 20, Dio 55.27 [A]; the wording [G]; the strongrooms [P]', 'TI · CAESAR · AVGVSTI · F · DIVI · N · ET · NERO · CLAVDIVS · DRVSVS · GERMANICVS'),
  t('temple-vesta', 'note', 'The fire that does not go out', 'The Vestals keep the fire of Rome going in there, all day and all night, in turns. No man may go in. If the fire goes out, the one who was watching it is beaten.', 'Dionysius 2.67, Plutarch Numa 9 [A]'),
  t('curia-julia', 'vista', 'The Senate’s door', 'The Senate meets behind those bronze doors. Domitian did the place up after a fire. The senators’ people wait outside in the road, and you can tell how it’s going by how long they’ve been sitting down.', 'Chronographer of 354, Domitian’s restoration [P]'),
  t('temple-saturn', 'note', 'The treasury', 'The public money is kept in the base of the temple, and counted in there. The statue of the god has wool tied round its feet all the year, and they take it off for the Saturnalia.', 'Livy 2.21, Macrobius Sat. 1.8 [A]'),
  t('carcer-tullianum', 'note', 'The prison under the hill', 'There’s a round cell down there, under the floor. Jugurtha was put in it, and he died there. Vercingetorix waited six years, and was killed after Caesar’s triumph. There’s a man on the door.', 'Sallust Cat. 55, Plutarch Marius 12, Dio 40.41 [A]'),

  // ---- dist-capitolium
  t('temple-jupiter-capitolinus', 'vista', 'The gilded roof', 'It burned down twice in twelve years, and Domitian built it again with gold on the roof. People say that the gilding cost twelve thousand talents. In the morning you can see it from outside the walls.', 'Plutarch Publicola 15 [A]; Suetonius Dom. 5 [A]'),
  t('asylum', 'note', 'Romulus’s refuge', 'Romulus had a city and nobody to live in it. So he said that anyone who was running away from something could come here, and they did. It’s the dip between the two tops of the hill.', 'Livy 1.8 [A]'),
  t('temple-juno-moneta', 'note', 'The warning of the geese', 'When the Gauls climbed the cliff at night, the dogs slept and Juno’s geese didn’t. That was five hundred years ago. There are still geese kept at the public cost, and they’re still not friendly.', 'Livy 5.47; Pliny NH 10.51 (the contract for the geese’s food) [A]'),
  t('tarpeian-rock', 'note', 'The cliff for traitors', 'They used to throw traitors off here. Nobody’s been thrown off for years. People come up, and look over, and take one step back, and then ask someone else if they’ve looked over.', 'Livy 6.20, Dionysius 7.35 [A]'),

  // ---- dist-palatium
  t('domus-flavia', 'vista', 'The emperor’s dining room', 'This is where the emperor sees people. Domitian built it. He was so afraid of being stabbed that he had the walls faced with a stone that shines like a mirror, and he was stabbed in the bedroom.', 'Suetonius Dom. 14 (the shining stone), 17; Martial 8.36 [A]'),
  t('domus-augustana', 'note', 'Where Caesar lives', 'The emperor lives in here. They say he eats what everybody eats, and walks down to the Forum on his own feet. The back of it looks over the Circus, and there’s a way through to his box.', 'Pliny Panegyricus 24, 49 [A]; the box passage [P]'),
  t('domus-tiberiana', 'note', 'The old palace', 'The old palace. It’s been Tiberius’s, and Caligula’s, and Nero’s, and nobody’s pulled it down, they’ve only built on the end of it. There’s a library in there now.', 'Tacitus Hist. 1.27 [A]'),
  t('casa-romuli', 'note', 'The hut of Romulus', 'A hut, made of sticks and straw. It’s supposed to be Romulus’s own. When it burns down or falls in, the priests mend it with the same sort of straw, and nothing about it may be improved.', 'Dionysius 1.79, Vitruvius 2.1.5 [A]'),
  t('temple-apollo-palatinus', 'note', 'Augustus’s Apollo', 'Augustus built it after Actium, on a bit of his own garden that had been struck by lightning. There are fifty marble sisters round the portico, and a library on each side of it.', 'Suetonius Aug. 29, Propertius 2.31 [A]'),
  t('temple-magna-mater', 'note', 'The black stone', 'The goddess is a black stone, and she came here by ship from Asia during the war with Hannibal. Her priests are from the East as well. A Roman citizen isn’t allowed to be one.', 'Livy 29.10, 29.14; Dionysius 2.19 [A]'),

  // ---- dist-fora-imperialia
  t('forum-trajan', 'vista', 'The finest forum in the world', 'There was a hill here. Apollodorus had it taken away, and this was put down where it had been. That’s Trajan on the horse. The two libraries are at the back, past the hall, one Greek and one Latin.', 'Dio 68.16, 69.4 [A]'),
  t('basilica-ulpia', 'vista', 'The hall with the apse', 'Nearly six hundred feet long, with bronze tiles on the roof. The law courts have started to move in from the old Forum. If you shout at one end, they’ve finished the case at the other.', 'Pausanias 5.12; Dio 68.16 [A]'),
  t('column-trajan', 'inscription', 'The dedicatory inscription', 'The Senate and People put this up to the Emperor Trajan, to show how high the hill was that was dug away to make room. It’s a hundred feet, without the base. The war with the Dacians goes round it from the bottom.', 'CIL VI 960 [A]; the Latin quoted with a gap', 'SENATVS · POPVLVSQVE · ROMANVS · IMP · CAESARI · DIVI · NERVAE · F · NERVAE · TRAIANO · AVG · GERM · DACICO · PONTIF · MAXIMO · … · AD · DECLARANDVM · QVANTAE · ALTITVDINIS · MONS · ET · LOCVS · TANTIS · OPERIBVS · SIT · EGESTVS'),
  t('markets-trajan', 'vista', 'The market on the hill', 'Shops, all the way up the side of the hill, on six floors. They were built to stop what was left of it from falling into the Forum. You can get wine on one floor and need the stairs on the next.', 'Markets of Trajan, archaeology [A]; the trades [P]'),
  t('forum-augustus', 'note', 'The greats in the colonnades', 'There’s a row of statues down each side, with Aeneas at one end, and every great man of Rome has what he did written under him. The temple’s for Mars the Avenger. Augustus promised it to him before a battle, and it took forty years.', 'Suetonius Aug. 31, Ovid Fasti 5.545 [A]'),
  t('forum-caesar', 'note', 'Caesar’s horse', 'That’s Caesar’s horse. It had front feet with toes, like a person’s, and nobody but Caesar could ride it. The temple behind it is Venus’s, and it’s just been restored.', 'Suetonius Caes. 61, Pliny NH 8.155 [A]; the rededication on 12 May [P/U]'),
  t('forum-nerva', 'note', 'The Forum of Minerva', 'It was a street before, and it still mostly is. Domitian built it, and Nerva opened it, because by then there wasn’t a Domitian. The women along the top are spinning, for Minerva.', 'Suetonius Dom. 5; Martial 1.2 [A]'),
  t('templum-pacis', 'vista', 'The spoils of Jerusalem', 'A garden, with a wall round it. Vespasian put the things from the temple in Jerusalem here, with the gold lamp, the one with seven branches. There are Greek statues too. Most of them were Nero’s.', 'Josephus BJ 7.158–162; Pliny NH 34.84 [A]'),

  // ---- dist-velia
  t('arch-titus', 'note', 'The triumph in stone', 'It’s for Titus, and he was dead by the time it was finished. Inside, on one side, you can see the soldiers carrying the lamp out of Jerusalem. On the other he’s in the chariot, with Victory standing behind him.', 'CIL VI 945 (the dedication) [A]'),
  t('colossus-sol', 'vista', 'The Sun’s face', 'It’s a hundred and twenty feet of bronze, and it was going to be Nero. Vespasian had it made into the Sun instead. They gave it rays. There’s a scaffold round it now, for the gilding.', 'Suetonius Nero 31, Vesp. 18; Pliny NH 34.45 [A]; the scaffold [G]'),
  t('velia-vestibule', 'note', 'The golden house’s doorstep', 'This was Nero’s front hall. The statue stood in it, indoors. Then the house went on behind, over three hills, with a lake. Vespasian let the water out, and that’s where the amphitheatre is.', 'Suetonius Nero 31, Martial Spect. 2 [A]'),
  t('horrea-piperataria', 'note', 'The Pepper Warehouses', 'Domitian built these for pepper, and whatever else comes from Egypt and Arabia. You can smell it from the Forum when it’s warm. The guards have all got colds.', 'Chronographer of 354 (Domitian); Dio 73.24 (the stores of Egyptian and Arabian wares) [A]'),
  t('porticus-margaritaria', 'note', 'The pearl-sellers’ arcade', 'This is where the pearl-sellers are. The pearls come from the Red Sea and the Gulf. A big one can cost as much as a farm. They’re all sitting very still, so as not to knock anything.', 'ILS 7602: C. Ateilius Euhodus, margaritarius de Sacra Via [A]'),

  // ---- dist-vallis-colossei
  t('colosseum', 'vista', 'A hundred days of games', 'Titus opened it, with games every day for a hundred days. There are seats for about fifty thousand. The awning’s worked by sailors, from the fleet at Misenum, who live on the hill at the back.', 'Suetonius Titus 7; Dio 66.25; Martial Spect. [A]'),
  t('meta-sudans', 'note', 'The Sweating Post', 'It’s a fountain, and it’s shaped like the post that the chariots turn round, and the water comes out all over it, like sweat. That’s what it’s called, the Sweating Post. Gladiators wash in it, and they aren’t supposed to.', 'the Meta Sudans, archaeology [A]; the gladiators and the fans [G]'),
  t('ludus-magnus', 'inscription', 'The Great School', 'The emperor’s own school for gladiators. There’s a passage under the road, straight into the amphitheatre. Someone’s scratched on the wall below the name: “I would rather be a baker.”', 'Domitian’s Ludus Magnus, archaeology [A]; the graffito [G]', 'LVDVS · MAGNVS'),
  t('baths-titus', 'note', 'Titus’s little baths', 'Titus had these built in a hurry, to be ready when the amphitheatre was. They’re small, and they’re hot. People will tell you to keep hold of your cloak, and then ask if you’re using that peg.', 'Suetonius Titus 7; Martial Spect. 2.7 [A]; the reputation [G]'),
  t('curiae-veteres', 'note', 'The old assembly halls', 'There were thirty old wards of Rome, and they used to meet here. When a new hall was built for them, twenty-six moved. The other four had asked the gods, and the gods had said to stay. So they’re still here.', 'Festus 180L (the four that would not move), Varro LL 5.155 [A]'),

  // ---- dist-circus-maximus
  t('circus-maximus', 'vista', 'Two hundred and fifty thousand seats', 'Pliny says that it holds two hundred and fifty thousand. Trajan’s put some more seats in since. Twelve chariots can start in one line. It’s seven times round, and they don’t all come round the seventh.', 'Pliny NH 36.102; Pliny Panegyricus 51 [A]; Dio 68.7 [A]'),
  t('porta-capena', 'note', 'The dripping gate', 'There’s an aqueduct over the top of the gate, and it leaks. It’s always leaked. The Appian Way starts here, and goes to Brundisium, and the first thing it does is get you wet.', 'Juvenal 3.11 (madidam Capenam); Frontinus Aq. 19 [A]',
    // Beside the Appian Way outside the gate: before the arch it stood in the middle of the opening's ambush.
    undefined, { forward: 19, side: 6 }),
  t('obelisk-circus-maximus', 'inscription', 'The obelisk from the Sun’s city', 'Augustus had this brought from Heliopolis, in Egypt, on a ship that was built for it. It belongs to the Sun. The writing on it is Egyptian, and it’s about a king. Nobody here can read it.', 'Pliny NH 36.71; the dedication to the Sun [A]', 'IMP · CAESAR · DIVI · F · AVGVSTVS · … · SOLI · DONVM · DEDIT'),
  t('pulvinar', 'note', 'The emperor’s box', 'That’s the gods’ box. Their statues are brought in on carts, and set down in it, and they watch the races. The emperor sits up there too. People shout things to him. He’s been known to shout back.', 'Suetonius Aug. 45; Pliny Panegyricus 51 [A]'),
  t('arch-titus-circus', 'inscription', 'The Senate’s arch to Titus', 'The Senate and People put this up to Titus, for taking Jerusalem. It says that nobody had ever managed it before him. That isn’t so, Pompey did. But it’s carved now.', 'CIL VI 944, paraphrased [A]; Pompey took the city in 63 BC (Josephus BJ 1.141–154) [A]', 'SENATVS · POPVLVSQVE · ROMANVS · IMP · TITO · CAESARI · DIVI · VESPASIANI · F · … · GENTEM · IVDAEORVM · DOMVIT'),

  // ---- dist-velabrum-boarium
  t('forum-boarium', 'note', 'The bronze bull', 'They sell cattle here, and there’s a bronze bull in the middle, that came from Aegina. People rub him for luck. The cows walk past him on the way in, and some of them stop.', 'Pliny NH 34.10; Tacitus Ann. 12.24 [A]'),
  t('temple-portunus', 'note', 'The harbour god’s house', 'Portunus is the god of harbours, and of keys, and he may have been the god of doors first. This one’s beside the river port. Sailors look in on their way out, and warehousemen when they’ve lost something.', 'Varro LL 6.19; Festus [A]'),
  t('temple-hercules-victor', 'vista', 'The round temple by the river', 'It’s round, and it’s all marble. The story is that a merchant called Herrenus paid for it, after he’d been attacked by pirates and he’d won. Dogs won’t go in, and neither will flies. That’s what people say.', 'Macrobius Sat. 3.6.11 and Servius on Aeneid 8.363 (the merchant); Pliny NH 10.79 (dogs and flies) [A]'),
  t('ara-maxima', 'note', 'The Great Altar', 'Hercules killed a man here called Cacus, over some cows, and this is the altar that was put up for it. People bring the god a tenth of what they’ve made. Women aren’t allowed at the sacrifice.', 'Livy 1.7; Macrobius Sat. 3.6 [A]'),
  t('horrea-agrippiana', 'note', 'Agrippa’s warehouses', 'Agrippa’s warehouses. Things come up from the river and go in at the back, and there are clothes sold along the front. There are three courtyards, with a guard on each, and they shout across to each other all day.', 'CIL VI 9972, 10026 [A]'),
  t('portus-tiberinus', 'note', 'The river port', 'The barges tie up here, from Ostia. They bring oil, wine, grain, and marble. There’s a guild of divers for what gets dropped in the river. They’re paid by how deep it was.', 'Strabo 5.3.7; the divers (urinatores) [A]'),
  t('sant-omobono-temples', 'note', 'The temples of Fortuna', 'Two temples, side by side, for Fortune and for Mother Matuta. King Servius founded them. There’s a statue in one, with togas over its head, and nobody’s quite sure who’s under there. It’s not allowed to look.', 'Livy 24.47, Dionysius 4.40, Ovid Fasti 6.569–625 (the covered statue) [A]'),

  // ---- dist-forum-holitorium
  t('forum-holitorium', 'note', 'The vegetable market', 'The vegetable market. There are three small temples in it, all in a row, for Janus, Juno, and Hope. The stalls have got as close to them as they can, and one of them’s using a column to hang garlic on.', 'Livy 21.62 (Hope), 34.53 (Juno); Tacitus Ann. 2.49 (Janus) [A]'),
  t('theatre-marcellus', 'vista', 'Augustus’s theatre', 'Augustus named it after his nephew, Marcellus, who had died at nineteen. It holds about fifteen thousand. There are shops in the arches underneath, and you can hear them through the quiet parts.', 'Suetonius Aug. 29; Dio 43.49 [A]'),
  t('temple-aesculapius', 'note', 'The island shaped like a ship', 'There was a plague, so they sent to Greece for the god of healing, and he came as a snake. When the ship got here, the snake swam to the island. They’ve built the end of it into the shape of a ship. The sick sleep in the porch.', 'Livy 10.47, Suetonius Claud. 25 [A]'),
  t('temple-janus-holitorium', 'note', 'Janus in the market', 'The temple of Janus, with the two faces. A sailor won a battle with Carthage, and he paid for it. It’s next to a cabbage stall. One of the faces has had that view for three hundred and seventy years.', 'Tacitus Ann. 2.49 (Gaius Duilius, after Mylae, 260 BC) [A]; the stall [G]'),
  t('temple-spes', 'note', 'The temple of Hope', 'The temple of Hope. It was struck by lightning, and then it burned, and then it burned again, and every time they’ve built it back in the same place.', 'Livy 21.62; Tacitus Ann. 2.49 [A]'),
];
