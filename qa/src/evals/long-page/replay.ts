import type { BrainProvider } from '../../../../backend/src/brain/types';
import { noPicture } from '../understand/pages';
import { photoDigest, playCall } from '../understand/runner';
import { casesDigest, runSheet } from './runner';
import type { LongPageRecording, LongPageSheetDef, LongPageSheetReport, RecordedLongPageSheet } from './types';

const replayProvider = (rec: RecordedLongPageSheet, sheet: LongPageSheetDef, outdated: string[]): BrainProvider => {
  const cursor = { i: 0 };
  const refuse = (message: string): never => { outdated.push(message); throw new Error(message); };
  return {
    id: 'qwen', model: 'qwen3.8-flash',
    complete: async () => {
      if (rec.photoPromptDigest !== photoDigest()) return refuse(`Recording is out of date: photo prompt changed for ${sheet.id}`);
      if (rec.casesDigest !== casesDigest(sheet)) return refuse(`Recording is out of date: cases changed for ${sheet.id}`);
      return playCall(rec.photoCalls, cursor, `long-page:${sheet.id}`);
    },
  };
};

const replaySheet = async (sheet: LongPageSheetDef, rec: RecordedLongPageSheet): Promise<LongPageSheetReport> => {
  const outdated: string[] = [];
  const { report } = await runSheet(sheet, replayProvider(rec, sheet, outdated), noPicture);
  if (outdated.length) throw new Error(outdated[0]);
  return report;
};

export const replayAll = async (sheets: readonly LongPageSheetDef[], recording: LongPageRecording): Promise<LongPageSheetReport[]> => {
  const byId = new Map(recording.sheets.map((s) => [s.id, s]));
  return sheets.reduce<Promise<LongPageSheetReport[]>>(async (accP, sheet) => {
    const acc = await accP;
    const rec = byId.get(sheet.id);
    if (!rec) throw new Error(`Missing recorded sheet: ${sheet.id}`);
    if (!rec.photoCalls.length) throw new Error(`Missing recorded reply: ${sheet.id}`);
    return [...acc, await replaySheet(sheet, rec)];
  }, Promise.resolve([]));
};
