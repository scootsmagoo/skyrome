/**
 * Several men on their knees at once: one menu for the lot (the panel stops the game, so a menu a man meant one after
 * another). `CombatSystem.openYieldChoice` asks who kneels together and puts this up instead of the single man's.
 */
import type { YieldChoice } from '../rpg/yield';
import type { ChoiceOption } from './choice';

interface Kneeling {
  id: string;
  name: string;
  status: string;
  position: { x: number; z: number };
  weapon?: { class: string };
}

/** How near one another they kneel to be spoken to together (m). */
const TOGETHER = 14;

/** `c` and everybody else who has yielded near him and is the player's to decide over. */
export function kneelingWith<T extends Kneeling>(c: T, list: readonly T[], mine: (o: T) => boolean): T[] {
  return [c, ...list.filter((o) => o !== c && o.status === 'yielded' && mine(o) && Math.hypot(o.position.x - c.position.x, o.position.z - c.position.z) <= TOGETHER)];
}

const COUNT = ['', 'One', 'Both', 'All three', 'All four', 'All five', 'All six'];

/** How they show it: with nothing in their hands there is no weapon to throw down. */
export function givesUp(men: readonly Kneeling[]): string {
  const armed = men.some((m) => m.weapon && m.weapon.class !== 'unarmed');
  if (men.length === 1) return armed ? 'throws down the weapon and kneels' : 'goes down on both knees, hands in the air';
  return armed ? 'throw down their weapons and kneel' : 'go down on their knees, hands in the air';
}

/** What is asked over a group on its knees. `one`: the player would rather take them man by man. */
export function lotMenu(men: readonly Kneeling[], canArrest: string | null, act: (choice: YieldChoice) => void, one: () => void): { name: string; text: string; opts: ChoiceOption[] } {
  const names = [...new Set(men.map((m) => m.name))];
  return {
    name: names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : `${names[0]} and ${men.length === 2 ? 'the other one' : 'the others'}`,
    text: `${COUNT[men.length] ?? 'All'} of them ${givesUp(men)}. “All right! All right, we’ve stopped.”`,
    opts: [
      { text: men.length === 2 ? 'Spare them both' : 'Spare them all', act: () => act('spare') },
      { text: 'Rob them', act: () => act('rob') },
      { text: 'Arrest them', act: () => act('arrest'), disabled: canArrest !== null, reason: canArrest ?? undefined },
      { text: men.length === 2 ? 'Kill them both' : 'Kill them all', act: () => act('kill') },
      { text: 'Take them one at a time', act: one },
    ],
  };
}
