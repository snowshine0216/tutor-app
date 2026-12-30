import { z } from 'zod';
import { callOnce, type BrainDeps } from '../brain/call';
import { beforeSpeechDeadline } from './abort';
import { readerPrompt } from './prompts';
import { strictJson } from './speaker';

const READ_LIMIT_MS = 3_000;
export const READER_MAX_TOKENS = 128;
const response = z.object({ said: z.string().nullable() }).strict();

type ReadTrace = { ref?: string; worksheetId?: string };

export const readAnswer = async (
  d: BrainDeps, question: string, reply: string, signal?: AbortSignal, trace?: ReadTrace,
): Promise<string | null> => {
  const meta = { purpose: 'teach-read', ref: trace?.ref ?? '', ...(trace?.worksheetId ? { worksheetId: trace.worksheetId } : {}) };
  try {
    return await beforeSpeechDeadline(signal, (callSignal) =>
      callOnce({ ...d, effort: 'off' }, { prompt: readerPrompt(question, reply), signal: callSignal, maxRetries: 0, maxTokens: READER_MAX_TOKENS },
        meta, (raw) => response.parse(strictJson(raw)).said), null, READ_LIMIT_MS);
  } catch {
    return null;
  }
};
