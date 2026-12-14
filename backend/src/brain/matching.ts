import { optionIndex, optionText, UNCLEAR_LINE, type GradedItem, type Subject } from '@tutor/shared';
import type { GradeReply, MatchingSection } from './parse';

// A lettered option ("b. a pet") is keyed by its letter; an unlettered one (语文 背一背，连一连) by its text (R66).
const letterOf = (line: string): string | undefined => line.trim().match(/^([a-z])[.)、:\s]/i)?.[1]?.toLowerCase();
const keysOf = (options: readonly string[]) => options.map((o) => letterOf(o) ?? optionText(o));

const resolve = (s: string | undefined, options: readonly string[], keys: readonly string[]): string | undefined => {
  const x = s?.trim() ?? '';
  if (/^[a-z]$/i.test(x) && keys.includes(x.toLowerCase())) return x.toLowerCase();
  const k = x ? optionIndex(x, options) : -1;
  return k >= 0 ? keys[k] : undefined;
};

const skillOf = (subject: Subject) => (subject === 'english' ? '英语词义连线' : '连线');

export const matchingItems = (sections: readonly MatchingSection[], subject: Subject = 'english'): GradedItem[] => sections.flatMap((section) => {
  const keys = keysOf(section.options);
  return section.rows.map((row) => {
    const selected = row.selected?.map((x) => resolve(x, section.options, keys));
    const expected = resolve(row.expected, section.options, keys) ?? '';
    const unread = !selected || selected.some((x) => x === undefined);
    const uncertain = unread || selected.length > 1 || !expected;
    return {
      n: row.n, question: `${section.section} — ${row.left}`, student_answer: unread ? UNCLEAR_LINE : selected.join(', '),
      correct_answer: expected, is_correct: false, read_confidence: uncertain ? Math.min(row.read_confidence ?? 0, 0.5) : row.read_confidence,
      check: { kind: 'match' as const, expected }, skill: skillOf(subject), ...(uncertain ? { suspect: true } : {}),
    };
  });
});

// R68: the model sometimes lists a 连线 row among the ordinary items too. A copy names the row's left phrase and gives the
// same endpoint; it is dropped so the line is shown, scored and saved once. Any other item stays.
const flat = (s: string) => s.toLowerCase().replace(/[\s.!?。！？,，、:：;；()（）_—-]/g, '');
const copies = (it: GradedItem, row: MatchingSection['rows'][number]) =>
  flat(row.left) !== '' && flat(it.question).includes(flat(row.left))
  && (row.selected ?? []).some((s) => flat(s) !== '' && flat(s) === flat(it.student_answer));

export const withoutMatchingCopies = (items: readonly GradedItem[], sections: readonly MatchingSection[]): GradedItem[] =>
  items.filter((it) => !sections.some((s) => s.rows.some((row) => copies(it, row))));

export const rightOptionsOf = (reply: Pick<GradeReply, 'matching' | 'rightOptions'>): { rightOptions?: string[] } => {
  const options = reply.matching?.length ? reply.matching.flatMap((s) => s.options) : reply.rightOptions;
  return options?.length ? { rightOptions: options } : {};
};
