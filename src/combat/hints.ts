/**
 * One line, once, when a verb would have helped: the shove when cuts bounce off a guard twice
 * running (and the heavy cut the second time that happens), the dodge when two blows have landed
 * on a player who has never dodged. The caller names the controls for the device in hand.
 */
export type FightHint = 'bash' | 'heavy' | 'dodge';

export interface HintsShown {
  /** Hints about a guard shown so far (0–2). */
  guard: number;
  dodge: boolean;
}

export interface HitSeen {
  byPlayer: boolean;
  onPlayer: boolean;
  blocked: boolean;
  parried: boolean;
  kind: string;
}

export class FightHints {
  private bounced = 0;
  private struck = 0;

  /** The player dodged: no need to say how. */
  dodged = false;

  constructor(private readonly shown: () => HintsShown) {}

  startFight() {
    this.bounced = this.struck = 0;
  }

  /** What to say about this blow, if anything. */
  hit(e: HitSeen): FightHint | null {
    const s = this.shown();
    if (e.byPlayer) {
      this.bounced = e.blocked && e.kind === 'light' ? this.bounced + 1 : 0;
      if (this.bounced < 2 || s.guard >= 2) return null;
      this.bounced = 0;
      return s.guard ? 'heavy' : 'bash';
    }
    if (!e.onPlayer || e.blocked || e.parried || s.dodge || this.dodged) return null;
    return ++this.struck === 2 ? 'dodge' : null;
  }
}

/** The words. `name` gives the control's name on the device in hand. */
export function hintText(h: FightHint, name: (a: 'attack' | 'block' | 'dodge') => string): string {
  if (h === 'bash') return `He has his guard up. Hold ${name('block')} and press ${name('attack')} to shove it aside.`;
  if (h === 'heavy') return `A heavy cut goes through a guard: hold ${name('attack')}, then let go.`;
  return `${name('dodge')} steps out of the way of a blow. Hold a direction to choose which way.`;
}
