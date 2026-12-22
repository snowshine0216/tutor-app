import { afterQuestion } from './auto-conversation';
import { useNavIntent, type Via } from './useNavIntent';
import { useListenGate } from './listen-gate';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { getSettings, putSettings, type ReadingFigure, type ReadingMistake } from '../api';
import { rememberReceipt } from './receipts';
import { ReadButton, ReadOwnerContext } from './ReadButton';
import { useTutor } from '../tutor';
import { useVoiceChat } from '../talk/useVoiceChat';
import { Remember, RememberReview } from './Remember';
import { FollowUp } from './FollowUp';
import { VideoHelp } from './VideoHelp';
import { FigureCard } from '../figure/FigureCard';
import { slotKey } from '../figure/binding';
import { slotNotice, slotSettled } from '../figure/notice';
import type { useFigures } from '../figure/useFigures';
import { focusOrder, labelOf, nextQuestion, questionOf, readSteps, spokenQuestion, translated, voiceNext, type ReadStep } from './steps';

const AUTO_VOICE_KEY = 'tutor.read.autoVoice';

const loadAutoVoice = (): boolean => {
  try { return localStorage.getItem(AUTO_VOICE_KEY) === '1'; } catch { return false; }
};

// F4 (D48): one knowledge box: read as printed, then explained, before the question.
const PointStep = ({ step, at, of, english }: { step: Extract<ReadStep, { kind: 'point' }>; at: number; of: number; english: boolean }) => <>
  <small>先学知识点　{at} / {of}</small>
  <p className="original" lang={english ? 'en' : undefined}>{step.text}</p>
  <p>{step.explain}</p>
  <div className="row">
    <ReadButton primary text={step.text} english={english}>读原文</ReadButton>
    <ReadButton text={step.explain}>听讲解</ReadButton>
  </div>
</>;

// D71: 第 k / N 题, plus the paper's number when it differs ("纸上第 2(1) 题").
const position = (q: LessonQuestion, at: number, of: number) =>
  `第 ${at} / ${of} 题${labelOf(q) === String(at) ? '' : ` · 纸上第 ${labelOf(q)} 题`}`;

// D67: the question on screen, with every option open (not folded away).
const QuestionCard = ({ q, at, of, subject, onReadComplete }: {
  q: LessonQuestion; at: number; of: number; subject: Lesson['subject']; onReadComplete?: () => void;
}) => {
  const english = subject === 'english';
  return <section className="question-card">
    <h3>题目原文　<small>{position(q, at, of)}</small></h3>
    <p className="original" lang={english ? 'en' : undefined}>{q.sentence}</p>
    <ReadButton primary entry text={spokenQuestion(q, subject)} english={english} onComplete={onReadComplete}>
      {translated(q, subject) ? '听中文题意' : '读题目和选项'}
    </ReadButton>
    {q.options.length > 0 && <div className="choices-read" aria-label="选项">
      {q.options.map((option, i) => <div className="row" key={i}>
        <ReadButton text={option} english={english}>{option}</ReadButton>
        <Remember entry={{ subject, topic: option.replace(/^[a-z][.)]\s*/i, ''), note: '', state: 'unknown' }} />
      </div>)}
    </div>}
  </section>;
};

const forwardLabel = (step: ReadStep, after: ReadStep | undefined): string | null => {
  if (!after) return null;
  if (step.kind === 'point') return after.kind === 'point' ? '下一个知识点' : '学会了，看题目';
  if (after.kind === 'question') return null; // the next question is 下一题
  return '看整句意思';
};

export const ReadAlong = ({ lesson, focus = '', figures }: { lesson: Lesson; focus?: string; figures?: ReturnType<typeof useFigures> }) => {
  const { subject, questions } = lesson;
  const [order] = useState(() => focusOrder(lesson, focus));
  const orderedNs = useMemo(() => order.map((idx) => questions[idx].n), [order, questions]);
  const [steps] = useState(() => readSteps(lesson, order));
  const [index, setIndex] = useState(0);
  const [autoMode, setAutoMode] = useState(loadAutoVoice);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [videoBusy, setVideoBusy] = useState(false);
  const [savedMistakes, setSavedMistakes] = useState<Record<number, ReadingMistake>>({});
  const tutor = useTutor();
  const { say, stopSpeech } = tutor;
  const step = steps[index] ?? steps[steps.length - 1];
  const current = questions[questionOf(steps, index)];
  const receipt = savedMistakes[current.n];
  // figure.attach: this question's own crop (scope lesson.id, n, no part). A save waits while it uploads; voice binds it server side.
  const slot = figures?.state.slots[slotKey(current.n)]; // a reading question's position is its occurrence id
  const figureWait = slotNotice(slot);
  const gate = useListenGate(slotSettled(slot)); // review #7: no automatic listening while this question's crop uploads
  const figureRef: ReadingFigure | undefined = slot?.status === 'staged' ? slot.ref : slot?.status === 'missing' ? { missing: true } : undefined;

  useEffect(() => {
    let active = true;
    getSettings().then(({ settings }) => { if (active) setVideoEnabled(Boolean(settings.videoDemos)); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  // Retiring this lesson cancels any pending or active read-aloud audio so the next photo is never blocked.
  useEffect(() => () => { stopSpeech(); }, [stopSpeech]);

  const toggleAuto = (on: boolean) => {
    setAutoMode(on);
    try { localStorage.setItem(AUTO_VOICE_KEY, on ? '1' : '0'); } catch { /* private mode */ }
  };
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

  const navRef = useRef<ReturnType<typeof useNavIntent> | undefined>(undefined);
  const handleNextFromVoice = useCallback((nextN: number) => {
    const target = steps.findIndex((s) => s.kind === 'question' && questions[s.q]?.n === nextN);
    if (target < 0) return;
    navRef.current?.move(); // another move: a pending 下一题 intent is spent
    setIndex(target);
  }, [steps, questions]);

  const handleMistakeSaved = useCallback((m: ReadingMistake) => {
    setSavedMistakes((prev) => rememberReceipt(prev, m));
  }, []);

  const chat = useVoiceChat({
    onPlaying: tutor.talk, onConnecting: tutor.think,
    reading: lesson.id, question: current.n, auto: autoMode, order: orderedNs,
    onNextQuestion: handleNextFromVoice,
    onMistakeSaved: handleMistakeSaved,
  }, () => {});

  const autoRef = useRef(autoMode);
  autoRef.current = autoMode;
  const chatRef = useRef(chat);
  chatRef.current = chat;

  const childSaid = chat.captions.lines.filter((l) => l.who === 'child').map((l) => l.text).join('|');
  const nav = useNavIntent({ lesson: lesson.id, question: current.n }, autoMode, chat.phase, childSaid);
  navRef.current = nav;
  const move = (i: number) => { nav.move(); setIndex(i); };
  // reading.next.listen: the first full Read after 下一题 resumes listening on this question, once, if still current.
  const claimEntry = useCallback((): (() => void) | undefined => {
    const token = nav.claim();
    return token ? afterQuestion(token, autoRef.current, () => ({
      question: nav.token(), enabled: autoRef.current, idle: chatRef.current.phase === 'idle', start: chatRef.current.start,
    }), gate) : undefined;
  }, [nav, gate]);

  // Single audio owner: manual Read stops any active or connecting voice chat first (that stop is its own, not an
  // end by the child) and restarts listening only for the claimed 下一题 entry.
  const stopChatBeforeRead = useCallback((): boolean => {
    if (chatRef.current.phase === 'idle') return false;
    nav.markOwnStop();
    chatRef.current.stop();
    return true;
  }, [nav]);
  const owner = useMemo(() => ({ stop: stopChatBeforeRead, claim: claimEntry }), [stopChatBeforeRead, claimEntry]);

  // Only the current question's natural completion can hand audio over to the mic.
  const activeQuestion = useRef(current);
  activeQuestion.current = current;
  const onQuestionReadComplete = (question: LessonQuestion) => afterQuestion(question, autoMode, () => ({
    question: activeQuestion.current, enabled: autoRef.current,
    idle: chatRef.current.phase === 'idle', start: chatRef.current.start,
  }), gate);

  const english = subject === 'english';
  // A tap that opens a question reads it and every option (D67); a fresh photo is not read by itself (iPad needs a tap).
  // During a live voice chat the voice tutor reads it instead, so two voices never talk at once (D70).
  const go = (i: number, via: Via = 'forward') => {
    if (tutor.speech.state === 'loading' || chat.activity === 'thinking') return;
    move(i);
    const s = steps[i];
    if (s?.kind !== 'question') return;
    nav.go(via, autoMode, questions[s.q].n); // only 下一题 to another question arms the listen intent
    if (chat.phase === 'live') chat.say(voiceNext(questions[s.q], english, subject), questions[s.q].n);
    else {
      const interrupted = stopChatBeforeRead();
      say(spokenQuestion(questions[s.q], subject), {
        speak: true,
        lang: english ? 'en' : 'zh',
        onComplete: interrupted ? undefined : onQuestionReadComplete(questions[s.q]),
      });
    }
  };
  const points = steps.filter((x) => x.kind === 'point').length;
  const forward = forwardLabel(step, steps[index + 1]);
  const next = step.kind === 'point' ? -1 : nextQuestion(steps, index);
  return <ReadOwnerContext.Provider value={owner}>
    <div className="read-along">
      <div className="read-toggles">
        <label className="toggle-pill">
          <input type="checkbox" checked={autoMode} onChange={(e) => toggleAuto(e.target.checked)} />
          <span>自动模式：读完自动语音追问并切下一题</span>
        </label>
        <label className="toggle-pill">
          <input type="checkbox" checked={videoEnabled} disabled={videoBusy} onChange={(e) => void toggleVideo(e.target.checked)} />
          <span>开启视频讲解</span>
        </label>
      </div>
      <QuestionCard
        key={`q${current.n}`}
        q={current}
        at={questions.indexOf(current) + 1}
        of={questions.length}
        subject={subject}
        onReadComplete={onQuestionReadComplete(current)}
      />
      {figures && slot && <FigureCard slot={slot} onStage={(r) => figures.stage(slot, r)} onUpload={(f) => figures.upload(slot, f)} onMissing={() => figures.markMissing(slot)} />}
      <div className="read-step" aria-live="polite">
        {step.kind === 'point' && <PointStep step={step} at={index + 1} of={points} english={english} />}
        {step.kind === 'question' && <p>{translated(current, subject) ? current.meaning : english ? 'What is your answer?' : '你的答案是什么？'}</p>}
        {step.kind === 'meaning' && <>
          <h3>整句的意思</h3>
          <p>{current.meaning}</p>{subject !== 'math' && <p>{current.prompt}</p>}
          <ReadButton text={subject === 'math' ? current.meaning : current.meaning + ' ' + current.prompt}>听讲解</ReadButton>
        </>}
        <div className="row">
          {(tutor.speech.state === 'loading' || chat.activity === 'thinking') && <span role="status">正在准备，请稍等…</span>}
          {index > 0 && <button className="btn" disabled={tutor.speech.state === 'loading' || chat.activity === 'thinking'} onClick={() => move(index - 1)}>上一步</button>}
          {forward && <button className="btn pri" disabled={tutor.speech.state === 'loading' || chat.activity === 'thinking'} onClick={() => go(index + 1)}>{forward}</button>}
          {next >= 0 && <button className="btn pri" disabled={tutor.speech.state === 'loading' || chat.activity === 'thinking'} onClick={() => go(next, 'next')}>下一题</button>}
        </div>
      </div>
      <FollowUp id={lesson.id} n={current.n} order={orderedNs} chat={chat} onMistake={handleMistakeSaved} figure={figureRef} figureWait={figureWait} />
      <div className="study-later">
        <strong>想再练一练吗？</strong>
        <p className="note">答错或没听懂的题会自动记入「学习情况」。求助后第一次答对不算错。生词保存在「知识库」。</p>
        <RememberReview key={current.n} review={{ id: lesson.id, n: current.n, ...(figureRef ? { figure: figureRef } : {}) }} wait={figureWait} receipt={receipt} onMistake={handleMistakeSaved} entry={{ subject, topic: current.sentence, note: current.meaning, state: 'review' }} />
      </div>
      <VideoHelp key={`v${current.n}`} topic={chat.tools.video?.topic ?? current.sentence} started={chat.tools.video?.task} enabledOverride={videoEnabled} />
    </div>
  </ReadOwnerContext.Provider>;
};
