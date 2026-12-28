import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { openMic } from '../audio/mic';
import { joinAppendedText, NOTE_LIMIT } from '../diary/logic';
import type { useDiary } from '../diary/useDiary';
import { useKept } from '../keep';
import type { useToday } from '../today/useToday';
import { dayTasks } from '../today/view';
import { useTutor } from '../tutor';
import { prepareAudioContext } from '../voice/playback';
import { createDictationStore, defaultPostDictation, type DictationTarget, type InsertResult } from './store';
import { VoiceBox } from './VoiceBox';

type Store = ReturnType<typeof createDictationStore>;
type CtxValue = {
  day: string;
  dictation: Store;
  today: ReturnType<typeof useToday>;
  diary: ReturnType<typeof useDiary>;
};

const DictationCtx = createContext<CtxValue | null>(null);

const makeBrowserMic = async (onFrame: (frame: Int16Array) => void) => {
  const ctx = prepareAudioContext();
  if (!ctx) throw new Error('AudioContext unavailable');
  return openMic(ctx, onFrame, () => undefined);
};

const attachLifecycle = (store: Store) => {
  const onHide = () => { if (document.visibilityState === 'hidden') store.leave(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', store.leave);
  return () => {
    store.leave();
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', store.leave);
  };
};

const insertIntoDiary = (diary: ReturnType<typeof useDiary>, day: string, text: string): InsertResult =>
  diary.store.append(day, text).ok ? 'ok' : 'too_long';

const insertIntoNote = (today: ReturnType<typeof useToday>, day: string, taskId: string, text: string): InsertResult => {
  const task = dayTasks(today.store.snapshot(), day).find((t) => t.id === taskId);
  if (!task) return 'missing';
  const joined = joinAppendedText(task.note, text, NOTE_LIMIT);
  if (!joined.ok) return 'too_long';
  const actions = today.store.actions(day, task);
  actions.set({ note: joined.text });
  actions.flush('note');
  return 'ok';
};

export const DictationProvider = ({
  day, today, diary, children,
}: { day: string; today: ReturnType<typeof useToday>; diary: ReturnType<typeof useDiary>; children: ReactNode }) => {
  const { stopSpeech } = useTutor();
  const stopRef = useRef(stopSpeech);
  stopRef.current = stopSpeech;
  const [kept, keep] = useKept<Store | null>('today-dictation', null);
  const [fallback] = useState(() => kept ?? createDictationStore({
    openMic: makeBrowserMic,
    post: defaultPostDictation,
    stopSpeech: () => stopRef.current(),
  }));
  const dictation = kept ?? fallback;
  useLayoutEffect(() => { if (!kept) keep(dictation); }, [dictation, keep, kept]);
  useLayoutEffect(() => attachLifecycle(dictation), [dictation]);
  return <DictationCtx.Provider value={{ day, dictation, today, diary }}>{children}</DictationCtx.Provider>;
};

const VoiceSlot = ({
  ctx, target, primary = false,
}: { ctx: CtxValue; target: DictationTarget; primary?: boolean }) => {
  const state = useSyncExternalStore(ctx.dictation.subscribe, ctx.dictation.snapshot, ctx.dictation.snapshot);
  const insert = (t: DictationTarget, text: string): InsertResult =>
    t.kind === 'diary' ? insertIntoDiary(ctx.diary, t.day, text) : insertIntoNote(ctx.today, t.day, t.taskId, text);
  return <VoiceBox target={target} state={state} actions={ctx.dictation} insert={insert} primary={primary} />;
};

export const DiaryVoice = ({ day }: { day: string }) => {
  const ctx = useContext(DictationCtx);
  return ctx ? <VoiceSlot ctx={ctx} target={{ kind: 'diary', day }} primary /> : null;
};

export const NoteVoice = ({ taskId }: { taskId: string }) => {
  const ctx = useContext(DictationCtx);
  if (!ctx) return null;
  return <div className="diary-actions">
    <VoiceSlot ctx={ctx} target={{ kind: 'note', day: ctx.day, taskId }} />
  </div>;
};
