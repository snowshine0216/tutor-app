// 学习情况 · 答题记录 (D34): one row per counted answer, newest first.
import { SUBJECT_LABELS } from '@tutor/shared';
import type { AttemptRow } from '../api';

const SOURCE_ZH = { homework: '作业', practice: '练习' } as const;

export const History = ({ rows }: { rows: readonly AttemptRow[] }) => (
  <div className="history">
    {rows.map((m) => (
      <div key={m.id} className={m.right ? 'mist ok' : 'mist'}>
        <b>{m.question}</b>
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
