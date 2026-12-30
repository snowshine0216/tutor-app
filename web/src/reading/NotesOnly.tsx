import { useState } from 'react';
import type { Lesson } from '@tutor/shared';
import { useTutor } from '../tutor';
import { QuestionList } from './QuestionList';
import { PointStep } from './ReadParts';
import { readSteps } from './steps';

const NOTES_ONLY_END = '这一页只有知识点，没有题目。拍下一页看看题目吧！';

const UNREAD_END = '还有题目没读清楚。先学知识点，再拍近一点拍一张吧！';

export const NotesOnly = ({ lesson, onRetake }: { lesson: Lesson; onRetake?: (label: string, file: File) => void }) => {
  const { stopSpeech } = useTutor();
  const [steps] = useState(() => readSteps(lesson).filter((s) => s.kind === 'point'));
  const [index, setIndex] = useState(0);
  const move = (i: number) => { stopSpeech(); setIndex(i); };
  const current = steps[index];
  const english = lesson.subject === 'english';
  return <div className="read-along notes-only">
    <div className="read-step" aria-live="polite">
      {current && <PointStep step={current} at={index + 1} of={steps.length} english={english} />}
      <div className="row">
        {index > 0 && <button className="btn" onClick={() => move(index - 1)}>上一步</button>}
        {index < steps.length - 1 && <button className="btn pri" onClick={() => move(index + 1)}>下一个知识点</button>}
      </div>
    </div>
    {Boolean(lesson.skipped?.length) && <QuestionList lesson={lesson} seen={[]} busy={false} onOpen={() => undefined} onRetake={onRetake} />}
    <p className="note notes-only-end">{lesson.skipped?.length ? UNREAD_END : NOTES_ONLY_END}</p>
  </div>;
};
