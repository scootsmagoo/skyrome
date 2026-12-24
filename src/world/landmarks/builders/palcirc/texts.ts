/**
 * Readable texts behind the palcirc 'inscription' spots, for the gameplay team (spot id → Latin as
 * carved, an English reading, and its source). Authentic texts are marked [A]; texts composed for
 * the game in period style are marked [G] and must not be cited as fact in the Lexicon.
 */
export interface InscriptionText {
  /** Shown in the prompt and as the reader's heading. */
  title: string;
  latin: string;
  english: string;
  source: string;
}

export const PALCIRC_INSCRIPTIONS: Record<string, InscriptionText> = {
  'obelisk-dedication': {
    title: 'Dedication of the Obelisk',
    latin: 'IMP · CAESAR · DIVI · F · AVGVSTVS · PONTIFEX · MAXIMVS · IMP · XII · COS · XI · TRIB · POT · XIV · AEGVPTO · IN · POTESTATEM · POPVLI · ROMANI · REDACTA · SOLI · DONVM · DEDIT',
    english: 'Imperator Caesar Augustus, son of the Deified, Pontifex Maximus, hailed Imperator twelve times, consul eleven times, in his fourteenth year of tribunician power, Egypt having been brought under the power of the Roman People, gave this as a gift to the Sun.',
    source: '[A] CIL VI 701 (the same text stands on both Augustan obelisks, 10 BC)',
  },
  'arch-titus-circus-inscription': {
    title: 'Arch of Titus in the Circus',
    latin: 'SENATVS · POPVLVSQVE · ROMANVS · IMP · TITO · CAESARI · DIVI · VESPASIANI · F · VESPASIANO · AVG · PONTIF · MAX · TRIB · POT · X · IMP · XVII · COS · VIII · P · P · PRINCIPI · SVO · QVOD · PRAECEPTIS · PATRIS · CONSILIISQ · ET · AVSPICIIS · GENTEM · IVDAEORVM · DOMVIT · ET · VRBEM · HIERVSOLYMAM · OMNIBVS · ANTE · SE · DVCIBVS · REGIBVS · GENTIBVS · AVT · FRVSTRA · PETITAM · AVT · OMNINO · INTEMPTATAM · DELEVIT',
    english: 'The Senate and People of Rome to the Imperator Titus Caesar Vespasianus Augustus, son of the Deified Vespasian, ... their princeps, because by his father\'s precepts, counsel and auspices he subdued the Jewish people and destroyed the city of Jerusalem, which all generals, kings and peoples before him had either attacked in vain or not attempted at all.',
    source: '[A] CIL VI 944 (recorded by the Einsiedeln itinerary; AD 81). The carved attic shows an abridgement.',
  },
  'circus-dedication': {
    title: 'Dedication of the Circus Maximus',
    latin: 'IMP · CAESAR · DIVI · NERVAE · F · NERVA · TRAIANVS · AVG · GERM · DACICVS · PONT · MAX · TRIB · POT · VII · IMP · IIII · COS · V · P · P · CIRCVM · MAXIMVM · AMPLIAVIT · ET · EXORNAVIT',
    english: 'Imperator Caesar Nerva Traianus Augustus, son of the Deified Nerva, conqueror of Germany and Dacia, Pontifex Maximus, in his seventh year of tribunician power, hailed Imperator four times, consul five times, Father of his Country, enlarged and adorned the Circus Maximus.',
    source: '[G] composed for the game from Trajan\'s titles in AD 103 and Pliny, Panegyricus 51 (the real dedication is lost)',
  },
  'porta-capena-arch': {
    title: 'Marker on the Aqueduct Arch',
    latin: 'AQVA · MARCIA',
    english: 'The Marcian Water.',
    source: '[G] a short marker on the aqueduct arch (the Marcia\'s own restoration texts are on the Porta Tiburtina arch).',
  },
  'temple-apollo-inscription': {
    title: 'Dedication of the Temple of Apollo',
    latin: 'APOLLINI · PALATINO · IMP · CAESAR · DIVI · F',
    english: 'To Palatine Apollo: Imperator Caesar, son of the Deified.',
    source: '[G] period-style dedication for Augustus\' temple (28 BC); the real one is lost.',
  },
  'magna-mater-inscription': {
    title: 'Dedication of the Temple of the Great Mother',
    latin: 'MATRI · DEVM · MAGNAE · IDAEAE',
    english: 'To the Great Idaean Mother of the Gods.',
    source: '[G] after the cult title Mater Deum Magna Idaea (well attested on altars).',
  },
  'casa-romuli-titulus': {
    title: 'Marker Stone of the Hut',
    latin: 'CASA · ROMVLI',
    english: 'The Hut of Romulus.',
    source: '[G] a small marker stone; the hut is attested by Dionysius 1.79 and Plutarch.',
  },
  'lupercal-inscription': {
    title: 'Inscription of the Lupercal',
    latin: 'LVPERCAL',
    english: 'The Lupercal.',
    source: '[G] restored by Augustus (Res Gestae 19).',
  },
  'temple-ceres-album': {
    title: 'Notice Board of the Aediles',
    latin: 'AEDILES · PLEBIS · EDICVNT · MERCATORES · IDIBVS · MAIIS · AD · AEDEM · MERCVRII',
    english: 'The plebeian aediles proclaim: merchants, on the Ides of May, to the Temple of Mercury.',
    source: '[G] a whitewashed notice board (album) of the aediles, who kept their archive at this temple. The Mercuralia, the merchants\' feast, fell on the Ides of May (15 May), the dedication day of Mercury\'s temple over the Circus (Livy 2.21, 2.27; Ovid, Fasti 5.663–692); the aediles policed the markets.',
  },
  'appia-tomb-0': {
    title: 'Bench Tomb on the Via Appia',
    latin: 'SISTE · VIATOR · ET · LEGE',
    english: 'Stop, traveller, and read.',
    source: '[G] the commonest appeal of Roman roadside epitaphs ("hospes resiste", ILS 7602, also from the Via Appia); this schola bench is composed for the game.',
  },
  'appia-tomb-1': {
    title: 'Tomb on the Via Appia',
    latin: 'D · M · C · IVLIO · FELICI · VIX · ANN · LXII · IVLIA · PRIMA · CONIVGI',
    english: 'To the Spirits of the Dead. To Gaius Julius Felix, who lived 62 years. Julia Prima to her husband.',
    source: '[G] composed in the standard formula (D M, vixit annos) of Rome\'s early 2nd-century epitaphs.',
  },
  'appia-tomb-2': {
    title: 'Tomb on the Via Appia',
    latin: 'M · LICINIVS · EROS · PISTOR · SIBI · ET · SVIS',
    english: 'Marcus Licinius Eros, baker, (made this) for himself and his family.',
    source: '[G] a freedman tradesman\'s tomb in the manner of the baker Eurysaces\' (CIL VI 1958).',
  },
  'appia-tomb-3': {
    title: 'Tomb on the Via Appia',
    latin: 'LIBERTORVM · FAMILIAE · STATILIAE',
    english: '(The tomb) of the freedmen of the household of the Statilii.',
    source: '[G] after the great columbarium of the Statilii Tauri (CIL VI 6213–6640), which lay by the Porta Maggiore.',
  },
  'appia-tomb-4': {
    title: 'Tomb on the Via Appia',
    latin: 'CLAVDIAE · SECVNDAE · H · M · H · N · S',
    english: 'To Claudia Secunda. This monument does not pass to the heir.',
    source: '[G] with the standard clause hoc monumentum heredem non sequetur.',
  },
  'appia-tomb-5': {
    title: 'Tomb on the Via Appia',
    latin: 'L · VALERIVS · L · F · PAL · RVFVS',
    english: 'Lucius Valerius Rufus, son of Lucius, of the Palatine tribe.',
    source: '[G] a citizen\'s name with filiation and voting tribe, as on 1st-century tombs.',
  },
  'appia-tomb-6': {
    title: 'Tomb on the Via Appia',
    latin: 'DIS · MANIBVS · ANTONIAE · HELPIDI · VIX · ANN · XXIV',
    english: 'To the Spirits of the Dead. To Antonia Helpis, who lived 24 years.',
    source: '[G] composed in the standard formula.',
  },
  'appia-tomb-8': {
    title: 'Tomb on the Via Appia',
    latin: 'COLLEGIVM · FABRVM · TIGNARIORVM',
    english: 'The guild of the carpenters (builders).',
    source: '[G] the collegium fabrum tignariorum is well attested in Rome; guilds kept burial houses for their members.',
  },
  'paedagogium-graffiti': {
    title: 'Graffiti of the Pages',
    latin: 'HIC · FVIMVS · EVTYCHES · LIBANVS · HERMES — VALETE · PVERI · PRASINE · VINCAS',
    english: 'We were here: Eutyches, Libanus, Hermes. — Farewell, boys! Green, may you win!',
    source: '[G] scratched in the plaster by the imperial pages, composed in the manner of Roman graffiti ("hic fuimus", farewells, acclamations of the circus factions); the Paedagogium\'s real graffiti are mostly later.',
  },
  'house-livia-pipe': {
    title: 'Stamp on a Lead Pipe',
    latin: 'IVLIAE · AVG',
    english: '(Property) of Julia Augusta.',
    source: '[A] the stamp on the lead water pipe found in this house (CIL XV 7264), which gave it its name: Livia was called Julia Augusta after Augustus\' death in AD 14.',
  },
  'domus-flavia-inscription': {
    title: 'Statue Base of Trajan',
    latin: 'IMP · CAESARI · DIVI · NERVAE · F · NERVAE · TRAIANO · AVG · GERM · DACICO · PONT · MAX · TRIB · POT · XVII · IMP · VI · COS · VI · P · P',
    english: 'To the Imperator Caesar Nerva Traianus Augustus, son of the Deified Nerva, conqueror of Germany and Dacia, Pontifex Maximus, in his seventeenth year of tribunician power, hailed Imperator six times, consul six times, Father of his Country.',
    source: '[G] an honorific statue base in the vestibule; the titles are those of 113 (as on the Column\'s pedestal, CIL VI 960).',
  },
};

/**
 * Composed flavour in the palcirc scenery that is NOT an attested custom, so the Lexicon must not
 * present it as fact ([G]).
 */
export const PALCIRC_NOTES: Record<string, { note: string; source: string }> = {
  'appia-tomb-lamps': {
    note: 'Small oil lamps burn on a few tomb steps along the Via Appia at night.',
    source: '[G] families did bring lamps, food and flowers to tombs on anniversaries and at the Parentalia (13–21 February), and lamps were left in tombs; lamps burning on these particular nights are invented. The Lemuria (9, 11, 13 May) was a household rite at midnight with black beans (Ovid, Fasti 5.419–492), not a graveside one.',
  },
};

/** Viewpoints ('vista' spots): a title and one line, shown as a banner when the player looks out. */
export const PALCIRC_VISTAS: Record<string, { title: string; line: string }> = {
  'augustana-vista-circus': { title: 'The Emperor\'s Gallery', line: 'The whole of the Circus is down there, with the obelisk in the middle, and the Aventine on the other side.' },
  'augustana-facade-vista': { title: 'The Palace over the Circus', line: 'Domitian’s palace, three storeys of it, in a curve. That’s the Emperor’s gallery along the top. He can see who’s late.' },
  'augustana-lower-peristyle': { title: 'The Sunken Peristyle', line: 'A courtyard, one floor down, with a pool in it. This is the private part of the house.' },
  'flavia-vista-area-palatina': { title: 'The Area Palatina', line: 'This is where they wait in the mornings, to say good morning to the Emperor. The stone’s worn where they stand on one leg.' },
  'tiberiana-vista-forum': { title: 'Over the Forum', line: 'The Forum’s right underneath, and that’s the Capitol past it. You can hear it from here, but not what they’re saying.' },
  'stadium-imperial-box': { title: 'The Imperial Box', line: 'The Emperor’s garden. It’s the shape of a racecourse, with plane trees and a fountain at each end. Nobody races.' },
  'stadium-terrace-vista': { title: 'The Stadium Terrace', line: 'The hill stops some way back. All this is standing on arches.' },
  'circus-vista-gallery': { title: 'The Top of the Stands', line: 'The top row. You can see the track, and the palace across the valley. The horses are about as big as beans.' },
  'circus-meta-prima': { title: 'Meta Prima', line: 'The turning post, three gilded cones. They go round it seven times, and this is where most of them crash.' },
  'circus-meta-secunda': { title: 'Meta Secunda', line: 'The other turning post. The drivers cut in close here. You can see how close, on the marble.' },
  'circus-tribunal': { title: 'Over the Starting Gates', line: 'The man who’s paying for the races stands here, and drops a white cloth, and all twelve gates open at once.' },
  'pulvinar-emperor-seat': { title: 'The Pulvinar', line: 'The Emperor’s seat, next to the gods’. There’s a cushion on his.' },
  'capena-vista-city': { title: 'Inside the Porta Capena', line: 'You’re inside the wall now. The street goes on to the Circus, and the Palatine’s on the right.' },
  'apollo-vista-terrace': { title: 'The Terrace of Apollo', line: 'Apollo’s temple is behind you. Augustus lived just below, in a smaller house than you’d think, and that’s the Circus past it.' },
  'house-livia-atrium': { title: 'The Atrium of Livia\'s House', line: 'An old hall, with a pool in the floor and a hole in the roof over it. The painted rooms are more than a hundred years old.' },
  'casa-romuli-vista': { title: 'The Edge of the Cermalus', line: 'The Velabrum’s down there, and the river. That’s where the basket came ashore, with the twins in it.' },
  'adonaea-vista': { title: 'The Garden Balustrade', line: 'The garden stops at this rail. There’s a lot of roofs after that, and then the Caelian.' },
};

/**
 * Shrines, altars and fountains ('shrine' spots): the name in the prompt, what kind of act it
 * offers (a temple prayer needs an offering, a crossroads prayer does not, a fountain is drunk
 * from) and a line for the rest.
 */
export const PALCIRC_SHRINES: Record<string, { name: string; act: 'temple' | 'compitum' | 'pray' | 'drink'; temple?: string; line: string }> = {
  'capena-mercury-spring': { name: 'Spring of Mercury', act: 'pray', line: 'Traders dip a branch of laurel in here, and shake it over what they’re selling, and ask Mercury to forget what they said about it.' },
  'capena-castellum-outlet': { name: 'Outlet of the Aqua Marcia', act: 'drink', line: 'The Marcia. It’s the coldest water in Rome, and people will tell you so while you’re drinking it.' },
  'capena-egeria-spring': { name: 'Spring of Egeria', act: 'pray', line: 'Egeria used to meet King Numa here at night, and tell him what laws to make. You ask her what to do. There’s a frog.' },
  'capena-compitum': { name: 'Shrine of the Lares Compitales', act: 'compitum', line: 'The Lares of this crossroads. The lamp’s lit.' },
  'capena-fountain': { name: 'Street Fountain', act: 'drink', line: 'You drink from the spout. There’s a woman waiting with two buckets.' },
  'capena-lacus-appia': { name: 'Street Fountain', act: 'drink', line: 'You drink from the spout. A mule’s having the other side.' },
  'capena-compitum-appia': { name: 'Shrine of the Lares Compitales', act: 'compitum', line: 'The Lares of the Appian Way. People stop here before a journey. They don’t always stop after.' },
  'lupercal-compitum': { name: 'Shrine of the Lares Compitales', act: 'compitum', line: 'The Lares of the Vicus Tuscus. Someone’s left them half a cake.' },
  'lupercal-lacus': { name: 'Street Fountain', act: 'drink', line: 'You drink from the spout. The stone’s worn hollow where everyone puts their hand.' },
  'pulvinar-gods-couch': { name: 'Couches of the Gods', act: 'pray', line: 'The gods are carried in, and set down on these, and they watch the races. They get better cushions than you do.' },
  'sol-altar': { name: 'Altar of Sol', act: 'temple', temple: 'temple-sol-circus', line: 'The Sun drives a chariot every day, so the Circus belongs to him.' },
  'temple-ceres-altar': { name: 'Altar of Ceres, Liber and Libera', act: 'temple', temple: 'temple-ceres', line: 'Ceres, Liber, and Libera. It’s the people’s own temple. The aediles have their office round the back.' },
  'apollo-altar': { name: 'Altar of Palatine Apollo', act: 'temple', temple: 'temple-apollo-palatinus', line: 'There are four bronze cows round the altar, by Myron. They’re very good cows. Somebody’s left hay.' },
  'house-augustus-laurels': { name: 'The Laurels of Augustus', act: 'pray', line: 'The Senate voted Augustus two laurel trees, one on each side of his door. They’ve been watered ever since.' },
  'magna-mater-altar': { name: 'Altar of the Great Mother', act: 'temple', temple: 'temple-magna-mater', line: 'The Great Mother. She came from Phrygia, by ship, and she’s a black stone.' },
  'victoria-altar': { name: 'Altar of Victory', act: 'temple', temple: 'temple-victoria', line: 'Victory. She had the Great Mother staying with her for thirteen years, while the temple next door was built.' },
  'casa-romuli-hut': { name: 'The Hut of Romulus', act: 'pray', line: 'Romulus’s hut. It’s been rebuilt a good many times, and it’s always exactly the same hut.' },
  'lupercal-shrine': { name: 'The Lupercal', act: 'pray', line: 'This is the cave where the wolf fed the twins. In February, young men with nothing on run out of it.' },
  'adonaea-shrine': { name: 'Shrine of Venus and Adonis', act: 'pray', line: 'Venus and Adonis. In the summer the women plant seeds in pots for him. They come up in a day or two, and then they die, and that’s what they’re for.' },
  'augustana-island-shrine': { name: 'The Island Shrine', act: 'pray', line: 'There’s a very small temple on the island. You can’t get to it without getting wet, so you pray from here.' },
  'area-palatina-fountain': { name: 'Basin of the Area Palatina', act: 'drink', line: 'You drink from the marble basin. A guard watches you do it.' },
  'stadium-fountain': { name: 'Fountain of the Stadium', act: 'drink', line: 'You drink from the Emperor’s fountain. It’s just water.' },
  'circus-shrine-murcia': { name: 'Shrine of Murcia', act: 'pray', line: 'Murcia was here before the Circus was. They built it round her, and she’s got the best seat.' },
  'circus-altar-consus': { name: 'Altar of Consus', act: 'pray', line: 'The altar of Consus is under the ground. They only dig it up for his own races. It was at those that the Sabine women were carried off.' },
};

/** What the 'vendor' spots sell over the counter (item id from the RPG's food list). */
export function vendorItem(spotId: string): { item: string; label: string } | null {
  if (/popina|thermopolium|wine/.test(spotId)) return { item: 'vinum', label: 'House wine' };
  if (/customs/.test(spotId)) return null;
  if (/taberna/.test(spotId)) return { item: 'panis', label: 'Bread' };
  return null;
}
