// Shared place-value validator and grounding helper for 个位, 十位, and two-digit 左边 statements.
import { regroupingClaim } from './math-paraphrases';

const tensDigit = (n: number): number => Math.floor(Math.abs(n) / 10) % 10;
const onesDigit = (n: number): number => Math.abs(n) % 10;
const leftDigit = (n: number): number => Number(String(Math.abs(Math.trunc(n)))[0]);

const tens = '(?:十|10)位';

const placeValueClaim = (t: string, subject?: number): { ok: boolean; grounded: (allowed: ReadonlySet<number>) => number[] } | null => {
  const unitsRev = t.match(/(\d+)\s*是\s*(\d+)\s*的个位/);
  if (unitsRev) {
    const [a, b] = [Number(unitsRev[1]), Number(unitsRev[2])];
    return { ok: a === onesDigit(b), grounded: (s) => s.has(b) ? [a] : [] };
  }
  const units = t.match(/(\d+)\s*的个位\s*(?:都?是|有|为)\s*(\d+)/);
  if (units) {
    const [a, b] = [Number(units[1]), Number(units[2])];
    return { ok: onesDigit(a) === b, grounded: (s) => s.has(a) ? [b] : [] };
  }
  const tensRev = t.match(new RegExp(`(\\d+)\\s*是\\s*(\\d+)\\s*的${tens}`));
  if (tensRev) {
    const [a, b] = [Number(tensRev[1]), Number(tensRev[2])];
    return { ok: a === tensDigit(b), grounded: (s) => s.has(b) ? [a] : [] };
  }
  const tensMatch = t.match(new RegExp(`(\\d+)\\s*的${tens}\\s*(?:都?是|有|为)\\s*(\\d+)`));
  if (tensMatch) {
    const [a, b] = [Number(tensMatch[1]), Number(tensMatch[2])];
    return { ok: tensDigit(a) === b, grounded: (s) => s.has(a) ? [b] : [] };
  }
  const left = t.match(/(\d+)\s*的左边\s*(?:也?是|有|为)\s*(\d+)/);
  if (left) {
    const [a, b] = [Number(left[1]), Number(left[2])];
    return { ok: a >= 10 && leftDigit(a) === b, grounded: (s) => s.has(a) ? [b] : [] };
  }
  const pair = t.match(new RegExp(`(\\d+)\\s*和\\s*(\\d+)\\s*(?:的)?(${tens}|左边|个位)\\s*都\\s*是\\s*(\\d+)`));
  if (pair) {
    const [a, b, d] = [Number(pair[1]), Number(pair[2]), Number(pair[4])];
    const fn = pair[3] === '个位' ? onesDigit : pair[3] === '左边' ? leftDigit : tensDigit;
    const valid = (pair[3] !== '左边' || (a >= 10 && b >= 10)) && fn(a) === d && fn(b) === d;
    return { ok: valid, grounded: (s) => s.has(a) && s.has(b) ? [d] : [] };
  }
  const bare = subject !== undefined ? t.match(new RegExp(`^\\s*(个位|${tens}|左边)\\s*(?:也?是|有|为)\\s*(\\d+)`)) : null;
  if (bare && subject !== undefined) {
    const d = Number(bare[2]);
    const fn = bare[1] === '个位' ? onesDigit : bare[1] === '左边' ? leftDigit : tensDigit;
    return { ok: (bare[1] !== '左边' || subject >= 10) && fn(subject) === d, grounded: (s) => s.has(subject) ? [d] : [] };
  }
  return null;
};

export const placeValueSubject = (t: string): number | undefined => {
  const m = t.match(new RegExp(`(\\d+)\\s*的(?:个位|${tens}|左边)`));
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
