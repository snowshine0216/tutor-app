import {
  AGE_MAX, AGE_MIN, charCount, DEFAULT_AGE, DEFAULT_TEXTBOOK, gradeOptions, LEARNER_NOTE_MAX, TEXTBOOK_FORBIDDEN, TEXTBOOK_MAX,
  type GradeOption, type LearnerProfile,
} from '@tutor/shared';

export const NOTE_HINT = '会随问题发给 AI 模型，请不要写全名、学校或地址。例如：看图比看字快，害怕计时。';

export const safeGrades = (grades?: readonly GradeOption[]): readonly GradeOption[] =>
  grades?.length ? grades : gradeOptions();

export const safeProfileValues = (
  s: Partial<LearnerProfile>,
  grades?: readonly GradeOption[],
): LearnerProfile => {
  const list = safeGrades(grades);
  const matched = list.find((g) => g.id === s.grade) ?? list[0];
  const age = typeof s.age === 'number' && Number.isInteger(s.age) && s.age >= AGE_MIN && s.age <= AGE_MAX
    ? s.age
    : matched?.usualAge ?? DEFAULT_AGE;
  const textbook = typeof s.textbook === 'string' && s.textbook.trim() ? s.textbook : DEFAULT_TEXTBOOK;
  const learnerNote = typeof s.learnerNote === 'string' ? s.learnerNote : '';
  return { grade: matched.id, age, textbook, learnerNote };
};

export const gradePatch = (
  nextGrade: string,
  grades: readonly GradeOption[],
  currentGrade: string,
  currentAge: number,
  ageTyped: boolean,
): Partial<LearnerProfile> => {
  const current = grades.find((g) => g.id === currentGrade);
  const chosen = grades.find((g) => g.id === nextGrade);
  const isUsual = Boolean(current && currentAge === current.usualAge);
  if (isUsual && !ageTyped && chosen) return { grade: nextGrade, age: chosen.usualAge };
  return { grade: nextGrade };
};

export const textbookError = (raw: string): string | null => {
  const t = raw.trim();
  if (!t) return '教材不能为空';
  if (charCount(t) > TEXTBOOK_MAX) return `教材最多 ${TEXTBOOK_MAX} 个字`;
  if (TEXTBOOK_FORBIDDEN.test(t)) return '教材不能包含换行或引号';
  return null;
};

export const noteError = (raw: string): string | null =>
  (charCount(raw.trim()) > LEARNER_NOTE_MAX ? `老师要知道的事最多 ${LEARNER_NOTE_MAX} 个字` : null);

export const parseAge = (raw: string): number | null => {
  const t = raw.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= AGE_MIN && n <= AGE_MAX ? n : null;
};
