// 学习情况 · 答题记录 (D34): one row per counted answer, newest first.
import { questionVariant, SUBJECT_LABELS } from '@tutor/shared';
import type { AttemptRow } from '../api';

const SOURCE_ZH = { homework: '作业', practice: '练习' } as const;

type Props = { rows: readonly AttemptRow[]; selected?: readonly AttemptRow[]; toggle?: (row: AttemptRow) => void };
export const History = ({ rows, selected = [], toggle }: Props) => (
  <div className="history">
    {rows.map((m) => (
      <div key={m.id} className={m.right ? 'mist ok' : 'mist'}>
        {toggle && !m.right ? <label className="mist-choice">
          <input type="checkbox" aria-label={`选择错题 ${m.question}`} checked={selected.some((x) => x.id === m.id)}
            disabled={!selected.some((x) => x.id === m.id) && (selected.length >= 10 || selected.some((x) => x.subject !== m.subject))}
            onChange={() => toggle(m)} />
          <span><b>{m.question}</b></span>
        </label> : <b>{m.question}</b>}
        {questionVariant(m.skill, m.question) && <span className="variant">{questionVariant(m.skill, m.question)}</span>}
        <div className="mist-ans">
          {m.right
            ? <span className="should">✓ {m.student}</span>
            : <><span className="was">✗ 她写的 {m.student || '空着'}</span><span className="should">✓ 应该是 {m.correct}</span></>}
        </div>
        <div className="note">{m.day} · {SUBJECT_LABELS[m.subject]?.[0] ?? m.subject} · {SOURCE_ZH[m.source]} · {m.skill}</div>
      </div>
    ))}
  </div>
);
