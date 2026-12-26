// The notes-only page through both photo paths (T143): nothing invented, nothing cut, nothing to mark.
import notesPage from '../../fixtures/replies/read-notes-page.json';
import type { BrainDeps } from '../../../backend/src/brain/call';
import { gradePhoto } from '../../../backend/src/brain/grade';
import { readLesson } from '../../../backend/src/brain/reading';
import type { ImageInput } from '../../../backend/src/brain/types';
import { newSheet, sheetAttempts, sheetForVoice } from '../../../backend/src/voice/tools/sheet';

const failed = (ok: boolean, name: string) => (ok ? [] : [name]);
const FULL_PAGE = 900; // characters; the old limit cut a page at 400

export const notesPageFailures = async (deps: BrainDeps, image: ImageInput): Promise<string[]> => {
  const count = notesPage.reply.points.length;
  const lesson = await readLesson(deps, image, '');
  const graded = await gradePhoto(deps, { image, subject: 'auto' });
  const sheet = newSheet(graded);
  const voice = sheetForVoice(sheet);
  return [
    ...failed(lesson.questions.length === 0, 'unexpected-questions'),
    ...failed(lesson.points?.length === count, 'missing-points'),
    ...failed((lesson.points ?? []).reduce((sum, p) => sum + p.text.length, 0) >= FULL_PAGE, 'truncated-points'),
    ...failed(graded.items.length === 0 && graded.points?.length === count, 'grade-notes-only'),
    ...failed(voice.next.includes('English') && !('confirm_first' in voice) && sheetAttempts(sheet).length === 0, 'voice-notes-only'),
  ];
};
