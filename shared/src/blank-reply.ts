// T112: linear-time reader turning any spoken/typed reply on a letter blank into one non-verdict kind. Pure.
import {
  blankHasAgree, dropSubseq, hasAnyQuestion, hasYesWithOtherFrame, hasZhAsks, hasZhNegation, isAgreementTokens, isZhTagQuestion, missingHasO,
} from './blank-agree';
import { fittingGap } from './blank-fills';
import { readBarePart, readFormatted } from './blank-format';
import {
  isFiller, isPlainToken, isSingleNo, isZh, norm, parseReply, setsOf, stripEdges,
  type BlankInfo, type BlankSets, type Parsed,
} from './blank-parse';
import { exactRight, findRight } from './blank-right';
import {
  areHomophones, BARE_SKIP_RE, EN_AGREE_WORDS, EN_NO_WORDS, EN_RIGHT_TAILS, EN_YES_WORDS,
  HELP_RE, isLetterName, isZhFraming, letterOf, MAX_NON_RIGHT_WORDS, NAV_REPEAT_RE, NAV_SKIP_RE, PURE_LETTER_NAMES,
  UH_HUH_RE, ZH_NO_RE, ZH_YES_RE,
} from './blank-words';
import { isHelpQuestion } from './help';

export { setsOf } from './blank-parse';

export type BlankReply =
  | { kind: 'right'; answer: string }
  | { kind: 'letters'; letters: string; plain?: boolean; asking?: boolean }
  | { kind: 'part'; letters: string; at?: number }
  | { kind: 'yes'; letters?: string }
  | { kind: 'no'; letters?: string }
  | { kind: 'sounds' | 'asking' | 'skip' | 'repeat' | 'help' | 'unclear' };

const WHY_Q_RE = /\bwhy\s+(?:not|is|are|was|were|do|does|did|can|could|should|would)\b/i;
const ZH_LEAD_NO_RE = /^(?:(?:不|不是|不对)[，,、。!！]+|(?:不是|不对)\s*(?=是))/;
const LEAD_NO_STRIP_RE = /^(?:(?:不|不是|不对)[，,、。!！]+|(?:不是|不对)\s*(?=是)|(?:不|no|nope|nah)(?:[，,、。!！\s]+|$))+/i;
const MAX_REPLY_CHARS = 800;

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
  return size > 1 && mapped.length === size ? mapped.join('') : null;
};

const isHomophone = (core: readonly string[], sets: BlankSets): boolean => {
  if (core.length === 1) return sets.readings.some((r) => areHomophones(core[0]!, r.word));
  return core.every(isPlainToken) && Boolean(core.length) && sets.readings.some((r) => areHomophones(core.join(''), r.word));
};

const isWhyHelp = (p: Parsed, rightCore: readonly string[], sets: BlankSets): boolean => {
  if (WHY_Q_RE.test(p.raw) || p.zhRuns.some((r) => /为什么/.test(r))) return true;
  const coreWhy = p.core.length > 0 && p.core.every((t) => t === 'why');
  const rightWhy = rightCore.length > 0 && rightCore.every((t) => t === 'why');
  if (coreWhy || rightWhy) return !(p.hasFraming || p.tokens.length > rightCore.length) && !sets.missingLetters.has('y');
  const allLetters = p.core.length > 1 && p.core.every((t) => Boolean(letterOf(t)));
  return !allLetters && p.tokens.includes('why') && isHelpQuestion(p.raw);
};

const asksWord = (p: Parsed, sets?: BlankSets): boolean => {
  if (!(p.hasQ || hasZhAsks(p.tokens))) return false;
  const joined = p.core.join(' ');
  const isWord = EN_YES_WORDS.has(joined) || joined === 'right';
  return isWord && !(sets && p.tokens.length === 1 && sets.wholeSpellings.has(p.tokens[0]!));
};

const isWrongZh = (tok: string): boolean => EN_NO_WORDS.has(tok) || ZH_NO_RE.test(tok) || tok === '错了';

const readNoRest = (blank: BlankInfo, rest: string): BlankReply => {
  const cleaned = rest.replace(LEAD_NO_STRIP_RE, '').trim();
  if (!cleaned) return { kind: 'no' };
  const sub = readOnce(blank, cleaned);
  if (sub.kind === 'right') return sub;
  return sub.kind !== 'part' && 'letters' in sub && sub.letters ? { kind: 'no', letters: sub.letters } : { kind: 'no' };
};

const classifyYesNo = (p: Parsed, sets: BlankSets, blank: BlankInfo): BlankReply | null => {
  if (p.raw.replace(/[.!。！？\s]+$/g, '') === 'maybe') return { kind: 'unclear' };
  const ohLead = p.tokens[0] === 'oh' && p.tokens.length > 1 && !missingHasO(sets);
  const yesTokens = ohLead ? p.tokens.slice(1) : p.tokens;
  if (!p.hasRefusal && isZhTagQuestion(p.tokens)) return { kind: 'asking' };
  if (!p.hasRefusal && isAgreementTokens(yesTokens, sets)) {
    const unsure = p.hasQ || p.hasHesitation || hasZhAsks(p.tokens) || (ohLead && blankHasAgree(sets));
    return { kind: unsure ? 'asking' : 'yes' };
  }
  if (!p.hasRefusal && !p.hasLeadingNo && hasYesWithOtherFrame(yesTokens, sets)) return { kind: 'asking' };
  if (isSingleNo(p) || (ohLead && yesTokens.length === 1 && yesTokens[0] === 'no')) return { kind: 'no' };
  if (p.hasLeadingNo && !p.hasRefusal) return readNoRest(blank, p.tokens.slice(1).join(' '));
  if (p.tokens.some(isWrongZh)) return { kind: 'no' };
  return p.tokens.length === 1 && p.tokens[0] === 'right' && p.hasQ ? { kind: 'asking' } : null;
};

const readYesWithLetters = (p: Parsed, sets: BlankSets, isQ: boolean): BlankReply | null => {
  const lastTok = p.tokens[p.tokens.length - 1] ?? '';
  const trailingAgree = p.tokens.length > 1 && EN_AGREE_WORDS.has(lastTok) && !sets.plainRight.has(lastTok);
  if (!(p.hasLeadingYes || p.hasTrailingYes || trailingAgree) || isQ || p.hasHesitation) return null;
  if (p.core.some((t) => NAV_SKIP_RE.test(t))) return null;
  const letters = readLetters(p.core, p.size);
  if (!letters) return { kind: 'unclear' };
  if (p.core.length === (p.size > 1 ? p.size : 1)) {
    const rest = dropSubseq(p.tokens, p.core);
    if (!hasZhAsks(rest) && isAgreementTokens(rest, sets)) return { kind: 'yes', letters };
    return { kind: 'letters', letters, plain: p.core.every(isPlainToken), asking: true };
  }
  return p.size === 1 ? { kind: 'letters', letters, plain: p.core.every(isPlainToken) } : { kind: 'unclear' };
};

const stripOhBeforeLetter = (p: Parsed, sets: BlankSets): readonly string[] => {
  if (missingHasO(sets) || p.core.length !== 2 || p.core[0] !== 'oh') return p.core;
  const second = p.core[1]!;
  return second === 'oh' || second === 'o' || !letterOf(second) ? p.core : [second];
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

const namesMissing = (core: readonly string[], sets: BlankSets, size: number): boolean => {
  if (!core.some(isLetterName)) return false;
  const letters = readLetters(core, size);
  return Boolean(letters && sets.missingLetters.has(letters));
};

const readFallback = (p: Parsed, rightCore: readonly string[], sets: BlankSets, blank: BlankInfo): BlankReply => {
  const isQ = p.hasQ || hasZhAsks(p.tokens);
  if (p.tokens.length === 1 && p.tokens[0] === 'right' && p.hasQ) return { kind: 'asking' };
  if (isHomophone(p.core, sets) && !namesMissing(p.core, sets, p.size)) return { kind: 'sounds' };
  return classifyYesNo(p, sets, blank) ?? readYesWithLetters(p, sets, isQ) ?? readLetterGuess(p, rightCore, sets, isQ);
};

const hasUnknownZh = (zhRuns: readonly string[]): boolean =>
  zhRuns.some((r) => !isZhFraming(r) && !ZH_YES_RE.test(r) && !ZH_NO_RE.test(r) && !NAV_SKIP_RE.test(r));

const findNonZhRight = (blank: BlankInfo, p: Parsed, sets: BlankSets): string | null => {
  const nonZh = p.tokens.filter((t) => !isZh(t));
  return findRight(blank, stripEdges(nonZh, sets.plainRight, EN_RIGHT_TAILS, true).core, nonZh, sets, p.size, missingHasO(sets));
};

const readParsed = (blank: BlankInfo, sets: BlankSets, p: Parsed): BlankReply => {
  const rightCore = stripEdges(p.core, sets.plainRight, EN_RIGHT_TAILS, true).core;
  const rawRight = stripEdges(p.tokens, sets.plainRight, EN_RIGHT_TAILS, true).core;
  if (HELP_RE.test(p.raw) || isWhyHelp(p, rightCore, sets)) return { kind: 'help' };
  if (p.tokens.some((t) => t === '错了')) return { kind: 'no' };
  if (hasUnknownZh(p.zhRuns)) {
    const ok = !p.hasRefusal && !p.hasLeadingNo && !hasZhNegation(p.zhRuns)
      && !p.tokens.some(isWrongZh) && !hasAnyQuestion(p.hasQ, p.tokens, p.zhRuns);
    const hit = ok ? findNonZhRight(blank, p, sets) : null;
    return hit ? { kind: 'right', answer: hit } : { kind: 'unclear' };
  }
  if (p.hasRefusal || p.hasLeadingNo) return classifyYesNo(p, sets, blank) ?? { kind: p.hasLeadingYes ? 'unclear' : 'no' };
  if (isQuestionEcho(blank, p.raw) || p.core.length > MAX_NON_RIGHT_WORDS) return { kind: 'unclear' };
  const right = findRight(blank, rightCore, rawRight, sets, p.size, missingHasO(sets));
  if (right && asksWord(p) && sets.wholeSpellings.has(right.toLowerCase())) return { kind: 'unclear' };
  return right && !asksWord(p, sets) ? { kind: 'right', answer: right } : readFallback(p, rightCore, sets, blank);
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

const readOnce = (blank: BlankInfo, said: string, isTool = false): BlankReply => {
  if (said.length > MAX_REPLY_CHARS || !said.trim() || UH_HUH_RE.test(said)) return { kind: 'unclear' };
  const sets = setsOf(blank);
  const p = parseReply(blank, sets, said);
  if (!p.tokens.length) return { kind: 'unclear' };
  return (NAV_REPEAT_RE.test(p.raw) ? { kind: 'repeat' } : null) ?? (HELP_RE.test(p.raw) ? { kind: 'help' } : null)
    ?? (!isTool && BARE_SKIP_RE.test(p.raw) ? { kind: 'skip' } : null) ?? directRight(blank, sets, p)
    ?? (NAV_SKIP_RE.test(p.raw) ? { kind: 'skip' } : null) ?? (p.tokens.length === 1 && p.tokens[0] === 'help' ? { kind: 'help' } : null)
    ?? zhLeadingNo(blank, p) ?? bareEn(p) ?? (p.tokens.every(isFiller) ? { kind: 'asking' } : null)
    ?? (blank.typed ? null : readFormatted(blank, sets, p) ?? readBarePart(sets, p)) ?? readParsed(blank, sets, p);
};

/** Classify any reply on a missing-letter blank into one non-verdict kind. Linear in reply length. */
export const readBlankReply = (blank: BlankInfo, said: string, isTool = false): BlankReply => readOnce(blank, said, isTool);
