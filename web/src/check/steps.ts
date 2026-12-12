import type { Explanation, Lang } from './view';

export const teachingSteps = (it: Explanation, lang: Lang): string[] => {
  const en = lang === 'en';
  const hint = en ? it.hint_en : it.hint_zh;
  const text = (en ? it.explain_en || it.explain_zh : it.explain_zh || it.explain_en) ?? '';
  const sentences = text.split(/(?<=[。！？!?]|\.\s)/u)
    .flatMap(s => s.length > 28 ? s.split(/(?<=，)/u) : [s]).map(s => s.trim()).filter(Boolean);
  const pause = en ? ' What would you try next?' : ' 接下来你想怎么做？';
  const prompts = sentences.map((s, i) => i === sentences.length - 1 || /[?？]$/.test(s) ? s : s.replace(/，$/, '。') + pause);
  return hint ? [hint, ...prompts] : prompts;
};
