/** Bakes the landmarks' shelter off the main thread while Rome is being built (shelter.ts, ShelterBaker). */
import { bakeJob, type ShelterJob } from './shelterGrid';
import type { ShelterAnswer } from './shelter';

const scope = self as unknown as { postMessage(m: ShelterAnswer, transfer: Transferable[]): void; onmessage: ((e: MessageEvent<{ id: number; job: ShelterJob }>) => void) | null };

scope.onmessage = (e) => {
  const { id, job } = e.data;
  try {
    const normals = bakeJob(job) ? job.geometries.map((g) => g.nor) : null;
    scope.postMessage({ id, normals }, (normals ?? []).map((n) => n.buffer as ArrayBuffer));
  } catch (err) {
    scope.postMessage({ id, normals: null, error: String(err) }, []);
  }
};
