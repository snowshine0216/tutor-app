// I/O edge: the grading eval's cases. The synthetic set is read from qa/evals/grading/synthetic/. The real set is
// read in place from the Lab (QD4): its database is opened read-only, and her photos are only read on this Mac (to
// name them, and by a live run, which sends them to the model as the Lab does).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getFixture, listFixtures } from '../../../backend/src/lab/fixtures';
import { imageName } from '../../../backend/src/trace/images';
import type { GradeSubject } from '../../../backend/src/brain/prompts';
import type { BrainProviderId } from '../../../backend/src/brain/types';
import { truthErrors, type Truth } from './truth';
import type { EvalCase } from './grading';
import type { Recorded, RecordedCall } from './replies';

export const SYNTHETIC_DIR = fileURLToPath(new URL('../../evals/grading/synthetic', import.meta.url));

export const loadSynthetic = (dir = SYNTHETIC_DIR): EvalCase[] =>
  readdirSync(dir).filter((f) => f.endsWith('.truth.json')).sort().map((f) => {
    const raw: unknown = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const errors = truthErrors(raw);
    if (errors.length) throw new Error(`${f}: ${errors.join('; ')}`);
    const t = raw as Truth;
    return { id: t.case, subject: t.subject, truth: t, image: () => ({ mime: 'image/png', base64: readFileSync(join(dir, t.image)).toString('base64') }) };
  });

export const openLab = (dataDir: string): DatabaseSync => {
  const path = join(dataDir, 'tutor.sqlite');
  if (!existsSync(path)) throw new Error(`No Lab database at ${path}. Pass --data <the app's dataDir>; it is opened read-only.`);
  return new DatabaseSync(path, { readOnly: true });
};

const caseId = (fixtureId: string) => `real-${fixtureId}`;

/** Every Lab photo the parent labelled. Lab labels carry her answers, not marks; scoring needs no more. */
export const realCases = (db: DatabaseSync): EvalCase[] =>
  listFixtures(db).filter((f) => f.truth.length).sort((a, b) => a.ts - b.ts).map((f) => ({
    id: caseId(f.id), subject: f.subject as GradeSubject,
    truth: { case: caseId(f.id), skipped: [], items: f.truth.map(({ n, part, question, answer }) => ({ n, ...(part ? { part } : {}), ...(question ? { question } : {}), answer })) },
    image: () => {
      const full = getFixture(db, f.id);
      if (!full) throw new Error(`Lab photo ${f.id} is gone`);
      return { mime: full.mime, base64: full.image };
    },
  }));

type Raw = Record<string, string | number | null>;
const callOf = (r: Raw): RecordedCall | null => {
  const { reply, finishReason } = metaOf(r);
  if (reply === undefined) return Number(r.ok) !== 1 ? { error: String(r.error ?? 'provider error') } : null;
  return {
    text: reply, ...(finishReason ? { finishReason } : {}), latencyMs: Number(r.latency_ms ?? 0),
    usage: { inputTokens: Number(r.input_tokens), cachedInputTokens: Number(r.cached_input_tokens), outputTokens: Number(r.output_tokens), reasoningTokens: Number(r.reasoning_tokens) },
  };
};
const metaOf = (r: Raw): { reply?: string; finishReason?: string; images?: string[] } => (r.meta ? JSON.parse(String(r.meta)) : {});

// Every Lab call in order. The ledger keeps each call's raw reply and the name of the photo it was sent
// (sha256 of the photo, as the trace page stores it), so a Lab run links to a label by photo, whether it ran
// before or after the parent labelled that photo.
const labCalls = (db: DatabaseSync): Raw[] => db.prepare(`SELECT id, ref, provider, model, effort, ok, error, meta, input_tokens,
  cached_input_tokens, output_tokens, reasoning_tokens, latency_ms FROM usage WHERE kind = 'brain' AND purpose = 'lab' ORDER BY id`).all() as Raw[];

const labelledPhotos = (db: DatabaseSync): Map<string, string> => new Map(listFixtures(db).filter((f) => f.truth.length).flatMap((f) => {
  const full = getFixture(db, f.id);
  return full ? [[imageName({ mime: full.mime, base64: full.image }), caseId(f.id)] as const] : [];
}));

/** The Lab's runs on labelled photos as recorded replies; a run whose reply text was not kept is listed as incomplete. */
export const labReplies = (db: DatabaseSync): { recorded: Recorded[]; incomplete: string[] } => {
  const photos = labelledPhotos(db);
  const caseOf = (r: Raw) => photos.get(metaOf(r).images?.[0] ?? '');
  const runs = [...Map.groupBy(labCalls(db).filter(caseOf), (r) => `${r.ref}\u0000${r.model}\u0000${r.effort}`).values()]
    .map((calls) => ({ head: calls[0], case: caseOf(calls[0]) as string, calls: calls.map(callOf) }));
  const same = (a: (typeof runs)[number], b: (typeof runs)[number]) => a.case === b.case && a.head.model === b.head.model && a.head.effort === b.head.effort;
  const usable = runs.filter((x) => x.calls.every((c) => c !== null));
  return {
    recorded: usable.map((x, i): Recorded => ({
      case: x.case, provider: String(x.head.provider) as BrainProviderId, model: String(x.head.model), effort: String(x.head.effort),
      repeat: usable.slice(0, i).filter((p) => same(p, x)).length, calls: x.calls as RecordedCall[],
    })),
    incomplete: runs.filter((x) => !usable.includes(x)).map((x) => `${x.case}: Lab run ${x.head.ref} (${x.head.model}/${x.head.effort}) kept no reply text`),
  };
};
