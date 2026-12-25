/**
 * Supper in the cave of Mithras (mq-07, docs/STORY.md chapter 7). The player is a guest and nobody has
 * told them the ritual: everybody goes down, gets up, turns round, turns back, covers one eye, and keeps
 * still, and the player does it by crouching, standing, turning the view and staying put. The new man
 * beside them (Modestus) has not been told either, and does whatever the player does, right or wrong.
 *
 * Each beat gives the others their pose at once; the player has WINDOW seconds, and what they are doing
 * at the end of it counts. The eye is a question (dialogue mq07-eye): Mardonius, further along, shows
 * them. Three mistakes and the Father stops, and it is Mardonius who says "They're with me." Nothing here
 * can be failed; how it went is the flag mq07-rite ('clean' | 'near' | 'vouched').
 *
 * Only the end is saved (quest var `riteDone`): a game loaded in the middle begins again at the bench.
 */
import * as THREE from 'three';
import type { IdleLoop } from '../actors/Actor';
import type { Game } from '../core/Game';
import type { QuestContext } from '../quests/types';
import { MITHRAEUM } from '../world/interiors/named/mithraeum';
import { hint, say, stage } from './director';
import { stageTicker } from './sequence';

export const RITE_PLACE = 'mq07-place';
export const EYE_DIALOGUE = 'mq07-eye';

const FATHER = 'Cassius Ursus';
const NEW_ONE = 'Modestus';
const NEW_ID = 'npc-initiate-2';
/** The others at the supper and where they sit (cell spots). Modestus is not one of them: he copies you. */
const OTHERS: [string, string][] = [
  ['npc-initiate-1', 'initiate-1'],
  ['npc-mardonius', 'feast-mardonius'],
  ['npc-malchus', 'feast-malchus'],
  ['npc-asclepiodotus', 'feast-chaldaean'],
];

export type Beat = 'down' | 'up' | 'round' | 'back' | 'eye' | 'still';
export const BEATS: Beat[] = ['down', 'up', 'round', 'back', 'eye', 'still'];
/** What the new man says beside you, out of the side of his mouth. */
const WHISPER: Record<Beat, string> = {
  down: 'They’re going down. Are we going down?',
  up: 'Now they’re up!',
  round: 'What are they all looking at the stairs for?',
  back: 'They’ve gone back. They’ve all gone back.',
  eye: 'Which eye? Which eye is it?',
  still: 'I don’t think we’re meant to move.',
};
/** The Father, when it goes wrong: the new man has got it wrong as well. */
const WRONG = ['No.', 'No. Both of you.', 'Stop.'];
export const WINDOW = 7;
/** When the new man does what you are doing, within a beat (s). */
const COPIES_AT = 3.5;
/** How far you can shuffle and still be in your place / be keeping still (m). */
const LEFT = 3;
const MOVED = 0.5;

type Pose = { loop: IdleLoop; turned: boolean };
const POSES: Record<Beat, Pose> = {
  down: { loop: 'sitGround', turned: false },
  up: { loop: 'stand', turned: false },
  round: { loop: 'stand', turned: true },
  back: { loop: 'stand', turned: false },
  eye: { loop: 'stand', turned: false },
  still: { loop: 'pray', turned: false },
};

const rites = new WeakMap<Game, CaveRite>();
export const currentRite = (g: Game): CaveRite | undefined => rites.get(g);

/** The bench beside Modestus: where the player stands (world), and the way to the relief. */
export function ritePlace(g: Game): { at: THREE.Vector3; ahead: THREE.Vector3; /** The aisle's middle, on the floor. */ axis: THREE.Vector3 } | null {
  const spot = (n: string) => g.interiors?.spot(MITHRAEUM, n)?.position ?? null;
  const father = spot('father');
  const entry = spot('entry');
  const by = spot('initiate-2');
  if (!father || !entry || !by) return null;
  const ahead = new THREE.Vector3(father.x - entry.x, 0, father.z - entry.z);
  if (ahead.lengthSq() < 1e-4) return null;
  ahead.normalize();
  // In the aisle, 1.2 m further in than he is.
  const along = (by.x - entry.x) * ahead.x + (by.z - entry.z) * ahead.z + 1.2;
  const side = new THREE.Vector3(by.x - entry.x, 0, by.z - entry.z).addScaledVector(ahead, -((by.x - entry.x) * ahead.x + (by.z - entry.z) * ahead.z));
  if (side.lengthSq() > 0) side.normalize();
  return { at: entry.clone().addScaledVector(ahead, along).addScaledVector(side, 0.45), ahead, axis: entry.clone() };
}

export class CaveRite {
  private readonly untick: () => void;
  private beat = -1;
  private t = 0;
  private wrong = 0;
  /** Seconds before the next beat (the Father has just spoken). */
  private wait = 0;
  private copied = false;
  private readonly from = new THREE.Vector3();
  private readonly beats = new Set<string>();
  private eye: 'left' | 'right' | 'both' | null = null;

  constructor(
    private readonly q: QuestContext,
    /** Over, one way or another (not when the player has walked off). */
    private readonly finished: () => void,
    private readonly walkedOff: () => void,
  ) {
    rites.get(q.game)?.dispose();
    rites.set(q.game, this);
    this.untick = stageTicker(q.game).add({ update: (dt) => !q.game.paused && this.update(dt) });
    hint(q.game, 'Do what the others do. Crouch, stand up, look round, and keep still, as they do.');
    this.next();
  }

  get now(): Beat | undefined {
    return BEATS[this.beat];
  }

  get mistakes(): number {
    return this.wrong;
  }

  dispose() {
    this.untick();
    if (rites.get(this.q.game) === this) rites.delete(this.q.game);
  }

  /** The question of the eye has been answered (dialogue mq07-eye). */
  cover(eye: 'left' | 'right' | 'both') {
    if (this.now !== 'eye' || this.eye) return;
    this.eye = eye;
    this.t = WINDOW - 1.2;
  }

  /** Mardonius turns round to show which eye (until the next beat has them all looking at the god). */
  show() {
    const [id, spot] = OTHERS[1];
    if (this.now === 'eye') this.put(id, spot, { loop: 'stand', turned: true });
  }

  private player() {
    return this.q.game.player as unknown as { position: THREE.Vector3; sneaking?: boolean; yaw?: number } | undefined;
  }

  private next() {
    this.beat++;
    this.t = 0;
    this.copied = false;
    this.beats.clear();
    const p = this.player()?.position;
    if (p) this.from.copy(p);
    const b = this.now;
    if (!b) return this.end();
    this.pose(POSES[b]);
    say(this.q.game, NEW_ONE, WHISPER[b], 3.6);
  }

  private pose(p: Pose) {
    for (const [id, spot] of OTHERS) this.put(id, spot, p);
  }

  private put(id: string, spot: string, p: Pose) {
    const s = this.q.game.interiors?.spot(MITHRAEUM, spot);
    const place = ritePlace(this.q.game);
    if (!s || !place) return;
    // On their feet they are down in the aisle, off the bench, and face the god, not each other.
    const at = s.position.clone().sub(place.axis).setY(0);
    const off = at.addScaledVector(place.ahead, -at.dot(place.ahead));
    const on = s.position.clone().addScaledVector(off, off.length() > 0.75 ? 0.75 / off.length() - 1 : 0).setY(place.axis.y);
    const h = Math.atan2(place.ahead.x, place.ahead.z);
    stage(this.q.game, id, on, h + (p.turned ? Math.PI : 0), p.loop);
  }

  /** What the player is doing now, as one of the poses. */
  private doing(): Pose {
    const p = this.player();
    const place = ritePlace(this.q.game);
    const yaw = p?.yaw ?? 0;
    // (camera yaw 0 looks along -z)
    const facing = place ? -Math.sin(yaw) * place.ahead.x - Math.cos(yaw) * place.ahead.z : 1;
    return { loop: p?.sneaking ? 'sitGround' : 'stand', turned: facing < 0 };
  }

  private right(b: Beat): boolean {
    const d = this.doing();
    if (b === 'eye') return this.eye === 'left';
    if (b === 'still') return !this.moved(MOVED);
    if (b === 'down') return d.loop === 'sitGround';
    if (b === 'up') return d.loop === 'stand';
    return d.loop === 'stand' && d.turned === POSES[b].turned;
  }

  private moved(by: number): boolean {
    const p = this.player()?.position;
    return !!p && Math.hypot(p.x - this.from.x, p.z - this.from.z) > by;
  }

  private once(key: string, at: number, fn: () => void) {
    if (this.t < at || this.beats.has(key)) return;
    this.beats.add(key);
    fn();
  }

  private update(dt: number) {
    const b = this.now;
    if (!b) return;
    const g = this.q.game;
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait <= 0) this.next();
      return;
    }
    this.t += dt;
    const place = ritePlace(g);
    const p = this.player()?.position;
    if (place && p && Math.hypot(p.x - place.at.x, p.z - place.at.z) > LEFT) {
      say(g, NEW_ONE, 'Where are you going? Do I come?', 3);
      this.dispose();
      this.walkedOff();
      return;
    }
    if (b === 'eye') this.once('ask', 2, () => void g.dialogue?.start(NEW_ID, { dialogueId: EYE_DIALOGUE }));
    if (b === 'eye' && !this.eye) {
      // (closed without an answer: he covers nothing, and that is wrong too)
      if (this.t > WINDOW + 2) this.cover('both');
      else return;
    }
    if (b === 'still') {
      this.once('sneeze', 2.4, () => say(g, '', 'Malchus sneezes.', 1.8));
      this.once('health', 4.2, () => say(g, NEW_ONE, 'Good health!', 1.6));
    }
    if (!this.copied && this.t >= COPIES_AT) {
      this.copied = true;
      this.put(NEW_ID, 'initiate-2', b === 'still' ? POSES.still : this.doing());
    }
    if (this.t < WINDOW) return;
    if (!this.right(b)) {
      say(g, FATHER, WRONG[Math.min(this.wrong, WRONG.length - 1)], 2);
      this.wrong++;
      if (this.wrong >= WRONG.length) return this.end();
      // (a breath between the Father's word and the next thing)
      this.wait = 2.2;
      return;
    }
    this.next();
  }

  private end() {
    const { q } = this;
    this.beat = BEATS.length;
    this.dispose();
    q.setFlag('mq07-rite', this.wrong >= WRONG.length ? 'vouched' : this.wrong ? 'near' : 'clean');
    for (const [id, spot] of [...OTHERS, [NEW_ID, 'initiate-2'] as [string, string]]) {
      const s = q.game.interiors?.spot(MITHRAEUM, spot);
      if (s) stage(q.game, id, s.position, s.heading ?? 0, 'sit');
    }
    this.finished();
  }
}
