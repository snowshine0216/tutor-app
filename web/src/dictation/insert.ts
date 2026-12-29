import { joinAppendedText, MAX_DIARY_LENGTH, DIARY_SOFT_LIMIT, NOTE_LIMIT } from '../diary/logic';
import type { useDiary } from '../diary/useDiary';
import { mondayOf } from '../today/days';
import type { useToday } from '../today/useToday';
import { dayTasks } from '../today/view';
import { taskKey } from '../today/writes';
import type { createDictationStore, InsertResult } from './store';

type TodayStore = ReturnType<typeof useToday>['store'];
type DiaryStore = ReturnType<typeof useDiary>['store'];
type DictationStore = ReturnType<typeof createDictationStore>;

export const isTaskMissing = (today: TodayStore, day: string, taskId: string): boolean => {
  const ts = today.snapshot();
  if (ts.lockedIds?.has(taskId)) return false;
  const entry = ts.entries[taskKey(day, taskId)];
  if (entry?.status === 'gone' || entry?.status === 'gone-note') return true;
  if (ts.weeks[mondayOf(day)]?.load !== 'ready') return false;
  return !dayTasks(ts, day).some((t) => t.id === taskId);
};

const UNLOCK_WAIT_MS = 20_000;
type UnlockOutcome = 'ready' | 'failed' | 'timeout';

const unlockState = (today: TodayStore, dictation: DictationStore, initialTaskId: string): 'wait' | 'ready' | 'failed' => {
  const ds = dictation.snapshot();
  const target = ds.target;
  if (ds.phase !== 'result' || !target || target.kind !== 'note') return 'ready';
  const ts = today.snapshot();
  if (ts.lockedIds?.has(initialTaskId) || ts.lockedIds?.has(target.taskId)) return 'wait';
  const load = ts.weeks[mondayOf(target.day)]?.load;
  return load === 'ready' ? 'ready' : load === 'failed' ? 'failed' : 'wait';
};

const waitUntilUnlocked = (today: TodayStore, dictation: DictationStore, initialTaskId: string) =>
  new Promise<UnlockOutcome>((resolve) => {
    const first = unlockState(today, dictation, initialTaskId);
    if (first !== 'wait') { resolve(first); return; }
    let done = false;
    let unsubToday: () => void = () => undefined;
    let unsubDict: () => void = () => undefined;
    const finish = (outcome: UnlockOutcome) => {
      if (done) return;
      done = true; clearTimeout(timer); unsubToday(); unsubDict(); resolve(outcome);
    };
    const timer = setTimeout(() => finish('timeout'), UNLOCK_WAIT_MS);
    const onChange = () => {
      const next = unlockState(today, dictation, initialTaskId);
      if (next !== 'wait') finish(next);
    };
    unsubToday = today.subscribe(onChange);
    unsubDict = dictation.subscribe(onChange);
  });

const writeNote = (today: TodayStore, day: string, taskId: string, text: string): InsertResult => {
  const ts = today.snapshot();
  const entry = ts.entries[taskKey(day, taskId)];
  if (entry?.status === 'gone' || entry?.status === 'gone-note') return 'missing';
  const task = dayTasks(ts, day).find((t) => t.id === taskId);
  if (!task) return 'missing';
  const joined = joinAppendedText(task.note, text, NOTE_LIMIT);
  if (!joined.ok) return 'too_long';
  const actions = today.actions(day, task);
  actions.set({ note: joined.text });
  actions.flush('note');
  const after = dayTasks(today.snapshot(), day).find((t) => t.id === taskId);
  return after?.note === joined.text ? 'ok' : 'blocked';
};

export const insertIntoNote = (
  today: TodayStore, dictation: DictationStore, day: string, taskId: string, text: string,
): InsertResult | Promise<InsertResult> => {
  const ts = today.snapshot();
  if (!ts.lockedIds?.has(taskId)) return writeNote(today, day, taskId, text);
  return waitUntilUnlocked(today, dictation, taskId).then((outcome) => {
    if (outcome !== 'ready') return 'blocked';
    const ds = dictation.snapshot();
    if (ds.phase !== 'result' || ds.target?.kind !== 'note') return 'blocked';
    return writeNote(today, ds.target.day, ds.target.taskId, ds.text);
  });
};

export const insertIntoDiary = (diary: DiaryStore, day: string, text: string): InsertResult => {
  const current = diary.snapshot().entries[day]?.text ?? '';
  const limit = current.length > DIARY_SOFT_LIMIT ? MAX_DIARY_LENGTH : DIARY_SOFT_LIMIT;
  const joined = joinAppendedText(current, text, limit);
  if (!joined.ok) return 'too_long';
  const res = diary.append(day, text);
  if (!res.ok) return 'too_long';
  return diary.snapshot().entries[day]?.text === joined.text ? 'ok' : 'blocked';
};

export const copyVoiceText = async (text: string): Promise<boolean> => {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch { return false; }
};
