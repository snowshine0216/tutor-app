import { truthOf } from '@tutor/shared';
import type { KeyedLesson } from '../../../../backend/src/brain/reading';
import type { PhotoSheetReport, UnderstandSheetDef } from './types';

// How wide a printed blank is does not matter; every other sign must be the same.
const evenBlanks = (s: string) => s.replace(/_{2,}/g, '___').replace(/[（(]\s*[）)]/g, '（）');
const sameText = (a: string, b: string) => evenBlanks(a) === evenBlanks(b);
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => sameText(x, b[i]!));

const answerOk = (check: UnderstandSheetDef['cases'][number]['check'], got: string, want: string): boolean | null => {
  if (check.kind === 'none') return null;
  const truth = truthOf(check);
  return truth !== null && String(truth) === want && got === want;
};

export const checkPhotoSheet = (sheet: UnderstandSheetDef, lesson: KeyedLesson): PhotoSheetReport => {
  const questions = sheet.cases.map((item, i) => {
    const got = lesson.questions[i];
    return {
      id: item.id,
      found: Boolean(got),
      sentenceOk: Boolean(got && sameText(got.sentence, item.sentence)),
      optionsOk: same(got?.options ?? [], item.options),
      answerOk: got ? answerOk(item.check, got.answer, item.answer) : false,
    };
  });
  return { id: sheet.id, subjectOk: lesson.subject === sheet.subject, found: lesson.questions.length, questions };
};
