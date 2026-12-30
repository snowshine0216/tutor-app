// Who has fewer after giving, and who has more after being given. Null when the giver or the asked person is unclear.
const asksNow = /(?:还|现在|只)\s*(?:有|剩)\s*(?:几|多少)/;
const usedUp = /送走|借走|用掉|用了|花了|花掉|少了|摔坏|打碎/;
const gift = /([^，,。；;？?]*?)(?:送给|借给|分给|给)了?\s*([^\d，,。；;？?]*?)\s*\d+/;
const owner = /^\s*([^\d，,。；;？?]*?)(?:有|买了|买来|摘了|折了|做了|画了|得了|拿了|带了|带来|养了)\s*\d+/;
const nobody = /^\s*(?:有|一共有|原来有|[^\d，,。；;？?]*把)?\s*\d/; // “12 个苹果送给小明 5 个”, “小红把 12 个…”
const beside = /手里|手上|手中|身上|这里|那里|家里|原来|本来|一共|总共|一开始|现在|已经|今天|昨天|早上|自己/g;
const littleWords = /又|再|也|然后|后来|接着|先/g;
const anyone = /^[他她它]$/;
const known = /^(?:[我你他她它]|[小阿老][\p{Script=Han}]|(\p{Script=Han})\1|老师|同学|同桌|朋友|外婆|外公|姥爷|阿姨|[A-Z][a-z]+)$/u;
const askedOther = /[他她它]\s*现在/; // after a gift to somebody: which of the two?

const lastClause = (question: string): string => question.split(/[，,。；;]/).filter((part) => part.trim()).at(-1) ?? '';
const person = (text: string): string => text.replace(littleWords, '').replace(beside, '').trim();

type Gift = { has: string; giver: string; receiver: string };

const signOf = ({ has, giver, receiver }: Gift): 1 | -1 | null => {
  if (giver === has && receiver !== has) return -1;
  if (receiver === has && giver !== has) return 1;
  if (giver === '') return anyone.test(receiver) ? null : -1;
  if (/^[我你他她它]$/.test(has)) return null;
  if (anyone.test(giver)) return receiver && !anyone.test(receiver) ? -1 : null; // 小红有…，她给我…
  return anyone.test(receiver) || receiver === '' ? 1 : null; // 小红有…，我给她…
};

// Only people named in a known way are judged. A wrong guess would refuse her right answer; no guess refuses nothing.
const givingSign = (question: string): 1 | -1 | null => {
  const hit = question.match(gift);
  if (!hit) return null;
  const receiver = person(hit[2]!.replace(/^了$/, ''));
  const giver = /\d/.test(hit[1]!) ? '' : person(hit[1]!);
  const asked = lastClause(question);
  if (nobody.test(question)) return ['', '我'].includes(giver) && !/^[我他她它]?$/.test(receiver) && !asked.includes(receiver) ? -1 : null;
  const has = person(question.match(owner)?.[1] ?? '');
  if (/\d/.test(hit[1]!) || !known.test(has) || [giver, receiver].some((who) => who && !known.test(who))) return null;
  const sign = signOf({ has, giver, receiver });
  const other = sign === 1 ? giver : receiver;
  return (other && asked.includes(other)) || (askedOther.test(asked) && sign === -1 && !anyone.test(giver)) ? null : sign;
};

/** The sign for a question in plain digits: 12 apples, 5 given away, how many now. */
export const givenAwaySign = (question: string): 1 | -1 | null => {
  if (!asksNow.test(question) || /[从向跟找问][^，,。；;]*借走/.test(question)) return null; // the borrower has more
  if (usedUp.test(question)) return /还\s*(?:有|剩)|剩/.test(question) ? -1 : null; // 现在有 does not say whose are gone
  return givingSign(question);
};
