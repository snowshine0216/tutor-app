import type { Check, Subject } from '@tutor/shared';
import { asksMethod, needsHelp } from './reading-intent';

export const mathSubject = (subject: Subject, items: readonly { check?: Check }[]): Subject =>
  subject === 'english' && items.length > 0 && items.every(i => i.check?.kind === 'arith' || i.check?.kind === 'compare')
    ? 'math' : subject;

export type MathText = { sentence: string; meaning?: string; check?: Check };

export const mathHint = ({ sentence, check }: MathText, stage: number) => {
  const expr = check?.kind === 'arith' ? check.expr.replace(/\s/g, '') : '';
  const removal = /^\d+-\d+$/.test(expr) && /\bleft\b|remain|give[s]? away|还剩|剩下/i.test(sentence);
  if (removal) {
    if (!stage) return '先用圆圈表示原来的数量，你能画出来吗？';
    if (stage === 1) return '哪些圆圈表示少掉的那一部分，能把它们划掉吗？';
    return '看看没划掉的圆圈，还剩几个呢？';
  }
  if (!stage) return '题目告诉了你哪些数量？';
  if (check?.kind === 'compare') return stage === 1 ? '先看看左边，它表示多少呢？' : '右边表示多少呢？';
  if (/^\d+\+\d+$/.test(expr)) return stage === 1 ? '能把两组分别画成小圆圈吗？' : '合在一起有多少个圆圈呢？';
  if (stage === 1) return '你能用小圆圈把这些数量画出来吗？';
  return '看看你的图，题目要找的是哪一部分呢？';
};

const request = /读题|读一遍|读一下|念题|读这|念这|再读|read (?:it|this|the|question)|题意/i;

// Each instance belongs to one photo. Only a method request advances the current question.
export const mathVoice = (questions: readonly (MathText & { label?: string })[]) => {
  let index = 0;
  const stages = new Map<number, number>();
  return (text: string, focus?: number) => {
    const number = text.match(/第\s*(\d+)\s*题|question\s*(\d+)/i);
    const target = number ? questions.findIndex(q => q.label === (number[1] ?? number[2])) : (focus ?? index + 1) - 1;
    if (!questions[target]) return;
    index = target;
    const q = questions[index];
    if (!/[a-z]{2,}/i.test(q.sentence)) return;
    if (!asksMethod(text)) return needsHelp(text) || request.test(text) ? q.meaning : undefined;
    const stage = stages.get(index) ?? 0;
    stages.set(index, stage + 1);
    return mathHint(q, stage);
  };
};
