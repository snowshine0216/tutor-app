// Observation + invariants for the figure lifecycle model test. The checker is independent of the server code: it only
// reads what a parent could see (history rows, image bytes, status codes, files on disk) and names each violation.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { World } from './test-harness';

export type Snap = { rows: { student: string; question: string; imageHash: string | null }[]; gone: number[]; files: number };
export type Want = { rows: Record<string, string | null>; files: number }; // student answer -> expected crop hash

export const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

type Row = { id: string; question: string; student: string; figure: { available: boolean; url?: string } };

export const observe = async (w: World, deletedIds: readonly string[]): Promise<Snap> => {
  const page = (await w.app.inject('/api/attempts?size=100')).json() as { rows: Row[] };
  const rows = await Promise.all(page.rows.map(async (r) => ({
    student: r.student, question: r.question,
    imageHash: r.figure.url ? sha((await w.app.inject(r.figure.url)).rawPayload) : null,
  })));
  const gone = await Promise.all(deletedIds.map(async (id) => (await w.app.inject(`/api/attempts/${id}/figure`)).statusCode));
  const dir = join(w.config.dataDir, 'figures');
  return { rows, gone, files: existsSync(dir) ? readdirSync(dir).length : 0 };
};

const FAIL = {
  merged: 'figure.history: merged by text',
  swapped: 'figure.display: swapped crops',
  served: 'figure.display: served a deleted crop',
  orphan: 'figure.display: crop files do not match the live figures',
} as const;

// Every violated invariant, named; [] means the snapshot is what the model says it must be.
export const violations = (snap: Snap, want: Want): string[] => {
  const wanted = Object.keys(want.rows);
  const found: (string | false)[] = [
    snap.rows.length < wanted.length && FAIL.merged,
    snap.rows.some((r) => r.student in want.rows && r.imageHash !== want.rows[r.student]) && FAIL.swapped,
    snap.gone.some((s) => s !== 404) && FAIL.served,
    snap.files !== want.files && FAIL.orphan,
  ];
  return found.filter((x): x is string => Boolean(x));
};

// Seeded faults applied to a real snapshot: what the observation would look like if the server had the named bug.
export const seeded = {
  mergeByText: (s: Snap): Snap => ({ ...s, rows: s.rows.filter((r, i) => s.rows.findIndex((x) => x.question === r.question) === i) }),
  swapCrops: (s: Snap): Snap => ({ ...s, rows: s.rows.map((r, i, all) => ({ ...r, imageHash: all[(i + 1) % all.length].imageHash })) }),
  serveDeleted: (s: Snap): Snap => ({ ...s, gone: s.gone.map(() => 200) }),
};
