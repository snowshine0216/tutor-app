// Who has fewer after giving, and who has more after being given. Null when the giver or the asked person is unclear.
const asksNow = /(?:还|现在|只)\s*(?:有|剩)\s*(?:几|多少)/;
const usedUp = /送走|借走|用掉|用了|花了|花掉|少了|摔坏|打碎/;
const gift = /([^，,。；;？?]*?)(?:送给|借给|分给|给)了?\s*([^\d，,。；;？?]+?)\s*\d+/;
const owner = /^\s*([^\d，,。；;？?]*?)(?:原来|本来|一共)?有\s*\d+/;
const pronoun = /^(?:我|你|他|她|它)$/;
const littleWords = /又|再|也|然后|后来|接着/g;

const lastClause = (question: string): string => question.split(/[，,。；;]/).filter((part) => part.trim()).at(-1) ?? '';

const givingSign = (question: string): 1 | -1 | null => {
  const hit = question.match(gift);
  if (!hit) return null;
  const has = question.match(owner)?.[1]?.trim() ?? '';
  const giver = /\d/.test(hit[1]!) ? '' : hit[1]!.replace(littleWords, '').trim();
  const receiver = hit[2]!.trim();
  if (giver === '' || giver === has || pronoun.test(giver)) return lastClause(question).includes(receiver) ? null : -1;
  return has && (pronoun.test(receiver) || receiver === has) ? 1 : null; // she must already have some
};

/** The sign for a question in plain digits: 12 apples, 5 given away, how many now. */
export const givenAwaySign = (question: string): 1 | -1 | null => {
  if (!asksNow.test(question)) return null;
  return usedUp.test(question) ? -1 : givingSign(question);
};
