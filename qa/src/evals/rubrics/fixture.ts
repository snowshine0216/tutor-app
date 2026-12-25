// Made-up recordings and cards for the rubric tests.
import { parse, stringify } from 'yaml';
import type { PracticeRecorded } from '../practice-jobs';

const usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
const base = { provider: 'deepseek' as const, model: 'm', effort: 'low' };

export const explainRec = (id: string, rows: readonly [question: string, explain: string][], reply?: string): PracticeRecorded => ({
  ...base, id, kind: 'explain',
  explain: { subject: 'math', items: rows.map(([question]) => ({ question, student: '', correct: '13' })) },
  calls: [{ text: reply ?? JSON.stringify({ items: rows.map(([, explain_zh], i) => ({ i, explain_zh })) }), usage, latencyMs: 1 }],
} as PracticeRecorded);

export const hintRec = (id: string, items: readonly { q: string; hint: string; answer?: string; choices?: string[] }[]): PracticeRecorded => ({
  ...base, id, kind: 'practice', practice: { subject: 'math', skill: '20以内的进位加法' },
  calls: [{
    text: JSON.stringify({ items: items.map((x) => ({ level: 1, q_zh: x.q, q_en: '', answer: x.answer ?? '13', choices: x.choices ?? [], hint_zh: x.hint })) }),
    usage, latencyMs: 1,
  }],
} as PracticeRecorded);

/** The committed cards as they were before approval, each with its first draft only: only for tests. */
export const draftCards = (committed: string): string => {
  const doc = parse(committed) as { cards: { history: object[] }[] };
  return stringify({ cards: doc.cards.map((c) => ({ ...c, history: c.history.slice(0, 1) })) });
};
