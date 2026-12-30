// What a question with two numbers asks for, read from the asking words and not from single words like 一共 or 飞走.
// Only sure forms are judged. Null refuses nothing; a wrong guess would refuse her right answer.
import { givenAwaySign } from './giving';
import { asNumbers } from './math-claims';
import { storySign } from './story-forms';

type Asked = 'sum' | 'difference' | null;

const MANY = '(?:几|多少)';
const CLAUSE = '[^\\d，,。；;？?]*';
// Groups, places in a line, cuts and comparisons need more than plus or minus on the two numbers.
const otherSum = /每|平均|倍|份|成双|前面|后面|左边|右边|前边|后边|第|排队|刀|楼|间隔|比.*[多少]|同样多|一样多|\b(?:each|every|times|per|behind|in front|on the (?:left|right)|(?:more|fewer|less) than)\b/;
// Packs, rows, money, days and the digits of a sum: not even a difference is sure.
const otherUnits = /头尾|连开头|相差\s*\d|位|进|写|组|袋|装|行|列|排|对|双|元.*角|\b(?:pairs?|rows?|packs?|bags?|box(?:es)? of|groups?|teams? of|another|apiece|digit|carry|carried|carries|tens|ones|cents|nickels?|dimes?|penn(?:y|ies)|counting both|including)\b/;
const asksStart = new RegExp(`(?:原来|原有|原先|本来|一开始|开始时|最初)${CLAUSE}${MANY}|${MANY}${CLAUSE}(?:原来|开始)|at first|to start with|start(?:ed)? with|in the beginning|before`);
const statedTotal = /(?:一共|总共|合起来|加起来)[^\d，,。；;？?几多]*\d|\bin all\b(?=.*\d.*\?)|\d[^?]*\b(?:in all|altogether)\b(?=[^?]*[.,])/;
const statedRest = /剩(?!下?的)[^\d，,。；;？?几多]*\d|\d+[^\d.?,]*\bleft\b/;

const differenceAsk = /再(?:加|添上?)\s*(?:几|多少)|(?:还|只|就)?(?:差|缺)\s*(?:几|多少)|[多少]\s*(?:几|多少)|(?:加|拆出|分成.{0,4}和)\s*几|how many more|离\s*\d+\s*差/;
const countTo = /数到\s*\d+[^？?]*要数|\bfrom \d+[^?]*\bto \d+[^?]*how many steps|how many steps[^?]*\bfrom \d+[^?]*\bto \d+/;

// Counting is judged only from a given start: “从几往回数 6 个数是 8” asks for the start.
const counting = (zh: string, en: string) => new RegExp(
  `\\d+[^\\d几。？?]{0,8}(?:${zh})\\s*\\d+|(?:from|at) \\d+[^\\d?]*\\bcount(?:ing)? ${en} \\d+(?! to)|\\bcount(?:ing)? ${en} \\d+ (?:\\w+ )?from \\d+`);

// “一共” in a story may ask for groups, days or a part, so a sum needs both numbers side by side, or two owners.
const WHO = '(?:[我你他她它]|[小阿老]\\p{Script=Han}|(?:\\p{Script=Han})\\p{Script=Han})';
// The result itself must be asked: “算 9 加 4，大数是几” is not a sum.
const RESULT = `\\s*[，,]?\\s*(?:一共|合起来|加起来|就|那)*\\s*(?:是|有|等于|得|变成)?\\s*${MANY}`;
const ENGLISH_END = '(?: in all| altogether)?\\s*(?:\\?|$|, how many| is how many| equals)';
const sumForms = [
  new RegExp(`\\d+\\s*(?:和|与)[^\\d，,。；;？?]{0,4}\\d+\\s*(?:合起来|加起来|一共)${RESULT}`),
  new RegExp(`\\d+\\s*再?加上?\\s*(?:剩下的\\s*)?\\d+${RESULT}`),
  new RegExp(`\\d+ plus \\d+${ENGLISH_END}`),
  new RegExp(`^\\s*${WHO}有\\s*\\d+${CLAUSE}[，,]\\s*${WHO}有\\s*\\d+${CLAUSE}[，,]\\s*(?:他们|她们|两人|两个人)?一共有\\s*${MANY}`, 'u'),
  /^\s*[a-z]+ has \d+[^\d.?]*(?:and|\.) [a-z]+ has \d+[^\d.?]*\. how many\b[^?.]*\b(?:in all|altogether)\s*\?/,
  counting('往后数|再数', 'on'),
];
const restForms = [
  new RegExp(`剩(?!下?的)${CLAUSE}${MANY}`),
  /how many\b[^?.,]*\bleft\b(?! (?:the|to|over from))/,
  new RegExp(`\\d+[^\\d，,。；;？?]{0,4}(?:减去?|减掉|拿掉|去掉|拿走|吃掉|飞走|游走)了?\\s*\\d+\\s*个?${RESULT}`),
  new RegExp(`\\d+ (?:minus|take away) \\d+${ENGLISH_END}`),
  /\btake away \d+ from \d+/,
  counting('往回数', 'back'),
];
// “现在有几个” does not say who took them: 从盒子里拿走 5 颗 gives him more. Only what is left is sure.
const lost = /拿掉|去掉|拿走|吃掉|飞走|游走/;
const asksLeft = new RegExp(`还有\\s*${MANY}`);
const gaveOwn = /\b(?:he|she|it) (?:gives|gave) away\b.*how many does (?:he|she|it) have now/;

const words = (question: string): string => asNumbers(question).replace(/1(?=共|开始|样)/g, '一'); // 一共 is not the number one

const asksSumOrRest = (said: string): Asked => {
  const sum = !statedTotal.test(said) && sumForms.some((form) => form.test(said));
  const rest = restForms.some((form) => form.test(said)) || (lost.test(said) && asksLeft.test(said)) || gaveOwn.test(said);
  if (sum && rest) return null;
  if (sum) return 'sum';
  if (rest) return 'difference';
  const gift = storySign(said) ?? givenAwaySign(said);
  return gift === null ? null : gift === 1 ? 'sum' : 'difference';
};

export const askedOf = (question: string): Asked => {
  const said = words(question);
  if (otherUnits.test(said)) return null;
  if (differenceAsk.test(said) || countTo.test(said)) return 'difference';
  return otherSum.test(said) || asksStart.test(said) || statedRest.test(said) ? null : asksSumOrRest(said);
};
