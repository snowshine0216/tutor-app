import type { Subject } from './types';

export type QuestionText = {
  q_zh: string;
  q_en: string;
  choices?: readonly string[];
  answer?: string;
  hint_zh?: string;
  hint_en?: string;
};

export type EnglishTaskType = 'fill-blank' | 'dialogue' | 'reading' | 'spelling' | 'other';
export type RequestedTaskType = Exclude<EnglishTaskType, 'other'>;
export type OptionsMode = 'none' | 'mixed' | 'choices';
export type RequirementSpec = {
  noChinese: boolean;
  optionsMode?: OptionsMode;
  requestedTypes: RequestedTaskType[];
  maxNumber?: number;
};

export const TRANSFER_VARIANTS = ['求移动数量', '求原来相差', '求移动后相差', '求原有数量', '求最后数量', '其他移多补少'] as const;

const CJK = /[\u3400-\u9fff\uf900-\ufaff，。！？；：、（）【】《》]/;
const NO_CHINESE_RE = /\bno\s+(?:more\s+)?chinese\b|\bdon'?t\s+(?:include|use|add|show)\s+(?:any\s+)?chinese\b|\benglish\s+only\b|\bwithout\s+(?:any\s+)?chinese\b|不要中文|不用中文|不能有中文|无中文|纯英文|全英文|禁止中文/i;
const ALL_NO_OPTIONS_RE = /\b(?:no options? at all|all without options?|never (?:provide|give|include) options?|no multiple[- ]?choice|without any options?)\b|不要选项|全部无选项|都不给选项|不要选择题/i;
const HAS_WITHOUT_OPTIONS_RE = /\b(?:without options?|no options?(?:\s+provided)?|open[- ]?ended|free[- ]?response)\b|无选项|不给选项|没有选项|主观题/i;
const ALL_CHOICES_RE = /\b(?:all multiple[- ]?choice|every question (?:has|with) options?)\b|全部选择题|每题都要有选项/i;

export const hasChinese = (text: string): boolean => CJK.test(text);
export const forbidsChinese = (requirements?: string): boolean => Boolean(requirements && NO_CHINESE_RE.test(requirements));

export const parseRequirementSpec = (requirements?: string): RequirementSpec => {
  const req = requirements ?? '';
  const noChinese = forbidsChinese(req);
  const optionsMode: OptionsMode | undefined = ALL_NO_OPTIONS_RE.test(req)
    ? 'none'
    : HAS_WITHOUT_OPTIONS_RE.test(req)
      ? 'mixed'
      : ALL_CHOICES_RE.test(req)
        ? 'choices'
        : undefined;
  const requestedTypes: RequestedTaskType[] = [];
  if (/\bfill(?:ing)?\s*(?:in\s*(?:the\s*)?)?blanks?\b|填空/i.test(req)) requestedTypes.push('fill-blank');
  if (/\bdialog(?:ue)?s?\b|\bconversation\b|对话/i.test(req)) requestedTypes.push('dialogue');
  if (/\breading\b|\bpassage\b|\bcomprehension\b|阅读/i.test(req)) requestedTypes.push('reading');
  if (/\bspell(?:ing)?\b|\bmissing\s+letter/i.test(req)) requestedTypes.push('spelling');
  const capMatch = req.match(/(\d+)\s*以内|\bwithin\s+(\d+)\b/i);
  const cap = Number(capMatch?.[1] ?? capMatch?.[2] ?? NaN);
  return { noChinese, optionsMode, requestedTypes, ...(Number.isFinite(cap) ? { maxNumber: cap } : {}) };
};

const WORD_INTERNAL_BLANK = /[a-zA-Z](?:_+|□)[a-zA-Z]|\b(?![aAI]\b)[a-zA-Z]\s+(?:_+|□)\s+[a-zA-Z]+\b|\b[a-zA-Z]+\s+(?:_+|□)\s+(?![aAI]\b)[a-zA-Z]\b/;
const BLANK_RE = /__+|□|\(\s*\)|（\s*）/;
const SPEAKER_TURN_RE = /(?:^|\n)\s*[A-Za-z][A-Za-z0-9]{0,10}\s*:/gm;
const QUESTION_RE = /[?？]|\bquestion\s*:/i;

export const englishTaskType = (item: Pick<QuestionText, 'q_zh' | 'q_en'>): EnglishTaskType => {
  const text = (item.q_en || item.q_zh).trim();
  const speakerTurns = text.match(SPEAKER_TURN_RE)?.length ?? 0;
  if (speakerTurns >= 2 || /—\s*.+\s*—/.test(text) || /\b(?:asks?|says?|replies?)\s*[:,]\s*["“]/i.test(text)) {
    return 'dialogue';
  }
  if (/\b(?:missing letters?|spell(?:ing)?|unscramble|rearrange|letters in order)\b/i.test(text)
    || WORD_INTERNAL_BLANK.test(text)) {
    return 'spelling';
  }
  const sentenceEnds = text.match(/[.!]/g)?.length ?? 0;
  if (/\bread\b.*(?:\bstory\b|\bpassage\b|\btext\b|\band answer\b)/i.test(text)
    || (sentenceEnds >= 2 && QUESTION_RE.test(text))) {
    return 'reading';
  }
  if (/__+|□|\(\s*\)|（\s*）|\bfill in\b|\bcomplete the sentence\b/i.test(text)) {
    return 'fill-blank';
  }
  return 'other';
};

export const englishTaskTypes = (item: Pick<QuestionText, 'q_zh' | 'q_en'>): EnglishTaskType[] => {
  const primary = englishTaskType(item);
  const text = (item.q_en || item.q_zh).trim();
  const types: EnglishTaskType[] = [primary];
  if ((primary === 'dialogue' || primary === 'reading') && BLANK_RE.test(text)) types.push('fill-blank');
  const isNarrative = (text.match(SPEAKER_TURN_RE)?.length ?? 0) < 2 && (text.match(/[.!]/g)?.length ?? 0) >= 2;
  if (primary === 'dialogue' && isNarrative && QUESTION_RE.test(text.replace(/"[^"]*"|“[^”]*”/g, ' '))) types.push('reading');
  return types;
};

export const chineseContentIssues = (
  items: readonly QuestionText[],
  subject: Subject,
  requirements?: string,
): string[] => {
  if (subject !== 'english' && !forbidsChinese(requirements)) return [];
  const findings: string[] = [];
  items.forEach((it, k) => {
    const fields = [it.q_en, it.q_zh, ...(it.choices ?? []), it.answer ?? '', it.hint_en ?? '', it.hint_zh ?? ''];
    if (fields.some((f) => hasChinese(f))) {
      findings.push(`q${k + 1} must not contain Chinese characters`);
    }
  });
  return findings;
};

export const requirementIssues = (
  items: readonly QuestionText[],
  requirements: string | undefined,
  subject: Subject,
  opts: { batch?: boolean } = {},
): string[] => {
  const spec = parseRequirementSpec(requirements);
  const findings: string[] = [...chineseContentIssues(items, subject, requirements)];
  if (!items.length) return findings;

  const noChoiceCount = items.filter((it) => (it.choices?.length ?? 0) === 0).length;
  if (spec.optionsMode === 'none' && noChoiceCount < items.length) {
    findings.push('All questions must have NO options (choices: [])');
  } else if (spec.optionsMode === 'mixed' && items.length >= 2) {
    const minOpen = Math.max(1, Math.floor(items.length / 3));
    if (noChoiceCount < minOpen) {
      findings.push(`Include at least ${minOpen} open-ended question(s) without options (choices: [])`);
    }
  } else if (spec.optionsMode === 'choices' && items.some((it) => (it.choices?.length ?? 0) < 2)) {
    findings.push('Every question must provide options');
  }

  if (!opts.batch && spec.requestedTypes.length > 0 && subject === 'english' && items.length >= spec.requestedTypes.length) {
    const present = new Set(items.flatMap(englishTaskTypes));
    const missing = spec.requestedTypes.filter((t) => !present.has(t));
    if (missing.length) {
      findings.push(`Missing requested question types: ${missing.join(', ')}`);
    }
  }
  return findings;
};

export const transferVariant = (question: string): string => {
  const text = question.replace(/\s/g, '');
  const q = text.split(/[。？！?，,；]/).findLast(part => /几|多少|相差|howmany|difference/i.test(part)) ?? text;
  if (/(?:原来|原先|起初|originally).*(?:相差|多几|少几|多多少|少多少|difference)/i.test(q)) return '求原来相差';
  if (/(?:原来|原先|起初).*(?:有几|有多少|几[个本支张颗条只块])/i.test(q)) return '求原有数量';
  if (/(?:还|现在|后来|移动后|给.*后).*(?:相差|多几|少几|多多少|少多少)/.test(q) || (/相差|多几|少几/.test(q) && /给|移|拿|送/.test(text))) return '求移动后相差';
  if (/(?:最后|现在|各有|每人|每边).*(?:有几|有多少|多少|几[个本支张颗条只块])/.test(q)) return '求最后数量';
  if (/(?:给|移|拿|送|transfer|give|move).*(?:几|多少|howmany)/i.test(q) || /howmany.*(?:give|move|transfer)/i.test(q)) return '求移动数量';
  return '其他移多补少';
};

export const questionVariant = (skill: string, question: string): string =>
  skill.includes('移多补少') ? transferVariant(question) : '';

const stemOf = (question: string, subject: Subject): string => {
  let s = question.normalize('NFKC').toLowerCase()
    .replace(/^\s*(?:第\s*\d+\s*题|q\s*\d+|\d+[.)、])\s*/i, '')
    .replace(/\d+(?:\.\d+)?/g, '#')
    .replace(/[●○]+/g, '●');
  if (subject === 'english') {
    s = s
      .replace(/\p{Extended_Pictographic}/gu, '')
      .replace(/[a-z]+\s*(?:_+|□|\(\s*\))\s*[a-z]*/gi, '_')
      .replace(/["“][^"”]*["”]/g, '"');
  }
  return s.replace(/[\s\p{P}]/gu, '');
};

export const practiceDiversity = (
  items: readonly QuestionText[],
  skill = '',
  subject: Subject = 'math',
  requirements?: string,
): string[] => {
  const mainText = (q: QuestionText) => (subject === 'english' ? q.q_en || q.q_zh : q.q_zh || q.q_en);
  if (subject === 'english') {
    if (items.length < 4) return [];
    const stems = items.map((q) => stemOf(mainText(q), 'english'));
    const findings: string[] = [];
    if (stems.some((s) => stems.filter((x) => x === s).length > 2)) findings.push('同一种题干最多出现 2 次');
    const minStems = Math.min(3, Math.ceil(items.length / 2));
    if (new Set(stems).size < minStems) findings.push(`至少使用 ${minStems} 种不同的题目模板`);
    const types = new Set(items.map(englishTaskType));
    if (types.size < 2) findings.push('English worksheet needs at least 2 different task types (e.g. fill-blank, dialogue, reading, spelling)');
    const spec = parseRequirementSpec(requirements);
    if (spec.optionsMode !== 'choices' && items.every((it) => (it.choices?.length ?? 0) > 0)) {
      findings.push('Include open-ended questions without options (choices: []) alongside multiple-choice questions');
    }
    return findings;
  }

  if (items.length < 6) return [];
  const stems = items.map((q) => stemOf(mainText(q), subject));
  const findings: string[] = [];
  if (stems.some((s) => stems.filter((x) => x === s).length > 2)) findings.push('同一种题干最多出现 2 次');
  if (new Set(stems).size < 3) findings.push('六道题至少使用 3 种题目形式');
  const variants = items.map((q) => transferVariant(mainText(q))).filter((v) => v !== '其他移多补少');
  if (skill.includes('移多补少') && new Set(variants).size < 3) {
    findings.push('移多补少至少练 3 种不同的已知条件或所求量');
  }
  return findings;
};
