// The state and speech wiring behind ReadAlong: steps, video toggle, receipts, figure slot, speech cleanup, and moving.
import { useCallback, useEffect, useState } from 'react';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { getSettings, putSettings, type ReadingFigure, type ReadingMistake } from '../api';
import { useTutor } from '../tutor';
import { slotKey } from '../figure/binding';
import { slotNotice } from '../figure/notice';
import type { useFigures } from '../figure/useFigures';
import { rememberReceipt } from './receipts';
import { pageBusy } from './read-busy';
import { focusOrder, nextQuestion, printedEnglish, questionOf, readSteps, spokenQuestion, type ReadStep } from './steps';
import { initialStepIndex } from './question-list';

type Tutor = ReturnType<typeof useTutor>;
type Figures = ReturnType<typeof useFigures>;

const useReadSteps = (lesson: Lesson, focus: string) => {
  const { questions } = lesson;
  const [order] = useState(() => focusOrder(lesson, focus));
  const [steps] = useState(() => readSteps(lesson, order));
  const [index, setIndex] = useState(() => initialStepIndex(lesson, focus));
  const step = steps[index] ?? steps[steps.length - 1];
  const qIdx = questionOf(steps, index);
  return { steps, index, setIndex, step, current: qIdx >= 0 ? questions[qIdx] : undefined };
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

// figure.attach: this question's own crop (scope lesson.id, n, no part). A save waits while it uploads.
const useFigureSlot = (figures: Figures | undefined, current: LessonQuestion | undefined) => {
  const slot = current ? figures?.state.slots[slotKey(current.n)] : undefined; // a reading question's position is its occurrence id
  const figureRef: ReadingFigure | undefined = slot?.status === 'staged' ? slot.ref : slot?.status === 'missing' ? { missing: true } : undefined;
  return { slot, figureWait: slotNotice(slot), figureRef };
};

export const useReadState = (lesson: Lesson, focus: string, figures: Figures | undefined) => {
  const tutor = useTutor();
  const reading = useReadSteps(lesson, focus);
  const video = useVideoToggle(tutor);
  const receipts = useReceipts();
  const figure = useFigureSlot(figures, reading.current);
  // Retiring this lesson cancels any pending or active read-aloud audio so the next photo is never blocked.
  useEffect(() => () => { tutor.stopSpeech(); }, [tutor.stopSpeech]); // eslint-disable-line react-hooks/exhaustive-deps
  return { tutor, ...reading, current: reading.current!, ...video, ...receipts, ...figure };
};
export type ReadState = ReturnType<typeof useReadState>;

export const useReadVoice = (s: ReadState) => {
  const move = (i: number) => { s.tutor.stopSpeech(); s.setIndex(i); };
  return { move };
};
export type ReadVoice = ReturnType<typeof useReadVoice>;

// A tap that opens a question stops the old voice and reads the new question and every option once (D67, T159).
export const makeGo = (lesson: Lesson, s: ReadState, v: ReadVoice) => (i: number) => {
  const { subject, questions } = lesson;
  if (pageBusy(s.tutor.speech)) return;
  v.move(i);
  const step: ReadStep | undefined = s.steps[i];
  if (step?.kind !== 'question') return;
  const q = questions[step.q];
  const english = printedEnglish(q, subject);
  s.tutor.stopSpeech();
  s.tutor.say(spokenQuestion(q, subject), { speak: true, lang: english ? 'en' : 'zh' });
};

export const nextTarget = (s: ReadState) => (s.step.kind === 'point' ? -1 : nextQuestion(s.steps, s.index));
