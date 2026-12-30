// The state and voice wiring behind ReadAlong, split into small hooks (T107 review #17). Hook order matches the original
// single component: steps, toggles, receipts, figure slot, speech cleanup, then the voice chat, nav intent and handoff.
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { getSettings, putSettings, type ReadingFigure, type ReadingMistake } from '../api';
import { useTutor } from '../tutor';
import { useVoiceChat } from '../talk/useVoiceChat';
import { slotKey } from '../figure/binding';
import { slotNotice, slotSettled } from '../figure/notice';
import type { useFigures } from '../figure/useFigures';
import { afterQuestion } from './auto-conversation';
import { useListenGate } from './listen-gate';
import { useNavIntent, type Via } from './useNavIntent';
import { rememberReceipt } from './receipts';
import { pageBusy } from './read-busy';
import { focusOrder, nextQuestion, printedEnglish, questionOf, readSteps, spokenQuestion, voiceNext, type ReadStep } from './steps';
import { initialStepIndex } from './question-list';

type Tutor = ReturnType<typeof useTutor>;
type Chat = ReturnType<typeof useVoiceChat>;
type Nav = ReturnType<typeof useNavIntent>;
type Gate = ReturnType<typeof useListenGate>;
type Figures = ReturnType<typeof useFigures>;

const AUTO_VOICE_KEY = 'tutor.read.autoVoice';
const loadAutoVoice = (): boolean => {
  try { return localStorage.getItem(AUTO_VOICE_KEY) === '1'; } catch { return false; }
};

const useReadSteps = (lesson: Lesson, focus: string) => {
  const { questions } = lesson;
  const [order] = useState(() => focusOrder(lesson, focus));
  const orderedNs = useMemo(() => order.map((idx) => questions[idx].n), [order, questions]);
  const [steps] = useState(() => readSteps(lesson, order));
  const [index, setIndex] = useState(() => initialStepIndex(lesson, focus));
  const step = steps[index] ?? steps[steps.length - 1];
  const qIdx = questionOf(steps, index);
  return { orderedNs, steps, index, setIndex, step, current: qIdx >= 0 ? questions[qIdx] : undefined };
};

const useAutoToggle = (followup: boolean | undefined) => {
  const [saved, setAutoMode] = useState(loadAutoVoice);
  const toggleAuto = (on: boolean) => {
    setAutoMode(on);
    try { localStorage.setItem(AUTO_VOICE_KEY, on ? '1' : '0'); } catch { /* private mode */ }
  };
  return { autoMode: followup === true && saved, toggleAuto };
};

const useSavedVideoSetting = (setVideoEnabled: (on: boolean) => void) => useEffect(() => {
  let active = true;
  getSettings().then(({ settings }) => { if (active) setVideoEnabled(Boolean(settings.videoDemos)); }).catch(() => undefined);
  return () => { active = false; };
}, [setVideoEnabled]);

const useVideoToggle = (tutor: Tutor) => {
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [videoBusy, setVideoBusy] = useState(false);
  useSavedVideoSetting(setVideoEnabled);
  const toggleVideo = async (on: boolean) => {
    setVideoEnabled(on);
    setVideoBusy(true);
    try {
      const { settings } = await putSettings({ videoDemos: on });
      setVideoEnabled(Boolean(settings.videoDemos));
      tutor.applySettings(settings);
    } catch {
      setVideoEnabled(!on);
    } finally { setVideoBusy(false); }
  };
  return { videoEnabled, videoBusy, toggleVideo };
};

const useReceipts = () => {
  const [savedMistakes, setSavedMistakes] = useState<Record<number, ReadingMistake>>({});
  const handleMistakeSaved = useCallback((m: ReadingMistake) => { setSavedMistakes((prev) => rememberReceipt(prev, m)); }, []);
  return { savedMistakes, handleMistakeSaved };
};

// figure.attach: this question's own crop (scope lesson.id, n, no part). A save waits while it uploads; voice binds it server side.
const useFigureSlot = (figures: Figures | undefined, current: LessonQuestion | undefined) => {
  const slot = current ? figures?.state.slots[slotKey(current.n)] : undefined; // a reading question's position is its occurrence id
  const figureRef: ReadingFigure | undefined = slot?.status === 'staged' ? slot.ref : slot?.status === 'missing' ? { missing: true } : undefined;
  return { slot, figureWait: slotNotice(slot), figureRef };
};

export const useReadState = (lesson: Lesson, focus: string, figures: Figures | undefined) => {
  const tutor = useTutor();
  const reading = useReadSteps(lesson, focus);
  const auto = useAutoToggle(tutor.followup);
  const video = useVideoToggle(tutor);
  const receipts = useReceipts();
  const figure = useFigureSlot(figures, reading.current);
  // Retiring this lesson cancels any pending or active read-aloud audio so the next photo is never blocked.
  useEffect(() => () => { tutor.stopSpeech(); }, [tutor.stopSpeech]); // eslint-disable-line react-hooks/exhaustive-deps
  return { tutor, ...reading, current: reading.current!, ...auto, ...video, ...receipts, ...figure };
};
export type ReadState = ReturnType<typeof useReadState>;

const useNextFromVoice = (lesson: Lesson, s: ReadState, navRef: MutableRefObject<Nav | undefined>, onVoiceNext?: MutableRefObject<((n: number) => void) | undefined>) => useCallback((nextN: number) => {
  const target = s.steps.findIndex((x) => x.kind === 'question' && lesson.questions[x.q]?.n === nextN);
  if (target < 0) return;
  navRef.current?.move(); // another move: a pending 下一题 intent is spent
  s.setIndex(target);
  onVoiceNext?.current?.(nextN);
}, [s.steps, lesson.questions]); // eslint-disable-line react-hooks/exhaustive-deps

const useChatWithNav = (lesson: Lesson, s: ReadState, onVoiceNext?: MutableRefObject<((n: number) => void) | undefined>) => {
  const navRef = useRef<Nav | undefined>(undefined);
  const [voiceStarts, countVoiceStart] = useState(0);
  const handleNextFromVoice = useNextFromVoice(lesson, s, navRef, onVoiceNext);
  const voice = useVoiceChat({
    onPlaying: s.tutor.talk, onConnecting: s.tutor.think,
    reading: lesson.id, question: s.current.n, auto: s.autoMode, order: s.orderedNs,
    onNextQuestion: handleNextFromVoice, onMistakeSaved: s.handleMistakeSaved,
  }, () => {});
  const chat = { ...voice, voiceStarts, start: () => { countVoiceStart(n => n + 1); voice.start(); } };
  const autoRef = useRef(s.autoMode);
  autoRef.current = s.autoMode;
  const chatRef = useRef(chat);
  chatRef.current = chat;
  const said = chat.captions.lines.filter((l) => l.who === 'child').map((l) => l.text).join('|');
  const nav = useNavIntent({ lesson: lesson.id, question: s.current.n }, s.autoMode, chat.phase, said);
  navRef.current = nav;
  return { chat, nav, autoRef, chatRef, said };
};

type Refs = { nav: Nav; autoRef: MutableRefObject<boolean>; chatRef: MutableRefObject<Chat>; gate: Gate };

// Single audio owner: manual Read stops any active or connecting voice chat first (that stop is its own, not an
// end by the child) and restarts listening only for the claimed 下一题 entry (reading.next.listen).
// A new playback (this one) drops any start still held from an earlier completion (review N5).
const useOwner = ({ nav, autoRef, chatRef, gate }: Refs) => {
  const claimEntry = useCallback((): (() => void) | undefined => {
    const token = nav.claim();
    return token ? afterQuestion(token, autoRef.current, () => ({
      question: nav.token(), enabled: autoRef.current, idle: chatRef.current.phase === 'idle', start: chatRef.current.start,
    }), gate) : undefined;
  }, [nav, gate]); // eslint-disable-line react-hooks/exhaustive-deps
  const stopChatBeforeRead = useCallback((): boolean => {
    gate.drop();
    if (chatRef.current.phase === 'idle') return false;
    nav.markOwnStop();
    chatRef.current.stop();
    return true;
  }, [nav, gate]); // eslint-disable-line react-hooks/exhaustive-deps
  const owner = useMemo(() => ({ stop: stopChatBeforeRead, claim: claimEntry }), [stopChatBeforeRead, claimEntry]);
  return { owner, stopChatBeforeRead };
};

// Only the current question's natural completion can hand audio over to the mic.
const useQuestionCompletion = (current: LessonQuestion, autoMode: boolean, { autoRef, chatRef, gate }: Refs) => {
  const activeQuestion = useRef(current);
  activeQuestion.current = current;
  return (question: LessonQuestion) => afterQuestion(question, autoMode, () => ({
    question: activeQuestion.current, enabled: autoRef.current,
    idle: chatRef.current.phase === 'idle', start: chatRef.current.start,
  }), gate);
};

export const useReadVoice = (lesson: Lesson, s: ReadState, onVoiceNext?: (n: number) => void) => {
  const voiceNextRef = useRef(onVoiceNext);
  voiceNextRef.current = onVoiceNext;
  const { chat, nav, autoRef, chatRef, said } = useChatWithNav(lesson, s, voiceNextRef);
  const gate = useListenGate({
    settled: slotSettled(s.slot), auto: s.autoMode, lesson: lesson.id, said, question: s.current.n, phase: chat.phase,
  });
  const refs = { nav, autoRef, chatRef, gate };
  const { owner, stopChatBeforeRead } = useOwner(refs);
  const cancelListen = useCallback(() => { gate.cancel(); chatRef.current.stop(); }, [gate, chatRef]);
  const onQuestionReadComplete = useQuestionCompletion(s.current, s.autoMode, refs);
  const move = (i: number) => { nav.move(); if (chatRef.current.phase !== 'live') { gate.drop(); s.tutor.stopSpeech(); } s.setIndex(i); };
  return { chat, nav, owner, stopChatBeforeRead, cancelListen, onQuestionReadComplete, move };
};
export type ReadVoice = ReturnType<typeof useReadVoice>;

// A tap that opens a question reads it and every option (D67); a fresh photo is not read by itself (iPad needs a tap).
// During a live voice chat the voice tutor reads it instead, so two voices never talk at once (D70).
export const makeGo = (lesson: Lesson, s: ReadState, v: ReadVoice) => (i: number, via: Via = 'forward') => {
  const { subject, questions } = lesson;
  if (pageBusy(s.tutor.speech, v.chat.activity)) return;
  v.move(i);
  const step: ReadStep | undefined = s.steps[i];
  if (step?.kind !== 'question') return;
  const q = questions[step.q];
  const english = printedEnglish(q, subject);
  v.nav.go(via, s.autoMode, q.n); // only 下一题 to another question arms the listen intent
  if (v.chat.phase === 'live') { v.chat.say(voiceNext(q, english, subject), q.n); return; }
  const interrupted = v.stopChatBeforeRead();
  s.tutor.stopSpeech();
  s.tutor.say(spokenQuestion(q, subject), { speak: true, lang: english ? 'en' : 'zh', onComplete: interrupted ? undefined : v.onQuestionReadComplete(q) });
};

export const nextTarget = (s: ReadState) => (s.step.kind === 'point' ? -1 : nextQuestion(s.steps, s.index));
