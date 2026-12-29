// Problems the parent accepted for one recording (T148). Bound to that recording's bytes: a new one is judged from scratch.
import { createHash } from 'node:crypto';
import { z } from 'zod';

const accepted = z.object({
  recording: z.string().regex(/^[0-9a-f]{64}$/), by: z.literal('parent'), on: z.string().min(1), words: z.string().min(1),
  problems: z.array(z.object({ id: z.string(), check: z.string(), detail: z.string(), why: z.string().min(1) })),
}).strict();

/** The accepted problems, written as the exit check writes them; none when the recording is another one. */
export const acceptedFor = (recordingText: string, acceptedText: string | undefined): string[] => {
  if (!acceptedText) return [];
  const a = accepted.parse(JSON.parse(acceptedText));
  const same = createHash('sha256').update(recordingText).digest('hex') === a.recording;
  return same ? a.problems.map((p) => `${p.id} [${p.check}]: ${p.detail}`) : [];
};

export const openProblems = (problems: readonly string[], ok: readonly string[]): string[] => problems.filter((p) => !ok.includes(p));
