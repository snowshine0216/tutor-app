// Pure model of the printable A4 practice sheet (ported from the prototype's sheet()).
import type { PracticeItem } from '@tutor/shared';
import { dayKey } from '../costs/view';
import { qSub, qText, type Lang, type Subject } from './view';

export type Sheet = {
  title: string; name: string; date: string;
  questions: Array<{ n: number; text: string; sub: string; choices: string[] }>;
  answers: string[];
};

export const buildSheet = (
  set: { subject: Subject; skill: string; items: readonly PracticeItem[] },
  opts: { childName: string; date: Date; lang: Lang },
): Sheet => ({
  title: `${set.skill} · 练习卷`,
  name: opts.childName,
  date: dayKey(opts.date),
  questions: set.items.map((it, i) => ({
    n: i + 1, text: qText(it, set.subject, opts.lang), sub: qSub(it, set.subject, opts.lang), choices: it.choices,
  })),
  answers: set.items.map((it) => it.answer),
});
