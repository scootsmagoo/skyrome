/** The camera of a conversation: whoever speaks, head to waist, never through a wall or past somebody's ear, in cuts. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { setTalkMark } from '../src/dialogue/cast';
import { TALK_CAMERA, TalkCamera, shot, type Subject } from '../src/player/TalkCamera';

const DEG = Math.PI / 180;
/** Somebody at the origin who looks to +z. */
const man: Subject = { at: { x: 0, y: 1.6, z: 0 }, above: TALK_CAMERA.crown, below: TALK_CAMERA.waist, face: 0 };
const free = () => true;

/** How far down the picture (0 top, 1 bottom) a height over the subject's feet stands. */
function down(c: NonNullable<ReturnType<typeof shot>>, y: number, aspect = 16 / 9) {
  const cam = new THREE.PerspectiveCamera(c.fov, aspect);
  cam.position.set(c.pos.x, c.pos.y, c.pos.z);
  cam.lookAt(c.aim.x, c.aim.y, c.aim.z);
  cam.updateMatrixWorld();
  return (1 - new THREE.Vector3(0, y, 0).project(cam).y) / 2;
}

describe('shot', () => {
  it('shows head to waist above the panel, the head clear of the top', () => {
    for (const panel of [0.55, 0.62, 0.7]) {
      const c = shot(man, panel, 1, free)!;
      expect(down(c, 1.6 + TALK_CAMERA.crown), `head at ${panel}`).toBeGreaterThan(0.02);
      expect(down(c, 1.6 + TALK_CAMERA.crown), `head at ${panel}`).toBeLessThan(0.14);
      expect(down(c, 1.6 - TALK_CAMERA.waist), `waist at ${panel}`).toBeLessThan(panel + 0.1);
      expect(down(c, 1.6 - TALK_CAMERA.waist), `waist at ${panel}`).toBeGreaterThan(panel - 0.2);
    }
  });
  it('keeps the face above a tall panel, and never lets a head fill the picture', () => {
    for (const panel of [0.25, 0.35, 0.9]) {
      const c = shot(man, panel, 1, free)!;
      expect(down(c, 1.48), `chin at ${panel}`).toBeLessThan(panel);
      const head = down(c, 1.47) - down(c, 1.6 + TALK_CAMERA.crown);
      expect(head).toBeLessThan(0.3);
      expect(head).toBeGreaterThan(0.1);
    }
  });
  it('sees the face from the front, a little to the side', () => {
    const c = shot(man, 0.6, 1, free)!;
    const off = Math.abs(Math.atan2(c.pos.x, c.pos.z)) / DEG;
    expect(off).toBeGreaterThan(10);
    expect(off).toBeLessThan(45);
  });
  it('goes round a pillar, comes closer in a small room with the same picture, and gives up in a cupboard', () => {
    const right = shot(man, 0.6, 1, free)!;
    const left = shot(man, 0.6, 1, (p) => Math.sign(p.x) !== Math.sign(right.pos.x))!;
    expect(Math.sign(left.pos.x)).toBe(-Math.sign(right.pos.x));
    const near = shot(man, 0.6, 1, (p) => Math.hypot(p.x, p.z) < 1.5)!;
    expect(Math.hypot(near.pos.x, near.pos.z)).toBeLessThan(1.5);
    expect(down(near, 1.6)).toBeCloseTo(down(right, 1.6), 1);
    expect(shot(man, 0.6, 1, () => false)).toBeNull();
  });
  it('takes a spot with somebody in it only when there is no other', () => {
    const c = shot(man, 0.6, 1, free, (p) => (p.x > 0 ? 1 : 0))!;
    expect(c.pos.x).toBeLessThan(0);
    expect(shot(man, 0.6, 1, free, () => 1)).toEqual(shot(man, 0.6, 1, free));
    // The one with the fewest.
    expect(shot(man, 0.6, 1, free, (p) => (p.x > 0 ? 3 : 2))!.pos.x).toBeLessThan(0);
  });
  it('looks over a low thing in front of them', () => {
    const c = shot(man, 0.6, 1, (p) => p.y > 1.8)!;
    expect(c.pos.y).toBeGreaterThan(1.8);
  });
});

type V3 = { x: number; y: number; z: number };
type View = { npcId: string; speaker: string; text: string; look?: string; to?: string };

function world(viewMode: 'first' | 'third' = 'third') {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9);
  const person = (id: string, x: number, z: number) => ({
    id, position: new THREE.Vector3(x, 0, z), velocity: new THREE.Vector3(), heading: 2, root: new THREE.Object3D(), synced: 0,
    gestures: 0, looking: null as THREE.Vector3 | null,
    avatar: null as unknown,
    syncVisual() { this.synced++; },
  });
  const player = Object.assign(person('player', 0, 0), { viewMode, eyeHeight: 1.6 });
  const people = [player, person('npc', 0, -2), person('other', 2.5, -2), person('far', 0, -40)];
  for (const p of people) p.avatar = { root: { visible: true }, eyeHeight: 1.6, isBusy: () => false, play: () => p.gestures++, lookAt: (v: THREE.Vector3 | null) => (p.looking = v), anim: { idleLoop: 'stand' } };
  const lit: boolean[] = [];
  const power: number[] = [];
  const game = {
    camera, paused: true, drawn: 0,
    invalidate() { this.drawn++; },
    settings: { data: { fov: 70, talkCamera: undefined as boolean | undefined } },
    dialogue: { view: null as View | null },
    player,
    lights: { others: 0, at() { return this.others; }, request: () => ({ setPosition() {}, setColor() {}, setIntensity: (i: number) => power.push(i), setEnabled: (on: boolean) => lit.push(on) }) },
    actors: {
      get: (id: string) => people.find((p) => p.id === id),
      all: () => people,
      near: (at: THREE.Vector3, r: number, f?: (p: unknown) => boolean) => people.filter((p) => p.position.distanceTo(at) < r && (!f || f(p))),
    },
    physics: { raycast: () => null, overlapSphere: () => [] },
    getSystem: () => undefined,
  };
  const talk = new TalkCamera(game as never, player as never);
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds * 30); i++) {
      // What CameraRig does first, every frame: behind the player, looking north, the player's own lens.
      camera.position.set(0.42, 1.55, 3.5);
      camera.rotation.set(0, 0, 0);
      camera.fov = 70;
      talk.lateUpdate(1 / 30);
      each?.();
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };
  const say = (speaker: string, more: Partial<View> = {}) => (game.dialogue.view = { npcId: 'npc', speaker, text: 'Well, somebody might have said!', ...more });
  /** Who stands in the middle of the picture. */
  const shown = () => people.filter((p) => Math.abs(new THREE.Vector3(p.position.x, 1.6, p.position.z).project(camera).x) < 0.12 && camera.position.distanceTo(p.position) < 4).map((p) => p.id);
  const by = (id: string) => people.find((p) => p.id === id)!;
  return { camera, game, run, say, shown, by, lit, power, talk };
}

describe('TalkCamera', () => {
  it('cuts to the speaker at once, and gives the view back at once', () => {
    const w = world();
    w.say('npc');
    w.run(1 / 30);
    expect(w.shown()).toEqual(['npc']);
    const at = w.camera.position.clone();
    w.run(1);
    expect(w.camera.position.distanceTo(at)).toBeLessThan(1e-6);
    w.game.dialogue.view = null;
    w.run(1 / 30);
    expect(w.camera.position.z).toBeCloseTo(3.5);
    expect(w.camera.fov).toBe(70);
  });
  it('goes to whoever speaks, and stays there while the narrator does', () => {
    const w = world();
    w.say('npc');
    w.run(2.5);
    w.say('other');
    w.run(0.1);
    expect(w.shown()).toEqual(['other']);
    w.say('narrator');
    w.run(3);
    expect(w.shown()).toEqual(['other']);
  });
  it('never cuts twice within two seconds, however fast the lines go by', () => {
    const w = world();
    const cuts: number[] = [];
    let t = 0;
    let last = new THREE.Vector3(Infinity, 0, 0);
    for (let i = 0; i < 12; i++) {
      w.say(i % 2 ? 'other' : 'npc');
      w.run(0.5, () => {
        t += 1 / 30;
        if (w.camera.position.distanceTo(last) > 0.3) cuts.push(t);
        last = w.camera.position.clone();
      });
    }
    expect(cuts.length).toBeGreaterThan(1);
    for (let i = 1; i < cuts.length; i++) expect(cuts[i] - cuts[i - 1]).toBeGreaterThan(TALK_CAMERA.hold - 0.05);
  });
  it('leaves out of the picture whoever stands in front of the speaker from every side, and puts them back', () => {
    const w = world();
    // A ring of people about the speaker, shoulder to shoulder.
    const ring = Array.from({ length: 12 }, (_, i) => {
      const p = { ...w.by('far'), id: `ring${i}`, position: new THREE.Vector3(Math.sin(i * 0.52) * 0.8, 0, -2 + Math.cos(i * 0.52) * 0.8), avatar: { root: { visible: true }, eyeHeight: 1.6 } };
      w.game.actors.all().push(p as never);
      return p;
    });
    w.say('npc');
    w.run(0.1);
    expect(w.shown()).toContain('npc');
    const gone = ring.filter((p) => !p.avatar.root.visible);
    expect(gone.length).toBeGreaterThan(0);
    expect(gone.length).toBeLessThan(5);
    w.game.dialogue.view = null;
    w.run(0.1);
    expect(ring.every((p) => p.avatar.root.visible)).toBe(true);
  });
  it('shows both sides of a face, not half of it round the edge of a wall', () => {
    const w = world();
    // A wall that ends just beside the line from the best spot to the eyes.
    const hits = (a: V3, b: V3) => {
      const t = (-1.1 - a.z) / (b.z - a.z || 1e-9);
      return t > 0 && t < 1 && a.x + (b.x - a.x) * t > 0.5;
    };
    const ray = (o: V3, d: V3, len: number) => (hits(o, { x: o.x + d.x * len, y: 0, z: o.z + d.z * len }) ? { distance: 0.1 } : null);
    Object.assign(w.game.physics, { raycast: ray });
    w.say('npc');
    w.run(0.1);
    for (const x of [-0.15, 0, 0.15]) expect(hits(w.camera.position, { x, y: 1.6, z: -2 })).toBe(false);
  });
  it('films nobody through an ox', () => {
    const w = world();
    w.say('npc');
    w.run(0.1);
    const at = w.camera.position.clone().lerp(new THREE.Vector3(0, 1.6, -2), 0.5);
    w.game.dialogue.view = null;
    w.run(0.1);
    const off = setTalkMark(w.game as never, 'ox-back', { at: () => at, solid: 0.5 });
    w.say('npc');
    w.run(0.1);
    expect(new THREE.Line3(w.camera.position, new THREE.Vector3(0, 1.6, -2)).closestPointToPoint(at, true, new THREE.Vector3()).distanceTo(at)).toBeGreaterThan(0.45);
    off();
  });
  it('shows the thing a stage direction is about', () => {
    const w = world();
    const off = setTalkMark(w.game as never, 'ox', { at: () => ({ x: -4, y: 1, z: -3 }), size: 1.2 });
    w.say('narrator', { look: 'ox' });
    w.run(0.1);
    const p = new THREE.Vector3(-4, 1, -3).project(w.camera);
    expect(Math.abs(p.x)).toBeLessThan(0.1);
    off();
  });
  it('turns the two who talk to each other, sends a third back to what they did, and lets hands and heads move', () => {
    const w = world();
    w.say('npc');
    w.run(1);
    expect(w.by('npc').heading).toBeCloseTo(0); // the player stands to the south, +z
    expect(Math.abs(w.by('player').heading)).toBeCloseTo(Math.PI);
    expect(w.by('npc').gestures).toBeGreaterThan(0);
    expect(w.by('player').gestures).toBe(0);
    expect(w.by('npc').synced).toBeGreaterThan(20);
    expect(w.by('far').synced).toBe(0);
    expect(w.game.drawn).toBeGreaterThan(20);
    w.say('other', { to: 'npc' });
    w.run(3);
    expect(w.by('other').heading).toBeCloseTo(-Math.PI / 2);
    expect(w.by('npc').heading).toBeCloseTo(Math.PI / 2);
    w.game.dialogue.view = null;
    w.run(0.1);
    expect(w.by('other').heading).toBe(2);
    expect(w.by('npc').looking).toBeNull();
  });
  it('shows the figure a scene put up for the one the conversation belongs to', () => {
    const w = world();
    const off = setTalkMark(w.game as never, 'npc', { actor: 'other' });
    w.say('npc');
    w.run(1);
    expect(w.shown()).toEqual(['other']);
    off();
  });
  it('leaves the feet of somebody with their hands full where they are', () => {
    const w = world();
    const off = setTalkMark(w.game as never, 'other', { actor: 'other', fixed: true });
    w.say('other');
    w.run(1);
    expect(w.by('other').heading).toBe(2);
    expect(w.by('other').looking).not.toBeNull();
    off();
  });
  it('takes the player out of the picture, except where it is of them', () => {
    const w = world();
    const mine = w.by('player').avatar as { root: { visible: boolean } };
    w.say('npc');
    w.run(0.1);
    expect(mine.root.visible).toBe(false);
    // (Player.lateUpdate shows it again every frame.)
    mine.root.visible = true;
    w.run(2);
    mine.root.visible = true;
    w.say('player');
    w.run(0.1);
    expect(mine.root.visible).toBe(true);
    expect(w.shown()).toContain('player');
  });
  it('lets somebody at work leave off while they are spoken to, and go back to it', () => {
    const w = world();
    const body = w.by('npc').avatar as { anim: { idleLoop: string }; setIdleLoop?: (l: string) => void };
    body.anim.idleLoop = 'work';
    body.setIdleLoop = (l) => (body.anim.idleLoop = l);
    w.say('npc');
    w.run(1);
    expect(body.anim.idleLoop).toBe('stand');
    w.game.dialogue.view = null;
    w.run(0.1);
    expect(body.anim.idleLoop).toBe('work');
  });
  it('is lit only while they talk', () => {
    const w = world();
    w.say('npc');
    w.run(1);
    expect(w.lit.at(-1)).toBe(true);
    w.game.dialogue.view = null;
    w.run(0.1);
    expect(w.lit.at(-1)).toBe(false);
  });
  it('leaves the light of a lamp that is there already, and adds only what is missing', () => {
    const w = world();
    w.say('npc');
    w.run(0.1);
    const full = w.power.at(-1)!;
    w.game.lights.others = TALK_CAMERA.lamp.night / 2;
    w.run(0.1);
    expect(w.power.at(-1)).toBeCloseTo(full / 2);
    w.game.lights.others = 9;
    w.run(0.1);
    expect(w.lit.at(-1)).toBe(false);
  });
  it('gives the shaded cheek its own light: of the sky where the pool is large enough, else of the one lamp', () => {
    for (const [count, lights] of [[8, 2], [4, 1]] as const) {
      const w = world();
      const on: boolean[] = [];
      // A lamp on the far side lights that side only.
      const at = (_p: unknown, _l: unknown, d: { x: number; z: number }) => (d.x * side.x + d.z * side.z > 0.35 ? 9 : 0);
      const side = new THREE.Vector3();
      Object.assign(w.game.lights, {
        count,
        at,
        request: () => {
          const i = on.push(false) - 1;
          return { setPosition: (p: THREE.Vector3) => { if (i === 0) side.set(p.x, 0, p.z); }, setColor() {}, setIntensity() {}, setEnabled: (v: boolean) => (on[i] = v) };
        },
      });
      w.say('npc');
      w.run(0.1);
      expect(on).toHaveLength(lights);
      expect(on.at(-1)).toBe(true);
    }
  });
  it('lets somebody who sits stay sitting: the gesture is made on two feet', () => {
    const w = world();
    (w.by('npc').avatar as { anim: { idleLoop: string } }).anim.idleLoop = 'sit';
    w.say('npc');
    w.run(3);
    expect(w.by('npc').gestures).toBe(0);
    expect(w.by('npc').synced).toBeGreaterThan(20);
  });
  it('opens the lens for somebody in the shade by day, not in the sun, and closes it again', () => {
    for (const [shade, lamps, want] of [[true, 0, TALK_CAMERA.shade], [false, 0, 1], [true, 1, 1]] as const) {
      const w = world();
      const sky = { sunDir: new THREE.Vector3(0.5, 0.8, 0), exposure: 1, exposureBias: 1, indoor: 0, lampFactor: lamps };
      const renderer = { toneMappingExposure: 1 };
      const sunward = (_o: unknown, d: { y: number }) => (d.y > 0.7 && shade ? { distance: 5 } : null);
      Object.assign(w.game, { sky, renderer, physics: { raycast: sunward, overlapSphere: () => [] } });
      w.say('npc');
      w.run(0.1);
      expect(renderer.toneMappingExposure).toBeCloseTo(want);
      w.game.dialogue.view = null;
      w.run(0.1);
      expect(renderer.toneMappingExposure).toBe(1);
      expect(sky.exposureBias).toBe(1);
    }
  });
  it('closes the lens after dark for a face right by a torch, and not for one by a small lamp', () => {
    for (const [others, lamps, want] of [[TALK_CAMERA.glare * 2, 1, 0.5], [99, 1, TALK_CAMERA.least], [TALK_CAMERA.glare, 1, 1], [99, 0, 1]] as const) {
      const w = world();
      const renderer = { toneMappingExposure: 1 };
      const sky = { sunDir: new THREE.Vector3(0.5, 0.8, 0), exposure: 1, exposureBias: 1, indoor: 0, lampFactor: lamps };
      Object.assign(w.game, { sky, renderer });
      w.game.lights.others = others;
      w.say('npc');
      w.run(0.1);
      expect(renderer.toneMappingExposure).toBeCloseTo(want);
      w.game.dialogue.view = null;
      w.run(0.1);
      expect(sky.exposureBias).toBe(1);
    }
  });
  it('keeps the eye in first person, and the whole view with the setting off, and leaves a far voice alone', () => {
    const a = world('first');
    a.say('npc');
    a.run(1);
    expect(a.camera.position.z).toBeCloseTo(3.5);
    expect(a.camera.fov).toBeLessThan(40);
    const b = world();
    b.game.settings.data.talkCamera = false;
    b.say('npc');
    b.run(1);
    expect(b.camera.position.z).toBeCloseTo(3.5);
    expect(b.camera.fov).toBe(70);
    expect(b.by('npc').gestures).toBeGreaterThan(0);
    const c = world();
    c.game.dialogue.view = { npcId: 'far', speaker: 'npc', text: 'Oy!' };
    c.run(1);
    expect(c.camera.position.z).toBeCloseTo(3.5);
  });
});
