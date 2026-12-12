import type { GradedItem } from '@tutor/shared';
import type { GradeReply, MatchingSection } from './parse';

const optionLabel = (line: string): string | undefined => line.trim().match(/^([a-z])[.)、:\s]/i)?.[1]?.toLowerCase();

export const matchingItems = (sections: readonly MatchingSection[]): GradedItem[] => sections.flatMap((section) => {
  const labels = section.options.map(optionLabel).filter((x): x is string => Boolean(x));
  return section.rows.map((row) => {
    const selected = row.selected?.map((x) => x.trim().toLowerCase());
    const key = row.expected?.trim().toLowerCase() ?? '';
    const expected = labels.includes(key) ? key : '';
    const uncertain = !selected || selected.length > 1 || selected.some((x) => !labels.includes(x)) || !labels.includes(expected);
    return {
      n: row.n, question: `${section.section} — ${row.left}`, student_answer: selected?.some((x) => !labels.includes(x)) ? '连线看不清' : selected?.join(', ') ?? '连线看不清',
      correct_answer: expected, is_correct: false, read_confidence: uncertain ? Math.min(row.read_confidence ?? 0, 0.5) : row.read_confidence,
      check: { kind: 'match' as const, expected }, skill: '英语词义连线', ...(uncertain ? { suspect: true } : {}),
    };
  });
});

export const rightOptionsOf = (reply: Pick<GradeReply, 'matching' | 'rightOptions'>): { rightOptions?: string[] } => {
  const options = reply.matching?.length ? reply.matching.flatMap((s) => s.options) : reply.rightOptions;
  return options?.length ? { rightOptions: options } : {};
};
