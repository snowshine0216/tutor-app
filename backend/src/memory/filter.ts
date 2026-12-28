// Filters for 学习情况 (D34), pure. Days are local YYYY-MM-DD strings, so they compare as text.
import { questionVariant, type Subject } from '@tutor/shared';
import type { Attempt } from './attempts';

export type AttemptFilter = {
  from?: string; to?: string; subject?: Subject; source?: Attempt['source'] | 'added'; result?: 'right' | 'wrong' | 'saved'; skill?: string;
  variant?: string;
};

const matchesSource = (a: Attempt, source?: AttemptFilter['source']): boolean => {
  if (!source) return true;
  if (source === 'added') return Boolean(a.added);
  if (source === 'practice') return a.source === 'practice' && !a.added;
  return a.source === source;
};

const matchesResult = (a: Attempt, result?: AttemptFilter['result']): boolean => {
  if (!result) return true;
  if (result === 'saved') return a.added === 'saved';
  return a.added !== 'saved' && a.right === (result === 'right');
};

const keeps = (f: AttemptFilter) => (a: Attempt): boolean =>
  (!f.from || a.day >= f.from) && (!f.to || a.day <= f.to) && (!f.subject || a.subject === f.subject)
  && matchesSource(a, f.source) && matchesResult(a, f.result) && (!f.skill || a.skill === f.skill)
  && (!f.variant || questionVariant(a.skill, a.question) === f.variant);

export const filterAttempts = (list: readonly Attempt[], f: AttemptFilter): Attempt[] => list.filter(keeps(f));
