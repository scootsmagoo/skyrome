import { describe, expect, it } from 'vitest';
import { contactPoint, impactsFor, nearestOnBlade, type ImpactCase } from '../src/fx/contact';
import { Kind, ParticlePool, STRIDE, type Particle } from '../src/fx/pool';
import { DAMP, fallEffect, footEffect, seenSurface } from '../src/fx/surface';
import { Trail, TRAIL_LIFE } from '../src/fx/trail';
import { FootstepDriver, type StepListener } from '../src/audio/FootstepDriver';

const particle = (o: Partial<Particle> = {}): Particle => ({ kind: Kind.Dust, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, r: 1, g: 1, b: 1, a: 1, size0: 0.1, size1: 0.3, gravity: 0, drag: 1, ground: 0, stretch: 0, ...o });

describe('the particle pool (fx/pool.ts)', () => {
  it('hands the renderer only what was born since the last time, in one run or, over the end of the ring, two', () => {
    const pool = new ParticlePool(4);
    const runs = () => {
      const out: number[][] = [];
      pool.flush((a, n) => out.push([a, n]));
      return out;
    };
    for (let i = 0; i < 3; i++) pool.spawn(particle({ x: i }));
    expect(runs()).toEqual([[0, 3]]);
    expect(runs()).toEqual([]);
    for (let i = 3; i < 6; i++) pool.spawn(particle({ x: i }));
    expect(runs()).toEqual([[3, 1], [0, 2]]);
    // The oldest gave way.
    expect([0, 1, 2, 3].map((i) => pool.data[i * STRIDE])).toEqual([4, 5, 2, 3]);
    expect(pool.used).toBe(4);
    // More at once than it holds: every slot once.
    for (let i = 0; i < 11; i++) pool.spawn(particle());
    expect(runs().reduce((n, r) => n + r[1], 0)).toBe(4);
  });

  it('is empty again, its clock set back, when the last has died', () => {
    const pool = new ParticlePool(8);
    pool.advance(5);
    expect(pool.now).toBe(0);
    pool.spawn(particle({ life: 0.5 }));
    pool.spawn(particle({ life: 0.2 }));
    pool.advance(0.3);
    expect(pool.alive).toBe(true);
    pool.advance(0.3);
    expect(pool.alive).toBe(false);
    expect([pool.now, pool.used]).toEqual([0, 0]);
  });
});

describe('what a foot raises (fx/surface.ts)', () => {
  const out = () => ({ dust: 0, splash: 0, color: 0 });
  const run = (s: Parameters<typeof footEffect>[0], wet = 0, speed = 5) => footEffect(s, 'run', speed, wet, 1, out());

  it('dust off sand and earth, barely any off paving, none off grass, marble or boards', () => {
    expect(run('sand').dust).toBeGreaterThan(run('dirt').dust);
    expect(run('dirt').dust).toBeGreaterThan(4 * run('stone').dust);
    expect(run('stone').dust).toBeGreaterThan(0);
    for (const s of ['grass', 'marble', 'wood', 'water'] as const) expect(run(s).dust).toBe(0);
  });

  it('more at a sprint, little at a walk, nothing at a sneak', () => {
    expect(run('dirt', 0, 6).dust).toBeGreaterThan(run('dirt', 0, 4).dust);
    expect(footEffect('dirt', 'walk', 1.5, 0, 1, out()).dust).toBeLessThan(0.2 * run('dirt').dust);
    expect(footEffect('sand', 'sneak', 1, 0, 1, out()).dust).toBe(0);
  });

  it('never dust and splashes together: damp ground does neither, wet ground splashes', () => {
    for (let wet = 0; wet <= 1; wet += 0.05) {
      const e = run('cobbles', wet);
      expect(e.dust * e.splash).toBe(0);
    }
    expect(run('sand', DAMP).dust).toBe(0);
    expect(run('stone', 1).splash).toBeGreaterThan(run('grass', 1).splash);
    expect(run('water').splash).toBeGreaterThan(0);
  });

  it('a hard landing raises more than a soft one', () => {
    expect(fallEffect('sand', 1, 0, out()).dust).toBeGreaterThan(fallEffect('sand', 0.1, 0, out()).dust);
  });

  it('a street of stone over the earth is what is seen; what is not laid over stays', () => {
    expect(seenSurface('dirt', true)).toBe('cobbles');
    expect(seenSurface('grass', true)).toBe('cobbles');
    expect(seenSurface('dirt', false)).toBe('dirt');
    expect(seenSurface('water', true)).toBe('water');
    expect(seenSurface('marble', true)).toBe('marble');
  });
});

describe('what answers a blow (fx/contact.ts)', () => {
  const blow = (o: Partial<ImpactCase>): ImpactCase => ({ stopped: false, shield: false, steelAttack: true, steelGuard: true, blunt: false, gore: 'ultra', ...o });

  it('steel on steel sparks, a shield gives chips, a fist breaks nothing', () => {
    expect(impactsFor(blow({ stopped: true }))).toEqual(['sparks']);
    expect(impactsFor(blow({ stopped: true, shield: true }))[0]).toBe('chips');
    expect(impactsFor(blow({ stopped: true, steelGuard: false }))).toEqual(['chips']);
    expect(impactsFor(blow({ stopped: true, shield: true, steelAttack: false, fists: true }))).toEqual(['cloth']);
  });

  it('with the gore off a hit still answers, without blood', () => {
    for (const blunt of [true, false]) {
      expect(impactsFor(blow({ blunt, gore: 'off' }))).toEqual(['cloth']);
      expect(impactsFor(blow({ blunt, gore: 'normal' }))).toContain('flesh');
    }
  });

  it('the point of contact is on the body, at the height of the blade, on the side it came to', () => {
    const body = { x: 0, y: 0, z: 0, radius: 0.35, height: 1.8 };
    const p = contactPoint({ gx: 0.6, gy: 1.2, gz: 0.9, tx: 0.25, ty: 1.3, tz: 0.2 }, body, 0, 1.5, { x: 0, y: 0, z: 0 });
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(0.28);
    expect(p.x).toBeGreaterThan(0);
    expect(p.y).toBeGreaterThan(1.15);
    expect(p.y).toBeLessThan(1.35);
    // Fists, arrows, or a blade nowhere near: the chest, toward the striker.
    for (const b of [null, { gx: 5, gy: 1, gz: 5, tx: 6, ty: 1, tz: 5 }]) {
      const q = contactPoint(b, body, 0, 1.5, { x: 0, y: 0, z: 0 });
      expect(q.x).toBeCloseTo(0);
      expect(q.z).toBeCloseTo(0.28);
      expect(q.y).toBeCloseTo(1.26);
    }
  });

  it('weapons meet on the blade, but no further from the shield than allowed', () => {
    const b = { gx: 0, gy: 1, gz: 0, tx: 1, ty: 1, tz: 0 };
    expect(nearestOnBlade(b, 0.5, 1.1, 0, 0.4, { x: 0, y: 0, z: 0 })).toEqual({ x: 0.5, y: 1, z: 0 });
    expect(nearestOnBlade(b, 0.5, 2, 0, 0.4, { x: 0, y: 0, z: 0 }).y).toBeCloseTo(1.6);
  });
});

describe("the blade's trace (fx/trail.ts)", () => {
  const F = 1 / 60;
  /** A cut round the shoulder at `speed` m/s of the point, `n` frames of `dt`. */
  const cut = (t: Trail, speed: number, n: number, dt = F, from = 0, t0 = 0) => {
    for (let i = 0; i < n; i++) {
      const a = from + (speed / 1.2) * i * dt;
      t.push(0.6 * Math.cos(a), 1.4, 0.6 * Math.sin(a), 1.2 * Math.cos(a), 1.4, 1.2 * Math.sin(a), t0 + i * dt);
    }
    return t0 + (n - 1) * dt;
  };
  const draw = (t: Trail, now: number) => {
    const out: { r: number; inner: number; a: number }[] = [];
    t.sections(now, 0.3, (ix, _iy, iz, ox, _oy, oz, a) => out.push({ r: Math.hypot(ox, oz), inner: Math.hypot(ox - ix, oz - iz), a }));
    return out;
  };

  it('shows a cut and not a carried blade', () => {
    const slow = new Trail();
    expect(slow.visible(cut(slow, 3, 8))).toBe(false);
    const fast = new Trail();
    expect(fast.visible(cut(fast, 16, 8))).toBe(true);
  });

  it('lies on the path the point took, tapers to nothing at its tail and is strongest at the blade', () => {
    const t = new Trail();
    const now = cut(t, 16, 10);
    const s = draw(t, now);
    for (const p of s) {
      expect(p.r).toBeGreaterThan(1.17);
      expect(p.r).toBeLessThan(1.21);
      expect(p.inner).toBeCloseTo(0.3, 1);
    }
    expect(s[0].a).toBe(0);
    expect(s.at(-1)!.a).toBeGreaterThan(0.95);
    for (let i = 1; i < s.length; i++) expect(s[i].a).toBeGreaterThanOrEqual(s[i - 1].a - 1e-9);
  });

  it('is gone a tenth of a second after the blade stops', () => {
    const t = new Trail();
    const now = cut(t, 16, 8);
    expect(t.visible(now + TRAIL_LIFE * 0.5)).toBe(true);
    expect(t.visible(now + 0.1)).toBe(false);
  });

  it('stands still through a hit-stop', () => {
    const t = new Trail();
    let now = cut(t, 16, 8);
    const before = draw(t, now);
    const last = [...t.s.slice((t.n - 1) * 8, (t.n - 1) * 8 + 6)] as [number, number, number, number, number, number];
    for (let i = 0; i < 8; i++) t.push(...last, (now += F * 0.03));
    const after = draw(t, now);
    expect(t.n).toBeLessThanOrEqual(10);
    expect(Math.max(...after.map((p) => p.a))).toBeGreaterThan(0.9 * Math.max(...before.map((p) => p.a)));
  });

  it('a blade thrown back in one frame (a parry) draws no line to where it went; the cut it made fades', () => {
    const t = new Trail();
    const now = cut(t, 16, 8);
    const n = t.n;
    t.push(-0.5, 1.8, -0.5, -1.1, 2.2, -0.6, now + F * 0.03);
    expect(t.n).toBe(n);
    expect(t.visible(now + F)).toBe(true);
    // Once that is gone the next cut starts clean.
    t.push(-0.5, 1.8, -0.5, -1.1, 2.2, -0.6, now + TRAIL_LIFE + 0.01);
    expect(t.n).toBe(1);
  });

  it('looks the same at 30 and at 120 frames a second', () => {
    const at = (dt: number) => {
      const t = new Trail();
      const now = cut(t, 16, Math.round(0.2 / dt) + 1, dt);
      return Math.max(...draw(t, now).map((p) => p.a));
    };
    expect(at(1 / 30)).toBeCloseTo(at(1 / 120), 1);
  });

  it('turns and walks with the one who holds it (first person)', () => {
    const t = new Trail();
    cut(t, 16, 3);
    const o = (t.n - 1) * 8 + 3;
    const [x, y, z] = [t.s[o], t.s[o + 1], t.s[o + 2]];
    t.carry(0, 0, 0, 0, 2, 0.5, 0, Math.PI / 2);
    expect(t.s[o]).toBeCloseTo(2 + z);
    expect(t.s[o + 1]).toBeCloseTo(y + 0.5);
    expect(t.s[o + 2]).toBeCloseTo(-x);
  });
});

describe('steps seen as they are heard (audio/FootstepDriver.ts onStep)', () => {
  it('tells of every plant with its foot and ground, and of a landing', () => {
    const state = { speed: 5, grounded: true, crouched: false, vy: 0 } as unknown as ReturnType<ConstructorParameters<typeof FootstepDriver>[0]['locomotionState']>;
    const avatar: { onFootContact?: ((side: 'L' | 'R', gait: string, strength: number) => void) | null } = { onFootContact: null };
    const source = { position: { x: 1, y: 0, z: 2 }, avatar, locomotionState: () => state };
    const d = new FootstepDriver(source, () => {}, { surfaceAt: () => 'sand' });
    const heard: Parameters<StepListener>[] = [];
    d.onStep = (...a) => heard.push(a);
    d.update(1 / 60);
    avatar.onFootContact!('R', 'run', 1);
    expect(heard).toHaveLength(1);
    expect(heard[0].slice(1)).toEqual(['sand', 'run', 'R', 1, false]);
    expect(heard[0][0]).toBe(source);
  });
});
