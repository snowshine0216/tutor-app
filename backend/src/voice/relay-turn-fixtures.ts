// Shared helpers for relay-turn.test.ts (T128 part 5).
import type { Entry } from '@tutor/shared';
import type { KeyedLesson } from '../brain/reading';
import type { ChosenNotes } from '../memory/notes';
import { summarize } from '../memory/summary';
import { fakeVoice } from './fake-provider';
import { startRelay, type RelayDeps } from './relay';
import { readingKit } from './tools/reading';

export const beVerb: Entry = { id: 4, subject: 'english', topic: 'am is are', state: 'learned', note: 'I am, he is', pitfalls: '', learnedOn: '2026-12-01', updated: 1 };
export const mathNote: Entry = { id: 1, subject: 'math', topic: '凑十法', state: 'learned', note: '先凑成十再相加', pitfalls: '', learnedOn: '2026-12-01', updated: 1 };
const settings = { tutorName: '喵老师', childName: '小雨', voice: 'v', speed: 0 };

const lesson: KeyedLesson = {
  id: 'l-en', subject: 'english', points: [],
  questions: [
    { n: 1, label: '1', kind: 'choose', sentence: 'He ___ my brother.', meaning: '选动词', prompt: '选哪个？', keywords: [], options: ['a. am', 'b. is'], answer: 'b. is', check: { kind: 'none' }, answerSpec: { kind: 'choice', answer: 'b. is', options: ['a. am', 'b. is'] } },
    { n: 2, label: '2', kind: 'choose', sentence: 'She ___ my sister.', meaning: '选动词', prompt: '选哪个？', keywords: [], options: ['a. am', 'b. is'], answer: 'b. is', check: { kind: 'none' }, answerSpec: { kind: 'choice', answer: 'b. is', options: ['a. am', 'b. is'] } },
  ],
};

export const defer = <T>() => {
  let resolve: (v: T) => void = () => undefined;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
};

export const waitFor = async (ok: () => boolean) => {
  for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 2));
};

export const parseRaw = (raw: object[]) => raw.flatMap((entry) => {
  const items = (entry as { items?: { call_id: string; content: { text: string }[] }[] }).items ?? [];
  return items.map((it) => ({ callId: it.call_id, output: JSON.parse(it.content[0].text) as Record<string, unknown> }));
});

export const hasTimeout = (sent: object[]) => sent.some((m) => 'code' in m && (m as { code?: string }).code === 'response_timeout');

export const openReading = async (opts: { autoNext?: boolean; initialFocus?: number; notes?: () => Promise<ChosenNotes>; onAnswer?: () => void; video?: (topic: string) => Promise<{ taskId: string; status: string }> } = {}) => {
  const f = fakeVoice({ silent: true });
  const sent: object[] = []; const focuses: number[] = []; const updates: number[] = [];
  let curFocus = opts.initialFocus ?? 1;
  const kit = readingKit(lesson, { judgeAnswers: true, autoNext: opts.autoNext, focus: () => curFocus, notes: opts.notes, onAnswer: opts.onAnswer, video: opts.video as never });
  const relay = await startRelay({
    socket: { sendJson: (m) => sent.push(m), sendBinary: () => undefined, close: () => undefined },
    provider: f.provider, settings, record: () => undefined, now: () => new Date(0), initialFocus: curFocus, kit,
    focus: (n) => { curFocus = n; focuses.push(n); },
    updateInstructions: (n) => { updates.push(n); return `focus=${n}`; },
  });
  return { f, sent, focuses, updates, kit, relay, getFocus: () => curFocus };
};

export const waitResults = (raw: object[], n = 1) => waitFor(() => parseRaw(raw).length >= n);

type ReadingHarness = Awaited<ReturnType<typeof openReading>>;
export const readingTriggers: Array<(h: ReadingHarness) => void> = [
  (h) => { h.f.emit().userText?.('再读一遍', true); },
  (h) => { h.f.emit().userText?.('跳过', true); },
  (h) => { h.relay.onText(JSON.stringify({ type: 'focus', n: 2 })); },
];

export const runReadingDuringPick = async (
  tool: { callId: string; name: string; args: Record<string, unknown> },
  trigger: (h: ReadingHarness) => void,
  onAnswer?: () => void,
) => {
  const gate = defer<ChosenNotes>();
  const h = await openReading({ notes: () => gate.promise, onAnswer });
  h.f.emit().toolCalls?.([tool]);
  trigger(h);
  gate.resolve({ via: 'pick', notes: [beVerb] });
  await waitResults(h.f.raw);
  const [res] = parseRaw(h.f.raw);
  await h.relay.onClose();
  return res;
};

export const openTalk = async (notes: () => Promise<ChosenNotes>) => {
  const f = fakeVoice({ silent: true });
  const sent: object[] = [];
  const saved: unknown[] = [];
  const set = {
    setId: 'p1', subject: 'math' as const, skill: '加法', tip: null, model: 'm',
    items: [{ level: 1, q_zh: '8+5=?', q_en: '', answer: '13', check: { kind: 'arith' as const, expr: '8+5' }, choices: [], hint_zh: '凑十' }],
  };
  const relay = await startRelay({
    socket: { sendJson: (m) => sent.push(m), sendBinary: () => undefined, close: () => undefined },
    provider: f.provider, settings, record: () => undefined, now: () => new Date(0),
    tools: { practice: async () => set, learner: () => summarize([], new Date(0)), save: (list) => saved.push(...list), notes },
  });
  return { f, sent, saved, relay };
};
