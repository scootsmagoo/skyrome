/** Loading-screen quotations (authentic, with sources) and gameplay tips. */
import { codeLabel, type Action, type Bindings } from '../../core/Input';

export interface Quote {
  latin: string;
  english: string;
  source: string;
}

export const QUOTES: Quote[] = [
  { latin: 'Panem et circenses.', english: 'Bread and circuses.', source: 'Juvenal, Satires X.81' },
  { latin: 'Quis custodiet ipsos custodes?', english: 'Who will guard the guards themselves?', source: 'Juvenal, Satires VI.347–348' },
  { latin: 'Mens sana in corpore sano.', english: 'A sound mind in a sound body.', source: 'Juvenal, Satires X.356' },
  { latin: 'Ubi solitudinem faciunt, pacem appellant.', english: 'They make a desert and call it peace.', source: 'Tacitus, Agricola 30' },
  { latin: 'Tu regere imperio populos, Romane, memento.', english: 'Remember, Roman, to rule the peoples with your power.', source: 'Virgil, Aeneid VI.851' },
  { latin: 'Parcere subiectis et debellare superbos.', english: 'To spare the humbled and to war down the proud.', source: 'Virgil, Aeneid VI.853' },
  { latin: 'Sed fugit interea, fugit inreparabile tempus.', english: 'But meanwhile it flies — time flies, never to return.', source: 'Virgil, Georgics III.284' },
  { latin: 'Carpe diem, quam minimum credula postero.', english: 'Seize the day, trusting as little as possible in tomorrow.', source: 'Horace, Odes I.11' },
  { latin: 'Nihil est ab omni parte beatum.', english: 'Nothing is blessed in every part.', source: 'Horace, Odes II.16' },
  { latin: 'Omnia mutantur, nihil interit.', english: 'Everything changes; nothing perishes.', source: 'Ovid, Metamorphoses XV.165' },
  { latin: 'Sat celeriter fieri quidquid fiat satis bene.', english: 'Whatever is done well enough is done fast enough.', source: 'Augustus, in Suetonius, Augustus 25' },
  { latin: 'Fortis fortuna adiuvat.', english: 'Fortune favors the brave.', source: 'Terence, Phormio 203' },
  { latin: 'Multum legendum esse, non multa.', english: 'You should read much, not many things.', source: 'Pliny the Younger, Letters VII.9' },
  { latin: 'Non est vivere, sed valere vita est.', english: 'Life isn’t being alive, it’s being well.', source: 'Martial, Epigrams VI.70' },
  { latin: 'Have imperator, morituri te salutant.', english: 'Hail, emperor — those about to die salute you.', source: 'Suetonius, Claudius 21' },
];

type TipFn = (key: (a: Action) => string) => string;

const TIPS: TipFn[] = [
  (k) => `Press ${k('toggleView')} to switch between first- and third-person views.`,
  (k) => `Hold ${k('block')} to raise your shield. The bigger the shield, the more of the blow it stops.`,
  (k) => `${k('attack')} attacks; hold it for a slower, harder blow. ${k('readyWeapon')} draws or sheathes your weapon.`,
  (k) => `Press ${k('sneak')} to sneak. The eye above your crosshair opens when somebody’s noticed you.`,
  (k) => `Press ${k('map')} for the map. Places you’ve been stay marked on it.`,
  (k) => `Press ${k('journal')} for your journal. Track a quest to see its marker on the compass.`,
  (k) => `${k('walkToggle')} toggles walking. You see more, and you knock fewer people over.`,
  () => 'Pietas goes up when you pray at a temple or a shrine.',
  () => 'If the Vigiles or the Urban Cohorts see you commit a crime, there’s a bounty on you.',
  () => 'The hours are counted from sunrise. The sixth hour is always noon, so in summer an hour’s longer.',
  () => 'There are four sesterces in a denarius, and four asses in a sesterce.',
  () => 'Shops shut at dusk. The cookshops stay open. So do some of the people in the alleys.',
  () => 'Some books teach you a skill, the first time you read them.',
  () => 'Trajan’s Column was dedicated on the 12th of May, 113. There’s a stair inside it, with 185 steps.',
  (k) => `The arrow keys turn the camera as well, so you can play without a mouse.`,
];

export function tips(bindings: Bindings): string[] {
  const key = (a: Action) => codeLabel(bindings[a]?.find((c) => !c.startsWith('Wheel')) ?? '?');
  return TIPS.map((t) => t(key));
}
