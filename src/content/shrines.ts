/**
 * Small shrines the player can pray at (docs/CONTENT.md §8.2; GDD §14.6, AC-18): the six crossroads
 * shrines (compita), the statue of Vortumnus, the shrine of Venus Cloacina, the spring of Juturna,
 * Vulcan's shrine, the Lacus Curtius, the Janus Geminus and Mercury's spring. Praying gives +5 Pietas
 * once a day at each (the compitum rule) and the Lares favor, on the Lemuria too: crossroads shrines
 * and open-air shrines stay open while the temple cellae are shut. The bible's proposals add a small
 * favour to some: Cloacina's purification removes `sordidus`, Juturna's water heals 10 HP and washes.
 *
 * (Temples with an offering and a blessing are the aedituus' business: src/dialogue/content/vendors.ts.)
 */
export interface ShrineSpec {
  /** Location id (also the id devotion remembers a day's prayer under). */
  id: string;
  name: string;
  latin?: string;
  /** Extra effect after the prayer. */
  boon?: 'purify' | 'heal-and-purify';
  /** Text shown after praying. */
  line: string;
}

export const SHRINES: ShrineSpec[] = [
  { id: 'compitum-capenae', name: 'Crossroads shrine by the Capena Gate', latin: 'Compitum Capenae', line: 'You pray to the Lares of the crossroads. Somebody has filled the lamp today.' },
  { id: 'compitum-circi', name: 'Crossroads shrine below the Palatine', latin: 'Compitum Circi', line: 'You pray to the Lares of the crossroads. You put down a pinch of incense. The wind takes most of it.' },
  { id: 'compitum-vici-tusci', name: 'Crossroads shrine of the Vicus Tuscus', latin: 'Compitum Vici Tusci', line: 'You pray to the Lares Augusti and the Genius of Caesar. There’s a new crack in the altar, and somebody has put a flower in it.' },
  { id: 'compitum-velabri', name: 'Crossroads shrine of the Velabrum', latin: 'Compitum Velabri', line: 'You pray to the Lares of the Velabrum. Somebody’s left black beans on the step, and a pigeon’s eating them.' },
  { id: 'compitum-boarii', name: 'Crossroads shrine of the Cattle Market', latin: 'Compitum Boarii', line: 'You pray to the Lares of the cattle market. A cow watches you do it.' },
  { id: 'compitum-acili', name: 'Crossroads shrine of Acilius', latin: 'Compitum Acili', line: 'You pray at the little shrine on the Velia, with the two columns. It’s been here since Augustus.' },
  { id: 'signum-vortumni', name: 'Statue of Vortumnus', latin: 'signum Vortumni', line: 'You pray to Vortumnus. He looks after the seasons, and whatever changes. He’s got a basket of fruit, and it’s bronze.' },
  { id: 'shrine-venus-cloacina', name: 'Shrine of Venus Cloacina', latin: 'Sacellum Veneris Cloacinae', boon: 'purify', line: 'You pray to Venus of the drain. The Romans and the Sabines washed here, after the war. You’re clean.' },
  { id: 'lacus-juturnae', name: 'Spring of Juturna', latin: 'Lacus Iuturnae', boon: 'heal-and-purify', line: 'You drink from the spring where the Twins watered their horses. It’s so cold that your teeth hurt. You feel better.' },
  { id: 'volcanal', name: 'Shrine of Vulcan', latin: 'Volcanal', line: 'You pray to Vulcan. You ask him not to burn your house down. You haven’t got one yet, but you may as well ask.' },
  { id: 'lacus-curtius', name: 'The Lacus Curtius', latin: 'Lacus Curtius', line: 'You throw in a small coin, for the emperor’s health. People did it for Augustus, and he lived to be seventy-five.' },
  { id: 'janus-geminus', name: 'Shrine of Janus Geminus', latin: 'Ianus Geminus', line: 'You pray to Janus. His doors are open. They’re only shut when there isn’t a war on.' },
  { id: 'fons-mercurii', name: 'Mercury’s Spring', latin: 'aqua Mercurii', line: 'You dip your fingers in, and ask Mercury for a good day’s business. The man beside you is asking for the same thing, but louder.' },
];
