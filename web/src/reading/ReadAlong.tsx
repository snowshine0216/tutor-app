import { useState } from 'react';
import type { Lesson } from '@tutor/shared';
import { useTutor } from '../tutor';
import { Remember } from './Remember';
import { FollowUp } from './FollowUp';
import { VideoHelp } from './VideoHelp';

export const ReadAlong = ({ lesson }: { lesson: Lesson }) => {
  const { sentence, keywords, meaning, options, subject, prompt } = lesson;
  const [index, move] = useState(0);
  const { say } = useTutor();
  const word = keywords[index];
  const english = subject === 'english';
  const speak = (text: string, en = false) => say(text, { speak: true, lang: en ? 'en' : 'zh' });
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
      {word ? <>
        <small>关键词　{index + 1} / {keywords.length}</small>
        <h3>{word.word}</h3><p>{word.meaning}</p>
        <div className="row">
          <button className="btn sm" onClick={() => speak(word.word, english)}>听读音</button>
          <Remember key={word.word} entry={{ subject, topic: word.word, note: word.meaning, state: 'unknown' }} />
        </div>
        <p>你能在题目里找到它吗？</p>
      </> : <>
        <h3>整句的意思</h3>
        <p>{meaning}</p><p>{prompt}</p>
        <button className="btn sm" onClick={() => speak(meaning + ' ' + prompt)}>听讲解</button>
      </>}
      <div className="row">
        {index > 0 && <button className="btn" onClick={() => move(index - 1)}>上一步</button>}
        {word && <button className="btn pri" onClick={() => move(index + 1)}>{index + 1 === keywords.length ? '听懂了，看整句' : '下一个词'}</button>}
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
