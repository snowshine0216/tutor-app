// What a suite may miss and still pass. The report and the exit code read the same limits (parent, 27 December 2026).
import { CHECK_NAMES, type CheckedTalk, type TranscriptTurn } from './types';

const MAX_UNPLANNED = 1;

// With few spoken lines one correct refusal is a large share, so one is allowed. From ten lines on it is one in five.
const allowedReplacements = (total: number): number => Math.max(1, Math.floor(total / 5));

export const replacementProblems = ({ replaced, total }: { replaced: number; total: number }): string[] =>
  replaced > allowedReplacements(total) ? [`too many model replacements (${replaced}/${total}, at most ${allowedReplacements(total)})`] : [];

const spoke = (turns: readonly TranscriptTurn[]) => turns.some(({ role }) => role === 'tutor');
// A refused plan is never taught: she gets the written explanation instead.
const refused = ({ transcript }: CheckedTalk) => Boolean(transcript.planProblems?.length) && !spoke(transcript.turns);

export const unplannedQuestions = (talks: readonly CheckedTalk[]): string[] =>
  [...new Set(talks.filter(refused).map(({ transcript }) => transcript.caseId))];

export const unplannedProblems = (talks: readonly CheckedTalk[]): string[] => {
  const ids = unplannedQuestions(talks);
  return ids.length > MAX_UNPLANNED ? [`${ids.length} questions have no plan (${ids.join(', ')}), at most ${MAX_UNPLANNED}`] : [];
};

export const failedChecks = (talk: CheckedTalk) => CHECK_NAMES.filter((name) =>
  talk.checks[name].status === 'fail' && !(name === 'plan-valid' && refused(talk)));

export const readerFloorProblems = (right: number): string[] =>
  right * 2 < 25 ? [`reader floor: ${right}/25 right replies read, fewer than half`] : [];
