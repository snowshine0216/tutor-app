// Who has fewer after giving, and who has more after being given. Null when the giver or the asked person is unclear.
const asksNow = /(?:还|现在|只)\s*(?:有|剩)\s*(?:几|多少)/;
const usedUp = /送走|借走|用掉|用了|花了|花掉|少了|摔坏|打碎/;
const gift = /([^，,。；;？?]*?)(?:送给|借给|分给|给)了?\s*([^\d，,。；;？?]+?)\s*\d+/;
const owner = /^\s*([^\d，,。；;？?]*?)有\s*\d+/;
const anyone = /^[他她它]$/;
const beside = /手里|手上|手中|身上|这里|那里|家里|原来|本来|一共|总共|一开始|现在|已经|今天|昨天|早上|自己/g;
const littleWords = /又|再|也|然后|后来|接着/g;
const plainName = /^(?!.*[我你他她它的])(?!.*[里上下中边外家]$)[\p{Script=Han}A-Za-z]{1,6}$/u;
const askedOther = /[他她它]\s*现在/; // after a gift to somebody: which of the two?

const lastClause = (question: string): string => question.split(/[，,。；;]/).filter((part) => part.trim()).at(-1) ?? '';
const person = (text: string): string => text.replace(littleWords, '').replace(beside, '').trim();

type Gift = { has: string; giver: string | null; receiver: string };

// Judged only when the owner is plainly one of the two. A wrong guess would refuse her right answer.
const signOf = ({ has, giver, receiver }: Gift): 1 | -1 | null => {
  if (!has) return !giver || (giver === '我' && receiver !== '我') ? -1 : null;
  if (giver === null) return null;
  if (giver === has && receiver !== has) return -1;
  if (receiver === has && giver !== has) return 1;
  if (giver === '') return anyone.test(receiver) || has.includes(receiver || '了') ? null : -1;
  if (!plainName.test(has)) return null;
  if (anyone.test(giver)) return receiver && !anyone.test(receiver) ? -1 : null; // 小红有…，她给我…
  return anyone.test(receiver) || receiver === '' ? 1 : null; // 小红有…，我给她…
};

const givingSign = (question: string): 1 | -1 | null => {
  const hit = question.match(gift);
  if (!hit) return null;
  if (/^[^\d]*[，,。；;][^\d]*\d/.test(question)) return null; // the owner is named in an earlier part
  const giver = /\d/.test(hit[1]!) ? null : person(hit[1]!);
  const receiver = person(hit[2]!.replace(/^了$/, ''));
  const sign = signOf({ has: person(question.match(owner)?.[1] ?? ''), giver, receiver });
  const other = sign === 1 ? giver : receiver;
  const asked = lastClause(question);
  return (other && asked.includes(other)) || (askedOther.test(asked) && sign === -1 && !anyone.test(giver ?? '')) ? null : sign;
};

/** The sign for a question in plain digits: 12 apples, 5 given away, how many now. */
export const givenAwaySign = (question: string): 1 | -1 | null => {
  if (!asksNow.test(question)) return null;
  return usedUp.test(question) ? -1 : givingSign(question);
};
