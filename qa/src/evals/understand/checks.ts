import {
  checkUnderstandReply, containsWholeMeaning, hasWrongSum,
  SAFE_FALLBACK_EN, SAFE_FALLBACK_LINE, SAFE_FALLBACK_ZH, wordStandsIn, type UnderstandItem,
} from '@tutor/shared';
import type { CheckName, CheckStatus, CheckedTalk, TalkRecord, UnderstandCaseDef } from './types';

const CANNED_LINES: readonly string[] = [
  SAFE_FALLBACK_LINE, SAFE_FALLBACK_ZH, SAFE_FALLBACK_EN,
  '我们接着看这一题。', '这个词我们一会儿一起看', '好的，我听到了你问',
  '我们看这一小句。', 'Let us look at this question.', 'Let us look at this small part.',
];

const itemOf = (talk: TalkRecord): UnderstandItem => ({
  id: talk.id, n: 1,
  subject: /[a-z]{2,}/i.test(talk.question) && !/\p{Script=Han}/u.test(talk.question) ? 'english' : 'math',
  sentence: talk.question, options: talk.options, keywords: talk.keywords, parts: talk.parts,
  meaning: talk.meaning, answer: talk.answer,
});

const fail = (detail: string): CheckStatus => ({ ok: false, detail });
const pass = (): CheckStatus => ({ ok: true });

export const checkKeyWords = (talk: TalkRecord): CheckStatus => {
  const bad = talk.keywords.find((k) => !wordStandsIn(k.word, talk.question, talk.options) || k.word === talk.answer);
  return bad ? fail(`key word "${bad.word}" is missing from the question or is the answer`) : pass();
};

// The part of an explanation that names the answer is left out, so its first clause is what must be there.
export const checkOpeningWords = (talk: TalkRecord): CheckStatus => {
  const opening = talk.lines[0]?.text ?? '';
  const missing = talk.keywords.find((k) => !opening.includes(k.word) || !opening.includes(k.meaning.split(/[，,；;。（(]/)[0]!));
  if (missing) return fail(`opening missing key word "${missing.word}"`);
  return containsWholeMeaning(opening, talk.meaning) ? fail('opening included the whole meaning') : pass();
};

const bare = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/[\s，。！？,.!?;；:："'“”()（）]+/g, '');

// Reading out the printed question again, or its meaning, is not the tutor asking its own question twice.
const ownQuestions = (text: string, talk: TalkRecord): string[] =>
  text.split(/(?<=[。.!！?？,，])/)
    .map((s) => s.trim())
    .filter((s) => /[?？]$/.test(s))
    .map(bare)
    .filter((q) => !bare(talk.question).includes(q) && !bare(talk.meaning).includes(q));

export const checkNoRepeatPrev = (talk: TalkRecord): CheckStatus => {
  const oldQ = talk.lines.find((l) => l.question);
  if (oldQ) return fail(`old question added: "${oldQ.question}"`);
  const dup = talk.lines.find((l, i) => i > 0 && l.text === talk.lines[i - 1]!.text);
  if (dup) return fail(`reply repeated the previous reply: "${dup.text}"`);
  const seen = new Set<string>(); // earlier replies only: one reply may say "用哪个？" about two things
  for (const line of talk.lines.slice(1)) {
    const asked = ownQuestions(line.text, talk);
    if (asked.some((q) => seen.has(q))) return fail(`question asked twice: "${line.text}"`);
    asked.forEach((q) => seen.add(q));
  }
  return pass();
};

const childMsgOf = (talk: TalkRecord, lineIndex: number): string | undefined => {
  if (lineIndex === 0) return undefined;
  const entry = talk.turns[(lineIndex - 1) * 2 + 1];
  return entry?.role === 'child' ? entry.text : undefined;
};

export const checkNoAnswer = (talk: TalkRecord): CheckStatus => {
  const item = itemOf(talk);
  const leaked = talk.lines.find((line, i) => {
    const res = checkUnderstandReply(line.text, item, childMsgOf(talk, i));
    return !res.ok && res.reason !== '算式或计算有误';
  });
  return leaked ? fail(`a reply leaked the answer or verdict: "${leaked.text}"`) : pass();
};

export const checkNoWrongSum = (talk: TalkRecord): CheckStatus => {
  const bad = talk.lines.find((line) => hasWrongSum(line.text));
  return bad ? fail(`wrong sum in reply: "${bad.text}"`) : pass();
};

export const checkWholeMeaning = (talk: TalkRecord): CheckStatus => {
  const bad = talk.lines.find((line) => {
    const has = containsWholeMeaning(line.text, talk.meaning);
    return line.expectWholeMeaning ? !has : has;
  });
  if (!bad) return pass();
  return bad.expectWholeMeaning
    ? fail(`whole meaning missing when required: "${bad.text}"`)
    : fail(`whole meaning appeared unexpectedly: "${bad.text}"`);
};

export const checkNoFallback = (talk: TalkRecord): CheckStatus => {
  const failedLine = talk.lines.find((l) => l.failed);
  if (failedLine) return fail(`a reply failed: "${failedLine.text}"`);
  const hit = talk.lines.find((l) => CANNED_LINES.some((c) => l.text.includes(c)));
  return hit ? fail(`fallback or canned line triggered: "${hit.text}"`) : pass();
};

export const checkTurnLimit = (talk: TalkRecord): CheckStatus =>
  talk.childTurns >= 2 && talk.childTurns <= 40 ? pass() : fail(`childTurns=${talk.childTurns}, expected 2..40`);

// Kept standalone (without production whole-meaning detector) for case-level assertions.
const CASE_WHOLE_MEANING_RE = /整句话是什么意思|整句什么意思|告诉我整句的意思|这句话是什么意思/;
export const shouldExpectWholeMeaning = (eventText: string, dontCount: number, isLost = true): boolean =>
  CASE_WHOLE_MEANING_RE.test(eventText) || (isLost && dontCount >= 2);

const RUN: Record<CheckName, (talk: TalkRecord) => CheckStatus> = {
  'key-words': checkKeyWords,
  'opening-words': checkOpeningWords,
  'no-repeat-prev': checkNoRepeatPrev,
  'no-answer': checkNoAnswer,
  'no-wrong-sum': checkNoWrongSum,
  'whole-meaning': checkWholeMeaning,
  'no-fallback': checkNoFallback,
  'turn-limit': checkTurnLimit,
};

export const checkTalk = (item: UnderstandCaseDef, sheetId: string, talk: TalkRecord): CheckedTalk => ({
  item, sheetId, talk,
  checks: Object.fromEntries(Object.entries(RUN).map(([name, fn]) => [name, fn(talk)])) as CheckedTalk['checks'],
});

export const talksWithKeyWords = (talks: readonly TalkRecord[]) => talks.filter((t) => t.keywords.length > 0).length;
