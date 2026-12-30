// The plainest story: somebody has some, some go or come, how many now. The whole question must be that story,
// so nothing taken back, another owner, another kind or a second question can slip in.
const SOME = '[^\\d，,。；;？?和跟]{0,8}';
const STOP = '\\s*[，,。；;]\\s*';
const START = `^\\s*([^\\d，,。；;？?]{0,8}?)(?:现在|原来|本来|一共)?有\\s*\\d+${SOME}${STOP}`;
const ASK = `${STOP}([^\\d，,。；;？?]{0,8}?)现在(?:还|一共|总共)?有\\s*(?:几|多少)[^\\d，,。；;？?]{0,6}[？?]?\\s*$`;
const GOES = '吃掉|吃|喝掉|喝|飞走|游走|跑走|开走|走|用掉|花掉|花|丢掉|弄丢|丢|送走|卖掉|卖|摔坏';
const COMES = '飞来|游来|跑来|开来|买来|买|来|放进|捡到|捡|得到|摘';
const story = (verbs: string) => new RegExp(`${START}(他|她|它)?(?:又|后来|先|再)*(?:${verbs})了?\\s*\\d+${SOME}${ASK}`);
const [goes, comes] = [story(GOES), story(COMES)];

const ENGLISH = (verbs: string) => new RegExp(
  `^\\s*([a-z]+) has \\d+ [a-z ]{1,20}\\. (he|she|it|\\1) (?:${verbs}) \\d+(?: more| of them)?(?: [a-z]+)?\\. how many(?: [a-z]+)? does (?:\\2|\\1|he|she|it) have now\\s*\\?\\s*$`);
const [englishGoes, englishComes] = [ENGLISH('eats|loses|sells|drops|gives away'), ENGLISH('buys|finds|gets|picks|makes')];

const PRONOUN = /^(?:他|她|它)?$/;
const sameOwner = ([, owner = '', , asked = '']: RegExpMatchArray): boolean =>
  asked === owner || PRONOUN.test(asked) || (asked.length > 1 && owner.startsWith(asked));
const money = /元|角|分钱|钱|cents?|dollars?/;

/** The sign of the plainest story in plain digits, or null when the question is anything else. */
export const storySign = (question: string): 1 | -1 | null => {
  const [away, more] = [question.match(goes), question.match(comes)];
  if (away && sameOwner(away)) return -1;
  if (more && sameOwner(more) && !money.test(question)) return 1; // “买了 5 元” is money gone
  if (englishGoes.test(question)) return -1;
  return englishComes.test(question) && !money.test(question) ? 1 : null;
};
