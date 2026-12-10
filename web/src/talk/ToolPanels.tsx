// On-screen side of the voice tools: the photo request, the marked sheet, the practice set.
import { itemStatus, type GradedItem } from '@tutor/shared';
import { gradePhoto } from '../api';
import { shrinkPhoto } from '../photo';
import { markOf } from '../check/view';
import type { Mark, ToolView } from './tools';

const PRACTICE_MARK: Record<Mark, string> = { right: '✓', hint: '💡', wrong: '✗' };

type PhotoProps = { callId: string; taken: () => void; answer: (callId: string, result: object) => void };

export const PhotoAsk = ({ callId, taken, answer }: PhotoProps) => {
  const onFile = async (f?: File) => {
    if (!f) return;
    taken();
    try {
      const p = await shrinkPhoto(f);
      const r = await gradePhoto({ image: p.base64, mime: p.mime, subject: 'auto' });
      answer(callId, { ok: true, sheet: { worksheetId: r.worksheetId, subject: r.subject, title: r.title, items: r.items, skipped: r.skipped ?? [] } });
    } catch (e) {
      answer(callId, { ok: false, reason: (e as Error).message || '批改失败' });
    }
  };
  return (
    <div className="talk-photo row">
      <label className="btn pri">📷 拍作业
        <input className="sr" type="file" accept="image/*" capture="environment" onChange={(e) => void onFile(e.target.files?.[0])} />
      </label>
      <button className="btn" onClick={() => answer(callId, { ok: false, reason: 'cancelled' })}>先不拍</button>
    </div>
  );
};

// A part label (算式 / 答) only helps when the question has more than one step.
const multiStep = (items: readonly GradedItem[], it: GradedItem) => Boolean(it.part) && items.filter((x) => x.n === it.n).length > 1;

export const SheetView = ({ sheet }: { sheet: NonNullable<ToolView['sheet']> }) => (
  <div className="talk-panel">
    <h3>{sheet.title || '作业'}</h3>
    <ol className="talk-list">
      {sheet.items.map((it, i) => {
        const unsure = sheet.pending.includes(i + 1);
        return (
          <li key={i} className={`tl ${unsure ? 'unsure' : itemStatus(it)}`}>
            <span className="mk" aria-hidden="true">{unsure ? '？' : markOf(it)}</span>
            <span>{multiStep(sheet.items, it) ? `${it.part}：` : ''}{it.question}</span>
            <b>{it.student_answer.trim() || '空着'}</b>
          </li>
        );
      })}
    </ol>
  </div>
);

export const PracticeView = ({ practice }: { practice: NonNullable<ToolView['practice']> }) => (
  <div className="talk-panel">
    <h3>练一练 · {practice.set.skill}</h3>
    <ol className="talk-list">
      {practice.set.items.map((it, i) => {
        const m = practice.marks[i + 1];
        return (
          <li key={i} className={`tl ${m ?? ''}`}>
            <span className="mk" aria-hidden="true">{m ? PRACTICE_MARK[m] : i + 1}</span>
            <span>{practice.set.subject === 'english' ? it.q_en || it.q_zh : it.q_zh || it.q_en}</span>
          </li>
        );
      })}
    </ol>
  </div>
);
