// General helpers for matching any form of a question's answer and "tell her to write it" phrases.
import { hasChoice, listsChoices } from './text-match';
import { comparisonClaimTrue, comparisonValues } from '../teach/child-math';
import { numberWord } from '../teach/numbers';
import { numberOccurrences } from '../teach/spoken-numbers';
import { stripOptionLetter } from './words';
import type { UnderstandItem } from './types';

export { stripOptionLetter };

const OPTION_PREFIX = /^\s*[(（]?([A-H])[.、)）:：]\s*/i;
const ZH_ORD = ['一', '二', '三', '四', '五', '六', '七', '八'];
const EN_ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const RADICAL_GLYPH: Readonly<Record<string, string>> = {
  三点水: '氵', 口字旁: '口', 木字旁: '木', 提手旁: '扌', 单人旁: '亻',
  草字头: '艹', 言字旁: '讠', 竖心旁: '忄', 绞丝旁: '纟', 金字旁: '钅',
  走之底: '辶', 宝盖头: '宀', 火字旁: '火', 土字旁: '土', 女字旁: '女',
  禾木旁: '禾', 足字旁: '足', 日字旁: '日', 月字旁: '月', 王字旁: '王',
};
const RADICAL_NAME: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(RADICAL_GLYPH).map(([k, v]) => [v, k]));
export const otherRadicalForm = (text: string): string | undefined => RADICAL_NAME[text] ?? RADICAL_GLYPH[text];

const SIGN_NAME: Readonly<Record<string, readonly string[]>> = {
  '>': ['大于号', '大于'], '<': ['小于号', '小于'], '=': ['等号', '等于号', '等于'],
};

const QUESTION_WORD = /^(?:哪|什么|几|多少|谁|怎|哪个|哪一个|哪项|哪些|which|what|who|how)/i;
const NAMES_NO_WORD = /^(?:一?个)?(?:东西|名字|数字?|词|单词|字)(?:的|$)/;
const QUOTED_WORD = /["'“”‘’「」『』]([^"'“”‘’「」『』]{1,12})["'“”‘’「」『』]/;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s: string) => s.normalize('NFKC').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').trim();
const plainCore = (s: string) => norm(s).toLowerCase().replace(/^[\s"'「」『』()（）【】]+|[\s"'「」『』()（）【】.。,，!！?？;；:：]+$/g, '');

const optionLetterOf = (text: string): string | null => text.match(OPTION_PREFIX)?.[1]?.toUpperCase() ?? null;

const optionIndexOf = (item: UnderstandItem): number => {
  const core = plainCore(stripOptionLetter(item.answer));
  if (!core) return 0;
  const idx = item.options.findIndex((opt) =>
    plainCore(opt) === plainCore(item.answer) || plainCore(stripOptionLetter(opt)) === core);
  return idx >= 0 ? idx + 1 : 0;
};

const matchedOptionLetter = (item: UnderstandItem): string | null => {
  const direct = optionLetterOf(item.answer);
  if (direct) return direct;
  const idx = optionIndexOf(item);
  return idx > 0 ? optionLetterOf(item.options[idx - 1]!) : null;
};

const radicalForms = (text: string): string[] => {
  const out = [text];
  if (RADICAL_GLYPH[text]) out.push(RADICAL_GLYPH[text]);
  if (RADICAL_NAME[text]) out.push(RADICAL_NAME[text]);
  return out;
};

const targetMatchesForm = (raw: string, item: UnderstandItem): boolean => {
  const token = plainCore(raw);
  if (!token || QUESTION_WORD.test(token)) return false;
  const answerCore = plainCore(stripOptionLetter(item.answer));
  if (!answerCore) return false;
  if (radicalForms(answerCore).some((f) => plainCore(f) === token)) return true;
  if (SIGN_NAME[answerCore]?.includes(token)) return true;
  if (/^\d+$/.test(answerCore) && numberWord(token) === Number(answerCore)) return true;
  const letter = matchedOptionLetter(item);
  if (letter && token === letter.toLowerCase()) return true;
  const idx = optionIndexOf(item);
  return idx > 0 && isOrdinalFor(token, idx);
};

const isOrdinalFor = (token: string, idx: number): boolean => {
  const zh = `第${ZH_ORD[idx - 1] ?? ''}`;
  const en = EN_ORD[idx - 1] ?? '';
  return new RegExp(`^(?:第${idx}|${zh})(?:个|项)?$`).test(token)
    || new RegExp(`^(?:the\\s+)?${en}(?:\\s+(?:one|option|choice))?$`, 'i').test(token);
};

// "Tell her to write it" words in Chinese and English, followed by a captured answer slot.
const DIRECTIVE_ZH = /(?:应该|就|直接|只需|只要|可以|在(?:方框|横线|括号|空)里|这里|这题|这道题)?(?:选(?!项|择)|填(?:入|写|上|进)?|写(?:上|入|下)?|圈(?:出|上)?|放(?:入|进|上)?|用(?!来)|应该是|(?<!\w)(?:^|[,，。；;：:!！?？]|(?:答案|结果|得数|空里|这里|这题|这道题|所以|应该))就是|答案(?:其实|就)?(?:是|为|[:：]))[\s:："'“”‘’「」『』]*([^\s,，。；;！？!?、"'“”‘’「」『』]+)/g;
const DIRECTIVE_EN = /\b(?:pick|choose|put|write|use|circle|fill\s+in(?!\s+the\s+blank)|go(?:es)?\s+with|the\s+(?:missing\s+)?word\s+is|the\s+(?:correct\s+)?answer\s+is|should\s+be|try(?=\s+["'“‘]?[a-z0-9]+["'”’]?\s*(?:[.!?,;:]|$)))\b[\s:"'“”‘’]*([a-z0-9]+(?:\s+(?:one|option|choice))?)/gi;
const EN_STRIP_TAIL = /\s+(?:in|on|into|before|after|here|instead|for|please)\b.*$/i;
const ZH_STRIP_TAIL = /(?:吧|啊|呀|啦|哦|呢|嘛|就(?:行|好|可以|对)(?:了|啦|哦)?|即可|才对|在.*|里.*)$/;

const directiveSlots = (text: string): string[] => {
  const slots: string[] = [];
  for (const m of text.matchAll(DIRECTIVE_ZH)) {
    const cleaned = m[1]!.replace(ZH_STRIP_TAIL, '').trim();
    if (cleaned) slots.push(cleaned);
    if (cleaned.startsWith('第')) slots.push(cleaned);
  }
  for (const m of text.matchAll(DIRECTIVE_EN)) {
    slots.push(m[1]!.replace(EN_STRIP_TAIL, '').trim());
  }
  return slots;
};

const extractSlot = (slot: string, item: UnderstandItem): boolean => {
  if (targetMatchesForm(slot, item)) return true;
  const idx = optionIndexOf(item);
  return idx > 0 && new RegExp(`^the\\s+${EN_ORD[idx - 1]}`, 'i').test(slot);
};

export const isBareAnswer = (text: string, item: UnderstandItem): boolean => {
  const cleaned = plainCore(text);
  if (!cleaned || !item.answer) return false;
  const stripped = plainCore(stripOptionLetter(item.answer));
  return cleaned === plainCore(item.answer) || cleaned === stripped
    || (/^\d+$/.test(stripped) && numberWord(cleaned) === Number(stripped));
};

const isTellingOrdinal = (text: string, item: UnderstandItem): boolean => {
  const idx = optionIndexOf(item);
  if (idx <= 0) return false;
  const zh = `(?:第[${idx}${ZH_ORD[idx - 1]}](?:个|项)?)`;
  const en = `(?:(?:the\\s+)?${EN_ORD[idx - 1]}(?:\\s+(?:one|option|choice))?)`;
  return new RegExp(`(?:选(?!项|择)|填|写|圈出?|用|pick|choose|put|write|use|circle|go(?:es)?\\s+with|answer\\s+is|word\\s+is|should\\s+be)[\\s:"'“”‘’]*(?:${zh}(?![\\d十])|${en}\\b)|选\\s*${'abcdefgh'[idx - 1]}(?![a-z])`, 'i').test(text);
};

const plainChoiceTell = (text: string, item: UnderstandItem): boolean => {
  const ans = plainCore(stripOptionLetter(item.answer));
  if (!ans) return false;
  const body = escape(ans);
  const before = new RegExp(`["'“‘]?\\b${body}\\b["'”’]?\\s+goes\\s+in\\s+the\\s+blank\\b`, 'i');
  const after = new RegExp(`(?:\\bput\\s+in\\b|\\bit\\s+needs\\b|\\bthe\\s+answer\\s+here\\s+is\\b|要用的是)[\\s:："'“”‘’「」]*${body}(?![a-z])`, 'i');
  return before.test(text) || after.test(text);
};

export const tellsToWriteChoice = (text: string, item: UnderstandItem): boolean => {
  if (listsChoices(text, item) && /[?？]/.test(text)) return false;
  const cleanText = norm(text);
  if (plainChoiceTell(cleanText, item)) return true;
  if (directiveSlots(cleanText).some((slot) => extractSlot(slot, item))) return true;
  if (isTellingOrdinal(text, item)) return true;
  return hasTranslatedPick(cleanText, item) || hasUnlistedSinglePick(cleanText, item);
};

const hasTranslatedPick = (text: string, item: UnderstandItem): boolean => {
  if (!item.options.length) return false;
  const ans = plainCore(stripOptionLetter(item.answer));
  if (!ans) return false;
  const zhPick = /(?:应该|就|直接)?(?:选(?!项|择)|填(?:入|写|上)?|写(?:上|入)?|圈(?:出)?|答案(?:是|为))[\s:："'“”‘’「」]*(\p{Script=Han}{1,4})/gu;
  for (const m of text.matchAll(zhPick)) {
    const word = m[1]!.replace(ZH_STRIP_TAIL, '');
    if (!word || QUESTION_WORD.test(word)) continue;
    const isOtherOpt = item.options.some((opt) => plainCore(stripOptionLetter(opt)) === word && word !== ans);
    if (!isOtherOpt && /^[a-z]+$/i.test(ans) && word.length <= 2) return true;
  }
  return false;
};

const hasUnlistedSinglePick = (text: string, item: UnderstandItem): boolean => {
  const ans = plainCore(stripOptionLetter(item.answer));
  if (!ans || !/^[a-z]+$/i.test(ans)) return false;
  const letter = matchedOptionLetter(item);
  const body = `(?:${escape(ans)}${letter ? `|${letter}` : ''})`;
  const lead = `(?:选(?!项|择)|填(?:入|写|上)?|写(?:上|入)?|圈出?|放(?:入|进)?|用|应该是|答案(?:是|为)?|\\b(?:pick|choose|put|write|use|circle|go(?:es)?\\s+with|the\\s+(?:missing\\s+)?word\\s+is|the\\s+(?:correct\\s+)?answer\\s+is|should\\s+be|try(?=[\\s"'“‘]*${body}["'”’]?\\s*(?:[.!?,;:]|$)))\\b)`;
  const withZh = `(?:跟|和|与)[\\s"'“‘]*${body}[\\s"'”’]*(?:一起)?用`;
  return new RegExp(`${lead}[\\s:："'“”‘’「」]*${body}(?![a-z])|${withZh}`, 'i').test(text);
};

export const tellsWithoutKey = (text: string, item: UnderstandItem): boolean => {
  const normalized = norm(text);
  if (/(?:答案(?:是|为)|the\s+(?:correct\s+)?answer\s+is)(?!\s*(?:哪|什么|几|多少|谁|怎|which|what))/i.test(normalized)) return true;
  const quotedLead = /(?:选(?!项|择)|填(?:入|写|上)?|写(?:上|入)?|圈出?|放(?:入|进)?|用|\b(?:pick|choose|put|write|use|circle|go(?:es)?\s+with)\b)[\s:："'“”‘’「」『』]*$/i;
  const qMatch = normalized.match(new RegExp(`(.{0,20})${QUOTED_WORD.source}`));
  if (qMatch && quotedLead.test(qMatch[1]!)) return true;
  const fillLead = /填[\s:：]*([^\s,，。；;！？!?]+)/g;
  for (const m of normalized.matchAll(fillLead)) {
    const word = m[1]!.replace(ZH_STRIP_TAIL, '');
    if (word && !QUESTION_WORD.test(word) && !NAMES_NO_WORD.test(word)) return true;
  }
  return item.options.some((opt) => {
    const core = plainCore(stripOptionLetter(opt));
    return core.length > 0 && hasChoice(normalized, core)
      && new RegExp(`(?:选(?!项|择)|填|写|圈出?|放|用|pick|choose|put|write|use|circle|go(?:es)?\\s+with)[\\s:："'“”‘’]*${escape(core)}(?![a-z])`, 'i').test(normalized);
  });
};

export const countsAskedThing = (text: string, ans: number, item: UnderstandItem): boolean => {
  const hits = numberOccurrences(text);
  const zhCount = /(?:还剩|剩下|还有|共有|一共有?|答案是|得数是)\s*$/;
  const enCountAfter = /^\s*(?:[a-z]+\s+){0,2}(?:(?:is|are)\s+)?left\b/i;
  const enCountBefore = /\bthere\s+(?:is|are)\s+$/i;
  return hits.some((h) => {
    if (h.value !== ans) return false;
    if (zhCount.test(h.before)) return true;
    if (enCountAfter.test(h.after)) return true;
    return enCountBefore.test(h.before) && /\bleft\b/i.test(h.after) && item.sentence.toLowerCase().includes('left');
  });
};

// 9 ○ 6: the true comparison is the answer, whether she reads a sign or words.
export const givesComparison = (text: string, item: UnderstandItem): boolean => {
  if (!SIGN_NAME[plainCore(stripOptionLetter(item.answer))]) return false;
  const values = comparisonValues(item.sentence);
  return values !== null && text.split(/(?<=[。.!！？?，,；;])/)
    .some((part) => !/[?？]\s*$/.test(part) && comparisonClaimTrue(part, ...values) === true);
};
