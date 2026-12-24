// D68 (拍照读题): her answer to a question read from a photo, and whether it is right. Pure. Code decides, never a model:
// options match the printed key, maths follows the calculator, and constrained English fill-ins validate against printed evidence.
import { contextualReply, matchesList, type ListEvidence } from './reading-context';
import { optionIndex, optionText } from './choice';
import { isHelpQuestion } from './help';
import { auxiliaryReplies, passageGrounding, shortPredicate } from './reading-fill-evidence';
import { afterLead, heardLetter, lastGate, letterBlank, letterHelp, mixedReading, ohAgreement, uncertainFill, unhesitated } from './letter-mixed';
import { TRAILING_NAV, whichLetters } from './letter-name';
import { spelledOut } from './letter-spelled';
import { dehesitated, hyphenSpaced, shortNamed, unframed, type MissingLetters } from './letter-clean';
import { collapseSpacedLetters, extractWrongFillCandidate, stripFraming } from './reading-fill-wrong';
import { letterFills } from './reading-mask';
import { answerKeyMatch, norm, normCmp, rightAnswer } from './verify';
import type { Check, Subject } from './types';

type EnglishFillMode = 'context' | 'missing-letters' | 'dialogue' | 'word' | 'phrase';

export type ReadingAnswerSpec =
  | { kind: 'calc'; answer: string; check: Extract<Check, { kind: 'arith' | 'compare' }> }
  | { kind: 'choice'; answer: string; options: readonly string[] }
  | { kind: 'english-fill'; answer: string; accepted: readonly string[]; mode: EnglishFillMode; list?: ListEvidence; pattern?: string; evidence?: string; before?: ReadingAnswerSpec }
  | { kind: 'unresolved' };

export type KeyedReading = {
  sentence?: string;
  options: readonly string[];
  answer: string;
  check?: Check;
  answerSpec?: ReadingAnswerSpec;
};

export type ReadingVerdict = { answer: string; right: boolean; correct: string };
export type ReadingAnswerAssessment =
  | { kind: 'none' }
  | { kind: 'retry'; prompt: string }
  | { kind: 'confirm'; candidate: string; reason: 'ambiguous' | 'negated' | 'uncertain'; letter?: boolean }
  | { kind: 'verdict'; verdict: ReadingVerdict };

const textOf = (option: string) => optionText(option).toLowerCase().trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const names = (said: string, option: string) => {
  const t = textOf(option);
  if (!t) return false;
  return /[a-z0-9]/.test(t) ? new RegExp(`(^|[^a-z'])${escape(t)}($|[^a-z'])`).test(said) : said.includes(t);
};

// The options a sentence names; one inside another named option ("room" in "dining room") does not count.
const namedOptions = (said: string, options: readonly string[]) => {
  const hits = options.filter((o) => names(said, o));
  return hits.filter((o) => !hits.some((p) => p !== o && textOf(p).includes(textOf(o))));
};

const lone = <T>(xs: readonly T[]): T | null => (xs.length === 1 ? xs[0] ?? null : null);

const uniqueNorm = (xs: readonly string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of xs) {
    const t = x.trim();
    const k = norm(t);
    if (k && !seen.has(k)) { seen.add(k); out.push(t); }
  }
  return out;
};

const CJK = /[\u4e00-\u9fff]/;
const AUX = /^(?:do|does|did|don't|doesn't|didn't|am|is|are|isn't|aren't|can|can't|have|has|haven't|hasn't|will|won't|would)$/i;
const POLITE_OFFER = /^(?:(?:sure|yes|of course|ok|okay)[,\s]+)?here you are[.!]?$/i;
const POLITE_EQUIV = ['Sure, here you are.', 'Here you are.', 'Yes, here you are.', 'Of course, here you are.'];
const OPEN_PERSONAL = /\b(?:what(?:'s| is) your name|my name is\s+_{2,}|how old are you|i am\s+_{2,}\s+years old|where are you from|i am from\s+_{2,}|your favou?rite|my favou?rite\b[^_]*_{2,}|what\b[^?]{0,24}\bdo you like\??|who is your (?:best )?friend|my (?:best )?friend is\s+_{2,}|(?:^|[.?!:：]\s*)i (?:like|want|love)\s+_{2,})\b/i;
const FACTUAL_SENSORY = /\b(?:taste|smell|see|hear|touch|feel)\s+with\b|\bwith\s+(?:my|your|our)\s+_{2,}|\bhow many\b|\bwhat day\b|\bwhat colou?r is (?:the|a|an)\b/i;
const HELP_STOP_WORDS = new Set([
  'it', 'this', 'that', 'these', 'those', 'they', 'them', 'the', 'a', 'an',
  'word', 'sentence', 'question', 'one', 'here', 'there',
]);

const singularPlural = (w: string): string[] => {
  const low = w.toLowerCase().trim();
  if (!/^[a-z]{2,}$/.test(low)) return [low];
  const forms = new Set<string>([low]);
  if (low.endsWith('ies') && low.length > 4) forms.add(low.slice(0, -3) + 'y');
  else if (/(?:ches|shes|xes|zes|ses|oes)$/.test(low)) forms.add(low.slice(0, -2));
  else if (low.endsWith('s') && !low.endsWith('ss') && low.length > 3) forms.add(low.slice(0, -1));
  if (low.endsWith('y') && !/[aeiou]y$/.test(low)) forms.add(low.slice(0, -1) + 'ies');
  else if (/(?:ch|sh|x|z|s|o)$/.test(low)) forms.add(low + 'es');
  else forms.add(low + 's');
  return [...forms];
};

const wordBoundaryHas = (haystack: string, needle: string): boolean => {
  const n = norm(needle);
  if (!n) return false;
  return new RegExp(`(^|[^a-z'])${escape(n)}($|[^a-z'])`, 'i').test(norm(haystack));
};

const usableHelpWord = (w?: string): string | null =>
  (w && !HELP_STOP_WORDS.has(w.toLowerCase()) ? w : null);

/** Explicit English word whose meaning she is asking for ("before 是什么意思", "what does before mean?"). */
export const extractMeaningWord = (said: string): string | null => {
  const zh = said.match(/\b([a-zA-Z][a-zA-Z'-]{1,48})\s*(?:这个词)?(?:是?什么意思|啥意思|的意思|意思呀)/);
  if (usableHelpWord(zh?.[1])) return zh![1]!;
  const en = said.match(/what does\s+(?:the\s+word\s+)?["'“‘]?([a-zA-Z][a-zA-Z'-]{1,48})["'”’]?\s+mean/i)
    ?? said.match(/meaning of\s+(?:the\s+word\s+)?["'“‘]?([a-zA-Z][a-zA-Z'-]{1,48})["'”’]?/i);
  return usableHelpWord(en?.[1]);
};

/** Explicit English word whose pronunciation she is asking for ("before 怎么读", "how do you pronounce before?"). */
export const extractPronounceWord = (said: string): string | null => {
  const zh = said.match(/\b([a-zA-Z][a-zA-Z'-]{1,48})\s*(?:这个词)?(?:怎么读|怎么念|读什么|念什么)/);
  if (usableHelpWord(zh?.[1])) return zh![1]!;
  const en = said.match(/(?:how (?:do you|to) (?:read|pronounce|say)|pronounce)\s+(?:the\s+word\s+)?["'“‘]?([a-zA-Z][a-zA-Z'-]{1,48})["'”’]?/i);
  return usableHelpWord(en?.[1]);
};

const isGeneralHelp = (said: string): boolean =>
  Boolean(extractMeaningWord(said) || extractPronounceWord(said))
  || /什么意思|啥意思|意思呀|的意思|不(?:太)?懂|没懂|没明白|听不明白|看不明白|没听懂|没看懂|不明白|不会|不知道|翻译|解释|讲的是什么|怎么(?:做|读|念|写|拼|算)|what.*mean|how (?:do you|to) (?:read|pronounce|say)|pronounce|translate|don['’]?t (?:understand|know|get)|do not understand|confused|can['’]?t understand/i.test(said);

const extractMasks = (sentence: string): { masks: string[]; remainder: string } => {
  const masks: string[] = [];
  // 1. Spaced letter-by-letter spelling masks such as "s o u ____", "o r a n _ e", "s a l _ _", "m _ a t".
  let remainder = sentence.replace(/(^|[^a-zA-Z_])((?:[a-zA-Z]|_+)(?:\s+(?:[a-zA-Z]|_+)){2,})(?=$|[^a-zA-Z_])/g, (full, pre: string, seq: string) => {
    const parts = seq.trim().split(/\s+/);
    const letterCount = parts.filter((p) => /^[a-zA-Z]$/.test(p)).length;
    const blankCount = parts.filter((p) => /^_+$/.test(p)).length;
    const multiBlankCount = parts.filter((p) => /^_{2,}$/.test(p)).length;
    if (letterCount >= 2 && blankCount >= 1 && multiBlankCount <= 1 && letterCount + blankCount === parts.length) {
      masks.push(parts.join(''));
      return `${pre} `;
    }
    return full;
  });
  // 2. Attached spelling masks such as "sou___", "___at", "c___t", "t__gue", "t_ng_e".
  remainder = remainder.replace(/[a-zA-Z_]+/g, (tok) => {
    if (/[a-zA-Z]/.test(tok) && /_/.test(tok)) {
      masks.push(tok);
      return ' ';
    }
    return tok;
  });
  return { masks, remainder };
};

const evidenceContradicts = (evidence: string, fullWord: string, pattern: string, missing: string): boolean =>
  Boolean(evidence) && /[a-z]{3,}/i.test(evidence)
  && !evidence.toLowerCase().includes(fullWord)
  && !evidence.toLowerCase().includes(pattern.toLowerCase())
  && !evidence.toLowerCase().replace(/\s+/g, '').includes(pattern.toLowerCase())
  && !wordBoundaryHas(evidence, missing);

const standaloneBlanks = (text: string): number =>
  (text.match(/_{2,}|\(\s*\)|\[\s*\]/g) ?? []).length;

const isRepeatedAuxBlank = (sentence: string, answer: string): boolean => {
  if (!AUX.test(answer.trim())) return false;
  return /(?:^|[\s:：—\-])_{2,}\s+(?:you|he|she|it|we|they|there)\b[^?]*\?[^_]*(?:yes|no)[,\s]+(?:i|you|he|she|it|we|they)\s+_{2,}/i.test(sentence);
};

const dialoguePrefixVariants = (sentence: string, answer: string): string[] => {
  const out: string[] = [];
  const ynMatch = sentence.match(/(Yes|No)[,\s]+(I|you|he|she|it|we|they)\s+_{2,}/i);
  const yn = ynMatch?.[1];
  const subj = ynMatch?.[2];
  if (yn && subj) {
    const tail = answer.trim().replace(new RegExp(`^(?:${escape(yn)}[,\\s]+)?(?:${escape(subj)}\\s+)?`, 'i'), '').trim();
    const base = tail && AUX.test(tail) ? tail : answer.trim();
    out.push(base, `${subj} ${base}`, `${yn}, ${subj} ${base}`, `${yn} ${subj} ${base}`);
  }
  const poss = sentence.match(/\b(my|your|his|her|our|their)\s+_{2,}/i)?.[1];
  if (poss) out.push(`${poss} ${answer.trim()}`);
  const clause = sentence.match(/(?:^|[.?!:：]\s*)([A-Z][a-z]+(?:\s+[a-z']+){1,5})\s+_{2,}/)?.[1];
  if (clause && !/^(?:Yes|No)$/i.test(clause)) out.push(`${clause} ${answer.trim()}`);
  return out;
};

const supportedExtras = (
  answer: string,
  baseAccepted: readonly string[],
  extra: readonly string[],
  polite = false,
): string[] => {
  const baseNorms = new Set(baseAccepted.map(norm));
  const answerWords = norm(answer).split(' ').filter(Boolean);
  return extra.filter((e) => {
    const ne = norm(e);
    if (!ne) return false;
    if (baseNorms.has(ne)) return true;
    if (baseNorms.has(ne.replace(/^(?:a|an|the|my|your|his|her)\s+/i, ''))) return true;
    if (polite && POLITE_OFFER.test(e)) return true;
    const words = ne.replace(/^(?:a|an|the|my|your|his|her)\s+/i, '').split(' ').filter(Boolean);
    const parts = norm(answer).split(' and ');
    if (parts.length > 1 && ne.split(' and ').sort().join(' and ') === [...parts].sort().join(' and ')) return true;
    return words.length === answerWords.length && words.every((w, i) => singularPlural(answerWords[i]!).includes(w));
  });
};

type BuildEnglishFillInput = {
  subject: Subject;
  kind: string;
  sentence: string;
  options: readonly string[];
  answer: string;
  accepted?: readonly string[];
  evidence?: string;
};

/** Validate a constrained English fill-in against its printed pattern, dialogue or passage. Never keeps speculative keys. */
export const buildEnglishFillSpec = (input: BuildEnglishFillInput): ReadingAnswerSpec => {
  if (input.subject !== 'english' || input.kind !== 'fill' || input.options.length > 0) return { kind: 'unresolved' };
  const answer = input.answer.trim();
  if (answer.length > 120 || CJK.test(answer) || (answer && !/[a-zA-Z]/.test(answer))) return { kind: 'unresolved' };
  const extra = (input.accepted ?? []).map((x) => x.trim()).filter((x) => x && !CJK.test(x) && /[a-zA-Z]/.test(x));
  const evidence = (input.evidence ?? '').trim();

  // 1. Missing-letter spelling fill (attached like sou___ / t__gue, or spaced like s o u ____ / o r a n _ e / s a l _ _)
  // Allow at most one context blank in a follow-up clue sentence ("Have some more ____, please.").
  const { masks, remainder } = extractMasks(input.sentence);
  if (!answer && masks.length) return { kind: 'unresolved' };
  if (masks.length > 1) return { kind: 'unresolved' };
  if (masks.length === 1 && masks[0]) {
    if (standaloneBlanks(remainder) > 1) return { kind: 'unresolved' };
    const clean = answer.toLowerCase().replace(/[^a-z]/g, '');
    const fills = letterFills(input.sentence, masks[0], answer, evidence);
    const fitting = fills.filter((f) => !evidenceContradicts(evidence, f.word, f.pattern, f.missing));
    if (!fitting.length) return { kind: 'unresolved' };
    const specOf = (from: typeof fills, forms: readonly string[]) => ({
      kind: 'english-fill' as const, mode: 'missing-letters' as const, answer, pattern: from[0]!.pattern, ...(evidence ? { evidence } : {}),
      accepted: uniqueNorm([answer, clean, ...forms, ...extra.filter((e) => forms.includes(e.toLowerCase().replace(/[^a-z]/g, '')))]),
    });
    const spec = specOf(fills, fills.flatMap((f) => [f.word, f.missing, ...(f.joined ?? [])]));
    const run = fitting.filter((f) => f.asRun);
    const before = run.length ? specOf(run, run.flatMap((f) => [f.word, f.missing])) : { kind: 'unresolved' as const };
    return fills.every((f) => f.asRun) ? spec : { ...spec, before };
  }

  // 2. Reject unrelated multi-blank questions unless it is a repeated auxiliary context blank.
  const blanks = standaloneBlanks(remainder);
  const repeatedAux = blanks >= 2 && isRepeatedAuxBlank(input.sentence, answer);
  if (blanks >= 2 && !repeatedAux) return { kind: 'unresolved' };

  // 3. Reject open personal/subjective prompts ("What is your name? My name is ___.") when not grounded in a printed passage.
  const hasThirdPersonPassage = /\b(?!(?:What|Where|When|Who|Which|Why|How|This|That|These|Those|There|Here|My|Your|His|Her|Our|Their|She|He|It|They|We)\b)[A-Z][a-z]{1,}\s+(?:likes?|has|is|washes|eats|plays|lives)\b/.test(input.sentence);
  if (OPEN_PERSONAL.test(input.sentence) && !hasThirdPersonPassage) return { kind: 'unresolved' };

  const context = contextualReply(input.sentence, answer);
  if (context) return { kind: 'english-fill', mode: 'context', answer: answer || context.accepted[0]!, ...context };
  if (!answer) return { kind: 'unresolved' };

  // 4. Dialogue / auxiliary short answer / polite reply
  const isDialogue = /\?/.test(input.sentence) || /(?:^|\s)[A-Z][a-z]{0,12}\s*[:：]/.test(input.sentence) || /(?:Yes|No),\s*(?:I|you|he|she|it|we|they)\s+_{2,}/i.test(input.sentence);
  const prefixVariants = dialoguePrefixVariants(input.sentence, answer);
  const auxReplies = auxiliaryReplies(input.sentence, answer);
  if (auxReplies) {
    if (!auxReplies.length) return { kind: 'unresolved' };
    const base = uniqueNorm([answer, ...auxReplies]);
    const accepted = uniqueNorm([...base, ...extra.filter((value) => base.some((known) => norm(known) === norm(value)))]);
    return { kind: 'english-fill', mode: 'dialogue', answer, accepted, ...(evidence ? { evidence } : {}) };
  }
  if (isDialogue && POLITE_OFFER.test(answer)) {
    const base = uniqueNorm([answer, ...POLITE_EQUIV]);
    const accepted = uniqueNorm([...base, ...supportedExtras(answer, base, extra, true)]);
    return { kind: 'english-fill', mode: 'dialogue', answer, accepted, ...(evidence ? { evidence } : {}) };
  }
  const hasPassageContext = input.sentence.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean).length >= 2;
  const grounding = passageGrounding(input.sentence);
  const ground = grounding?.source ?? input.sentence;
  const predicate = grounding?.predicate ? shortPredicate(answer) : answer;
  // A recognized question asks for the whole object/predicate, not an incidental word within it.
  if (grounding?.source) {
    const objectWords = norm(ground).split(' ');
    const keyWords = norm(predicate).split(' ');
    if (objectWords.length !== keyWords.length || !keyWords.every((word, i) => singularPlural(word).includes(objectWords[i] ?? ''))) return { kind: 'unresolved' };
  }
  const answerWords = norm(predicate).split(' ').filter(Boolean);
  // 5. Passage / reading comprehension word or phrase grounded in printed text
  if (answerWords.length === 1 && answerWords[0]) {
    const forms = singularPlural(answerWords[0]);
    const groundedInSentence = forms.some((f) => wordBoundaryHas(ground, f));
    const groundedInEvidence = evidence ? forms.some((f) => wordBoundaryHas(evidence, f)) && wordBoundaryHas(ground, evidence) : false;
    if (groundedInSentence || groundedInEvidence) {
      const base = uniqueNorm([answer, ...forms, ...prefixVariants]);
      const accepted = uniqueNorm([...base, ...supportedExtras(answer, base, extra)]);
      return { kind: 'english-fill', mode: 'word', answer, accepted, ...(evidence ? { evidence } : {}) };
    }
  }
  if (hasPassageContext && answerWords.length >= 2 && answerWords.length <= 8) {
    const keyWords = answerWords;
    const sourceWords = norm(ground).split(' ').filter(Boolean);
    const grounded = keyWords.length > 0 && sourceWords.some((_, start) => keyWords.every((w, i) => singularPlural(w).includes(sourceWords[start + i] ?? '')));
    if (grounded) {
      const verbForms = grounding?.predicate && answerWords[0] ? singularPlural(answerWords[0]).map((verb) => [verb, ...answerWords.slice(1)].join(' ')) : [];
      const base = uniqueNorm([answer, predicate, ...verbForms, ...prefixVariants]);
      const accepted = uniqueNorm([...base, ...supportedExtras(predicate, base, extra)]);
      return { kind: 'english-fill', mode: 'phrase', answer, accepted, ...(evidence ? { evidence } : {}) };
    }
  }
  // 6. Standard single-response factual/sensory dialogue (e.g. "What do you taste with? I taste with my ___." -> "tongue")
  if (isDialogue && blanks === 1 && FACTUAL_SENSORY.test(input.sentence) && answerWords.length >= 1 && answerWords.length <= 8) {
    const forms = answerWords.length === 1 && answerWords[0] ? singularPlural(answerWords[0]) : [];
    const base = uniqueNorm([answer, ...forms, ...prefixVariants]);
    const accepted = uniqueNorm([...base, ...supportedExtras(answer, base, extra)]);
    return { kind: 'english-fill', mode: 'dialogue', answer, accepted, ...(evidence ? { evidence } : {}) };
  }
  return { kind: 'unresolved' };
};

const hasCompetingGuesses = (said: string, accepted: readonly string[] = []): boolean => {
  if (accepted.some((a) => norm(a) === norm(said))) return false;
  if (/([a-zA-Z0-9\u4e00-\u9fff]+)\s*(?:还是|或者|和)\s*([a-zA-Z0-9\u4e00-\u9fff]+)/.test(said) && !accepted.some((a) => /和/.test(a))) return true;
  if (/\b([a-zA-Z0-9']+)\s+(?:or|and)\s+([a-zA-Z0-9']+)\b/i.test(said) && !accepted.some((a) => /\b(?:or|and)\b/i.test(a))) return true;
  return false;
};

const isNegatedGuess = (said: string, accepted: readonly string[] = []): boolean => {
  if (accepted.some((a) => norm(a) === norm(said))) return false;
  if (/(?:不是|不选|不要选|不要|不填|不写|不对|不应该填|不能填)\s*[a-zA-Z0-9\u4e00-\u9fff]/i.test(said)) return true;
  const negMarkers = [/\bno[,\s]+[a-z]/i, /\bnot\b/i, /\bnever\b/i, /\bdon['’]?t\b/i, /\bdoesn['’]?t\b/i, /\bdidn['’]?t\b/i, /\bisn['’]?t\b/i, /\baren['’]?t\b/i, /\bcan['’]?t\b/i, /\bwon['’]?t\b/i];
  for (const re of negMarkers) {
    if (re.test(said) && !accepted.some((a) => re.test(a))) return true;
  }
  return false;
};

const INTERROGATIVE_START = /^(?:do|does|did|is|are|can|what|where|when|who|which|why|how)$/;

const isQuestionEcho = (q: KeyedReading, said: string, accepted: readonly string[]): boolean => {
  if (!q.sentence) return false;
  const ns = norm(said);
  const sWords = ns.split(' ').filter(Boolean);
  if (sWords.length < 2 || ns.length < 4) return false;
  if (accepted.some((a) => norm(a) === ns)) return false;
  const nq = norm(q.sentence.replace(/_+/g, ' '));
  if (nq.includes(ns)) return true;
  if (q.sentence.includes('?') && sWords.length >= 3
    && (/[?？]$/.test(said.trim()) || INTERROGATIVE_START.test(sWords[0] ?? ''))) {
    if (nq.includes(sWords.slice(0, 3).join(' '))) return true;
  }
  return false;
};

const matchAcceptedIn = (spec: Extract<ReadingAnswerSpec, { kind: 'english-fill' }>, said: string): string | null => {
  if (spec.list) return matchesList(spec.list, said) ? spec.answer : null;
  const allowPair = spec.mode === 'missing-letters';
  const collapsed = collapseSpacedLetters(said, allowPair);
  const { core: rawCore } = stripFraming(said);
  const core = collapseSpacedLetters(rawCore, allowPair);
  const coreNoArticle = core.replace(/^(?:a|an|the)\s+/i, '');
  const variants = uniqueNorm([said, collapsed, rawCore, core, coreNoArticle]);
  const sorted = [...spec.accepted].sort((a, b) => b.length - a.length);
  for (const cand of sorted) {
    if (variants.some((v) => norm(v) === norm(cand))) return cand;
  }
  const hasCjk = CJK.test(said);
  const coreWords = norm(coreNoArticle).split(' ').filter(Boolean);
  for (const cand of sorted) {
    const n = norm(cand);
    if (!n) continue;
    if (n.length === 1) {
      const engWords = core.match(/[a-zA-Z']+/g) ?? [];
      if (engWords.length === 1 && norm(engWords[0] ?? '') === n) return cand;
      continue;
    }
    // Chinese framing may surround a complete phrase; additional English content must not be discarded.
    if (n.includes(' ')) {
      const english = core.match(/[a-zA-Z']+/g)?.join(' ') ?? '';
      if (hasCjk && norm(english) === n) return cand;
      continue;
    }
    // Single-word accepted answer: only match when it is the sole English content word (with optional determiner/possessive or Chinese framing), never plucked from juxtaposed multi-word guesses ("apple orange").
    const engTokens = core.match(/[a-zA-Z']+/g) ?? [];
    const strippedEng = engTokens.length === 2 && /^(?:a|an|the|my|your|his|her|its|our|their|some)$/i.test(engTokens[0] ?? '')
      ? [engTokens[1]!]
      : engTokens;
    if ((hasCjk ? strippedEng.length === 1 : coreWords.length <= 2 && strippedEng.length === 1) && norm(strippedEng[0] ?? '') === n) return cand;
  }
  return null;
};

const hasClearContextAnswer = (text: string, accepted: readonly string[]) => {
  const core = stripFraming(text.replace(/^(?:没错|非常|我说|我认为)[，,、 ]*/, '')).core;
  if (!CJK.test(core)) return true;
  // A dictated complete sentence can follow several fragments of Chinese coaching.
  // Never discard a trailing alternative, a denial, or a choice between candidates.
  const dictation = core.match(/^([\p{Script=Han}，,、\s]+的)\s+(I have\s+.+)$/iu);
  if (!dictation || /[不没無无非错或还也猜选]/.test(dictation[1]!)) return false;
  return accepted.some(candidate => norm(candidate) === norm(dictation[2]!));
};

/** Her answer in what she said: the one option she names, a lone number/sign for maths, or a validated English fill-in;
 *  null when there is none, she is asking for help, or the utterance is negated / competing guesses. */
export const answerIn = (q: KeyedReading, said: string, letters: Letters = letterBlank(q)): string | null => {
  if (q.answerSpec?.kind === 'english-fill' && q.answerSpec.mode === 'context') {
    const text = answerAfterPrompt(q, said);
    const { accepted } = q.answerSpec;
    // Lists validate their own bilingual restarts. A word must stand alone after known framing.
    if (!q.answerSpec.list && !hasClearContextAnswer(text, accepted)) return null;
    if (isGeneralHelp(text) || isHelpQuestion(text) || isNegatedGuess(text, accepted) || isQuestionEcho(q, text, accepted)) return null;
    return matchAcceptedIn(q.answerSpec, text);
  }
  if (q.options.length) {
    const k = optionIndex(said, q.options);
    if (k >= 0) return q.options[k] ?? null;
    if (isHelpQuestion(said) || isGeneralHelp(said)) return null; // "what does X mean?" asks, D29
    if (hasCompetingGuesses(said, q.options) || isNegatedGuess(said, q.options)) return null;
    return lone(namedOptions(said.toLowerCase(), q.options));
  }
  if (q.check?.kind === 'arith') {
    if (isGeneralHelp(said) || hasCompetingGuesses(said) || isNegatedGuess(said)) return null;
    return lone(said.match(/\d+/g) ?? []);
  }
  if (q.check?.kind === 'compare') {
    if (isGeneralHelp(said) || hasCompetingGuesses(said) || isNegatedGuess(said)) return null;
    return normCmp(said);
  }
  if (q.answerSpec?.kind === 'english-fill') {
    if (isGeneralHelp(said) || letterHelp(letters ?? undefined, said)) return null;
    if (hasCompetingGuesses(said, q.answerSpec.accepted) || isNegatedGuess(said, q.answerSpec.accepted)) return null;
    if (isQuestionEcho(q, said, q.answerSpec.accepted)) return null;
    const hit = matchAcceptedIn(q.answerSpec, said);
    if (hit !== null) return hit;
    const wrong = extractWrongFillCandidate(q.answerSpec, said, letters ?? undefined);
    return wrong && !wrong.uncertain ? wrong.candidate : null;
  }
  return null;
};

/** Right or wrong against the key; null when there is no key or no answer. */
export const judgeReading = (q: KeyedReading, heard: string): ReadingVerdict | null => {
  const answer = hyphenSpaced(q, heard);
  if (!q.answer.trim() || !answer.trim()) return null;
  if (q.check?.kind === 'arith' || q.check?.kind === 'compare') {
    if (isNegatedGuess(answer) || hasCompetingGuesses(answer)) {
      return { answer: answer.trim(), right: false, correct: q.answer };
    }
    return { answer: answer.trim(), right: rightAnswer({ answer: q.answer, check: q.check }, answer), correct: q.answer };
  }
  if (q.answerSpec?.kind === 'english-fill') {
    const spec = q.answerSpec;
    if (spec.mode === 'context') {
      const hit = answerIn(q, answer);
      return hit ? { answer: hit, right: true, correct: spec.answer } : null;
    }
    if (isNegatedGuess(answer, spec.accepted) || hasCompetingGuesses(answer, spec.accepted)) {
      return { answer: answer.trim(), right: false, correct: spec.answer };
    }
    const matched = matchAcceptedIn(spec, answer);
    if (matched !== null) return { answer: matched, right: true, correct: spec.answer };
    const clean = collapseSpacedLetters(stripFraming(answer).core, spec.mode === 'missing-letters') || answer.trim();
    return { answer: clean, right: answerKeyMatch(clean, spec.answer, spec.accepted), correct: spec.answer };
  }
  const [mine, key] = [optionIndex(answer, q.options), optionIndex(q.answer, q.options)];
  const correct = key >= 0 ? q.options[key] ?? q.answer : q.answer;
  if (isNegatedGuess(answer, q.options) || hasCompetingGuesses(answer, q.options)) {
    return { answer: answer.trim(), right: false, correct };
  }
  const picked = q.options[mine];
  if (picked !== undefined) return { answer: picked, right: key >= 0 ? mine === key : answerKeyMatch(picked, q.answer), correct };
  return { answer: answer.trim(), right: answerKeyMatch(answer, correct), correct };
};

/** Her reply as every letter rule reads it: right as said (also before a trailing "next") it stays whole, else
 *  its hesitations go. Other blanks and questions are left alone. */
export const cleanReply = (q: KeyedReading, said: string, letters: Letters = letterBlank(q)): string => {
  if (!letters || isRight(assessed(q, said, null))) return said;
  const stem = said.replace(TRAILING_NAV, '');
  if (isRight(assessed(q, stem, null))) return stem;
  // "um" can be the missing letters of the very word she hesitates before ("um, drum", T113).
  const word = dehesitated(said);
  return word !== said && isRight(assessed(q, word, letters)) ? word : unhesitated(said, letters);
};

// A separate Chinese prompt from the adult followed by a complete English answer.
export const answerAfterPrompt = (q: KeyedReading, said: string, letters: Letters = letterBlank(q)): string => {
  const text = said.trim();
  const tail = text.match(/^[^a-z]*回答是什么[?？]\s*([a-z -]+[。.!]?)$/i)?.[1];
  if (tail && q.answerSpec?.kind === 'english-fill' && !isGeneralHelp(text)
    && q.answerSpec.accepted.some(value => norm(value) === norm(tail))) return tail;
  return afterLead(letters ?? undefined, cleanReply(q, text, letters), matchAcceptedIn);
};

// null: read the reply without any letter rule, as main does.
type Letters = MissingLetters | null | undefined;

const isRight = (a: ReadingAnswerAssessment) => a.kind === 'verdict' && a.verdict.right;

/** The reading without any letter rule, which is main's. */
export const readAsMain = (q: KeyedReading, said: string) => assessed(q, said, null);

/** Whether a letter blank's whole reply is right; other blanks are read as main reads them. */
export const rightReading = (q: KeyedReading, said: string) => Boolean(letterBlank(q)) && isRight(assessReadingAnswer(q, said));

/** Unified assessment used across voice, text and mistake recording: confirms ambiguous/negated/uncertain answers before recording a miss.
 *  What is right without the letter rules always wins; anything wrong in a letter blank passes the last gate. */
export const assessReadingAnswer = (q: KeyedReading, heard: string): ReadingAnswerAssessment => {
  const said = hyphenSpaced(q, heard);
  const letters = letterBlank(q);
  const plain = letters && assessed(q, said, null);
  if (plain && isRight(plain)) return plain;
  const read = lastGate(letters, said, assessed(q, said, letters ?? null));
  // The letter reading comes first; only where it finds nothing right does main's question stand.
  const a = letters && !holdsRight(q, read) ? askedRight(q, said) ?? read : read;
  if (holdsRight(q, a)) return a;
  // The older reading decides first so an unresolved blank stays ungraded; shortNamed runs on it, or here if none.
  return asWholeRun(q, said) ?? (letters && a.kind === 'confirm' && a.letter && shortNamed(said) ? whichLetters(letters) : a);
};

/** Reading the word without the a or I beside it only adds right answers (T113). Anything else is read against the
 *  whole printed run, as before; undefined where that is the only reading. */
export const asWholeRun = (q: KeyedReading, said: string): ReadingAnswerAssessment | undefined => {
  const before = q.answerSpec?.kind === 'english-fill' ? q.answerSpec.before : undefined;
  if (!before) return undefined;
  return before.kind === 'unresolved' ? { kind: 'none' } : assessReadingAnswer({ ...q, answerSpec: before }, said);
};

const holdsRight = (q: KeyedReading, a: ReadingAnswerAssessment) => isRight(a)
  || (a.kind === 'confirm' && a.reason !== 'ambiguous' && Boolean(judgeReading(q, a.candidate)?.right));

// Her words as main asks them back, when what it asks is right.
const askedAs = (q: KeyedReading, said: string): ReadingAnswerAssessment | undefined => {
  const a = assessed(q, said, null);
  if (a.kind === 'confirm' && holdsRight(q, a)) return a;
  // A question mark inside her reply ("a pple? right") is tried too: the marks and the framing then come off.
  const forms = [said, unframed(said.replace(/[.!?。！？]+/g, ' ').trim(), letterBlank(q))];
  const words = forms.map((f) => f.replace(/[.!?。！？\s]+$/, '')).find((f) => judgeReading(q, f)?.right);
  return (a.kind === 'confirm' || a.kind === 'verdict') && words
    ? { kind: 'confirm', candidate: words, reason: 'uncertain' } : undefined;
};

/** The question to ask back about words the key accepts but the reading would record as a mistake or drop ("ice
 *  cream", "cat S", "a pple"): main's own question where it has one. Her hesitations are set aside first; the words
 *  as heard are tried next, since taking one out may leave words main cannot read. A word she spelled is asked about
 *  letter by letter. */
export const askedRight = (q: KeyedReading, said: string): ReadingAnswerAssessment | undefined =>
  spelledOut(letterBlank(q), hyphenSpaced(q, said)) ?? askedAs(q, cleanReply(q, said)) ?? askedAs(q, said);

const assessed = (q: KeyedReading, said: string, letters: Letters): ReadingAnswerAssessment => {
  const trimmed = answerAfterPrompt(q, hyphenSpaced(q, said), letters);
  if (!trimmed) return { kind: 'none' };
  if (q.options.length && optionIndex(trimmed, q.options) >= 0) {
    const v = judgeReading(q, trimmed);
    return v ? { kind: 'verdict', verdict: v } : { kind: 'none' };
  }
  if (isGeneralHelp(trimmed) || letterHelp(letters ?? undefined, trimmed)) return { kind: 'none' };
  if (ohAgreement(letters ?? undefined, trimmed)) return { kind: 'none' }; // nothing is asked about, so nothing to agree to
  if (q.answerSpec?.kind === 'english-fill' && q.answerSpec.mode === 'context') {
    const spec = q.answerSpec;
    if (isNegatedGuess(trimmed, spec.accepted) || isQuestionEcho(q, trimmed, spec.accepted)) return { kind: 'none' };
    const verdict = judgeReading(q, trimmed);
    if (verdict) return { kind: 'verdict', verdict };
    return { kind: 'retry', prompt: spec.list ? 'Can you tell me all the items together?' : 'Can you check the clues and try again?' };
  }
  return assessedReply(q, trimmed, letters);
};

const assessedReply = (q: KeyedReading, trimmed: string, letters: Letters): ReadingAnswerAssessment => {
  const accepted = q.answerSpec?.kind === 'english-fill' ? q.answerSpec.accepted : q.options;
  if (hasCompetingGuesses(trimmed, accepted)) return { kind: 'confirm', candidate: trimmed, reason: 'ambiguous' };
  if (isNegatedGuess(trimmed, accepted)) return { kind: 'confirm', candidate: trimmed, reason: 'negated' };
  if (isQuestionEcho(q, trimmed, accepted)) return { kind: 'none' };
  const found = answerIn(q, trimmed, letters);
  const verdict = found === null ? null : judgeReading(q, found);
  const named = verdict?.right ? undefined : mixedReading(letters ?? undefined, trimmed, found, (english) => assessReadingAnswer(q, english)) ?? heardLetter(letters ?? undefined, trimmed, found);
  if (named) return named;
  if (found !== null) return verdict ? { kind: 'verdict', verdict } : { kind: 'none' };
  if (q.answerSpec?.kind === 'english-fill') {
    const wrong = extractWrongFillCandidate(q.answerSpec, trimmed, letters ?? undefined);
    if (wrong?.uncertain) return uncertainFill(letters ?? undefined, wrong.candidate);
  }
  return { kind: 'none' };
};
