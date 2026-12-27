import { qtyAt } from './hint-span';

// A lead that states a result, standing directly before the answer's number, gives the answer away.
const LEAD = new RegExp(String.raw`(?:答案(?:是|为|就是)?|得数(?:是|为|就是)?|结果(?:是|为|就是)?|所以(?:是|填)|一共是|[□_]\s*里是|就填|填上|填|那就是|正好是|加起来得|还剩|剩下(?!的)|(?:每人|每份|每个)[\p{Script=Han}]{0,6}|\b(?:the\s+answer\s+is|answer\s*:|it\s+is|so\s+it\s+is|you\s+get|there\s+are|write)|\beach\b(?:\s+[a-z]+){0,4})\s*[:：]?\s*$`, 'iu');
const ASK = /几|多少|□|_|\bhow\s+many\b|\bwhat\b/i;
const SHARE = /每|\b(?:every|each)\b/i;
const mentions = (text: string, a: string) => qtyAt(text)
  .filter(([token]) => token === a || (token.startsWith('●') && token.length === Number(a)));
const shareLead = (before: string) => {
  const clause = before.split(/[。．.！？!?；;，,\n]/).at(-1) ?? before;
  const at = clause.search(SHARE);
  return at >= 0 && !ASK.test(clause.slice(at));
};

/** True when a stating lead sits directly before any mention of the answer. */
export const statedAnswer = (text: string, answer: string) =>
  mentions(text, answer).some((match) => {
    const before = text.slice(0, match.index ?? 0);
    return LEAD.test(before) || shareLead(before);
  });
