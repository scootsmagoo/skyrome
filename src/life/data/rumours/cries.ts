/**
 * The public crier's calls (world-life.md §4.9, the CITY VOICE crew). A 'cry' rumour is what
 * Cerdo (npc-cerdo, the public crier of the Vicus Tuscus) shouts; the crier reads one from today's
 * picks, and gates decide which calls fit the day. Market days (nundinae), games days (a show in
 * the amphitheatre, by arena/munus.ts), the Lemuria and the eve of the Mercuralia are covered.
 * Nothing here names a ruler after AD 113 or a main-quest secret (docs/STORY.md).
 */
import { munusOn } from '../../../arena/munus';
import type { Game } from '../../../core/Game';
import { defineLife } from '../../types';

/** A show is on today (arena/munus.ts: the season, minus the rest days). */
const showToday = (g: Game) => munusOn(g.time.date(), g.time.dayIndex) !== null;

export default defineLife({
  rumours: [
    { id: 'rum.cries.cerdo-hear', kind: 'cry', text: 'Hear, Romans! The altar in the Vicus Tuscus has been painted! It is still wet! Four people have leaned on it!', period: 'Public crier’s calls, the cry as a formula [A, Pompeii]' },
    { id: 'rum.cries.cerdo-water', kind: 'cry', text: 'Hear, Romans! The fountain by the Velia is running again! It was a shoe! Whoever has the other shoe may come and ask for it!' },
    { id: 'rum.cries.cerdo-lamps', kind: 'cry', text: 'Hear, Romans! The watch is in the Vicus Tuscus tonight! Lamps on the hook! Braziers in the yard! A balcony is not a yard!' },
    { id: 'rum.cries.cerdo-carts', kind: 'cry', text: 'Hear, Romans! No carts inside the walls from sunrise to the tenth hour! Builders may! You are not a builder because you have a plank!', period: 'Tabula Heracleensis, carts by day [A]' },
    { id: 'rum.cries.cerdo-thief', kind: 'cry', text: 'Hear, Romans! Lost in the Forum, off a man’s belt, one brown purse, with eleven denarii in it! He would like it back! He is standing next to me!', period: 'Crier’s reward for stolen goods [A, Rome]' },
    { id: 'rum.cries.market-boarium', kind: 'cry', gate: { marketDay: true }, text: 'Market day! Cheese, honey and figs at the Forum Boarium! There is a calf loose! Please shut your doors!', period: 'The nundinae market day, country sellers in town [A]' },
    { id: 'rum.cries.market-holitorium', kind: 'cry', gate: { marketDay: true }, text: 'Market day! Leeks, peas and the first cucumbers, at the Forum Holitorium! Be there by the ninth hour! After that it is cabbage!' },
    { id: 'rum.cries.market-fish', kind: 'cry', gate: { marketDay: true }, text: 'Market day! Fresh mullet, off the Ostia boats! He has paid me to say fresh twice! Fresh!' },
    { id: 'rum.cries.munus-today', kind: 'cry', gate: { if: showToday }, text: 'Hear, Romans! Gladiators today in the amphitheatre! There will be awnings! Go in by the gate that is on your token!', period: 'Games crier, “vela erunt” (CIL IV 1180) [A, Pompeii]' },
    { id: 'rum.cries.munus-favours', kind: 'cry', gate: { if: showToday }, text: 'Hear, Romans! A show today in the amphitheatre! Left behind at the last one: four cushions, a child’s shoe and some teeth! Ask at the stairs!' },
    { id: 'rum.cries.mercuralia-eve', kind: 'cry', gate: { dates: { from: [4, 14], to: [4, 14] } }, text: 'Tomorrow is the Mercuralia! The shopkeepers will be out at the Capena Gate, sprinkling their goods at Mercury’s spring! Stand back if you are in wool!', period: 'Mercuralia on 15 May, merchants’ feast [A]' },
    { id: 'rum.cries.lemuria', kind: 'cry', gate: { festival: 'fest-lemuria' }, text: 'Hear, Romans! It is the Lemuria! Black beans, at midnight, nine times, and do not look behind you! The temples are shut! There is no use knocking!', period: 'The Lemuria, the household rites of 9, 11 and 13 May [A]' },
    { id: 'rum.cries.games-amphora', kind: 'cry', gate: { festival: 'fest-ludi-apollinares' }, text: 'Hear, Romans! The games of Apollo! Horses in the Circus! The rail is there for a reason! Last year there were eleven of you on the wrong side of it!', period: 'Ludi Apollinares, July [A]' },
  ],
});
