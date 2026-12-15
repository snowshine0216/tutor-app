import { useState } from 'react';
import type { Lesson } from '@tutor/shared';
import { useTutor } from '../tutor';
import { Remember } from './Remember';
import { FollowUp } from './FollowUp';
import { VideoHelp } from './VideoHelp';
import { readSteps, type ReadStep } from './steps';

type Say = (text: string, en?: boolean) => void;

// F4 (D48): one knowledge box: read as printed, then explained, before the question.
const PointStep = ({ step, at, of, speak, english }: { step: Extract<ReadStep, { kind: 'point' }>; at: number; of: number; speak: Say; english: boolean }) => <>
  <small>先学知识点　{at} / {of}</small>
  <p className="original" lang={english ? 'en' : undefined}>{step.text}</p>
  <p>{step.explain}</p>
  <div className="row">
    <button className="btn sm" onClick={() => speak(step.text, english)}>读原文</button>
    <button className="btn sm" onClick={() => speak(step.explain)}>听讲解</button>
  </div>
</>;

export const ReadAlong = ({ lesson }: { lesson: Lesson }) => {
  const { subject } = lesson;
  const { sentence, keywords, meaning, options, prompt } = lesson.questions[0]; // T98 adds 下一题
  const [index, move] = useState(0);
  const { say } = useTutor();
  const steps = readSteps(lesson);
  const step = steps[index] ?? steps[steps.length - 1];
  const points = steps.filter((x) => x.kind === 'point').length;
  const words = keywords.length;
  const english = subject === 'english';
  const speak: Say = (text, en = false) => say(text, { speak: true, lang: en ? 'en' : 'zh' });
  const nextLabel = step.kind === 'point' ? (index + 1 === points ? '学会了，看题目' : '下一个知识点')
    : index + 1 === points + words ? '听懂了，看整句' : '下一个词';
  return <div className="read-along">
    <h3>题目原文</h3>
    <p className="original">{sentence}</p>
    <button className="btn sm" onClick={() => speak(sentence, english)}>读原文</button>
    {options.length > 0 && <details className="choices-read"><summary>右边的选项 · {options.length}</summary>
      {options.map((option, i) => <div className="row" key={i}>
        <button className="btn sm" onClick={() => speak(option, english)}>{option}</button>
        <Remember entry={{ subject, topic: option.replace(/^[a-z][.)]\s*/i, ''), note: '', state: 'unknown' }} />
      </div>)}
    </details>}
    <div className="read-step" aria-live="polite">
      {step.kind === 'point' && <PointStep step={step} at={index + 1} of={points} speak={speak} english={english} />}
      {step.kind === 'word' && <>
        <small>关键词　{index - points + 1} / {words}</small>
        <h3>{step.word}</h3><p>{step.meaning}</p>
        <div className="row">
          <button className="btn sm" onClick={() => speak(step.word, english)}>听读音</button>
          <Remember key={step.word} entry={{ subject, topic: step.word, note: step.meaning, state: 'unknown' }} />
        </div>
        <p>你能在题目里找到它吗？</p>
      </>}
      {step.kind === 'meaning' && <>
        <h3>整句的意思</h3>
        <p>{meaning}</p><p>{prompt}</p>
        <button className="btn sm" onClick={() => speak(meaning + ' ' + prompt)}>听讲解</button>
      </>}
      <div className="row">
        {index > 0 && <button className="btn" onClick={() => move(index - 1)}>上一步</button>}
        {step.kind !== 'meaning' && <button className="btn pri" onClick={() => move(index + 1)}>{nextLabel}</button>}
      </div>
    </div>
    <FollowUp id={lesson.id} />
    <div className="study-later">
      <strong>想再练一练吗？</strong>
      <p className="note">记下生词或题目，再点「生成练习单」。也可以在家长的知识库里复习。</p>
      <Remember entry={{ subject, topic: sentence, note: meaning, state: 'review' }} />
    </div>
    <VideoHelp topic={sentence} />
  </div>;
};
