// State, media stop, focus restoration and seen tracking for the 拍照读题 question list (T159 part 1).
import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from 'react';
import type { Lesson } from '@tutor/shared';
import { initialListView } from './question-list';
import { pageBusy } from './read-busy';
import { makeGo, type ReadState, type ReadVoice } from './useReadAlong';
import type { Via } from './useNavIntent';

type PendingFocus = { kind: 'heading' } | { kind: 'row'; key: string } | null;

export type QuestionListCtrl = {
  hasList: boolean;
  showList: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  setRowRef: (key: string, el: HTMLButtonElement | null) => void;
  openRow: (qIndex: number) => void;
  backToList: () => void;
  moveTo: (i: number, via?: Via) => void;
  goBack: () => void;
  place: () => number;
  followNext: (n: number, askedAt?: number) => void;
  openFromVoice: (n: number) => void;
};

type Args = {
  lesson: Lesson; focus: string; s: ReadState; v: ReadVoice;
  closeTalk: () => void; onMarkSeen?: (n: number) => void;
};

type ListRefs = {
  lastKey: MutableRefObject<string | null>;
  lastPoint: MutableRefObject<number>;
  place: MutableRefObject<number>;
  pending: MutableRefObject<PendingFocus>;
  heading: RefObject<HTMLHeadingElement | null>;
  rows: MutableRefObject<Map<string, HTMLButtonElement>>;
};

const useListRefs = (initialKey: string | null): ListRefs => ({
  lastKey: useRef<string | null>(initialKey),
  lastPoint: useRef(0),
  place: useRef(0),
  pending: useRef<PendingFocus>(null),
  heading: useRef<HTMLHeadingElement | null>(null),
  rows: useRef(new Map<string, HTMLButtonElement>()),
});

const applyFocus = (pending: PendingFocus, showList: boolean, refs: ListRefs): boolean => {
  if (!pending) return false;
  const target = pending.kind === 'heading' && !showList
    ? refs.heading.current
    : pending.kind === 'row' && showList ? refs.rows.current.get(pending.key) : null;
  if (!target) return false;
  target.scrollIntoView?.({ block: pending.kind === 'heading' ? 'start' : 'nearest' });
  target.focus?.({ preventScroll: true });
  return true;
};

const stopMedia = ({ s, v, closeTalk }: Args) => {
  closeTalk();
  s.tutor.stopSpeech();
  v.stopChatBeforeRead();
  v.cancelListen();
  v.nav.move();
};

const enterList = (refs: ListRefs, setMode: (m: 'list' | 'question') => void) => {
  refs.pending.current = refs.lastKey.current ? { kind: 'row', key: refs.lastKey.current } : null;
  setMode('list');
};

const openStepAt = (args: Args, refs: ListRefs, showList: boolean, setMode: (m: 'list' | 'question') => void, i: number, via: Via | undefined, force: boolean) => {
  const { lesson, s, v, closeTalk } = args;
  if (pageBusy(s.tutor.speech, v.chat.activity)) return;
  refs.place.current += 1;
  const target = s.steps[i];
  if (target?.kind === 'point') refs.lastPoint.current = i;
  if (target?.kind === 'question') {
    refs.lastKey.current = `q:${target.q}`;
    if (force || showList) { refs.pending.current = { kind: 'heading' }; setMode('question'); }
  }
  closeTalk();
  makeGo(lesson, s, v)(i, via);
};

const stepBackFrom = (args: Args, refs: ListRefs, hasList: boolean, setMode: (m: 'list' | 'question') => void) => {
  const { s, v, closeTalk } = args;
  refs.place.current += 1;
  const prev = s.index - 1;
  const target = s.steps[prev];
  if (hasList && s.step.kind === 'question' && target?.kind === 'point') {
    stopMedia(args); refs.lastPoint.current = prev; v.move(prev); enterList(refs, setMode); return;
  }
  if (target?.kind === 'point') refs.lastPoint.current = prev;
  if (target?.kind === 'question') refs.lastKey.current = `q:${target.q}`;
  closeTalk(); v.move(prev);
};

type Latest = MutableRefObject<{ args: Args; showList: boolean }>;

const findQuestionStep = ({ lesson, s }: Args, n: number) =>
  s.steps.findIndex((x) => x.kind === 'question' && lesson.questions[x.q]?.n === n);

const makeLateHandlers = (refs: ListRefs, latest: Latest, setMode: (m: 'list' | 'question') => void) => ({
  followNext: (n: number, askedAt?: number) => {
    if (askedAt !== undefined && askedAt !== refs.place.current) return;
    const cur = latest.current;
    const i = findQuestionStep(cur.args, n);
    if (i >= 0) openStepAt(cur.args, refs, cur.showList, setMode, i, 'next', false);
  },
  openFromVoice: (n: number) => {
    refs.place.current += 1;
    const cur = latest.current;
    const i = findQuestionStep(cur.args, n);
    const step = i >= 0 ? cur.args.s.steps[i] : undefined;
    if (step?.kind === 'question') refs.lastKey.current = `q:${step.q}`;
    cur.args.closeTalk();
    if (cur.showList && step?.kind === 'question') { refs.pending.current = { kind: 'heading' }; setMode('question'); }
  },
});

const makeRowHandlers = (args: Args, refs: ListRefs, hasList: boolean, showList: boolean, setMode: (m: 'list' | 'question') => void, latest: Latest) => ({
  openRow: (qIndex: number) => {
    const i = args.s.steps.findIndex((x) => x.kind === 'question' && x.q === qIndex);
    if (i >= 0) openStepAt(args, refs, showList, setMode, i, 'forward', true);
  },
  backToList: () => {
    refs.place.current += 1;
    stopMedia(args);
    if (args.s.steps[0]?.kind === 'point') args.v.move(refs.lastPoint.current);
    enterList(refs, setMode);
  },
  moveTo: (i: number, via?: Via) => openStepAt(args, refs, showList, setMode, i, via, false),
  goBack: () => stepBackFrom(args, refs, hasList, setMode),
  place: () => refs.place.current,
  ...makeLateHandlers(refs, latest, setMode),
});

const useListEffects = (args: Args, refs: ListRefs, showList: boolean) => {
  const { lesson, s, onMarkSeen } = args;
  useEffect(() => {
    if (showList || !s.current) return;
    const qIdx = lesson.questions.indexOf(s.current);
    if (qIdx >= 0) refs.lastKey.current = `q:${qIdx}`;
    onMarkSeen?.(s.current.n);
  }, [showList, s.current?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (applyFocus(refs.pending.current, showList, refs)) refs.pending.current = null;
  }, [showList, s.current?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { refs.place.current += 1; }, [lesson.id]); // eslint-disable-line react-hooks/exhaustive-deps
};

export const useQuestionList = (args: Args): QuestionListCtrl => {
  const [initial] = useState(() => initialListView(args.lesson, args.focus));
  const [mode, setMode] = useState<'list' | 'question'>(initial.startInList ? 'list' : 'question');
  const refs = useListRefs(initial.focusRowKey);
  const showList = initial.hasList && mode === 'list';
  const latest = useRef({ args, showList });
  latest.current = { args, showList };
  const setRowRef = (key: string, el: HTMLButtonElement | null) => {
    if (el) refs.rows.current.set(key, el);
    else refs.rows.current.delete(key);
  };
  useListEffects(args, refs, showList);
  const handlers = makeRowHandlers(args, refs, initial.hasList, showList, setMode, latest);
  return { hasList: initial.hasList, showList, headingRef: refs.heading, setRowRef, ...handlers };
};
