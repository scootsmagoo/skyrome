import { describe, expect, it } from 'vitest';
import { MAP_NOTES } from '../src/content/mapNotes';
import { LANDMARKS } from '../src/data/atlas';

describe('the map card', () => {
  it('has a note for every landmark, and none for a place that isn’t there', () => {
    expect(Object.keys(MAP_NOTES).sort()).toEqual(LANDMARKS.map((l) => l.id).sort());
  });

  it('is short, and never a builder’s note', () => {
    for (const [id, note] of Object.entries(MAP_NOTES)) {
      expect(note.length, id).toBeLessThanOrEqual(170);
      expect(note, id).toMatch(/[.!?]$/);
      expect(note, id).not.toMatch(/FLAG|\(|—|'|\bBC\b|\bAD\b|Suetonius|Dio\b/);
    }
  });
});
