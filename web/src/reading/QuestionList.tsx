import type { Lesson } from '@tutor/shared';
import { PhotoPick } from '../components/PhotoPick';
import { buildQuestionRows, type QuestionRow } from './question-list';
import { printedEnglish } from './steps';

type Retake = (label: string, file: File) => void;
type RowRef = (key: string, el: HTMLButtonElement | null) => void;
type Props = { lesson: Lesson; seen: readonly number[]; busy: boolean; onOpen: (qIndex: number) => void; onRetake?: Retake; rowRef?: RowRef };
type ItemProps = { row: QuestionRow; lesson: Lesson; seenSet: ReadonlySet<number>; busy: boolean; onOpen: (qIndex: number) => void; onRetake?: Retake; rowRef?: RowRef };

const SkippedRow = ({ label, busy, onRetake }: { label: string; busy: boolean; onRetake?: Retake }) => (
  <div className="q-row q-row-skipped">
    <strong className="q-row-label">第 {label} 题 · 没读清楚</strong>
    {onRetake && (
      <div className="row q-row-actions">
        <PhotoPick camera="再拍这一题" library="从相册选" disabled={busy} primary={false}
          onFile={(file) => { if (file) onRetake(label, file); }} />
      </div>
    )}
  </div>
);

const ListItem = ({ row, lesson, seenSet, busy, onOpen, onRetake, rowRef }: ItemProps) => {
  if (row.kind === 'skipped') return <SkippedRow label={row.label} busy={busy} onRetake={onRetake} />;
  const q = lesson.questions[row.qIndex];
  const english = q ? printedEnglish(q, lesson.subject) : lesson.subject === 'english';
  return (
    <button ref={(el) => rowRef?.(row.key, el)} type="button" className="q-row" disabled={busy} onClick={() => onOpen(row.qIndex)}>
      <span className="q-row-top">
        <strong className="q-row-label">第 {row.label} 题</strong>
        {seenSet.has(row.n) && <span className="q-row-seen">看过</span>}
      </span>
      <span className="q-row-preview" lang={english ? 'en' : undefined}>{row.preview}</span>
    </button>
  );
};

export const QuestionList = ({ lesson, seen, busy, onOpen, onRetake, rowRef }: Props) => {
  const rows = buildQuestionRows(lesson);
  const seenSet = new Set(seen);
  return (
    <section className="q-list" aria-label="题目列表">
      <h3 className="q-list-heading">题目列表　<small>共 {rows.length} 题</small></h3>
      {rows.map((row) => <ListItem key={row.key} row={row} lesson={lesson} seenSet={seenSet} busy={busy} onOpen={onOpen} onRetake={onRetake} rowRef={rowRef} />)}
    </section>
  );
};
