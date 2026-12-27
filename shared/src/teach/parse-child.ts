// Pure reader of what the child said: Chinese/Arabic/English numerals, whole-word fillers, ambiguity guards.
// When unsure, returns 'unclear' so the tutor asks again instead of a false right or false wrong.
import { isHelpQuestion } from '../help';
import { chineseToNum } from '../numerals';
import { answerKeyMatch, norm, normCmp, toNum, truthOf } from '../verify';
import { stepQuestion } from './lines';
import { parseSpokenEquation } from './utterance';
import type { TeachItem, TeachStep } from './types';

type ParsedChild =
  | { kind: 'stop' }
  | { kind: 'dont_understand' }
  | { kind: 'dont_know' }
  | { kind: 'ack_only' }
  | { kind: 'question'; text: string }
  | { kind: 'off_topic'; text: string }
  | { kind: 'answer'; match: 'step' | 'early_final' | 'wrong'; value: string }
  | { kind: 'unclear'; text: string };

const STOP_RE = /^(?:我)?(?:不想听了|不听了|不做了|结束|停下?|不学了|拜拜|stop|bye)[。！!？?\s]*$/i;
const DONT_UNDERSTAND_RE = /(?:听不懂|看不懂|没听懂|没看懂|不明白|不理解|太难了|don'?t\s+understand|do\s+not\s+understand|too\s+hard)/i;
const DONT_KNOW_RE = /^(?:嗯|呃|额|啊|我)?[，,\s]*(?:不知道|不会|忘了|记不得|没想出来|想不到|i\s+don'?t\s+know|no\s+idea)[啊呀呢吧嘛。！!？?\s]*$/i;
const PURE_ACK_RE = /^(?:嗯+|哦+|啊+|懂了|明白了|知道了|会了)[啊呀呢吧嘛。！!？?,\s]*$/;
const ACK_ONLY_RE = /^(?:嗯+|哦+|啊+|好+|好的|行|可以|懂了|明白了|知道了|会了|是啊?|对啊?|ok|okay|got\s+it|yes|yeah|sure)[啊呀呢吧嘛。！!？?,\s]*$/i;
const QUESTION_RE = /[?？]|(?:为什么|为啥|怎么|是不是|能不能|可不可以|不用.{0,6}吗|对不对|行不行|什么意思|吗[。！!？?\s]*$)|\b(?:why|how|what|can\s+you|could\s+you)\b/i;
const YES_NO_STEP_RE = /(?:是不是|对不对|好不好|行不行|能不能|可不可以|够不够|吗[？?\s]*$|\b(?:is|are|do|does|can|did|will)\b)/i;
const OFF_TOPIC_RE = /(?:动画片|奥特曼|冰淇淋|吃什么|肚子饿|饿了|去玩|玩游戏|小猫|天气|睡觉|妈妈|爸爸|看电视|\b(?:cartoon|hungry|ice\s+cream|game|sleep|tired|weather)\b)/i;
const NEGATION_RE = /(?:不是|不选|不填|不对|不要|并非|没有|不够|不多|\bnot\b|\bno\b|\bdon'?t\b)/i;
const NEG_PREFIX_ZH = /(?:不|没|没有|并非|未|别|不太)$/;
const NEG_PREFIX_EN = /\b(?:not|no|don'?t|doesn'?t|isn'?t|aren'?t|can'?t)\s+$/i;
const SELF_CORRECTION_RE = /(?:还是|或者|不对是|算错了是|应该是.+还是|\bor\b)/i;
const LEAD_FILLER_RE = /^(?:嗯+|哦+|啊+|呀+|呃+|额+|那个|就是|我想想|我看看|我觉得|应该是|大概|可能|[，,\s])+/;
const TRAIL_FILLER_RE = /(?:呀|啊|吧|呢|啦|哦|嘛|[。！!，,\s])+$/;

const EN_NUMS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
};

const stripPunct = (text: string): string => text.replace(/^[。！!？?，,\s"'“”]+|[。！!？?，,\s"'“”]+$/g, '');
const stripFillers = (text: string): string => text.replace(LEAD_FILLER_RE, '').replace(TRAIL_FILLER_RE, '').trim();

const extractNumbers = (text: string): number[] => {
  const arabic = (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const zh = (text.match(/[零〇一二两三四五六七八九十百]+/g) ?? []).map(chineseToNum);
  const en = (text.toLowerCase().match(/\b[a-z]+\b/g) ?? []).flatMap((w) => (EN_NUMS[w] === undefined ? [] : [EN_NUMS[w]]));
  return [...arabic, ...zh, ...en];
};

const hasRepeatedWord = (text: string): boolean => /\b([a-z]{2,})\s+\1\b/i.test(text);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const startsNegated = (s: string) => /^(?:不|没|非|未|别|not\b|no\b)/i.test(s.trim());

const isNegatedAt = (text: string, idx: number, candidate: string): boolean => {
  if (startsNegated(candidate)) return false;
  const before = text.slice(0, idx);
  return NEG_PREFIX_ZH.test(before) || NEG_PREFIX_EN.test(before);
};

const containsUnnegated = (text: string, candidate: string): boolean => {
  const clean = candidate.trim();
  if (!clean) return false;
  if (/^[a-z]+$/i.test(clean)) {
    const matches = [...text.matchAll(new RegExp(`\\b${escapeRe(clean)}\\b`, 'gi'))];
    return matches.some((m) => !isNegatedAt(text, m.index ?? 0, clean));
  }
  const haystack = norm(text), needle = norm(clean);
  const idx = haystack.indexOf(needle);
  if (idx < 0) return false;
  return !isNegatedAt(haystack, idx, needle);
};

const isFinalMatch = (raw: string, num: number | null, item: TeachItem): boolean => {
  const truth = truthOf(item.check);
  if (typeof truth === 'number') return num !== null && num === truth;
  if (typeof truth === 'string') return normCmp(raw) === truth;
  return answerKeyMatch(raw, item.correctAnswer, item.acceptedAnswers ?? []);
};

const matchCalcValue = (val: number, step: TeachStep, item: TeachItem): ParsedChild => {
  const expected = step.check.kind === 'calc' ? step.check.expected : null;
  if (expected === val) return { kind: 'answer', match: 'step', value: String(val) };
  if (isFinalMatch(String(val), val, item)) return { kind: 'answer', match: 'early_final', value: String(val) };
  return { kind: 'answer', match: 'wrong', value: String(val) };
};

const SPLIT_NUMBER = '[0-9]+|[零〇一二两三四五六七八九十百]+';
const SPLIT_QUESTION = new RegExp(String.raw`(${SPLIT_NUMBER})(?:个|只|块|颗|支|根|本|条)?(?:可以|能)?(?:分成|拆成)(${SPLIT_NUMBER})和(?:几|什么|多少)`);
const SPLIT_ANSWER = new RegExp(String.raw`^(?:(${SPLIT_NUMBER})?(?:可以|能)?(?:分成|拆成))?(${SPLIT_NUMBER})和(${SPLIT_NUMBER})$`);

const readSplitAnswer = (cleaned: string, raw: string, step: TeachStep): ParsedChild | null => {
  const split = stepQuestion(step, 'zh').normalize('NFKC').replace(/\s/g, '').match(SPLIT_QUESTION);
  const reply = stripPunct(cleaned).normalize('NFKC').replace(/\s/g, '').match(SPLIT_ANSWER);
  if (!split || !reply || step.check.kind !== 'calc') return null;
  const [, total, given] = split.map(toNum);
  const [, statedTotal, first, second] = reply.map(toNum);
  if (given === undefined || given === null || second === undefined || second === null) return null;
  if ((statedTotal === null || statedTotal === total) && first === given && given + second === total && second === step.check.expected) {
    return { kind: 'answer', match: 'step', value: String(second) };
  }
  return { kind: 'unclear', text: raw };
};

const readCalcAnswer = (cleaned: string, raw: string, step: TeachStep, item: TeachItem): ParsedChild => {
  if (NEGATION_RE.test(raw) || SELF_CORRECTION_RE.test(raw) || hasRepeatedWord(raw)) return { kind: 'unclear', text: raw };
  const split = readSplitAnswer(cleaned, raw, step);
  if (split) return split;
  const eq = parseSpokenEquation(cleaned);
  if (eq) return eq.isTrue ? matchCalcValue(eq.rhs, step, item) : { kind: 'answer', match: 'wrong', value: eq.expr };
  const nums = extractNumbers(cleaned);
  if (nums.length !== 1 || nums[0] === undefined) return { kind: 'unclear', text: raw };
  return matchCalcValue(nums[0], step, item);
};

const wrongListFor = (step: TeachStep, item: TeachItem): string[] => {
  if (step.check.kind !== 'accepted') return [];
  const accepted = step.check.accepted;
  const options = (item.options ?? []).filter((o) => !accepted.some((a) => norm(a) === norm(o)));
  return [...(step.check.wrong ?? []), ...options];
};

const exactAcceptedMatch = (raw: string, step: TeachStep): ParsedChild | null => {
  if (step.check.kind !== 'accepted') return null;
  const bare = norm(stripPunct(raw));
  const hit = step.check.accepted.find((a) => norm(a) === bare || norm(a) === norm(raw));
  if (!hit) return null;
  if (PURE_ACK_RE.test(raw) && !YES_NO_STEP_RE.test(step.question)) return null;
  return { kind: 'answer', match: 'step', value: hit };
};

const exactWrongMatch = (raw: string, step: TeachStep, item: TeachItem): ParsedChild | null => {
  const bare = norm(stripPunct(raw));
  const hit = wrongListFor(step, item).find((w) => norm(w) === bare || norm(w) === norm(raw));
  return hit ? { kind: 'answer', match: 'wrong', value: hit } : null;
};

const readAcceptedAnswer = (cleaned: string, raw: string, step: TeachStep, item: TeachItem): ParsedChild => {
  if (step.check.kind !== 'accepted') return { kind: 'unclear', text: raw };
  if (stripPunct(cleaned) === '不够减') return exactAcceptedMatch('不够', step) ?? exactWrongMatch('不够', step, item) ?? { kind: 'unclear', text: raw };
  if (NEGATION_RE.test(raw) || SELF_CORRECTION_RE.test(raw) || hasRepeatedWord(raw)) return { kind: 'unclear', text: raw };
  const hitAccepted = step.check.accepted.filter((a) => containsUnnegated(cleaned, a));
  const hitWrong = wrongListFor(step, item).filter((w) => containsUnnegated(cleaned, w));
  if (hitAccepted.length > 0 && hitWrong.length > 0) return { kind: 'unclear', text: raw };
  if (hitAccepted[0] !== undefined) return { kind: 'answer', match: 'step', value: hitAccepted[0] };
  if (hitWrong[0] !== undefined) return { kind: 'answer', match: 'wrong', value: hitWrong[0] };
  if (isFinalMatch(cleaned, toNum(cleaned), item)) return { kind: 'answer', match: 'early_final', value: cleaned };
  return { kind: 'unclear', text: raw };
};

const isOffTopic = (text: string, item: TeachItem): boolean =>
  OFF_TOPIC_RE.test(text) && !item.question.toLowerCase().includes(text.trim().toLowerCase());

const isQuestion = (raw: string, item: TeachItem): boolean =>
  isHelpQuestion(raw) || QUESTION_RE.test(raw) || (item.kind === 'english' && /\b(what|why|how)\b/i.test(raw));

export const readChildUtterance = (rawInput: string, step: TeachStep, item: TeachItem): ParsedChild => {
  const raw = rawInput.trim();
  if (!raw) return { kind: 'unclear', text: raw };
  if (STOP_RE.test(raw)) return { kind: 'stop' };
  if (DONT_UNDERSTAND_RE.test(raw)) return { kind: 'dont_understand' };
  if (DONT_KNOW_RE.test(raw)) return { kind: 'dont_know' };
  const exactRight = exactAcceptedMatch(raw, step);
  if (exactRight) return exactRight;
  const exactWrong = exactWrongMatch(raw, step, item);
  if (exactWrong) return exactWrong;
  if (isQuestion(raw, item)) return { kind: 'question', text: raw };
  if (isOffTopic(raw, item)) return { kind: 'off_topic', text: raw };
  if (ACK_ONLY_RE.test(raw) && extractNumbers(raw).length === 0) return { kind: 'ack_only' };
  const cleaned = stripFillers(raw);
  if (!cleaned) return { kind: 'unclear', text: raw };
  return step.check.kind === 'calc' ? readCalcAnswer(cleaned, raw, step, item) : readAcceptedAnswer(cleaned, raw, step, item);
};
