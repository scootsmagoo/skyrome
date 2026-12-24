import { expect, it } from 'vitest';
import { lastVisit } from '../src/dev/lastVisit';

it('tells a page the phone killed from one that was closed', () => {
  const v = { t: 21.4, step: 'Baths of Nero', walked: 0, x: 0, z: 0, closed: false };
  expect(lastVisit(null)).toBe('');
  expect(lastVisit(v)).toBe('DIED LOADING after 21 s, at "Baths of Nero"');
  expect(lastVisit({ ...v, step: '', walked: 402.3, x: 61, z: -120 })).toBe('DIED IN PLAY after 21 s, 402 m walked, at 61, -120');
  expect(lastVisit({ ...v, step: '', walked: 90, closed: true })).toBe('closed after 21 s, 90 m walked');
});
