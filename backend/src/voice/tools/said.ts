// F7 (D46): what she just said, read against the question in front of her (pure). Her words that repeat an option of the
// current sheet or practice set are her answer ("Take a photo."), never a request for a tool.
import { norm, type GradedItem } from '@tutor/shared';
import type { PracticeSet } from '../../brain/practice';

export type OptionSaid = { source: 'homework' | 'practice'; id: number; option: string };

const firstMatch = (said: string, lists: readonly (readonly string[] | undefined)[]) =>
  lists.map((list, i) => ({ id: i + 1, option: list?.find((o) => norm(o) === said) }))
    .find((x): x is { id: number; option: string } => Boolean(x.option)) ?? null;

// The practice set is checked first: it is what she is answering when both exist.
export const optionSaid = (heard: string, items: readonly GradedItem[] | undefined, set: PracticeSet | undefined): OptionSaid | null => {
  const said = norm(heard);
  if (!said) return null;
  const practice = set ? firstMatch(said, set.items.map((it) => it.choices)) : null;
  if (practice) return { source: 'practice', ...practice };
  const homework = items ? firstMatch(said, items.map((it) => it.options)) : null;
  return homework ? { source: 'homework', ...homework } : null;
};

export const notARequest = (o: OptionSaid) => ({
  not_a_request: true,
  answer_of: { source: o.source, id: o.id },
  next: `她说的“${o.option}”是第 ${o.id} 题的一个选项，是她的答案，不是要你做什么。`
    + `调用 record_attempt(source=${o.source}, id=${o.id}, answer="${o.option}")，按返回的结果说对错。不要请她拍照。`,
});
