// Replay an understand recording into the talks a sheet can show.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadUnderstandCases } from '../understand/cases';
import { replayAll } from '../understand/replay';
import type { UnderstandRecording } from '../understand/types';
import type { UnderstandView } from './understand-examples';

const CASES = fileURLToPath(new URL('../../../evals/understand/cases.json', import.meta.url));

export const replayUnderstand = async (path: string): Promise<{ file: string; talks: UnderstandView[] }> => {
  const recording = JSON.parse(readFileSync(path, 'utf8')) as UnderstandRecording;
  if (recording.suite !== 'understand' || !Array.isArray(recording.sheets)) {
    throw new Error(`${basename(path)}: not an understand recording`);
  }
  const { talks } = await replayAll(loadUnderstandCases(CASES).sheets, recording);
  return {
    file: basename(path),
    talks: talks.map((c) => ({
      id: c.item.id, question: c.talk.question, keywords: c.talk.keywords,
      meaning: c.talk.meaning, turns: c.talk.turns,
    })),
  };
};
