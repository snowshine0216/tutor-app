import { expect } from 'vitest';
import { DiaryRequestError, type DiaryPutBody, type DiaryPutReply, type DiaryRange } from './api';
import { diaryStatusMessage, isDiaryComposing } from './logic';
import { createDiaryStore } from './store';
import { insertIntoDiary, insertIntoNote } from '../dictation/insert';
import { createDictationStore } from '../dictation/store';
import { DictationHttpError } from '../dictation/api';
import type { Patch, Task, Week } from '../today/api';
import { createTodayStore } from '../today/store';
import { dayTasks } from '../today/view';

export const DAYS = ['2026-12-28', '2026-12-29', '2027-01-04'] as const;
export const rng = (seed: number) => {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    const t = Math.imul(s ^ (s >>> 15), 1 | s);
    return (((t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t) >>> 0) / 4294967296;
  };
};

type DiaryRow = { text: string; version: number; writer: string; seq: number };
type TaskRow = { id: string; day: string; title: string; note: string };
type NetJob = { dev: number; kind: string; run: () => void };
type Mark = { id: string; kind: 'diary' | 'note'; day: string; taskId?: string; dev: number };

const mergeServer = (stored: string, incoming: string) =>
  stored.includes(incoming) ? stored : incoming.includes(stored) ? incoming : `${incoming}\n\n${stored}`;

const removeOne = (map: Map<string, string[]>, key: string, val: string) => {
  const list = map.get(key) ?? [];
  const idx = list.indexOf(val);
  if (idx >= 0) map.set(key, list.filter((_, i) => i !== idx));
};

export const makeWorld = (rand: () => number) => {
  const diaryDb = new Map<string, DiaryRow>();
  const tasksDb = new Map<string, TaskRow>([['t1', { id: 't1', day: DAYS[0], title: '口算', note: '' }]]);
  const net: NetJob[] = [];
  const inFlightDiary = new Map<string, string[]>();
  const inFlightNotes = new Map<string, string[]>();
  const taskAliases = new Map<string, string>();
  let markSeq = 0; let taskSeq = 1;
  return {
    diaryDb, tasksDb, net, inFlightDiary, inFlightNotes, taskAliases,
    mics: [0, 0], marks: [] as Mark[], deletedTasks: new Set<string>(),
    resolveTaskId: (id: string) => { let c = id; while (taskAliases.has(c)) c = taskAliases.get(c)!; return c; },
    nextMark: (prefix: string) => `⟪${prefix}-${++markSeq}⟫`,
    nextTaskId: () => `t${++taskSeq}`,
    pick: <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)]!,
  };
};
export type World = ReturnType<typeof makeWorld>;

const settleDiaryPut = (
  w: World, dev: number, day: string, body: DiaryPutBody, rand: () => number,
  resolve: (r: DiaryPutReply) => void, reject: (e: unknown) => void,
) => {
  removeOne(w.inFlightDiary, `${dev}:${day}`, body.text);
  if (rand() < 0.2) { reject(new DiaryRequestError(500)); return; }
  const row = w.diaryDb.get(day);
  if (!row || body.base === row.version || (body.writer === row.writer && body.seq > row.seq)) {
    const next = { text: body.text, version: (row?.version ?? 0) + 1, writer: body.writer, seq: body.seq };
    w.diaryDb.set(day, next);
    if (rand() < 0.15) reject(new DiaryRequestError(500));
    else resolve({ day, text: next.text, version: next.version, merged: false });
    return;
  }
  if (body.writer === row.writer) { resolve({ day, text: row.text, version: row.version, merged: false }); return; }
  const other = row.text;
  const text = mergeServer(other, body.text);
  w.diaryDb.set(day, { text, version: row.version + 1, writer: '', seq: body.seq });
  resolve({ day, text, version: row.version + 1, merged: true, other });
};

const makeDiaryApi = (w: World, dev: number, rand: () => number) => ({
  get: (from: string, to: string) => new Promise<DiaryRange>((resolve, reject) => {
    const snap = [...w.diaryDb.entries()].filter(([d]) => d >= from && d <= to).map(([day, r]) => ({ day, text: r.text, version: r.version }));
    w.net.push({ dev, kind: 'dget', run: () => (rand() < 0.2 ? reject(new Error('net')) : resolve({ days: snap })) });
  }),
  put: (day: string, body: DiaryPutBody) => new Promise<DiaryPutReply>((resolve, reject) => {
    const key = `${dev}:${day}`;
    w.inFlightDiary.set(key, [...(w.inFlightDiary.get(key) ?? []), body.text]);
    w.net.push({ dev, kind: 'dput', run: () => settleDiaryPut(w, dev, day, body, rand, resolve, reject) });
  }),
});

const toTask = (t: TaskRow): Task => ({
  id: t.id, title: t.title, subject: 'math', detail: '', repeat: 'none', weekdays: [],
  startDay: t.day, endDay: null, done: false, minutes: null, difficulty: null, note: t.note,
});

const settleTaskPut = (
  w: World, dev: number, id: string, day: string, patch: Patch, rand: () => number,
  resolve: (r: Task) => void, reject: (e: unknown) => void,
) => {
  if (patch.note !== undefined) removeOne(w.inFlightNotes, `${dev}:${day}:${id}`, patch.note);
  if (rand() < 0.2) { reject(new Error('net')); return; }
  const row = w.tasksDb.get(id);
  if (!row || row.day !== day) { reject(new Error('404')); return; }
  const next = { ...row, ...(patch.note !== undefined ? { note: patch.note } : {}) };
  w.tasksDb.set(id, next);
  resolve(toTask(next));
};

const makeTodayApi = (w: World, dev: number, rand: () => number) => ({
  get: () => new Promise<Week>((resolve, reject) => {
    const days = DAYS.map((day) => ({ day, tasks: [...w.tasksDb.values()].filter((t) => t.day === day).map(toTask) }));
    w.net.push({ dev, kind: 'tget', run: () => (rand() < 0.2 ? reject(new Error('net')) : resolve({ days })) });
  }),
  put: (id: string, day: string, patch: Patch) => new Promise<Task>((resolve, reject) => {
    const key = `${dev}:${day}:${id}`;
    if (patch.note !== undefined) w.inFlightNotes.set(key, [...(w.inFlightNotes.get(key) ?? []), patch.note]);
    w.net.push({ dev, kind: 'tput', run: () => settleTaskPut(w, dev, id, day, patch, rand, resolve, reject) });
  }),
});

const makeDictDeps = (w: World, dev: number, rand: () => number, frameRef: { fn?: (f: Int16Array) => void }) => ({
  openMic: (cb: (f: Int16Array) => void) => new Promise<{ stop: () => void }>((resolve, reject) => {
    const run = () => {
      if (rand() < 0.15) { reject(new Error('denied')); return; }
      w.mics[dev] += 1; frameRef.fn = cb;
      resolve({ stop: () => { w.mics[dev] -= 1; frameRef.fn = undefined; } });
    };
    w.net.push({ dev, kind: 'mic', run });
  }),
  post: () => new Promise<{ heard: string; text: string; corrected: boolean }>((resolve, reject) => {
    const mark = w.nextMark(`D${dev}V`);
    const run = () => (rand() < 0.25 ? reject(new DictationHttpError(502, 'speech_failed')) : resolve({ heard: mark, text: mark, corrected: false }));
    w.net.push({ dev, kind: 'post', run });
  }),
  stopSpeech: () => undefined,
});

export const makeDevice = (w: World, dev: number, rand: () => number) => {
  const frameRef: { fn?: (f: Int16Array) => void } = {};
  return {
    dev, hidden: false, composing: false,
    diary: createDiaryStore(makeDiaryApi(w, dev, rand), DAYS[0]),
    today: createTodayStore(makeTodayApi(w, dev, rand), DAYS[0]),
    dict: createDictationStore(makeDictDeps(w, dev, rand, frameRef)),
    feed: () => frameRef.fn?.(new Int16Array(8000)),
  };
};
export type Device = ReturnType<typeof makeDevice>;

const checkMark = (w: World, devs: Device[], m: Mark, tag: string) => {
  const voices = devs.flatMap((d) => [d.dict.snapshot().text, d.dict.snapshot().keptResult?.text ?? '']);
  if (m.kind === 'diary') {
    const srv = w.diaryDb.get(m.day)?.text ?? '';
    const fly = [...w.inFlightDiary.entries()].filter(([k]) => k.endsWith(`:${m.day}`)).flatMap(([, v]) => v);
    const boxes = devs.map((d) => d.diary.snapshot().entries[m.day]?.text ?? '');
    expect([srv, ...fly, ...boxes, ...voices].some((t) => t.includes(m.id)), `${tag} diary ${m.id}`).toBe(true);
    return;
  }
  const tid = w.resolveTaskId(m.taskId!);
  if (w.deletedTasks.has(tid)) return;
  const srv = w.tasksDb.get(tid)?.note ?? '';
  const fly = [...w.inFlightNotes.entries()].filter(([k]) => k.endsWith(`:${m.day}:${m.taskId}`) || k.endsWith(`:${m.day}:${tid}`)).flatMap(([, v]) => v);
  const boxes = devs.map((d) => dayTasks(d.today.snapshot(), m.day).find((t) => t.id === m.taskId || t.id === tid)?.note ?? '');
  expect([srv, ...fly, ...boxes, ...voices].some((t) => t.includes(m.id)), `${tag} note ${m.id}`).toBe(true);
};

const checkDevice = (w: World, d: Device, tag: string) => {
  expect(w.mics[d.dev], `${tag} mic<=1`).toBeLessThanOrEqual(1);
  expect(w.mics[d.dev], `${tag} mic>=0`).toBeGreaterThanOrEqual(0);
  if (d.dict.snapshot().phase === 'listening') expect(w.mics[d.dev], `${tag} listening=>mic`).toBe(1);
  Object.values(d.diary.snapshot().entries).forEach((entry) => {
    const openOnly = isDiaryComposing(entry) && (!entry.committed?.ready || entry.committed.value === (entry.serverText ?? '')) && !entry.inFlight;
    if (openOnly) expect(diaryStatusMessage(entry), `${tag} no fake saving`).not.toBe('正在保存…');
    if (entry.dirty || entry.status === 'failed' || entry.status === 'too_long') expect(diaryStatusMessage(entry), `${tag} no fake saved`).not.toBe('已保存');
  });
};

export const checkInvariants = (w: World, devs: Device[], seed: number, step: number) => {
  const tag = `seed=${seed} step=${step}`;
  devs.forEach((d) => checkDevice(w, d, tag));
  w.marks.forEach((m) => checkMark(w, devs, m, tag));
};

export const insertVoiceResult = (w: World, d: Device, rand: () => number) => {
  const ds = d.dict.snapshot();
  if (rand() < 0.25) { d.dict.again(); return; }
  const t = ds.target!;
  const res = t.kind === 'diary' ? insertIntoDiary(d.diary, t.day, ds.text) : insertIntoNote(d.today, d.dict, t.day, t.taskId, ds.text);
  if (res === 'missing') { d.dict.markTaskMissing(true); return; }
  if (res !== 'ok') return;
  d.dict.applyInsert(() => 'ok');
  w.marks.push({ id: ds.text, kind: t.kind, day: t.day, taskId: t.kind === 'note' ? t.taskId : undefined, dev: d.dev });
};
