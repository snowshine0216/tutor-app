// Whole number sentences with a known meaning. A sentence matches completely or not at all, so nothing hides beside a true part.
import { asNumbers } from './math-claims';

const N = String.raw`(\d+)`;
const u = String.raw`\s*(?:个|只|块|颗|支|根|本|条|张|枚|朵|粒)?\s*`;
// A short name for what is counted (圆点, 星星). It cannot hold a denial or a claim.
const thing = String.raw`(?:[^\d\s不没是得等多少大小比加减,，]{1,3})?`;
const noun = String.raw`(?:\s+[a-z]+)?\s+`;
const lead = String.raw`(?:(?:没关系[,，]\s*)?这题(?:第一|第1)步是[:：]|first:)?\s*(?:所以|因此|先|多出的|把|so|then)?\s*`;
const reach = String.raw`(?:就|正好|刚好)?\s*(?:到|是|凑成|变成)\s*`;
const sum = ([a, b, c]: number[]) => a! + b! === c;
const difference = ([a, b, c]: number[]) => a! - b! === c;
const takenFrom = ([b, a, c]: number[]) => a! - b! === c;
const fillsTen = (part: number, whole: number, other: number) => part <= whole && part + other === 10;

type Form = readonly [source: string, isTrue: (numbers: number[]) => boolean];
const forms: readonly Form[] = [
  [`${N}${u}再?(?:加|添)上?\\s*${N}${u}${reach}${N}${u}`, sum],
  [`${N}\\s*离\\s*${N}\\s*还?差(?:1|一)点(?:[,，]\\s*先凑[成到]\\s*${N})?`, ([a, b, c]) => a! < b! && (c === undefined || c === b)],
  [`${N}\\s*离\\s*${N}\\s*还?差\\s*${N}${u}`, ([a, b, c]) => b! - a! === c],
  [`从?\\s*${N}${u}${thing}(?:里面?)?\\s*[拿拆分]出?\\s*${N}${u}[去来给]?\\s*[补给]\\s*${N}(?:\\s*[,，]?\\s*凑(?:成)?(?:10|十))?`, ([a, b, c]) => fillsTen(b!, a!, c!)],
  [`从?\\s*${N}\\s*(?:开始)?往回数\\s*${N}${u}[,，]?\\s*(?:最后|就)?\\s*数?(?:是|到)\\s*${N}`, difference],
  [`从?\\s*${N}\\s*(?:开始)?往后数\\s*${N}${u}[,，]?\\s*(?:最后|就)?\\s*数?(?:是|到)\\s*${N}`, sum],
  [`${N}${u}要?(?:分成|拆成)\\s*${N}\\s*份(?:[,，]\\s*(?:\\d+|每)\\s*份)?(?:1|一)样多`, ([a, b]) => b! > 0 && a! % b! === 0],
  [`take ${N} from ${N}[;,]?\\s*(?:and\\s+)?${N} (?:is|are) left`, takenFrom],
  [`take ${N} from ${N} to (?:fill|help) ${N}`, ([b, a, c]) => fillsTen(b!, a!, c!)],
  [`count(?:ing)? back ${N} from ${N},? (?:lands on|gets to|gives|is) ${N}`, takenFrom],
  [`count(?:ing)? on ${N} from ${N},? (?:lands on|gets to|gives|is) ${N}`, sum],
  [`${N}${noun}(?:is|are) (?:more|bigger|greater) than ${N}(?:\\s+[a-z]+)?`, ([a, b]) => a! > b!],
  [`${N}${noun}(?:is|are) (?:fewer|less|smaller) than ${N}(?:\\s+[a-z]+)?`, ([a, b]) => a! < b!],
];
const readers = forms.map(([source, isTrue]) => ({ pattern: new RegExp(`^${lead}${source}$`, 'i'), isTrue }));

export const knownStatement = (text: string): boolean | null => {
  const line = asNumbers(text).replace(/[。.!！\s]+$/, '').trim();
  const found = readers.map(({ pattern, isTrue }) => ({ match: line.match(pattern), isTrue })).find(({ match }) => match);
  return found ? found.isTrue(found.match!.slice(1).flatMap((n) => n === undefined ? [] : [Number(n)])) : null;
};
