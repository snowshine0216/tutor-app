// Who has fewer after giving, and who has more after being given. Null when the giver or the asked person is unclear.
const asksNow = /(?:还|现在|只)\s*(?:有|剩)\s*(?:几|多少)/;
const usedUp = /送走|借走|用掉|用了|花了|花掉|少了|摔坏|打碎/;
const gift = /([^，,。；;？?]*?)(?:送给|借给|分给|给)了?\s*([^\d，,。；;？?]+?)\s*\d+/;
const owner = /^\s*([^\d，,。；;？?]*?)(?:原来|本来|一共)?有\s*\d+/;
const anyone = /^[他她它]$/;
const speaker = /^[我你]$/;
const littleWords = /又|再|也|然后|后来|接着/g;
const askedOther = /[他她它]\s*现在/; // after a gift to somebody: which of the two?

const lastClause = (question: string): string => question.split(/[，,。；;]/).filter((part) => part.trim()).at(-1) ?? '';

/** Whether this person is the one who had the things; null when a pronoun leaves it open. */
const isOwner = (who: string, has: string): boolean | null => {
  if (who === has) return true;
  return anyone.test(who) && !speaker.test(has) ? null : false;
};

const signOf = (giver: string, receiver: string, has: string): 1 | -1 | null => {
  if (!has) return giver === '' || (giver === '我' && receiver !== '我') ? -1 : null;
  if (isOwner(giver, has)) return -1;
  if (isOwner(receiver, has)) return 1;
  if (giver === '') return anyone.test(receiver) ? null : -1;
  const [gives, gets] = [isOwner(giver, has), receiver === '' ? null : isOwner(receiver, has)];
  if (gives === gets) return null;
  return gives === null ? -1 : 1; // the pronoun is the owner, and the other one is not
};

const givingSign = (question: string): 1 | -1 | null => {
  const hit = question.match(gift);
  if (!hit) return null;
  const has = question.match(owner)?.[1]?.trim() ?? '';
  const giver = /\d/.test(hit[1]!) ? '' : hit[1]!.replace(littleWords, '').trim();
  const receiver = hit[2]!.trim().replace(/^了$/, '');
  const sign = signOf(giver, receiver, has);
  const other = sign === 1 ? giver : receiver;
  const asked = lastClause(question);
  return (other && asked.includes(other)) || (askedOther.test(asked) && sign === -1 && !anyone.test(giver)) ? null : sign;
};

/** The sign for a question in plain digits: 12 apples, 5 given away, how many now. */
export const givenAwaySign = (question: string): 1 | -1 | null => {
  if (!asksNow.test(question)) return null;
  return usedUp.test(question) ? -1 : givingSign(question);
};
