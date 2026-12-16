import { useState } from 'react';
import type { Lesson, LessonQuestion } from '@tutor/shared';
import { ReadButton } from './ReadButton';
import { useTutor } from '../tutor';
import { useVoiceChat } from '../talk/useVoiceChat';
import { Remember } from './Remember';
import { FollowUp } from './FollowUp';
import { VideoHelp } from './VideoHelp';
import { focusOrder, labelOf, nextQuestion, questionOf, readSteps, spokenQuestion, translated, voiceNext, type ReadStep } from './steps';

type Say = (text: string, en?: boolean) => void;

// F4 (D48): one knowledge box: read as printed, then explained, before the question.
const PointStep = ({ step, at, of, english }: { step: Extract<ReadStep, { kind: 'point' }>; at: number; of: number; english: boolean }) => <>
  <small>先学知识点　{at} / {of}</small>
  <p className="original" lang={english ? 'en' : undefined}>{step.text}</p>
  <p>{step.explain}</p>
  <div className="row">
    <ReadButton text={step.text} english={english}>读原文</ReadButton>
    <ReadButton text={step.explain}>听讲解</ReadButton>
  </div>
</>;

// D71: 第 k / N 题, plus the paper's number when it differs ("纸上第 2(1) 题").
const position = (q: LessonQuestion, at: number, of: number) =>
  `第 ${at} / ${of} 题${labelOf(q) === String(at) ? '' : ` · 纸上第 ${labelOf(q)} 题`}`;

// D67: the question on screen, with every option open (not folded away).
const QuestionCard = ({ q, at, of, subject }: { q: LessonQuestion; at: number; of: number; subject: Lesson['subject'] }) => {
  const english = subject === 'english';
  return <section className="question-card">
    <h3>题目原文　<small>{position(q, at, of)}</small></h3>
    <p className="original" lang={english ? 'en' : undefined}>{q.sentence}</p>
    <ReadButton text={spokenQuestion(q, subject)} english={english}>{translated(q, subject) ? '听中文题意' : '读题目和选项'}</ReadButton>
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
  if (step.kind === 'question') return after.kind === 'word' ? '看关键词' : '看整句意思';
  return after.kind === 'word' ? '下一个词' : '听懂了，看整句';
};

export const ReadAlong = ({ lesson, focus = '' }: { lesson: Lesson; focus?: string }) => {
  const { subject, questions } = lesson;
  const [steps] = useState(() => readSteps(lesson, focusOrder(lesson, focus)));
  const [index, move] = useState(0);
  const tutor = useTutor();
  const { say } = tutor;
  const step = steps[index] ?? steps[steps.length - 1];
  const current = questions[questionOf(steps, index)];
  const chat = useVoiceChat({ onPlaying: tutor.talk, onConnecting: tutor.think, reading: lesson.id, question: current.n }, () => {});
  const english = subject === 'english';
  const speak: Say = (text, en = false) => say(text, { speak: true, lang: en ? 'en' : 'zh' });
  // A tap that opens a question reads it and every option (D67); a fresh photo is not read by itself (iPad needs a tap).
  // During a live voice chat the voice tutor reads it instead, so two voices never talk at once (D70).
  const go = (i: number) => {
    if (tutor.speech.state === 'loading' || chat.activity === 'thinking') return;
    move(i);
    const s = steps[i];
    if (s?.kind !== 'question') return;
    if (chat.phase === 'live') chat.say(voiceNext(questions[s.q], english, subject));
    else speak(spokenQuestion(questions[s.q], subject), english);
  };
  const points = steps.filter((x) => x.kind === 'point').length;
  const words = step.kind === 'word' ? current.keywords : [];
  const forward = forwardLabel(step, steps[index + 1]);
  const next = step.kind === 'point' ? -1 : nextQuestion(steps, index);
  return <div className="read-along">
    <QuestionCard key={`q${current.n}`} q={current} at={questions.indexOf(current) + 1} of={questions.length} subject={subject} />
    <div className="read-step" aria-live="polite">
      {step.kind === 'point' && <PointStep step={step} at={index + 1} of={points} english={english} />}
      {step.kind === 'question' && <p>{translated(current, subject) ? current.meaning : english ? 'What is your answer?' : '你的答案是什么？'}</p>}
      {step.kind === 'word' && <>
        <small>关键词　{words.findIndex((k) => k.word === step.word) + 1} / {words.length}</small>
        <h3>{step.word}</h3><p>{step.meaning}</p>
        <div className="row">
          <ReadButton text={step.word} english={english}>听读音</ReadButton>
          <Remember key={step.word} entry={{ subject, topic: step.word, note: step.meaning, state: 'unknown' }} />
        </div>
        <p>你能在题目里找到它吗？</p>
      </>}
      {step.kind === 'meaning' && <>
        <h3>整句的意思</h3>
        <p>{current.meaning}</p>{subject !== 'math' && <p>{current.prompt}</p>}
        <ReadButton text={subject === 'math' ? current.meaning : current.meaning + ' ' + current.prompt}>听讲解</ReadButton>
      </>}
      <div className="row">
        {(tutor.speech.state === 'loading' || chat.activity === 'thinking') && <span role="status">正在准备，请稍等…</span>}
        {index > 0 && <button className="btn" disabled={tutor.speech.state === 'loading' || chat.activity === 'thinking'} onClick={() => move(index - 1)}>上一步</button>}
        {forward && <button className="btn pri" disabled={tutor.speech.state === 'loading' || chat.activity === 'thinking'} onClick={() => go(index + 1)}>{forward}</button>}
        {next >= 0 && <button className="btn pri" disabled={tutor.speech.state === 'loading' || chat.activity === 'thinking'} onClick={() => go(next)}>下一题</button>}
      </div>
    </div>
    <FollowUp id={lesson.id} n={current.n} chat={chat} />
    <div className="study-later">
      <strong>想再练一练吗？</strong>
      <p className="note">答错或没听懂的题会记入「学习情况」。生词保存在「知识库」。</p>
      <Remember key={current.n} review={{ id: lesson.id, n: current.n }} entry={{ subject, topic: current.sentence, note: current.meaning, state: 'review' }} />
    </div>
    <VideoHelp key={`v${current.n}`} topic={current.sentence} />
  </div>;
};
