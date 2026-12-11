// Synthetic history for the fake-mode server: settings, attempts over three days, and usage rows. Builders are pure;
// applySeed is the only write. Nothing here comes from the child's real data.
import type { Db } from '../../backend/src/store/db';
import { saveAttempts, toAttempt, type Attempt, type AttemptInput } from '../../backend/src/memory/attempts';
import { loadSettings, saveSettings } from '../../backend/src/settings/repo';
import { recordUsage, type UsageRow } from '../../backend/src/usage/ledger';

export const SEED_CHILD = '测试宝贝';
const DAY = 24 * 60 * 60 * 1000;

const math = (skill: string, question: string, student: string, correct: string, err = ''): AttemptInput =>
  ({ source: 'homework', subject: 'math', skill, question, student, correct, right: student === correct, err });

// [days ago, attempt]
const ROWS: readonly [number, AttemptInput][] = [
  [2, math('20以内的进位加法', '8 + 5 =', '13', '13')],
  [2, math('20以内的进位加法', '7 + 6 =', '12', '13', 'careless')],
  [2, math('比大小（>、<、=）', '9 ○ 6 + 4', '<', '<')],
  [1, math('20以内的退位减法', '12 - 5 =', '8', '7', 'concept')],
  [1, math('20以内的退位减法', '15 - 9 =', '6', '6')],
  [1, { source: 'practice', subject: 'math', skill: '20以内的退位减法', question: '13 - 6 =', student: '7', correct: '7', right: true, err: '', level: 2 }],
  [1, { source: 'practice', subject: 'math', skill: '20以内的退位减法', question: '11 - 4 =', student: '8', correct: '7', right: false, err: 'careless', level: 3 }],
  [0, { source: 'homework', subject: 'english', skill: '颜色 Colours', question: 'red = 红色', student: '红色', correct: '红色', right: true, err: '' }],
  [0, { source: 'homework', subject: 'english', skill: '动物 Animals', question: 'c_t (cat)', student: 'k', correct: 'a', right: false, err: 'spelling' }],
  [0, { source: 'homework', subject: 'chinese', skill: '拼读音节', question: 'm-ā → ?', student: 'mā', correct: 'mā', right: true, err: '' }],
  [0, { source: 'homework', subject: 'chinese', skill: '反义词', question: '大 的反义词', student: '多', correct: '小', right: false, err: 'concept' }],
  [0, math('解决问题（应用题）', '小明有9个苹果，又买了4个，一共有几个？', '13', '13')],
];

export const seedAttempts = (now: Date): Attempt[] =>
  ROWS.map(([daysAgo, a], i) => toAttempt(a, new Date(now.getTime() - daysAgo * DAY - (ROWS.length - i) * 60_000), `seed-${i + 1}`));

const brain = (ts: number, purpose: string, model: string, cost: number): UsageRow =>
  ({ ts, kind: 'brain', provider: model.startsWith('qwen') ? 'qwen' : 'deepseek', model, effort: 'off', purpose,
    inputTokens: 1800, outputTokens: 400, cost, currency: 'CNY', latencyMs: 4200, ok: true });

export const seedUsage = (now: Date): UsageRow[] => {
  const t = (daysAgo: number, min: number) => now.getTime() - daysAgo * DAY - min * 60_000;
  return [
    brain(t(2, 30), 'grade', 'qwen3.8-flash', 0.012),
    brain(t(1, 50), 'grade', 'qwen3.8-flash', 0.011),
    brain(t(1, 40), 'practice', 'deepseek-flash', 0.004),
    brain(t(1, 39), 'explain', 'deepseek-flash', 0.003),
    { ...brain(t(0, 20), 'grade', 'qwen3.8-flash', 0), ok: false, error: 'provider_error (synthetic)' },
    { ts: t(0, 10), kind: 'voice', provider: 'doubao', model: 'seeduplex', purpose: 'talk', inputAudioTokens: 3000, outputAudioTokens: 2500, cost: 0.08, currency: 'CNY', ok: true },
    // Older practice calls, three a day over days 3-8, so the parent lists have a second page (J9).
    ...Array.from({ length: 18 }, (_, k) => brain(t(3 + Math.floor(k / 3), 60 + k), 'practice', 'deepseek-flash', 0.004)),
  ];
};

export const applySeed = (db: Db, now: Date): void => {
  saveSettings(db, { ...loadSettings(db), childName: SEED_CHILD });
  saveAttempts(db, seedAttempts(now));
  seedUsage(now).forEach((r) => recordUsage(db, r));
};
