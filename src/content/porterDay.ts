/**
 * A morning as a porter at the Horrea Agrippiana (mq-06, docs/STORY.md chapter 6): five sacks from the
 * gate to Avitus's bay at the back, one at a time. A sack is an item tagged 'heavy' and 'carry:sack', so
 * the jobs' runtime already slows whoever has it and shows it on their back (life/jobs/runtime.ts).
 *
 * Three of the five have knives in them. They weigh too much: carried upright, one of those slides off
 * after a few steps and rings on the stones; carried bent (sneaking), it stays on. Three drops and Avitus,
 * next door, has heard (flag mq06-heard).
 *
 * The state is in the quest's vars, so a save in the middle of it goes on: sacksIn (0 to 5), sackMoved
 * (the first one is always in the wrong place), sackDrops, sackX/Y/Z (one lying where it fell).
 */
import * as THREE from 'three';
import { Draw } from '../arch/fabric/draw';
import { placeProp } from '../arch/props';
import type { Game } from '../core/Game';
import { MeshBuilder } from '../gfx/MeshBuilder';
import type { QuestContext } from '../quests/types';
import { hint, say } from './director';
import { giveItem, hasItem } from './questkit';
import { stageTicker } from './sequence';

export const SACK_ITEM = 'quest-saccus-frumenti';
export const SACKS = 5;
/** Which of them (0 to 4, in order) have more than wheat in them. */
const HEAVY = [false, true, false, true, true];
export const PILE = 'mq06-pile';
export const FALLEN = 'mq06-fallen';
export const PUT_DOWN = 'mq06-put';

const GATE = 'agrippiana-gate';
const BAYS = 'agrippiana-bays';
/** Metres an upright porter gets with a heavy one. */
const SLIDES_AT = 6;
const HEARD_AT = 3;

const KEEPER = 'Primigenius';
const COUNT = ['That’s one.', 'That’s two.', 'Three. Have you done this before?', 'That’s four.', 'And that’s the lot.'];
const DROPS = ['What was that?', 'That’s wheat, that is. It doesn’t do that.', 'Bend your knees!', 'And again. Bend your knees.'];

export interface PorterHooks {
  /** The first heavy one is in: the bay is open, and there is something to look at. */
  heavyIn(): void;
  /** All five are in. */
  finished(): void;
}

const days = new WeakMap<Game, PorterDay>();
export const currentPorterDay = (g: Game): PorterDay | undefined => days.get(g);

export class PorterDay {
  private readonly offs = new Map<string, () => void>();
  private readonly untick: () => void;
  private readonly props: THREE.Object3D[] = [];
  private readonly last = new THREE.Vector3();
  private walked = 0;
  private acc = 0;

  constructor(
    private readonly q: QuestContext,
    private readonly hooks: PorterHooks,
  ) {
    days.get(q.game)?.dispose();
    days.set(q.game, this);
    this.untick = stageTicker(q.game).add({ update: (dt) => !q.game.paused && this.update(dt) });
    this.refresh();
  }

  get delivered(): number {
    return Number(this.q.vars.sacksIn ?? 0);
  }

  get carrying(): boolean {
    return hasItem(this.q, SACK_ITEM);
  }

  dispose() {
    this.untick();
    for (const off of this.offs.values()) off();
    this.offs.clear();
    this.clearProps();
    for (const o of ['load', 'sacks']) this.q.hide(o);
    if (days.get(this.q.game) === this) days.delete(this.q.game);
  }

  /** One of the day's prompts was used. */
  use(id: string) {
    if (id === PILE || id === FALLEN) this.pickUp(id === FALLEN);
    else if (id === PUT_DOWN) this.putDown();
  }

  private pickUp(again: boolean) {
    if (this.carrying || this.delivered >= SACKS) return;
    const { q } = this;
    giveItem(q, SACK_ITEM);
    this.walked = 0;
    for (const k of ['sackX', 'sackY', 'sackZ']) delete q.vars[k];
    this.sound('cloth.rustle');
    if (!again) say(q.game, KEEPER, COUNT[this.delivered], 2.6);
    this.refresh();
  }

  private putDown() {
    const { q } = this;
    if (!this.carrying) return;
    const n = this.delivered;
    // The first one is always in the wrong place.
    if (n === 0 && !q.vars.sackMoved) {
      q.vars.sackMoved = true;
      say(q.game, KEEPER, 'Not there! It’s damp there. The other side.', 3.5);
      this.refresh();
      return;
    }
    q.game.player?.inventory?.remove(SACK_ITEM, 1);
    q.vars.sacksIn = n + 1;
    q.progress('sacks');
    this.sound(HEAVY[n] ? 'clash.metal' : 'body.fall', HEAVY[n] ? 0.35 : 0.6);
    if (HEAVY[n] && n === HEAVY.indexOf(true)) {
      say(q.game, '', 'It doesn’t settle like the other one did. There is something long in it.', 4);
      this.hooks.heavyIn();
    }
    this.refresh();
    if (n + 1 >= SACKS) this.hooks.finished();
  }

  /** A heavy one, on somebody walking upright. */
  private slide() {
    const { q } = this;
    const p = q.game.player?.position;
    if (!p) return;
    q.game.player?.inventory?.remove(SACK_ITEM, 1);
    q.vars.sackX = p.x;
    q.vars.sackY = p.y;
    q.vars.sackZ = p.z;
    const n = Number(q.vars.sackDrops ?? 0);
    q.vars.sackDrops = n + 1;
    this.sound('body.fall');
    this.sound('clash.metal');
    say(q.game, KEEPER, DROPS[Math.min(n, DROPS.length - 1)], 3);
    if (n === 0) hint(q.game, 'It slides off if you stand up straight. Crouch under it.');
    if (n + 1 >= HEARD_AT) q.setFlag('mq06-heard', true);
    this.refresh();
  }

  private update(dt: number) {
    this.acc += dt;
    if (this.acc < 0.1) return;
    this.acc = 0;
    const player = this.q.game.player as unknown as { position?: THREE.Vector3; sneaking?: boolean } | undefined;
    if (!player?.position) return;
    const d = Math.hypot(player.position.x - this.last.x, player.position.z - this.last.z);
    this.last.copy(player.position);
    if (!this.carrying || !HEAVY[this.delivered]) return;
    // (a jump of more than a couple of metres is not a step)
    if (!player.sneaking && d < 2) this.walked += d;
    if (this.walked > SLIDES_AT) {
      this.walked = 0;
      this.slide();
    }
  }

  // ---------------------------------------------------------------- the place

  private place(id: string): THREE.Vector3 | null {
    const p = this.q.game.locations?.get(id)?.position;
    return p ? new THREE.Vector3(p.x, p.y ?? 0, p.z) : null;
  }

  /** `along` metres from one place toward the other, and `side` metres across. */
  private between(from: string, to: string, along: number, side: number): THREE.Vector3 | null {
    const a = this.place(from);
    const b = this.place(to);
    if (!a || !b) return null;
    const d = b.clone().sub(a).setY(0);
    if (d.lengthSq() < 1e-4) d.set(0, 0, 1);
    d.normalize();
    return new THREE.Vector3(a.x + d.x * along - d.z * side, a.y, a.z + d.z * along + d.x * side);
  }

  private refresh() {
    const { q } = this;
    const carrying = this.carrying;
    const fallen = typeof q.vars.sackX === 'number' && !carrying;
    const more = this.delivered < SACKS;
    const pile = this.between(GATE, BAYS, 1.6, -1.2);
    const put = this.between(BAYS, GATE, 0.4, this.delivered === 0 && !q.vars.sackMoved ? 1.6 : -1.4);
    this.prompt(PILE, more && !carrying && !fallen ? pile : null, 'Pick up', 'A sack of wheat');
    this.prompt(FALLEN, fallen ? new THREE.Vector3(Number(q.vars.sackX), Number(q.vars.sackY), Number(q.vars.sackZ)) : null, 'Pick up again', 'The sack');
    this.prompt(PUT_DOWN, carrying ? put : null, 'Put down', 'The sack');
    this.showSacks(pile, put, carrying, fallen);
    // On the list: one end of the walk or the other, whichever is next.
    const next = !more ? null : carrying || fallen ? 'sacks' : 'load';
    for (const o of ['load', 'sacks']) if (o === next) q.reveal(o);
      else q.hide(o);
  }

  private prompt(id: string, at: THREE.Vector3 | null, verb: string, label: string) {
    this.offs.get(id)?.();
    this.offs.delete(id);
    const inter = this.q.game.interactions as unknown as { add?(t: object): unknown } | undefined;
    if (!at || !inter?.add) return;
    const pos = new THREE.Vector3(at.x, at.y + 0.5, at.z);
    const off = inter.add({
      id: `content:${id}`,
      reach: 2.4,
      position: () => pos,
      verb: () => verb,
      label: () => label,
      interact: (g: Game) => g.events.emit('content:interact', { id }),
    });
    if (typeof off === 'function') this.offs.set(id, off as () => void);
  }

  private clearProps() {
    for (const o of this.props) o.removeFromParent();
    this.props.length = 0;
  }

  /** The sacks still at the gate, the ones that are in, and the one on the ground. */
  private showSacks(pile: THREE.Vector3 | null, put: THREE.Vector3 | null, carrying: boolean, fallen: boolean) {
    this.clearProps();
    const { q } = this;
    const scene = q.game.scene;
    if (!scene || !pile || !put) return;
    try {
      const d = new MeshBuilder();
      const draw = new Draw(d);
      const left = SACKS - this.delivered - (carrying || fallen ? 1 : 0);
      for (let i = 0; i < left; i++) placeProp(draw, 'sack', pile.x + (i % 3) * 0.5 - 0.5, pile.y, pile.z + Math.floor(i / 3) * 0.45, i * 1.3);
      for (let i = 0; i < this.delivered; i++) placeProp(draw, 'sack', put.x + (i % 3) * 0.5 - 0.5, put.y, put.z + Math.floor(i / 3) * 0.45, i * 0.9);
      if (fallen) placeProp(draw, 'sack', Number(q.vars.sackX), Number(q.vars.sackY), Number(q.vars.sackZ), 0.4);
      const o = d.build('mq06:sacks');
      scene.add(o);
      this.props.push(o);
    } catch (err) {
      console.warn('[content] sacks', err);
    }
  }

  private sound(id: string, volume = 1) {
    const p = this.q.game.player?.position;
    if (p) this.q.game.audio?.play?.(id, { position: p, volume });
  }
}
