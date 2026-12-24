/** "Press T to wait" says what waits on the device in hand (content/director.ts hint, ui/prompts.ts). */
import { expect, it } from 'vitest';
import { hint } from '../src/content/director';
import { fakeGame } from './rpg-fakes';

it('a hint to wait names the key, or the button on a touch screen', () => {
  const { game, events } = fakeGame();
  const said: string[] = [];
  events.on('rpg:notify', (e) => said.push(e.text));
  hint(game, 'Pudens sees people by day. Press T to wait until morning.');
  Object.assign(game.input, { device: 'touch' });
  hint(game, 'Pudens sees people by day. Press T to wait until morning.');
  expect(said).toEqual(['Pudens sees people by day. Press T to wait until morning.', 'Pudens sees people by day. Tap Wait, on the left, to wait until morning.']);
});
