/** Between the chapters of Act II somebody always knows where to go: quests/content/mq-tabula-next.ts. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRpg } from '../src/rpg/install';
import { MemoryStorage } from '../src/save/storage';
import { fakeGame } from './rpg-fakes';

const NEXT = 'mq-tabula-next';
beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

function world() {
  const fg = fakeGame();
  const rpg = installRpg(fg.game, { storage: new MemoryStorage(), background: 'civis-suburanus' });
  const told: string[] = [];
  fg.events.on('quest:started', (e) => told.push(`started ${e.questId}`));
  fg.events.on('quest:completed', (e) => told.push(`completed ${e.questId}`));
  const q = rpg.quests;
  const finish = (id: string) => (q.status(id)?.running || q.start(id), q.complete(id));
  const open = () => q.list().filter((x) => x.tracked).flatMap((x) => x.objectives.filter((o) => o.active && !o.done).map((o) => o.text));
  return { ...fg, rpg, q, told, finish, open };
}

describe('between the chapters of Act II', () => {
  it('points at Pudens from the end of The Board until the next chapter starts, and says nothing of itself', () => {
    const w = world();
    expect(w.q.status(NEXT)?.running).toBe(false);
    w.finish('mq-05-tabula');
    expect(w.q.tracked).toBe(NEXT);
    expect(w.open()[0]).toMatch(/^Ask Pudens where to begin/);
    w.q.start('mq-06-sacculus');
    expect(w.q.tracked).toBe('mq-06-sacculus');
    expect(w.q.list().some((x) => x.id === NEXT)).toBe(false);
    expect(w.told.some((t) => t.includes(NEXT))).toBe(false);
  });

  it('points at him again after a chapter, whichever came first, and stops when none is left', () => {
    const w = world();
    w.finish('mq-05-tabula');
    w.finish('mq-07-aurum');
    expect(w.open()[0]).toMatch(/^Ask Pudens for the next/);
    w.finish('mq-06-sacculus');
    expect(w.q.status(NEXT)?.running).toBe(false);
  });

  it('starts from a save made in between before there was one, and never beside a running chapter', () => {
    const w = world();
    w.finish('mq-05-tabula');
    const file = w.rpg.save.snapshot();
    const quests = file.data.quests as { states: Record<string, unknown>; tracked: string | null };
    delete quests.states[NEXT];
    quests.tracked = null;
    const load = (x: ReturnType<typeof world>) => (x.rpg.save.apply(file), x.events.emit('save:loaded', { slot: 'a', meta: file.meta }));
    const fresh = world();
    load(fresh);
    expect(fresh.q.tracked).toBe(NEXT);
    (quests.states as Record<string, unknown>)['mq-06-sacculus'] = { status: 'running', stage: 'lead', objectives: {}, vars: {}, journal: [] };
    const busy = world();
    load(busy);
    expect(busy.q.status(NEXT)?.running).toBe(false);
  });
});
