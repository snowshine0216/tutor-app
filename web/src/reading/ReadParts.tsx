// The presentational pieces of the reading page (ReadAlong), split out so each stays small (T107 review #17).
import type { Lesson, LessonQuestion } from '@tutor/shared';
import type { ReadingFigure, ReadingMistake } from '../api';
import { ReadButton } from './ReadButton';
import { Remember, RememberReview } from './Remember';
import { useTutor } from '../tutor';
import type { Via } from './useNavIntent';
import { labelOf, spokenQuestion, translated, type ReadStep } from './steps';

// F4 (D48): one knowledge box: read as printed, then explained, before the question.
export const PointStep = ({ step, at, of, english }: { step: Extract<ReadStep, { kind: 'point' }>; at: number; of: number; english: boolean }) => <>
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
export const QuestionCard = ({ q, at, of, subject, completion }: {
  q: LessonQuestion; at: number; of: number; subject: Lesson['subject']; completion?: () => (() => void) | undefined;
}) => {
  const english = subject === 'english';
  return <section className="question-card">
    <h3>题目原文　<small>{position(q, at, of)}</small></h3>
    <p className="original" lang={english ? 'en' : undefined}>{q.sentence}</p>
    <ReadButton primary entry text={spokenQuestion(q, subject)} english={english} completion={completion}>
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

export const forwardLabel = (step: ReadStep, after: ReadStep | undefined): string | null => {
  if (!after) return null;
  if (step.kind === 'point') return after.kind === 'point' ? '下一个知识点' : '学会了，看题目';
  if (after.kind === 'question') return null; // the next question is 下一题
  return '看整句意思';
};

type TogglesProps = { autoMode?: boolean; videoEnabled: boolean; videoBusy: boolean; onAuto: (on: boolean) => void; onVideo: (on: boolean) => void };
export const Toggles = ({ autoMode, videoEnabled, videoBusy, onAuto, onVideo }: TogglesProps) => (
  <div className="read-toggles">
    {autoMode !== undefined && <label className="toggle-pill">
      <input type="checkbox" checked={autoMode} onChange={(e) => onAuto(e.target.checked)} />
      <span>自动模式：读完自动语音追问并切下一题</span>
    </label>}
    <label className="toggle-pill">
      <input type="checkbox" checked={videoEnabled} disabled={videoBusy} onChange={(e) => onVideo(e.target.checked)} />
      <span>开启视频讲解</span>
    </label>
  </div>
);

const Meaning = ({ current, subject }: { current: LessonQuestion; subject: Lesson['subject'] }) => <>
  <h3>整句的意思</h3>
  <p>{current.meaning}</p>{subject !== 'math' && <p>{current.prompt}</p>}
  <ReadButton text={subject === 'math' ? current.meaning : current.meaning + ' ' + current.prompt}>听讲解</ReadButton>
</>;

type StepProps = {
  step: ReadStep; index: number; points: number; current: LessonQuestion; subject: Lesson['subject']; busy: boolean;
  forward: string | null; next: number; onBack: () => void; onGo: (i: number, via?: Via) => void;
};
export const StepPanel = ({ step, index, points, current, subject, busy, forward, next, onBack, onGo }: StepProps) => {
  const english = subject === 'english';
  return <div className="read-step" aria-live="polite">
    {step.kind === 'point' && <PointStep step={step} at={index + 1} of={points} english={english} />}
    {step.kind === 'question' && <p>{translated(current, subject) ? current.meaning : english ? 'What is your answer?' : '你的答案是什么？'}</p>}
    {step.kind === 'meaning' && <Meaning current={current} subject={subject} />}
    <div className="row">
      {busy && <span role="status">正在准备，请稍等…</span>}
      {index > 0 && <button className="btn" disabled={busy} onClick={onBack}>上一步</button>}
      {forward && <button className="btn pri" disabled={busy} onClick={() => onGo(index + 1)}>{forward}</button>}
      {next >= 0 && <button className="btn pri" disabled={busy} onClick={() => onGo(next, 'next')}>下一题</button>}
    </div>
  </div>;
};

type StudyProps = {
  lesson: Lesson; current: LessonQuestion; figureRef?: ReadingFigure; figureWait: string; receipt?: ReadingMistake; onMistake: (m: ReadingMistake) => void;
};
export const StudyLater = ({ lesson, current, figureRef, figureWait, receipt, onMistake }: StudyProps) => {
  const { followup } = useTutor();
  const tip = followup
    ? '答错或没听懂的题会自动记入「学习情况」。求助后第一次答对不算错。'
    : '想复习的题可以记到「学习情况」。';
  return <div className="study-later">
    <strong>想再练一练吗？</strong>
    <p className="note">{tip}生词保存在「知识库」。</p>
    <RememberReview key={current.n} review={{ id: lesson.id, n: current.n, ...(figureRef ? { figure: figureRef } : {}) }} wait={figureWait} receipt={receipt} onMistake={onMistake} entry={{ subject: lesson.subject, topic: current.sentence, note: current.meaning, state: 'review' }} />
  </div>;
};
