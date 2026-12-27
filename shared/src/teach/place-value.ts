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

export const mentionsPlaceValue = (clause: string): boolean =>
  /(?:个位|(?:十|10)位)\s*(?:都?是|有|为)\s*[\d零一二三四五六七八九]|[\d零一二三四五六七八九]\s*的(?:个位|(?:十|10)位|左边)\s*(?:都?是|有|为)\s*[\d零一二三四五六七八九]|左边\s*都?是\s*[\d零一二三四五六七八九]/.test(clause);

export const checkPlaceValue = (t: string, subject?: number): boolean | null => {
  const claim = placeValueClaim(t, subject);
  if (claim) return claim.ok;
  return regroupingClaim(t) === true ? true : null;
};

export const placeValueGroundedDigits = (t: string, allowed: ReadonlySet<number>, subject?: number): number[] => {
  const claim = placeValueClaim(t, subject);
  return claim && claim.ok ? claim.grounded(allowed) : [];
};
