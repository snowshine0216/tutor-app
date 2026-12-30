import type { BrainProvider, CompleteRequest } from '../../../../backend/src/brain/types';
import { noPicture } from './pages';
import { digestOf, photoDigest, playCall, runSheet } from './runner';
import type { PhotoSheetReport, RecordedSheet, UnderstandRecording, UnderstandSheetDef } from './types';
import type { RecordedCall } from '../replies';

type Refuse = (message: string) => never;

const talkReplies = (sheetId: string, talkCalls: Map<string, RecordedCall[]>, refuse: Refuse) => {
  const cursors = new Map<string, { i: number }>();
  return (prompt: string) => {
    const digest = digestOf(prompt);
    const saved = talkCalls.get(digest);
    if (!saved) return refuse(`Recording is out of date: talk prompt changed for ${sheetId}`);
    const cursor = cursors.get(digest) ?? { i: 0 };
    cursors.set(digest, cursor);
    if (cursor.i >= saved.length) return refuse(`Recording is out of date: no reply left for ${sheetId}`);
    return playCall(saved, cursor, `talk:${sheetId}`);
  };
};

const replayProvider = (sheet: RecordedSheet, talkCalls: Map<string, RecordedCall[]>, outdated: string[]): BrainProvider => {
  const photoCursor = { i: 0 };
  const refuse: Refuse = (message) => { outdated.push(message); throw new Error(message); };
  const talk = talkReplies(sheet.id, talkCalls, refuse);
  return {
    id: 'qwen', model: 'qwen3.8-flash',
    complete: async (req: CompleteRequest) => {
      if (!req.images?.length) return talk(req.prompt);
      if (sheet.photoPromptDigest !== photoDigest()) return refuse(`Recording is out of date: photo prompt changed for ${sheet.id}`);
      return playCall(sheet.photoCalls, photoCursor, `photo:${sheet.id}`);
    },
  };
};

// The app turns a failed call into a gentle question, so an outdated prompt is collected here and stops the replay.
const replaySheet = async (sheet: UnderstandSheetDef, rec: RecordedSheet) => {
  const talkCalls = new Map(rec.talks.flatMap((t) => t.calls.map((c) => [c.promptDigest, c.calls] as const)));
  const outdated: string[] = [];
  const result = await runSheet(sheet, replayProvider(rec, talkCalls, outdated), noPicture);
  if (outdated.length) throw new Error(outdated[0]);
  return result;
};

export const replayAll = async (sheets: readonly UnderstandSheetDef[], recording: UnderstandRecording) => {
  const byId = new Map(recording.sheets.map((s) => [s.id, s]));
  return sheets.reduce<Promise<{ photo: PhotoSheetReport[]; talks: Awaited<ReturnType<typeof runSheet>>['talks'] }>>(async (accP, sheet) => {
    const acc = await accP;
    const rec = byId.get(sheet.id);
    if (!rec) throw new Error(`Missing recorded sheet: ${sheet.id}`);
    if (!rec.photoCalls.length) throw new Error(`Missing recorded reply: ${sheet.id}`);
    const res = await replaySheet(sheet, rec);
    return { photo: [...acc.photo, res.photo], talks: [...acc.talks, ...res.talks] };
  }, Promise.resolve({ photo: [], talks: [] }));
};
