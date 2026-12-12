// Filters for 学习情况 (D34), pure. Days are local YYYY-MM-DD strings, so they compare as text.
import { questionVariant, type Subject } from '@tutor/shared';
import type { Attempt } from './attempts';

export type AttemptFilter = {
  from?: string; to?: string; subject?: Subject; source?: Attempt['source']; result?: 'right' | 'wrong'; skill?: string;
  variant?: string;
};

const keeps = (f: AttemptFilter) => (a: Attempt): boolean =>
  (!f.from || a.day >= f.from) && (!f.to || a.day <= f.to) && (!f.subject || a.subject === f.subject)
  && (!f.source || a.source === f.source) && (!f.result || a.right === (f.result === 'right')) && (!f.skill || a.skill === f.skill)
  && (!f.variant || questionVariant(a.skill, a.question) === f.variant);

export const filterAttempts = (list: readonly Attempt[], f: AttemptFilter): Attempt[] => list.filter(keeps(f));
