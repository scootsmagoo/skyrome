/**
 * What the eye wants (see METER_FRAG in shaders.ts): the log2 brightness it is content with and how many stops it may
 * open or close, by daylight and by how deep inside a building the camera is (pure).
 *
 * The range is the art direction. By day a shaded lane opens the eye by a stop or more, so it reads as shade and not as
 * night, and white marble in full sun does not close it at all: the Forum should dazzle a little. By night the
 * eye moves less, or a lamp in the picture would turn the street round it black and its absence would turn night to day.
 */
export interface Meter {
  target: number;
  down: number;
  up: number;
}

const DAY: Readonly<Meter> = { target: Math.log2(0.16), down: 0, up: 1.4 };
const NIGHT: Readonly<Meter> = { target: Math.log2(0.055), down: -0.2, up: 0.85 };
/** Rooms have their own exposure already (SkySystem opens it by `indoor`); the meter only evens it out. */
const INDOOR_UP = 0.7;

const out: Meter = { target: 0, down: 0, up: 0 };

/** The same object every time (nothing is allocated per frame): read it at once. */
export function meterFor(daylight: number, indoor: number): Readonly<Meter> {
  const d = Math.min(1, Math.max(0, daylight));
  const i = Math.min(1, Math.max(0, indoor));
  out.target = NIGHT.target + (DAY.target - NIGHT.target) * d;
  out.down = NIGHT.down + (DAY.down - NIGHT.down) * d;
  out.up = Math.min(NIGHT.up + (DAY.up - NIGHT.up) * d, DAY.up - (DAY.up - INDOOR_UP) * i);
  return out;
}
