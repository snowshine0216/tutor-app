// The read-along order (pure): the page's knowledge boxes first, like a teacher (F4, D48), then the key words, then the sentence.
import type { Lesson } from '@tutor/shared';

export type ReadStep =
  | { kind: 'point'; text: string; explain: string }
  | { kind: 'word'; word: string; meaning: string }
  | { kind: 'meaning' };

export const readSteps = (l: Lesson): ReadStep[] => [
  ...(l.points ?? []).map((p) => ({ kind: 'point' as const, ...p })),
  ...l.questions[0].keywords.map((k) => ({ kind: 'word' as const, ...k })),
  { kind: 'meaning' },
];
