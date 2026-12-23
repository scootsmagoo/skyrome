import { describe, expect, it, vi } from 'vitest';
import { DownloadError, fetchModule } from '../src/game/optional';

describe('downloading the game’s modules (fetchModule)', () => {
  it('asks once more after a dropped connection', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({ installCombat: 1 });
    await expect(fetchModule(load, 'combat', 0)).resolves.toEqual({ installCombat: 1 });
    expect(load).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it('then stops the boot with a message for the player, instead of a city without fighters', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const err = await fetchModule(load, 'combat', 0).catch((e: Error) => e) as Error;
    expect(err).toBeInstanceOf(DownloadError);
    expect(err.message).toContain('reload the page');
    expect(load).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
