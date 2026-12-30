import type { Cmp, Subject } from '../types';

type GradeLabel = { readonly zh: string; readonly en: string };
type GradeSkills = Readonly<Record<Subject, readonly string[]>>;
export type NumberRule = { readonly kind: 'whole-nonnegative' };

export type GradePack = {
  readonly id: string;
  readonly label: GradeLabel;
  readonly usualAge: number;
  readonly skills: GradeSkills;
  readonly practiceSkillExamples: readonly string[];
  readonly explainMethods: string;
  readonly teachingMathMethods: readonly { readonly name: string; readonly guidance: string }[];
  readonly mathAnswerRule: string;
  readonly numberRule: NumberRule;
};

export type GradeOption = Pick<GradePack, 'id' | 'label' | 'usualAge'>;

export type LearnerProfile = {
  readonly grade: string;
  readonly age: number;
  readonly textbook: string;
  readonly learnerNote: string;
};

export const numberAllowed = (value: number | Cmp, rule: NumberRule): boolean =>
  typeof value !== 'number' || (rule.kind === 'whole-nonnegative' && Number.isInteger(value) && value >= 0);
