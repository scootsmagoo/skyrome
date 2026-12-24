/**
 * What Asiaticus shouts for the player on the sand of the Ludus Magnus. He asks before the first
 * bout (flag `ludus-name`), and whatever he is told, he shouts it: in lud-01, in the daily practice
 * bout, and to people afterwards.
 */
export type RingName = 'nobody' | 'terror';

/** As it stands in the middle of a sentence: "Pullus, against …!" */
export function ringName(flag: unknown): string {
  return flag === 'nobody' ? 'Nobody' : flag === 'terror' ? 'the Terror of the Appian Way' : 'the guest';
}

/** The call for a bout of lud-01 (1 Pullus, 2 Auctus, 3 Nereus). */
export function ringCall(n: number, foe: string, flag: unknown): string {
  if (flag === 'nobody') return n === 3 ? 'Nereus! Nobody has ever beaten Nereus! And here’s Nobody! Begin!' : `${foe}, against Nobody! …Yes! Begin!`;
  if (flag === 'terror') return n === 1 ? `${foe}! Against the Terror of the Appian Way, from Bovillae to the… Begin!` : `${foe}! Against the Terror! All nine miles! Begin!`;
  return n === 3 ? 'Nereus! Thirty-one wins! Against the guest! Begin!' : `${foe}, against the guest! Begin!`;
}
