import type { BrainProvider, CompleteRequest } from '../../../../backend/src/brain/types';
import { makePages } from './pages';
import { digestOf, photoDigest, playCall, runSheet } from './runner';
import type { PhotoSheetReport, RecordedSheet, UnderstandRecording, UnderstandSheetDef } from './types';
import type { RecordedCall } from '../replies';

const replayProvider = (sheet: RecordedSheet, talkCalls: Map<string, RecordedCall[]>): BrainProvider => {
  const photoCursor = { i: 0 };
  const talkCursors = new Map<string, { i: number }>();
  return {
    id: 'qwen', model: 'qwen3.8-flash',
    complete: async (req: CompleteRequest) => {
      if (req.images?.length) {
        if (sheet.photoPromptDigest !== photoDigest()) throw new Error(`Recording is out of date: photo prompt changed for ${sheet.id}`);
        return playCall(sheet.photoCalls, photoCursor, `photo:${sheet.id}`);
      }
      const digest = digestOf(req.prompt);
      const saved = talkCalls.get(digest);
      if (!saved) throw new Error(`Recording is out of date: talk prompt changed for ${sheet.id}`);
      const cur = talkCursors.get(digest) ?? { i: 0 };
      talkCursors.set(digest, cur);
      return playCall(saved, cur, `talk:${sheet.id}`);
    },
  };
};

export const replaySheet = async (sheet: UnderstandSheetDef, rec: RecordedSheet, pages: string) => {
  const talkCalls = new Map(rec.talks.flatMap((t) => t.calls.map((c) => [c.promptDigest, c.calls] as const)));
  try {
    return await runSheet(sheet, replayProvider(rec, talkCalls), pages);
  } catch (e) {
    return { error: (e as Error).message };
  }
};

export const replayAll = async (sheets: readonly UnderstandSheetDef[], recording: UnderstandRecording) => {
  const pages = makePages();
  const byId = new Map(recording.sheets.map((s) => [s.id, s]));
  return sheets.reduce<Promise<{ photo: PhotoSheetReport[]; talks: Awaited<ReturnType<typeof runSheet>>['talks'] }>>(async (accP, sheet) => {
    const acc = await accP;
    const rec = byId.get(sheet.id);
    if (!rec) throw new Error(`Missing recorded sheet: ${sheet.id}`);
    if (!rec.photoCalls.length) throw new Error(`Missing recorded reply: ${sheet.id}`);
    const res = await replaySheet(sheet, rec, pages);
    if ('error' in res) throw new Error(res.error);
    return { photo: [...acc.photo, res.photo], talks: [...acc.talks, ...res.talks] };
  }, Promise.resolve({ photo: [], talks: [] }));
};
