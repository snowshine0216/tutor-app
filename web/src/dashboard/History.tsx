import { KnowledgeLinks } from './KnowledgeLinks';
import { FigureCell } from './FigureCell';
import { PhotoCell } from './PhotoCell';
import { figureRows, RETENTION_NOTE, showRetention } from './figure-cell';
import { useFiguresEnabled } from '../figure/enabled';
import { ExplainCount } from './ExplainCount';
import './figure.css';
// 学习情况 · 答题记录 (D34): one row per counted answer, newest first.
import { questionVariant, SUBJECT_LABELS } from '@tutor/shared';
import type { AttemptRow } from '../api';

const SOURCE_ZH = { homework: '作业', practice: '练习' } as const;

type Row = AttemptRow;
type Props = { refresh: () => void; rows: readonly AttemptRow[]; selected?: readonly AttemptRow[]; toggle?: (row: AttemptRow) => void; edit?: (row: AttemptRow) => void; remove?: (row: AttemptRow) => void };
type RowProps = Omit<Props, 'rows' | 'selected'> & { m: Row; checked: boolean };

const Question = ({ m, checked, toggle }: { m: Row; checked: boolean; toggle?: (row: Row) => void }) => toggle ? <label className="mist-choice">
  <input type="checkbox" aria-label={`选择${m.added === 'saved' ? '收藏' : m.right ? '记录' : '错题'} ${m.question}`} checked={checked} onChange={() => toggle(m)} />
  <span><b>{m.question}</b></span>
</label> : <b>{m.question}</b>;

const Answer = ({ m }: { m: Row }) => {
  if (m.added === 'saved') {
    return m.correct.trim() ? <div className="mist-ans"><span className="saved-ans">正确答案 {m.correct}</span></div> : null;
  }
  return (
    <div className="mist-ans">
      {m.right
        ? <span className="should">✓ {m.student}</span>
        : <><span className="was">✗ 她写的 {m.student || '空着'}</span><span className="should">✓ 应该是 {m.correct}</span></>}
    </div>
  );
};

const RowBadges = ({ m }: { m: Row }) => {
  const isSaved = m.added === 'saved';
  return <>
    {m.added && <span className="chip added">自己添加</span>}
    {isSaved && <span className="chip saved">收藏</span>}
    {questionVariant(m.skill, m.question) && <span className="variant">{questionVariant(m.skill, m.question)}</span>}
    {!isSaved && !m.right && (m.failCount ?? 1) > 1 && <span className="fail-count">错 {m.failCount} 次</span>}
    {m.explainedCount && <ExplainCount count={m.explainedCount} />}
  </>;
};

const HistoryRow = ({ m, checked, toggle, edit, remove, refresh }: RowProps) => {
  const isSaved = m.added === 'saved';
  return (
    <div className={isSaved ? 'mist saved' : m.right ? 'mist ok' : 'mist'}>
      <Question m={m} checked={checked} toggle={toggle} />
      <RowBadges m={m} />
      <Answer m={m} />
      <div className="note">{m.day} · {SUBJECT_LABELS[m.subject]?.[0] ?? m.subject} · {m.added ? '自己添加' : SOURCE_ZH[m.source]} · {m.skill}</div>
      <PhotoCell row={m} />
      <FigureCell row={m} refresh={refresh} />
      <KnowledgeLinks row={m} refresh={refresh} />
      <div className="row">{edit && <button className="btn sm" onClick={() => edit(m)}>编辑</button>}{remove && <button className="btn sm" onClick={() => remove(m)}>删除</button>}</div>
    </div>
  );
};

export const History = ({ rows: all, selected = [], toggle, edit, remove, refresh }: Props) => {
  const rows = figureRows(useFiguresEnabled(), all); // FIGURES_ENABLED off: no figure cell, gap or retention note
  return (
    <div className="history">
      {showRetention(rows) && <p className="note figure-retention">{RETENTION_NOTE}</p>}
      {rows.map((m) => <HistoryRow key={m.id} m={m} checked={selected.some((x) => x.id === m.id)} toggle={toggle} edit={edit} remove={remove} refresh={refresh} />)}
    </div>
  );
};
