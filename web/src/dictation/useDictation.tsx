import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { openMic } from '../audio/mic';
import { mondayOf } from '../today/days';
import type { useDiary } from '../diary/useDiary';
import { useKept } from '../keep';
import type { useToday } from '../today/useToday';
import { useTutor } from '../tutor';
import { prepareAudioContext } from '../voice/playback';
import { insertIntoDiary, insertIntoNote, isTaskMissing } from './insert';
import { createDictationStore, defaultPostDictation, sameTarget, type DictationTarget, type InsertResult } from './store';
import { INSERT_COOLDOWN_MS } from './store-types';
import { VoiceBanner } from './VoiceBanner';
import { VoiceBox } from './VoiceBox';

type Store = ReturnType<typeof createDictationStore>;
type CtxValue = {
  day: string;
  dictation: Store;
  today: ReturnType<typeof useToday>;
  diary: ReturnType<typeof useDiary>;
  recentlyInserted: DictationTarget | null;
  markInserted: (target: DictationTarget) => void;
  goTo: (target: DictationTarget) => void;
};

const DictationCtx = createContext<CtxValue | null>(null);

const makeBrowserMic = async (onFrame: (frame: Int16Array) => void, signal?: AbortSignal) => {
  const ctx = prepareAudioContext();
  if (!ctx) throw new Error('AudioContext unavailable');
  return openMic(ctx, onFrame, () => undefined, signal);
};

export const attachDictationLifecycle = (store: Store) => {
  const onHide = () => { if (document.visibilityState === 'hidden') store.leave(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', store.leave);
  return () => {
    store.leave();
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', store.leave);
  };
};

const syncTodaySnapshot = (
  today: ReturnType<typeof useToday>, dictation: Store, refs: { day: string; dayShown: boolean; renameSeq: number },
) => {
  const ts = today.store.snapshot();
  const shown = ts.dayShown !== false;
  if (ts.day !== refs.day || (refs.dayShown && !shown)) {
    refs.day = ts.day;
    dictation.leave();
  }
  refs.dayShown = shown;
  if (ts.lastRename && ts.lastRename.seq !== refs.renameSeq) {
    refs.renameSeq = ts.lastRename.seq;
    dictation.retargetTask(ts.lastRename.oldId, ts.lastRename.newId, ts.lastRename.day, ts.lastRename.scope);
  }
  const ds = dictation.snapshot();
  if (ds.phase === 'result' && ds.target?.kind === 'note') {
    dictation.markTaskMissing(isTaskMissing(today.store, ds.target.day, ds.target.taskId));
  }
};

const useSyncTodayToDictation = (today: ReturnType<typeof useToday>, dictation: Store) => {
  const initial = today.store.snapshot();
  const refs = useRef({
    day: initial.day,
    dayShown: initial.dayShown !== false,
    renameSeq: initial.lastRename?.seq ?? 0,
  });
  useEffect(() => {
    const sync = () => syncTodaySnapshot(today, dictation, refs.current);
    sync();
    const u1 = today.store.subscribe(sync);
    const u2 = dictation.subscribe(sync);
    return () => { u1(); u2(); };
  }, [dictation, today.store]);
};

const useInsertCooldown = () => {
  const [recentlyInserted, setRecentlyInserted] = useState<DictationTarget | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const markInserted = (target: DictationTarget) => {
    setRecentlyInserted(target);
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = setTimeout(() => setRecentlyInserted(null), INSERT_COOLDOWN_MS);
  };
  useEffect(() => () => { if (timer.current !== undefined) clearTimeout(timer.current); }, []);
  return { recentlyInserted, markInserted };
};

export const DictationProvider = ({
  day, today, diary, onGoTo, children,
}: {
  day: string;
  today: ReturnType<typeof useToday>;
  diary: ReturnType<typeof useDiary>;
  onGoTo: (target: DictationTarget) => void;
  children: ReactNode;
}) => {
  const { stopSpeech } = useTutor();
  const stopRef = useRef(stopSpeech); stopRef.current = stopSpeech;
  const [kept, keep] = useKept<Store | null>('today-dictation', null);
  const [fallback] = useState(() => kept ?? createDictationStore({
    openMic: makeBrowserMic, post: defaultPostDictation, stopSpeech: () => stopRef.current(),
  }));
  const dictation = kept ?? fallback;
  const cooldown = useInsertCooldown();
  useLayoutEffect(() => { if (!kept) keep(dictation); }, [dictation, keep, kept]);
  useLayoutEffect(() => attachDictationLifecycle(dictation), [dictation]);
  useSyncTodayToDictation(today, dictation);
  return <DictationCtx.Provider value={{ day, dictation, today, diary, ...cooldown, goTo: onGoTo }}>
    {children}
  </DictationCtx.Provider>;
};

export const useDictationControl = () => useContext(DictationCtx)?.dictation;

export const stopIfRecordingTask = (dictation: Store | undefined, day: string, taskId: string) => {
  const ds = dictation?.snapshot();
  if (!ds || (ds.phase !== 'opening' && ds.phase !== 'listening')) return;
  if (ds.target?.kind === 'note' && ds.target.day === day && ds.target.taskId === taskId) dictation?.stop();
};

const isSlotVisible = (
  t: DictationTarget, day: string, dayShown: boolean, missingTask: boolean | undefined,
  expanded: Readonly<Record<string, boolean>>, editingTaskId?: string,
) => dayShown && t.day === day && (
  t.kind === 'diary' || (!missingTask && editingTaskId !== t.taskId && Boolean(expanded[`${t.day}/${t.taskId}`]))
);

export const ActiveVoiceBanner = ({
  day, dayShown = true, expanded, editingTaskId,
}: { day: string; dayShown?: boolean; expanded: Readonly<Record<string, boolean>>; editingTaskId?: string }) => {
  const ctx = useContext(DictationCtx);
  const state = useSyncExternalStore(
    ctx?.dictation.subscribe ?? (() => () => undefined),
    ctx?.dictation.snapshot ?? (() => { throw new Error('missing'); }),
    ctx?.dictation.snapshot ?? (() => { throw new Error('missing'); }),
  );
  if (!ctx || !state.target) return null;
  const switchVisible = state.phase === 'result' && Boolean(state.pendingSwitch)
    && isSlotVisible(state.pendingSwitch!, day, dayShown, false, expanded, editingTaskId);
  if (switchVisible) return null;
  const slotVisible = isSlotVisible(state.target, day, dayShown, state.missingTask, expanded, editingTaskId);
  return <VoiceBanner state={state} visible={slotVisible}
    onStop={ctx.dictation.stop} onDrop={ctx.dictation.drop} onGoTo={ctx.goTo} />;
};

const VoiceSlot = ({ ctx, target, primary = false, disabled = false }: { ctx: CtxValue; target: DictationTarget; primary?: boolean; disabled?: boolean }) => {
  const state = useSyncExternalStore(ctx.dictation.subscribe, ctx.dictation.snapshot, ctx.dictation.snapshot);
  const insert = (t: DictationTarget, text: string): InsertResult | Promise<InsertResult> => {
    const out = t.kind === 'diary'
      ? insertIntoDiary(ctx.diary.store, t.day, text)
      : insertIntoNote(ctx.today.store, ctx.dictation, t.day, t.taskId, text);
    const track = (r: InsertResult) => { if (r === 'ok') ctx.markInserted(t); return r; };
    return out instanceof Promise ? out.then(track) : track(out);
  };
  return <VoiceBox target={target} state={state} actions={ctx.dictation} insert={insert}
    primary={primary} disabled={disabled} recentlyInserted={sameTarget(ctx.recentlyInserted, target)} onGoTo={ctx.goTo} />;
};

export const DiaryVoice = ({ day }: { day: string }) => {
  const ctx = useContext(DictationCtx);
  const diaryState = useSyncExternalStore(
    ctx?.diary.store.subscribe ?? (() => () => undefined),
    ctx?.diary.store.snapshot ?? (() => { throw new Error('missing'); }),
    ctx?.diary.store.snapshot ?? (() => { throw new Error('missing'); }),
  );
  if (!ctx) return null;
  const weekLoad = diaryState.weeks[mondayOf(day)]?.load ?? 'loading';
  const disabled = !diaryState.entries[day] && (weekLoad === 'failed' || weekLoad === 'loading');
  return <VoiceSlot ctx={ctx} target={{ kind: 'diary', day }} primary disabled={disabled} />;
};

export const NoteVoice = ({ taskId }: { taskId: string }) => {
  const ctx = useContext(DictationCtx);
  if (!ctx) return null;
  return <div className="diary-actions">
    <VoiceSlot ctx={ctx} target={{ kind: 'note', day: ctx.day, taskId }} />
  </div>;
};
