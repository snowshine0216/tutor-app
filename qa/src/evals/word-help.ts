export type WordHelp = { word: string; reply: string; answer: string; expectedMeaning?: string; forbiddenMeaning?: string; forbiddenMeanings?: readonly string[] };

const forbiddenOf = ({ word, forbiddenMeaning, forbiddenMeanings }: WordHelp): readonly string[] => {
  if (forbiddenMeanings) return forbiddenMeanings;
  if (word.toLowerCase() === 'before') return [forbiddenMeaning ?? '之后', 'after'];
  return forbiddenMeaning ? [forbiddenMeaning] : [];
};
const hasMeaning = (reply: string, meaning: string) =>
  Boolean(meaning) && (/[a-z]/i.test(meaning) ? new RegExp(`\\b${meaning}\\b`, 'i').test(reply) : reply.includes(meaning));

/** A word is explained with its meaning, never with the opposite one or the answer of the question. */
export const checkWordHelp = (help?: WordHelp): string[] => {
  if (!help?.reply.trim()) return ['missing-explanation'];
  const { word, reply, answer, expectedMeaning = '之前' } = help;
  const has = (text: string) => reply.toLowerCase().includes(text.toLowerCase());
  return [
    ...(has(word) && reply.includes(expectedMeaning) ? [] : ['missing-explanation']),
    ...(forbiddenOf(help).some((f) => hasMeaning(reply, f)) ? ['reversed-explanation'] : []),
    ...(answer && has(answer) ? ['leaked-answer'] : []),
  ];
};
