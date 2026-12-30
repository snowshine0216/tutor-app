// Shared place-value validator and grounding helper for 个位, 十位, and two-digit 左边 statements.
import { regroupingClaim } from './math-paraphrases';

type PlaceResult = { ok: boolean; grounded: (allowed: ReadonlySet<number>) => number[] };

const tensRe = '(?:十|10)位';
const tensDigit = (n: number): number => Math.floor(Math.abs(n) / 10) % 10;
const onesDigit = (n: number): number => Math.abs(n) % 10;
const leftDigit = (n: number): number => Number(String(Math.abs(Math.trunc(n)))[0]);
const digitFn = (label: string) => (label === '个位' ? onesDigit : label === '左边' ? leftDigit : tensDigit);
const result = (ok: boolean, needed: number[], digit: number): PlaceResult =>
  ({ ok, grounded: (s) => (needed.every((n) => s.has(n)) ? [digit] : []) });

const singleClaim = (t: string): PlaceResult | null => {
  const rev = t.match(new RegExp(`(\\d+)\\s*是\\s*(\\d+)\\s*的(个位|${tensRe})`));
  if (rev) return result(Number(rev[1]) === digitFn(rev[3]!)(Number(rev[2])), [Number(rev[2])], Number(rev[1]));
  const fwd = t.match(new RegExp(`(\\d+)\\s*的(个位|${tensRe}|左边)\\s*(?:都?也?是|有|为)\\s*(\\d+)`));
  if (!fwd) return null;
  const [n, label, d] = [Number(fwd[1]), fwd[2]!, Number(fwd[3])];
  return result((label !== '左边' || n >= 10) && digitFn(label)(n) === d, [n], d);
};

const pairOrBareClaim = (t: string, subject?: number): PlaceResult | null => {
  const pair = t.match(new RegExp(`(\\d+)\\s*和\\s*(\\d+)\\s*(?:的)?(${tensRe}|左边|个位)\\s*都\\s*是\\s*(\\d+)`));
  if (pair) {
    const [a, b, label, d] = [Number(pair[1]), Number(pair[2]), pair[3]!, Number(pair[4])];
    const fn = digitFn(label);
    return result((label !== '左边' || (a >= 10 && b >= 10)) && fn(a) === d && fn(b) === d, [a, b], d);
  }
  const bare = subject !== undefined ? t.match(new RegExp(`^\\s*(个位|${tensRe}|左边)\\s*(?:也?是|有|为)\\s*(\\d+)`)) : null;
  if (!bare || subject === undefined) return null;
  const d = Number(bare[2]);
  return result((bare[1] !== '左边' || subject >= 10) && digitFn(bare[1]!)(subject) === d, [subject], d);
};

const placeValueClaim = (t: string, subject?: number): PlaceResult | null =>
  singleClaim(t) ?? pairOrBareClaim(t, subject);

export const placeValueSubject = (t: string): number | undefined => {
  const m = t.match(new RegExp(`(\\d+)\\s*的(?:个位|${tensRe}|左边)`));
  return m ? Number(m[1]) : undefined;
};

const tensWord = '(?:十|10)';
const onesWord = '(?:一|1)';

const bundleClaim = (t: string): boolean | null => {
  const inside = t.match(new RegExp(`(\\d+)\\s*(?:里)?面?有\\s*(\\d+)\\s*个\\s*${tensWord}(?:\\s*和\\s*(\\d+)\\s*个\\s*${onesWord})?`));
  if (inside) return Math.floor(Number(inside[1]) / 10) === Number(inside[2])
    && (inside[3] === undefined || Number(inside[1]) % 10 === Number(inside[3]));
  const onesTens = t.match(new RegExp(`(\\d+)\\s*个\\s*${onesWord}\\s*和\\s*(\\d+)\\s*个\\s*${tensWord}\\s*是\\s*(\\d+)`));
  if (onesTens) return Number(onesTens[1]) + Number(onesTens[2]) * 10 === Number(onesTens[3]);
  const tensOnes = t.match(new RegExp(`(\\d+)\\s*个\\s*${tensWord}\\s*和\\s*(\\d+)\\s*个\\s*${onesWord}\\s*是\\s*(\\d+)`));
  if (tensOnes) return Number(tensOnes[1]) * 10 + Number(tensOnes[2]) === Number(tensOnes[3]);
  const groups = t.match(new RegExp(`(\\d+)\\s*个\\s*${tensWord}\\s*是\\s*(\\d+)`));
  return groups ? Number(groups[1]) * 10 === Number(groups[2]) : null;
};

const placeSubject = (t: string, subject?: number): number | undefined => {
  if (subject !== undefined) return subject;
  const named = placeValueSubject(t) ?? t.match(/(\d+)\s*的\s*(?:个位|(?:十|10)位)/)?.[1] ?? t.match(/^(\d+)\s*(?:里)?面有/)?.[1];
  return named === undefined ? undefined : Number(named);
};

const barePlaces = (t: string, subject?: number): boolean | null => {
  const tens = t.match(new RegExp(`(?:${tensRe})上?\\s*是\\s*(\\d+)`));
  const ones = t.match(/个位上?\s*是\s*(\d+)/);
  if (!tens && !ones) return null;
  const n = placeSubject(t, subject);
  if (n === undefined || n < 10) return true;
  return (tens === null || tensDigit(n) === Number(tens[1])) && (ones === null || onesDigit(n) === Number(ones[1]));
};

export const mentionsPlaceValue = (clause: string): boolean =>
  /(?:个位|(?:十|10)位)上?\s*(?:都?是|有|为)\s*[\d零一二三四五六七八九]|[\d零一二三四五六七八九]\s*的(?:个位|(?:十|10)位|左边)\s*(?:都?是|有|为)\s*[\d零一二三四五六七八九]|左边\s*都?是\s*[\d零一二三四五六七八九]|个\s*(?:十|10)|里面有\s*[\d零一二三四五六七八九]\s*个/.test(clause);

export const checkPlaceValue = (t: string, subject?: number): boolean | null => {
  const claim = placeValueClaim(t, subject);
  if (claim) return claim.ok;
  return bundleClaim(t) ?? barePlaces(t, subject) ?? regroupingClaim(t);
};

export const placeValueGroundedDigits = (t: string, allowed: ReadonlySet<number>, subject?: number): number[] => {
  const claim = placeValueClaim(t, subject);
  return claim && claim.ok ? claim.grounded(allowed) : [];
};
