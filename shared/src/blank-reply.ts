// T112: linear-time reader turning any spoken/typed reply on a letter blank into one non-verdict kind. Pure.
import { blankHasAgree, isAgreementTokens, missingHasO } from './blank-agree';
import { fittingGap } from './blank-fills';
import {
  isFiller, isPlainToken, isSingleNo, norm, parseReply, setsOf, stripEdges,
  type BlankInfo, type BlankSets, type Parsed,
} from './blank-parse';
import { exactRight, findRight } from './blank-right';
import {
  areHomophones, BARE_SKIP_RE, EN_AGREE_WORDS, EN_NO_WORDS, EN_RIGHT_TAILS, EN_YES_WORDS,
  HELP_RE, letterOf, MAX_NON_RIGHT_WORDS, NAV_REPEAT_RE, NAV_SKIP_RE, PURE_LETTER_NAMES,
  UH_HUH_RE, ZH_ASKS_RE, ZH_FRAMING_RE, ZH_NO_RE, ZH_YES_RE,
} from './blank-words';
import { isHelpQuestion } from './help';

export { setsOf } from './blank-parse';

export type BlankReply =
  | { kind: 'right'; answer: string }
  | { kind: 'letters'; letters: string; plain?: boolean; asking?: boolean }
  | { kind: 'yes'; letters?: string }
  | { kind: 'no'; letters?: string }
  | { kind: 'sounds' | 'asking' | 'skip' | 'repeat' | 'help' | 'unclear' };

const WHY_Q_RE = /\bwhy\s+(?:not|is|are|was|were|do|does|did|can|could|should|would)\b/i;
const ZH_LEAD_NO_RE = /^(?:(?:不|不是|不对)[，,、。!！]+|(?:不是|不对)\s*(?=是))/;

const isQuestionEcho = (blank: BlankInfo, said: string): boolean => {
  const ns = blank.sentence ? norm(said) : '';
  if (ns.length < 4 || ns.split(' ').filter(Boolean).length < 2) return false;
  if (blank.accepted.some((a) => norm(a) === ns)) return false;
  return norm(blank.sentence!.replace(/_+/g, ' ')).includes(ns);
};

const readLetters = (core: readonly string[], size: number): string | null => {
  if (!core.length || core.length > MAX_NON_RIGHT_WORDS) return null;
  const mapped = core.map(letterOf);
  if (!mapped.every((c): c is string => Boolean(c))) return null;
  if (size === 1 && new Set(mapped).size === 1) return mapped[0]!;
  if (size > 1 && mapped.length === size) return mapped.join('');
  return null;
};

const isHomophone = (core: readonly string[], sets: BlankSets): boolean => {
  if (core.length === 1) return sets.readings.some((r) => areHomophones(core[0]!, r.word));
  if (!core.every(isPlainToken)) return false;
  const word = core.join('');
  return Boolean(word) && sets.readings.some((r) => areHomophones(word, r.word));
};

const isWhyHelp = (p: Parsed, rightCore: readonly string[], sets: BlankSets): boolean => {
  if (WHY_Q_RE.test(p.raw) || p.zhRuns.some((r) => /为什么/.test(r))) return true;
  const coreWhy = p.core.length > 0 && p.core.every((t) => t === 'why');
  const rightWhy = rightCore.length > 0 && rightCore.every((t) => t === 'why');
  if (coreWhy || rightWhy) {
    return !(p.hasFraming || p.tokens.length > rightCore.length) && !sets.missingLetters.has('y');
  }
  const allLetters = p.core.length > 1 && p.core.every((t) => Boolean(letterOf(t)));
  return !allLetters && p.tokens.includes('why') && isHelpQuestion(p.raw);
};

const asksWord = (p: Parsed, sets?: BlankSets): boolean => {
  if (!(p.hasQ || ZH_ASKS_RE.test(p.raw))) return false;
  const joined = p.core.join(' ');
  const isWord = EN_YES_WORDS.has(joined) || joined === 'right';
  if (!isWord) return false;
  return !(sets && p.tokens.length === 1 && sets.wholeSpellings.has(p.tokens[0]!));
};

const readNoRest = (blank: BlankInfo, rest: string): BlankReply => {
  const sub = readBlankReply(blank, rest);
  if (sub.kind === 'right') return sub;
  if ((sub.kind === 'letters' || sub.kind === 'yes') && sub.letters) return { kind: 'no', letters: sub.letters };
  return { kind: 'no' };
};

const isWrongZh = (tok: string): boolean => EN_NO_WORDS.has(tok) || ZH_NO_RE.test(tok) || tok === '错了';

const classifyYesNo = (p: Parsed, sets: BlankSets, blank: BlankInfo): BlankReply | null => {
  if (p.raw.replace(/[.!。！？\s]+$/g, '') === 'maybe') return { kind: 'unclear' };
  const ohLead = p.tokens[0] === 'oh' && p.tokens.length > 1 && !missingHasO(sets);
  const yesTokens = ohLead ? p.tokens.slice(1) : p.tokens;
  if (!p.hasRefusal && isAgreementTokens(yesTokens, sets)) {
    const unsure = p.hasQ || p.hasHesitation || ZH_ASKS_RE.test(p.raw) || (ohLead && blankHasAgree(sets));
    return { kind: unsure ? 'asking' : 'yes' };
  }
  if (isSingleNo(p) || (ohLead && yesTokens.length === 1 && yesTokens[0] === 'no')) return { kind: 'no' };
  if (p.hasLeadingNo && !p.hasRefusal) return readNoRest(blank, p.tokens.slice(1).join(' '));
  if (p.tokens.some(isWrongZh)) return { kind: 'no' };
  if (p.tokens.length === 1 && p.tokens[0] === 'right' && p.hasQ) return { kind: 'asking' };
  return null;
};

const readYesWithLetters = (p: Parsed, sets: BlankSets, isQ: boolean): BlankReply | null => {
  const lastTok = p.tokens[p.tokens.length - 1] ?? '';
  const trailingAgree = p.tokens.length > 1 && EN_AGREE_WORDS.has(lastTok) && !sets.plainRight.has(lastTok);
  const hasYes = p.hasLeadingYes || p.hasTrailingYes || trailingAgree;
  if (!hasYes || isQ || p.hasHesitation || p.core.some((t) => NAV_SKIP_RE.test(t))) return null;
  const letters = readLetters(p.core, p.size);
  const expectedLen = p.size > 1 ? p.size : 1;
  if (letters && p.core.length === expectedLen) return { kind: 'yes', letters };
  if (letters && p.size === 1) return { kind: 'letters', letters, plain: p.core.every(isPlainToken) };
  return { kind: 'unclear' };
};

const stripOhBeforeLetter = (p: Parsed, sets: BlankSets): readonly string[] => {
  if (missingHasO(sets) || p.core.length !== 2 || p.core[0] !== 'oh') return p.core;
  const second = p.core[1]!;
  if (second === 'oh' || second === 'o' || !letterOf(second)) return p.core;
  return [second];
};

const readLetterGuess = (p: Parsed, rightCore: readonly string[], sets: BlankSets, isQ: boolean): BlankReply => {
  const core = stripOhBeforeLetter(p, sets);
  const gap = core.length === 1 && !PURE_LETTER_NAMES.has(core[0]!) ? fittingGap(sets.readings, core[0]!) : undefined;
  const letters = gap ?? readLetters(core, p.size);
  if (letters) {
    const plainGap = Boolean(gap) && !p.hasFraming && !p.hasHesitation && p.tokens.length === 1;
    return { kind: 'letters', letters, plain: plainGap || core.every(isPlainToken), ...(isQ ? { asking: true } : {}) };
  }
  const tail = rightCore.length !== p.core.length ? readLetters(rightCore, p.size) : null;
  if (!tail || !sets.missingLetters.has(tail)) return { kind: 'unclear' };
  return { kind: 'letters', letters: tail, plain: rightCore.every(isPlainToken), ...(isQ ? { asking: true } : {}) };
};

const readFallback = (p: Parsed, rightCore: readonly string[], sets: BlankSets, blank: BlankInfo): BlankReply => {
  const isQ = p.hasQ || ZH_ASKS_RE.test(p.raw);
  if (p.tokens.length === 1 && p.tokens[0] === 'right' && p.hasQ) return { kind: 'asking' };
  if (isHomophone(p.core, sets)) return { kind: 'sounds' };
  return classifyYesNo(p, sets, blank)
    ?? readYesWithLetters(p, sets, isQ)
    ?? readLetterGuess(p, rightCore, sets, isQ);
};

const hasUnknownZh = (zhRuns: readonly string[]): boolean =>
  zhRuns.some((r) => !ZH_FRAMING_RE.test(r) && !ZH_YES_RE.test(r) && !ZH_NO_RE.test(r) && !NAV_SKIP_RE.test(r));

const readParsed = (blank: BlankInfo, sets: BlankSets, p: Parsed): BlankReply => {
  const rightCore = stripEdges(p.core, sets.plainRight, EN_RIGHT_TAILS, true).core;
  const rawRight = stripEdges(p.tokens, sets.plainRight, EN_RIGHT_TAILS, true).core;
  if (HELP_RE.test(p.raw) || isWhyHelp(p, rightCore, sets)) return { kind: 'help' };
  if (p.tokens.some((t) => t === '错了')) return { kind: 'no' };
  if (hasUnknownZh(p.zhRuns)) return { kind: 'unclear' };
  if (p.hasRefusal || p.hasLeadingNo) {
    return classifyYesNo(p, sets, blank) ?? { kind: p.hasLeadingYes ? 'unclear' : 'no' };
  }
  if (isQuestionEcho(blank, p.raw) || p.core.length > MAX_NON_RIGHT_WORDS) return { kind: 'unclear' };
  const right = findRight(blank, rightCore, rawRight, sets, p.size, missingHasO(sets));
  if (right && asksWord(p) && sets.wholeSpellings.has(right.toLowerCase())) return { kind: 'unclear' };
  if (right && !asksWord(p, sets)) return { kind: 'right', answer: right };
  return readFallback(p, rightCore, sets, blank);
};

const directRight = (blank: BlankInfo, sets: BlankSets, p: Parsed): BlankReply | null => {
  if (p.hasRefusal || asksWord(p, sets)) return null;
  const hit = exactRight(blank, p.tokens, sets, p.size)
    ?? exactRight(blank, stripEdges(p.tokens, sets.plainRight, EN_RIGHT_TAILS, true).core, sets, p.size);
  return hit ? { kind: 'right', answer: hit } : null;
};

const zhLeadingNo = (blank: BlankInfo, p: Parsed): BlankReply | null => {
  const match = ZH_LEAD_NO_RE.exec(p.raw);
  return match ? readNoRest(blank, p.raw.slice(match[0].length)) : null;
};

const bareEn = (p: Parsed): BlankReply | null =>
  (p.tokens.length === 1 && p.tokens[0] === '嗯' && !p.hasQ ? { kind: 'yes' } : null);

/** Classify any reply on a missing-letter blank into one non-verdict kind. Linear in reply length. */
export const readBlankReply = (blank: BlankInfo, said: string, isTool = false): BlankReply => {
  if (!said.trim() || UH_HUH_RE.test(said)) return { kind: 'unclear' };
  const sets = setsOf(blank);
  const p = parseReply(blank, sets, said);
  if (!p.tokens.length) return { kind: 'unclear' };
  return (NAV_REPEAT_RE.test(p.raw) ? { kind: 'repeat' } : null) // repeat command closes the open letter
    ?? (HELP_RE.test(p.raw) ? { kind: 'help' } : null) // I8: help requests go the ordinary help way
    ?? (!isTool && BARE_SKIP_RE.test(p.raw) ? { kind: 'skip' } : null) // bare next/skip stays a command
    ?? directRight(blank, sets, p) // I6: exact right form (also framed skip/next when it is the blank)
    ?? (NAV_SKIP_RE.test(p.raw) ? { kind: 'skip' } : null) // navigation phrase moves on
    ?? (p.tokens.length === 1 && p.tokens[0] === 'help' ? { kind: 'help' } : null) // I8: bare help fallback
    ?? zhLeadingNo(blank, p) // A3: leading Chinese refusal; read what follows
    ?? bareEn(p) // bare 嗯 without a question mark confirms
    ?? (p.tokens.every(isFiller) ? { kind: 'asking' } : null) // filler-only re-asks the open letter
    ?? readParsed(blank, sets, p); // full rule classification
};
