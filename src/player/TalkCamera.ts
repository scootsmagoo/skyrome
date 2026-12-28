/**
 * The camera while somebody talks. Whoever is speaking is shown from head to waist, their face to the
 * camera, above the dialogue panel; a stage direction shows what it is about (`DialogueNode.look`).
 * It cuts from one to the next and never swings, and never sooner than `hold` seconds after the last cut.
 *
 * Runs after CameraRig, which sets the whole camera every frame, so the player's own view (yaw, zoom,
 * first or third person) is back the moment the conversation ends. In first person the eye stays where
 * it is, turns and zooms. With the setting off (`talkCamera: false`) the view is left alone.
 *
 * The world is paused during a conversation, so everything that lives in one is driven from here: the
 * people near by breathe, the speaker turns to whom they speak to (at the cut, unseen) and uses their
 * hands, the listeners look at them, and in the dark or the shade a small lamp's worth of light falls on the face.
 * The jaw is moved by actors/avatar/real/faces.ts.
 */
import * as THREE from 'three';
import type { Actor, IdleLoop } from '../actors/Actor';
import { avatarLod } from '../actors/avatar/lod';
import type { Game, System } from '../core/Game';
import { Layer } from '../core/Physics';
import { approachAngle, clamp, wrapAngle } from '../core/math';
import { castOf, talkMark, talkSolid } from '../dialogue/cast';
import type { DialogueView } from '../dialogue/DialogueSystem';
import type { LightHandle } from '../world/lights/LightPool';
import type { Player } from './Player';

export const TALK_CAMERA = {
  /** Nobody is framed from further off than this (m): a voice across a square leaves the view alone. */
  reach: 14,
  /** At least this long between two cuts (s). */
  hold: 2,
  /** Eyes to the top of the head with hair or a helmet, and eyes to the waist (m). */
  crown: 0.17,
  waist: 0.66,
  /** The top of the head stands this far down the picture (share of its height). */
  headroom: 0.07,
  /** Metres of world from the top of the picture to the bottom: never tighter (a face filling it) or wider. */
  span: [1.25, 1.95] as readonly [number, number],
  /**
   * Nobody else's shoulders come nearer to the line of sight than the first (m) at the camera, and the second
   * more at the subject; and nobody right behind the subject shows a second head beside theirs (`twin`, m).
   */
  elbow: [0.2, 0.5] as readonly [number, number],
  twin: 0.3,
  /** Nobody stands nearer to the camera than this inside the picture (m): a shoulder the size of a door. */
  room: 1.5,
  /** Half the width of a head: both sides of the face are in sight, not only the middle (m). */
  cheek: 0.17,
  /** The camera keeps this far from walls (m). */
  margin: 0.24,
  /** Somebody who faces further from the camera than this (rad) is shown from a new place. */
  away: THREE.MathUtils.degToRad(85),
  /** How fast people turn to each other where it is seen (rad/s). */
  turn: 5,
  /** A body that stands still turns its head no further than this (rad). */
  neck: THREE.MathUtils.degToRad(60),
  /** Beyond this it does not turn at all (as anim/controller.ts has it). */
  behind: THREE.MathUtils.degToRad(110),
  /** People within this distance (m) go on breathing. */
  alive: 9,
  /** Seconds between two gestures while a line is being said, and how long a letter takes to say. */
  gesture: 3.1,
  letter: 0.055,
  /** By day the picture is opened up so much for somebody who stands in the shade (exposure). */
  shade: 1.2,
  /** After dark it is closed again for a face that lamps throw more than this on (a torch at arm's length burns it out), down to `least`. */
  glare: 2.2,
  least: 0.3,
  /**
   * The light on the speaker's face: `night` after dark (a street is nearly black without it), a little paler
   * light by `day` in the shade, or with the sun behind them (what a pale wall or the paving throws back). What falls on them already (a lamp on the table) is taken off it. It hangs so far
   * `out` from them and so far `up` (nearer, and it burns a spot into a cloak), and never by the camera: a light from
   * where the eye is shows no brow, no nose and no cheek. It stands so far to the `side` of the way they face (rad), on
   * the side away from the camera or where the lamps that are there shine from, so the near cheek turns into the shade.
   * After dark that shade gets a little of the night `sky` (`fill`), where the light pool is large enough for it; where it
   * is not (Low), the one lamp stands half way round to the camera and makes sure of `alone` (share of `night`) on the shaded cheek.
   */
  lamp: { night: 2.15, day: 1, warm: 0xffd8b0, pale: 0xfff3e4, out: 1.4, up: 1, side: 0.6, distance: 6, sky: 0xa8bef5, fill: 0.38, alone: 0.45 },
};

type V3 = { x: number; y: number; z: number };

/** Something to be framed: a point (eyes, or the middle of a thing), what shows above and below it, and the way it faces. */
export interface Subject {
  at: V3;
  above: number;
  below: number;
  /** Heading it is seen from (0 = +z). */
  face: number;
  /** Height of the camera over `at` (m). */
  lift?: number;
  /** Seen from so much of the usual distance (somebody lying down: from over them). */
  near?: number;
}

export interface Shot {
  pos: V3;
  /** Where the middle of the picture points. */
  aim: V3;
  /** Vertical field of view (degrees). */
  fov: number;
}

/** Distances (m) and angles off the line of the eyes (degrees) to try, best first. */
const DISTANCES = [2, 1.6, 2.5, 1.25];
const ANGLES = [27, -27, 38, -38, 18, -18, 52, -52, 8, 68, -68];
/** And over the usual height (m). */
const LIFTS = [0, 0.45];

/** The lens and the aim for a subject seen from `pos`, with the dialogue panel's top edge at `panel` (share of the height). */
export function frame(s: Subject, pos: V3, panel: number): Shot {
  const { headroom, span } = TALK_CAMERA;
  const h = clamp((s.above + s.below) / Math.max(0.2, panel - headroom), span[0], Math.max(span[1], (s.above + s.below) * 1.15));
  const d = Math.hypot(pos.x - s.at.x, pos.y - s.at.y, pos.z - s.at.z);
  return { pos, aim: { x: s.at.x, y: s.at.y + s.above - (0.5 - headroom) * h, z: s.at.z }, fov: clamp(THREE.MathUtils.radToDeg(2 * Math.atan(h / 2 / d)), 18, 75) };
}

/**
 * Where to stand to see the subject: in front, a little to the side (`side` first), the nearest thing to
 * the best spot that `free` allows; from higher up when there is none at eye level. `crowd` counts the
 * people in the way: the spot with the fewest, when there is none without. Null = none.
 */
export function shot(s: Subject, panel: number, side: 1 | -1, free: (spot: V3, at: V3) => boolean, crowd?: (spot: V3, at: V3) => number): Shot | null {
  let second: V3 | null = null;
  let fewest = Infinity;
  for (const up of LIFTS) {
    for (const k of DISTANCES)
      for (const deg of ANGLES) {
        const d = k * (s.near ?? 1);
        const a = s.face + THREE.MathUtils.degToRad(deg * side);
        const spot = { x: s.at.x + Math.sin(a) * d, y: s.at.y + (s.lift ?? -0.06) + up, z: s.at.z + Math.cos(a) * d };
        if (!free(spot, s.at)) continue;
        const n = crowd?.(spot, s.at) ?? 0;
        if (!n) return frame(s, spot, panel);
        if (n < fewest) (fewest = n), (second = spot);
      }
  }
  return second && frame(s, second, panel);
}

const eyes = new THREE.Vector3();
const other = new THREE.Vector3();
const dir = new THREE.Vector3();
const mat = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

/** What the camera needs of a body (HumanoidAvatar has it). */
interface Body {
  bone?(name: 'head'): THREE.Object3D;
  eyeHeight?: number;
  isBusy?(): boolean;
  play?(clip: 'talk'): void;
  lookAt?(p: THREE.Vector3 | null): void;
  anim?: { idleLoop?: string | null };
  setIdleLoop?(loop: IdleLoop | null): void;
}
const bodyOf = (a: Actor) => a.avatar as unknown as Body | null;

/** Not on their feet: they talk with the head only (the gesture is made standing, and they would get up for it). */
const SETTLED = new Set(['sit', 'sitGround', 'sleep', 'pray', 'lean']);
/** What people leave off doing while they talk. */
const BUSY = new Set(['work', 'sweep', 'cheer', 'drill']);

export class TalkCamera implements System {
  readonly name = 'talkCamera';
  /** After CameraRig (100): it replaces what the rig made. */
  readonly priority = 101;
  /** Off for tools that place the camera themselves. */
  enabled = true;
  private view: DialogueView | null = null;
  private npcId = '';
  /** Who or what is in the picture (a name as in DialogueNode.speaker), and where they were at the cut. */
  private subject = '';
  private readonly seenAt = new THREE.Vector3();
  private current: Shot | null = null;
  /** The panel's top edge in the picture now, and where it goes (never back down within a shot). */
  private panel = 1;
  private wantPanel = 1;
  private sinceCut = Infinity;
  private sinceView = 0;
  private gestureIn = 0;
  /** The people who turn to somebody: which way they faced before, and which way they will. */
  private readonly turned = new Map<Actor, { was: number; to: number }>();
  /** What somebody was doing before they were spoken to. */
  private readonly idled = new Map<Actor, IdleLoop>();
  private readonly looks = new Map<Actor, THREE.Vector3>();
  /** Who stood in the way at the last cut, and is left out of the picture until the next. */
  private absent: Actor[] = [];
  private lamp: LightHandle | null = null;
  private skylight: LightHandle | null = null;
  /** The sky's own exposure setting, while this one is on top of it. */
  private bias: number | null = null;
  /** The one in the picture stands in the shade (or the sun is down). */
  private shaded = false;
  /** How much the camera sees their unlit side: the sun behind them (0..1). */
  private against = 0;

  constructor(
    private readonly game: Game,
    private readonly player: Player,
  ) {}

  lateUpdate(dt: number) {
    const view = this.enabled ? (this.game.dialogue?.view ?? null) : null;
    if (!view) {
      if (this.view) this.leave();
      return;
    }
    this.sinceCut += dt;
    this.sinceView += dt;
    if (view.npcId !== this.npcId) {
      if (this.view) this.leave();
      this.npcId = view.npcId;
      this.subject = '';
      this.player.velocity?.set(0, 0, 0);
    }
    if (view !== this.view) {
      this.view = view;
      this.sinceView = 0;
      this.gestureIn = 0.15;
      this.address(view);
    }
    this.turn(TALK_CAMERA.turn * dt);
    this.live(view, dt);
    this.film(view, dt);
    // A paused world is drawn only when it is told to.
    this.game.invalidate?.();
  }

  // ---------------------------------------------------------------- the picture

  private film(view: DialogueView, dt: number) {
    const p = this.player;
    const { camera } = this.game;
    const first = p.viewMode === 'first';
    // The narrator leaves the camera where it was, a voice nobody has a face for as well.
    let want = view.look ?? (view.speaker === 'narrator' ? this.subject || 'npc' : view.speaker);
    if (first && want === 'player') want = 'npc';
    let s = this.subjectOf(want, view);
    if (!s) s = this.subjectOf((want = this.subject || 'npc'), view) ?? this.subjectOf((want = 'npc'), view);
    if (!s || Math.hypot(s.at.x - p.position.x, s.at.z - p.position.z) > TALK_CAMERA.reach) {
      this.unlight();
      this.current = null;
      return;
    }
    if (this.game.settings?.data.talkCamera === false) {
      this.shine(s, camera.position);
      return;
    }
    // Another one, or the same one who has turned away to talk to somebody else.
    const c0 = this.current;
    const away = !first && !!c0 && Math.abs(wrapAngle(Math.atan2(c0.pos.x - s.at.x, c0.pos.z - s.at.z) - this.facing(s, want, view))) > TALK_CAMERA.away;
    const cut = want !== this.subject || away;
    const gone = !cut && this.seenAt.distanceTo(s.at as THREE.Vector3) > 0.7;
    if (!c0 || gone || (cut && this.sinceCut >= TALK_CAMERA.hold)) {
      // Everybody has turned to whom they talk to by the time they are seen.
      this.turn(Infinity);
      s = this.subjectOf(want, view) ?? s;
      this.panel = this.wantPanel = panelTop();
      this.subject = want;
      this.seenAt.copy(s.at as THREE.Vector3);
      this.sinceCut = 0;
      this.showAll();
      if (!first) this.current = this.choose(s, want);
      this.expose(s.at, (!first && this.current?.pos) || camera.position);
    } else if (want !== this.subject) {
      // Too soon after the last cut: stay with the one in the picture.
      s = this.subjectOf(this.subject, view) ?? s;
    }
    // The panel has grown over the picture (a list of answers): step back for it, once.
    if (this.sinceView < 0.6) this.wantPanel = Math.min(this.wantPanel, panelTop());
    this.panel += (this.wantPanel - this.panel) * (1 - Math.exp(-7 * dt));
    if (first) {
      const d = Math.hypot(camera.position.x - s.at.x, camera.position.z - s.at.z);
      if (d < 0.3) return;
      this.current = frame(s, { x: camera.position.x, y: camera.position.y, z: camera.position.z }, this.panel);
      this.current.fov = Math.min(this.current.fov, this.game.settings?.data.fov ?? 70);
    } else if (this.current) this.current = frame({ ...s, at: this.seenAt }, this.current.pos, this.panel);
    const c = this.current;
    if (!c) return;
    camera.position.set(c.pos.x, c.pos.y, c.pos.z);
    camera.quaternion.setFromRotationMatrix(mat.lookAt(camera.position, dir.set(c.aim.x, c.aim.y, c.aim.z), UP));
    if (Math.abs(camera.fov - c.fov) > 1e-3) {
      camera.fov = c.fov;
      camera.updateProjectionMatrix();
    }
    this.shine(s, camera.position);
    // The player's own back is not what anybody came to see.
    if (!first && p.avatar && this.subject !== 'player') p.avatar.root.visible = false;
    for (const a of this.absent) if (a.avatar) a.avatar.root.visible = false;
  }

  /** The way the subject will face when they have turned. */
  private facing(s: Subject, name: string, view: DialogueView): number {
    const a = castOf(this.game, view, name);
    return (a && this.turned.get(a)?.to) ?? s.face;
  }

  private choose(s: Subject, name: string): Shot | null {
    const who = this.view ? castOf(this.game, this.view, name) : null;
    const rig = this.game.getSystem?.<System & { shoulderSide: 1 | -1 }>('cameraRig');
    // Two people who talk to each other are seen from the same side of the line between them.
    const side = ((name === 'player' ? -1 : 1) * (rig?.shoulderSide ?? 1)) as 1 | -1;
    // Of a person the chest as well; a thing stands on something.
    const free = (a: V3, b: V3) => this.free(a, b) && !talkSolid(this.game, b, a) && (!who || (this.clear(a, { x: b.x, y: b.y - 0.4, z: b.z }) && this.cheeks(a, b)));
    const found = shot(s, this.panel, side, free, (a, b) => this.inTheWay(a, b, who).length);
    if (found) {
      this.absent = this.inTheWay(found.pos, s.at, who);
      return found;
    }
    // A cupboard: from the player's own eyes.
    const f = this.player.root.position;
    if (name === 'player' || Math.hypot(f.x - s.at.x, f.z - s.at.z) < 0.4) return null;
    return frame(s, { x: f.x, y: f.y + this.player.eyeHeight, z: f.z }, this.panel);
  }

  private subjectOf(name: string, view: DialogueView): Subject | null {
    const mark = talkMark(this.game, name);
    if (mark?.at) {
      const at = mark.at();
      if (!at) return null;
      const p = this.player.position;
      const half = (mark.size ?? 1) / 2;
      return { at: new THREE.Vector3(at.x, at.y, at.z), above: half, below: half, face: mark.from ?? Math.atan2(p.x - at.x, p.z - at.z), lift: 0.35 };
    }
    const a = castOf(this.game, view, name);
    if (!a || !this.eyesOf(a, eyes)) return null;
    const to = this.looks.get(a);
    // The head follows whom they look at as far as the neck goes, and not at all to somebody behind them.
    const body = a.heading;
    const off = to ? wrapAngle(Math.atan2(to.x - eyes.x, to.z - eyes.z) - body) : 0;
    const face = body + (Math.abs(off) < TALK_CAMERA.behind ? clamp(off, -TALK_CAMERA.neck, TALK_CAMERA.neck) : 0);
    const high = eyes.y - a.position.y;
    // Lying: from over them, the head and shoulders. Sitting: a little from above.
    if (high < 0.6) return { at: eyes.clone(), above: 0.35, below: 0.4, face, lift: 1.15, near: 0.45 };
    return { at: eyes.clone(), above: TALK_CAMERA.crown, below: TALK_CAMERA.waist, face, lift: high < 1.25 ? 0.18 : -0.06 };
  }

  // ---------------------------------------------------------------- the people

  /** Who says this line, and to whom: they turn to each other. */
  private address(view: DialogueView) {
    const speaker = castOf(this.game, view, view.speaker === 'narrator' ? 'npc' : view.speaker);
    const to = castOf(this.game, view, view.to ?? (view.speaker === 'player' ? 'npc' : 'player'));
    if (!speaker || !to || speaker === to) return;
    this.look(speaker, to);
    this.look(to, speaker);
    const player = this.player as unknown as Actor;
    if (speaker !== player && to !== player) this.look(player, speaker);
  }

  private look(a: Actor, at: Actor) {
    if (!this.eyesOf(at, other)) return;
    const v = this.looks.get(a) ?? new THREE.Vector3();
    v.copy(other);
    this.looks.set(a, v);
    bodyOf(a)?.lookAt?.(v);
    const loop = bodyOf(a)?.anim?.idleLoop;
    if (talkMark(this.game, a.id)?.fixed) return;
    if (loop && BUSY.has(loop)) {
      this.idled.set(a, loop as IdleLoop);
      bodyOf(a)?.setIdleLoop?.('stand');
    }
    if ((loop && SETTLED.has(loop)) || Math.hypot(other.x - a.position.x, other.z - a.position.z) < 0.3) return;
    const to = Math.atan2(other.x - a.position.x, other.z - a.position.z);
    const t = this.turned.get(a);
    if (t) t.to = to;
    else this.turned.set(a, { was: a.heading, to });
  }

  private turn(step: number) {
    for (const [a, t] of this.turned) {
      if (a.heading === t.to) continue;
      a.heading = approachAngle(a.heading, t.to, step);
      a.root.rotation.y = a.heading;
    }
  }

  /** Nobody else moves the figures while the world stands still. */
  private live(view: DialogueView, dt: number) {
    if (!this.game.paused) return;
    const p = this.player.position;
    const speaker = castOf(this.game, view, view.speaker);
    this.gestureIn -= dt;
    if (speaker && this.gestureIn <= 0 && this.sinceView < 0.4 + view.text.length * TALK_CAMERA.letter) {
      const b = bodyOf(speaker);
      const loop = b?.anim?.idleLoop;
      if (b?.play && !b.isBusy?.() && !talkMark(this.game, speaker.id)?.fixed && !(loop && SETTLED.has(loop))) b.play('talk');
      this.gestureIn = TALK_CAMERA.gesture;
    }
    avatarLod.beginFrame();
    for (const a of this.game.actors?.near?.(p, TALK_CAMERA.alive) ?? []) {
      // Somebody caught in mid-stride stays in it.
      const v = a.velocity;
      if (v && Math.hypot(v.x, v.z) > 0.25) continue;
      a.syncVisual?.(1, dt);
    }
  }

  private showAll() {
    for (const a of this.absent) if (a.avatar) a.avatar.root.visible = true;
    this.absent = [];
  }

  private leave() {
    this.showAll();
    this.expose(null, null);
    this.unlight();
    // The two who talked stay face to face; the others go back to what they were doing.
    const npc = this.game.actors?.get(this.npcId);
    for (const [a, h] of this.turned)
      if ((a as unknown) !== this.player && a !== npc) a.root.rotation.y = a.heading = h.was;
    for (const a of this.looks.keys()) bodyOf(a)?.lookAt?.(null);
    for (const [a, loop] of this.idled) bodyOf(a)?.setIdleLoop?.(loop);
    this.idled.clear();
    this.turned.clear();
    this.looks.clear();
    this.view = null;
    this.npcId = this.subject = '';
    this.current = null;
    this.sinceCut = Infinity;
  }

  /** Somebody in the shade of a street or a colonnade is nearly black at noon: the lens is opened for them, at the cut. */
  private expose(at: V3 | null, from: V3 | null) {
    const sky = this.game.sky;
    if (!sky) return;
    this.bias ??= sky.exposureBias;
    const sun = sky.sunDir;
    const shaded = (this.shaded = !!at && !sky.indoor && (sun.y < 0.03 || !!this.game.physics.raycast(at, sun, 90, Layer.World)));
    this.against = at && from && !this.shaded ? clamp(-1.6 * other.set(from.x - at.x, 0, from.z - at.z).normalize().dot(sun), 0, 1) : 0;
    const lamps = at && from ? this.falls(at, from) : 0;
    const dark = sky.indoor ? 1 : sky.lampFactor;
    const dim = lamps > TALK_CAMERA.glare ? Math.max(TALK_CAMERA.least, TALK_CAMERA.glare / lamps) : 1;
    sky.exposureBias = this.bias * (shaded ? 1 + (TALK_CAMERA.shade - 1) * (1 - sky.lampFactor) : 1) * (1 + (dim - 1) * dark);
    this.game.renderer.toneMappingExposure = sky.exposure * sky.exposureBias;
    if (!at) this.bias = null;
  }

  /** Between the speaker and the camera, above them both; no flame to see. */
  /** What the lamps that are there throw on the side of somebody that is seen `from` there. */
  private falls(at: V3, from: V3): number {
    return this.game.lights?.at?.(at, this.lamp, other.set(from.x - at.x, from.y - at.y, from.z - at.z).normalize()) ?? 0;
  }

  private unlight() {
    this.lamp?.setEnabled(false);
    this.skylight?.setEnabled(false);
  }

  private shine(s: Subject, from: V3) {
    const { at } = s;
    const { lights, sky } = this.game;
    const { night, day, warm, pale, out, up, side, distance, sky: night_, fill, alone } = TALK_CAMERA.lamp;
    this.lamp ??= lights?.request({ position: at, distance, intensity: 0, dayScale: 1, glow: 0, priority: 4 }) ?? null;
    if (!this.lamp) return;
    const dark = clamp(sky?.lampFactor ?? 1, 0, 1);
    const want = sky?.indoor ? night : day * (this.shaded ? 1 : this.against) * (1 - dark) + night * dark;
    let least = 0;
    // Over somebody who lies down it hangs where the camera is: there are people standing round them.
    if (s.near) dir.set(from.x, from.y, from.z);
    else {
      const cam = Math.atan2(from.x - at.x, from.z - at.z);
      const far = wrapAngle(cam - s.face) > 0 ? -1 : 1;
      let a = s.face + side * far;
      const f = cam - far * 0.7;
      if ((lights?.count ?? 0) <= 4) {
        a += wrapAngle(cam - a) * 0.5 * dark;
        least = want * alone * dark - this.falls(at, dir.set(at.x + Math.sin(f), at.y + 0.5, at.z + Math.cos(f)));
      }
      if (dark > 0.05 && !sky?.indoor && (lights?.count ?? 0) > 4) {
        this.skylight ??= lights!.request({ position: at, distance: 4.5, intensity: 0, color: night_, dayScale: 1, glow: 0, priority: 4 });
        this.skylight.setEnabled(true);
        this.skylight.setPosition({ x: at.x + Math.sin(f) * 1.8, y: at.y + 0.5, z: at.z + Math.cos(f) * 1.8 });
        this.skylight.setIntensity(fill * dark * 3.5);
      } else this.skylight?.setEnabled(false);
      dir.set(at.x + Math.sin(a) * out, at.y + up, at.z + Math.cos(a) * out);
    }
    // The lamps that are there count where this one would shine: on the side of the face it is for.
    const lit = Math.max(want - this.falls(at, dir), least);
    this.lamp.setEnabled(lit > 0.05);
    if (lit <= 0.05) return;
    this.lamp.setPosition(dir);
    this.lamp.setIntensity(lit * dir.distanceToSquared(at as THREE.Vector3));
    this.lamp.setColor(dark > 0.5 || sky?.indoor ? warm : pale);
  }

  // ---------------------------------------------------------------- where the camera can stand

  /** Who stands in the picture and is not its subject: at the camera's elbow, in front of the face, or right behind the head. */
  private inTheWay(a: V3, b: V3, who: Actor | null): Actor[] {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    return (this.game.actors?.all?.() ?? []).filter((o) => {
      if (o === who || (o as unknown) === this.player) return false;
      const { x, y, z } = o.position;
      if (Math.abs(y + 1.6 - a.y) > 1.6) return false;
      // Close by and in the picture.
      const near = Math.hypot(x - a.x, z - a.z);
      if (near < TALK_CAMERA.room && ((x - a.x) * dx + (z - a.z) * dz) / (near * Math.sqrt(l2) || 1) > 0.7) return true;
      const t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
      if (t < -0.15 || t > 1.8) return false;
      const off = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      return t < 0.9 ? off < TALK_CAMERA.elbow[0] + TALK_CAMERA.elbow[1] * Math.max(0, t) : t > 1.1 && off < TALK_CAMERA.twin * t;
    });
  }

  /** Not in a wall, and nothing solid in between (people don't count). */
  private readonly free = (spot: V3, at: V3) => {
    const solid = Layer.World | Layer.CameraBlock;
    const ph = this.game.physics;
    if (ph.overlapSphere?.(spot, TALK_CAMERA.margin, solid).length) return false;
    return this.clear(at, spot) && this.clear(spot, at);
  };

  /** Both sides of a face, seen from `a`: not half of it round the edge of a wall. */
  private cheeks(a: V3, b: V3) {
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const x = (-(b.z - a.z) / l) * TALK_CAMERA.cheek;
    const z = ((b.x - a.x) / l) * TALK_CAMERA.cheek;
    return this.clear(a, { x: b.x + x, y: b.y, z: b.z + z }) && this.clear(a, { x: b.x - x, y: b.y, z: b.z - z });
  }

  private clear(a: V3, b: V3) {
    dir.set(b.x - a.x, b.y - a.y, b.z - a.z);
    const d = dir.length();
    if (d < 1e-3) return true;
    dir.divideScalar(d);
    return !this.game.physics.raycast(a, dir, d - 0.05, Layer.World | Layer.CameraBlock);
  }

  /** Between somebody's eyes, by their head where they have one (seated and lying people). */
  private eyesOf(a: Actor, out: THREE.Vector3): boolean {
    const av = bodyOf(a);
    const bone = av?.bone?.('head');
    if (bone) {
      bone.updateWorldMatrix(true, false);
      out.setFromMatrixPosition(bone.matrixWorld);
      out.y += 0.07;
    } else out.set(a.position.x, a.position.y + (av?.eyeHeight ?? 1.6), a.position.z);
    return true;
  }
}

/** Where the dialogue panel begins (share of the picture's height). */
function panelTop(): number {
  const box = globalThis.document?.querySelector?.('.dlg-box');
  const h = globalThis.innerHeight;
  if (!box || !h) return 0.6;
  return clamp(box.getBoundingClientRect().top / h, 0.15, 0.9);
}
