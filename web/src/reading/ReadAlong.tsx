import { useCallback, useEffect, useRef, useState } from 'react';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { getSettings, putSettings, type ReadingMistake } from '../api';
import { ReadButton } from './ReadButton';
import { useTutor } from '../tutor';
import { useVoiceChat } from '../talk/useVoiceChat';
import { Remember } from './Remember';
import { FollowUp } from './FollowUp';
import { VideoHelp } from './VideoHelp';
import { focusOrder, labelOf, nextQuestion, questionOf, readSteps, spokenQuestion, translated, voiceNext, type ReadStep } from './steps';

type Say = (text: string, en?: boolean) => void;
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
const QuestionCard = ({ q, at, of, subject, onReadQuestion }: {
  q: LessonQuestion; at: number; of: number; subject: Lesson['subject']; onReadQuestion: () => void;
}) => {
  const english = subject === 'english';
  return <section className="question-card">
    <h3>题目原文　<small>{position(q, at, of)}</small></h3>
    <p className="original" lang={english ? 'en' : undefined}>{q.sentence}</p>
    <ReadButton primary text={spokenQuestion(q, subject)} english={english} onStart={onReadQuestion}>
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

export const ReadAlong = ({ lesson, focus = '' }: { lesson: Lesson; focus?: string }) => {
  const { subject, questions } = lesson;
  const [steps] = useState(() => readSteps(lesson, focusOrder(lesson, focus)));
  const [index, move] = useState(0);
  const [autoMode, setAutoMode] = useState(loadAutoVoice);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [videoBusy, setVideoBusy] = useState(false);
  const [mistakeHint, setMistakeHint] = useState<ReadingMistake | null>(null);
  const tutor = useTutor();
  const { say } = tutor;
  const step = steps[index] ?? steps[steps.length - 1];
  const current = questions[questionOf(steps, index)];
  const pendingAutoVoice = useRef(false);
  const wasSpeaking = useRef(false);

  useEffect(() => {
    let active = true;
    getSettings().then(({ settings }) => { if (active) setVideoEnabled(Boolean(settings.videoDemos)); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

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

  const handleNextFromVoice = useCallback((nextN: number) => {
    const target = steps.findIndex((s) => s.kind === 'question' && questions[s.q]?.n === nextN);
    if (target >= 0) {
      setMistakeHint(null);
      move(target);
    }
  }, [steps, questions]);

  const handleMistakeSaved = useCallback((m: ReadingMistake) => {
    setMistakeHint(m);
  }, []);

  const chat = useVoiceChat({
    onPlaying: tutor.talk, onConnecting: tutor.think,
    reading: lesson.id, question: current.n, auto: autoMode,
    onNextQuestion: handleNextFromVoice,
    onMistakeSaved: handleMistakeSaved,
  }, () => {});

  // Auto mode: once reading a question aloud finishes, automatically enter 语音追问 without tapping the button.
  useEffect(() => {
    if (tutor.speech.state === 'loading' || tutor.speech.state === 'playing') {
      wasSpeaking.current = true;
      return;
    }
    if (wasSpeaking.current && pendingAutoVoice.current) {
      wasSpeaking.current = false;
      pendingAutoVoice.current = false;
      if (autoMode && chat.phase === 'idle') chat.start();
    }
  }, [tutor.speech.state, autoMode, chat]);

  const english = subject === 'english';
  const speak: Say = (text, en = false) => say(text, { speak: true, lang: en ? 'en' : 'zh' });
  const markReadForAuto = () => {
    if (autoMode && chat.phase === 'idle') pendingAutoVoice.current = true;
  };
  // A tap that opens a question reads it and every option (D67); a fresh photo is not read by itself (iPad needs a tap).
  // During a live voice chat the voice tutor reads it instead, so two voices never talk at once (D70).
  const go = (i: number) => {
    if (tutor.speech.state === 'loading' || chat.activity === 'thinking') return;
    setMistakeHint(null);
    move(i);
    const s = steps[i];
    if (s?.kind !== 'question') return;
    if (chat.phase === 'live') chat.say(voiceNext(questions[s.q], english, subject));
    else {
      markReadForAuto();
      speak(spokenQuestion(questions[s.q], subject), english);
    }
  };
  const points = steps.filter((x) => x.kind === 'point').length;
  const forward = forwardLabel(step, steps[index + 1]);
  const next = step.kind === 'point' ? -1 : nextQuestion(steps, index);
  return <div className="read-along">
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
    {mistakeHint && <div className="alert-banner alert-info" role="status">
      {mistakeHint.updated
        ? `已自动更新错题本（刷新日期，累计错第 ${mistakeHint.failCount} 次）`
        : `已自动加入错题本（第 ${mistakeHint.failCount} 次）`}
    </div>}
    <QuestionCard key={`q${current.n}`} q={current} at={questions.indexOf(current) + 1} of={questions.length} subject={subject} onReadQuestion={markReadForAuto} />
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
        {index > 0 && <button className="btn" disabled={tutor.speech.state === 'loading' || chat.activity === 'thinking'} onClick={() => { setMistakeHint(null); move(index - 1); }}>上一步</button>}
        {forward && <button className="btn pri" disabled={tutor.speech.state === 'loading' || chat.activity === 'thinking'} onClick={() => go(index + 1)}>{forward}</button>}
        {next >= 0 && <button className="btn pri" disabled={tutor.speech.state === 'loading' || chat.activity === 'thinking'} onClick={() => go(next)}>下一题</button>}
      </div>
    </div>
    <FollowUp id={lesson.id} n={current.n} chat={chat} onMistake={handleMistakeSaved} />
    <div className="study-later">
      <strong>想再练一练吗？</strong>
      <p className="note">答错或没听懂的题会自动记入「学习情况」并刷新错题次数。生词保存在「知识库」。</p>
      <Remember key={current.n} review={{ id: lesson.id, n: current.n }} onMistake={handleMistakeSaved} entry={{ subject, topic: current.sentence, note: current.meaning, state: 'review' }} />
    </div>
    <VideoHelp key={`v${current.n}`} topic={chat.tools.video?.topic ?? current.sentence} started={chat.tools.video?.task} enabledOverride={videoEnabled} />
  </div>;
};
