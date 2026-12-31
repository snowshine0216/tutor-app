// "Can you swim? Yes, I ___." takes the helper word of its own question. The photo call sometimes writes "do" there.
const ASKED = /\b(can|could|will|would|should|must|did)\s+[a-z' ]+\?\s*yes,?\s+[a-z]+\s*_{2,}\s*[.!]?\s*$/i;
const HELPER = /^(?:can|could|will|would|should|must|do|does|did|am|is|are|was|were|have|has)$/i;

export const shortAnswerWord = (sentence: string, answer: string): string => {
  const helper = sentence.normalize('NFKC').match(ASKED)?.[1]?.toLowerCase();
  return helper && HELPER.test(answer.trim()) && answer.trim().toLowerCase() !== helper ? helper : answer;
};

export const withShortAnswer = <Q extends { sentence: string; answer: string; accepted: string[] }>(q: Q): Q => {
  const answer = shortAnswerWord(q.sentence, q.answer);
  return answer === q.answer ? q : { ...q, answer, accepted: [] };
};
