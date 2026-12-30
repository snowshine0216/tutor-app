import { createHash } from 'node:crypto';
import { readLesson, readPrompt } from '../../../../backend/src/brain/reading';
import type { BrainDeps } from '../../../../backend/src/brain/call';
import type { BrainProvider, CompleteResult } from '../../../../backend/src/brain/types';
import { understandSessions } from '../../../../backend/src/understand/session';
import { checkTalk } from './checks';
import type { PageImage } from './pages';
import { checkPhotoSheet } from './photo';
import { brokenTalk, driveTalk } from './talk';
import type { CheckedTalk, PhotoSheetReport, RecordedSheet, UnderstandSheetDef } from './types';
import type { RecordedCall } from '../replies';
import type { KeyedLesson } from '../../../../backend/src/brain/reading';

export const digestOf = (text: string): string => createHash('sha256').update(text).digest('hex');
const isError = (c: RecordedCall): c is { error: string } => 'error' in c;
export const photoDigest = () => digestOf(readPrompt(''));

type Bucket = { photo: RecordedCall[]; talk: Map<string, RecordedCall[]> };

const depsOf = (provider: BrainProvider, effort: BrainDeps['effort']): BrainDeps =>
  ({ provider, effort, record: () => {}, now: () => new Date() });

const note = (bucket: Bucket, req: { prompt: string; images?: readonly unknown[] }, call: RecordedCall) => {
  if (req.images?.length) {
    bucket.photo.push(call);
    return;
  }
  const digest = digestOf(req.prompt);
  bucket.talk.set(digest, [...(bucket.talk.get(digest) ?? []), call]);
};

const capture = (provider: BrainProvider, bucket: Bucket): BrainProvider => ({
  id: provider.id, model: provider.model,
  complete: async (req) => {
    try {
      const r = await provider.complete(req);
      note(bucket, req, r);
      return r;
    } catch (e) {
      note(bucket, req, { error: (e as Error).message });
      throw e;
    }
  },
});

export const playCall = async (calls: readonly RecordedCall[], cursor: { i: number }, label: string): Promise<CompleteResult> => {
  const c = calls[cursor.i++];
  if (!c) throw new Error(`no recorded reply for ${label}`);
  if (isError(c)) throw new Error(c.error);
  return c;
};

const recordedOf = (sheet: UnderstandSheetDef, bucket: Bucket): RecordedSheet => ({
  id: sheet.id, photoPromptDigest: photoDigest(), photoCalls: bucket.photo,
  talks: sheet.cases.map((c) => ({
    id: c.id,
    calls: [...bucket.talk.entries()].map(([promptDigest, calls]) => ({ promptDigest, calls })),
  })),
});

const unread = (sheet: UnderstandSheetDef): KeyedLesson => ({ id: `unread-${sheet.id}`, subject: sheet.subject, questions: [] });

// A failed page or talk is a failed check, never a lost recording: the calls before it were paid for.
const readPage = (provider: BrainProvider, sheet: UnderstandSheetDef, image: PageImage) =>
  readLesson(depsOf(provider, 'low'), image(sheet.id), '').catch(() => unread(sheet));

export const runSheet = async (
  sheet: UnderstandSheetDef, provider: BrainProvider, image: PageImage,
): Promise<{ recorded: RecordedSheet; photo: PhotoSheetReport; talks: CheckedTalk[] }> => {
  const bucket: Bucket = { photo: [], talk: new Map() };
  const capturing = capture(provider, bucket);
  const lesson = await readPage(capturing, sheet, image);
  const sessions = understandSessions(() => depsOf(capturing, 'off'));
  const talks = await sheet.cases.reduce<Promise<CheckedTalk[]>>(async (accP, item, i) => {
    const acc = await accP;
    return [...acc, checkTalk(item, sheet.id, await driveTalk(sessions, lesson, i + 1, item).catch((e: Error) => brokenTalk(item, e.message)))];
  }, Promise.resolve([]));
  return { recorded: recordedOf(sheet, bucket), photo: checkPhotoSheet(sheet, lesson), talks };
};

export const runAll = async (sheets: readonly UnderstandSheetDef[], provider: BrainProvider, image: PageImage) => {
  return sheets.reduce<Promise<{ sheets: RecordedSheet[]; photo: PhotoSheetReport[]; talks: CheckedTalk[] }>>(async (accP, sheet) => {
    const acc = await accP;
    const r = await runSheet(sheet, provider, image);
    return { sheets: [...acc.sheets, r.recorded], photo: [...acc.photo, r.photo], talks: [...acc.talks, ...r.talks] };
  }, Promise.resolve({ sheets: [], photo: [], talks: [] }));
};
