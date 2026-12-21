import { KnowledgeLinks } from './KnowledgeLinks';
import { FigureCell } from './FigureCell';
import { RETENTION_NOTE, showRetention } from './figure-cell';
import './figure.css';
// 学习情况 · 答题记录 (D34): one row per counted answer, newest first.
import { questionVariant, SUBJECT_LABELS } from '@tutor/shared';
import type { AttemptRow } from '../api';

const SOURCE_ZH = { homework: '作业', practice: '练习' } as const;

type Props = { refresh: () => void; rows: readonly AttemptRow[]; selected?: readonly AttemptRow[]; toggle?: (row: AttemptRow) => void; edit?: (row: AttemptRow) => void; remove?: (row: AttemptRow) => void };
export const History = ({ rows, selected = [], toggle, edit, remove, refresh }: Props) => (
  <div className="history">
    {showRetention(rows) && <p className="note figure-retention">{RETENTION_NOTE}</p>}
    {rows.map((m) => (
      <div key={m.id} className={m.right ? 'mist ok' : 'mist'}>
        {toggle ? <label className="mist-choice">
          <input type="checkbox" aria-label={`选择${m.right ? '记录' : '错题'} ${m.question}`} checked={selected.some((x) => x.id === m.id)}
            onChange={() => toggle(m)} />
          <span><b>{m.question}</b></span>
        </label> : <b>{m.question}</b>}
        {questionVariant(m.skill, m.question) && <span className="variant">{questionVariant(m.skill, m.question)}</span>}
        {!m.right && (m.failCount ?? 1) > 1 && <span className="fail-count">错 {m.failCount} 次</span>}
        <div className="mist-ans">
          {m.right
            ? <span className="should">✓ {m.student}</span>
            : <><span className="was">✗ 她写的 {m.student || '空着'}</span><span className="should">✓ 应该是 {m.correct}</span></>}
        </div>
        <div className="note">{m.day} · {SUBJECT_LABELS[m.subject]?.[0] ?? m.subject} · {SOURCE_ZH[m.source]} · {m.skill}</div>
        <FigureCell row={m} refresh={refresh} />
        <KnowledgeLinks row={m} refresh={refresh} />
        <div className="row">{edit && <button className="btn sm" onClick={() => edit(m)}>编辑</button>}{remove && <button className="btn sm" onClick={() => remove(m)}>删除</button>}</div>
      </div>
    ))}
  </div>
);
