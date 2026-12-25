/**
 * Final vertex counts of the biggest landmark batches (the 20 that hold nine tenths of the 7.6 M
 * vertices, repeats shared: gfx/shareVertices.ts), used on phones as each batch's starting capacity:
 * the batch is made once at its final size instead of growing 1.6x at a time, which left up to 1.7x
 * its size in garbage arrays behind and one more copy at `finish` (boot memory peak). A hint only: a
 * batch that outgrows it grows as before, one that stays under it is shrunk at `finish`. Measured
 * with `lite=0` at the Forum; the numbers go stale as landmarks change, which costs memory, not
 * correctness.
 */
const SIZES: Record<string, number> = {
  'lmbatch:marble': 2693542,
  'lmbatch:travertine': 798584,
  'lmbatch:wood_dark': 364936,
  'lmbatch:roof_tile': 336124,
  'lmbatch:plaster_white': 335810,
  'lmbatch:bronze': 330517,
  'lmbatch:brick': 286990,
  'lmbatch:gilded_bronze': 255684,
  'lmbatch:terracotta': 244351,
  'lmbatch:foliage_leaves': 209242,
  'lmbatch:wood': 192797,
  'lmbatch:tufa': 171695,
  'lmbatch:marble_ashlar': 160694,
  'lmbatch:terracotta:ns': 146866,
  'lmbatch:marble:ns': 144083,
  'lmbatch:black:ns': 141933,
  'lmbatch:grass:ns': 78061,
  'lmbatch:plaster_cream': 57209,
  'lmbatch:paving_travertine:ns': 56437,
  'lmbatch:fabric_purple': 54196,
};

/** Starting capacity for the landmark batch of this name (undefined: no hint). */
export function landmarkBatchSize(name: string): number | undefined {
  const n = SIZES[name];
  return n === undefined ? undefined : Math.ceil(n * 1.03);
}
