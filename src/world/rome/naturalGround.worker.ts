/** Samples rows of the natural ground off the main thread (naturalGround.ts). */
import { naturalRows, type HeightmapOptions, type NaturalGround, type TerrainSource } from '../terrain/heightmap';

export interface GroundJob {
  src: TerrainSource;
  opts: HeightmapOptions;
  iz0: number;
  iz1: number;
}

const scope = self as unknown as { postMessage(m: { iz0: number; rows: NaturalGround }, transfer: Transferable[]): void; onmessage: ((e: MessageEvent<GroundJob>) => void) | null };

scope.onmessage = (e) => {
  const { src, opts, iz0, iz1 } = e.data;
  const rows = naturalRows(src, opts, iz0, iz1);
  scope.postMessage({ iz0, rows }, [rows.real.buffer, rows.band.buffer, rows.cliff.buffer] as Transferable[]);
};
