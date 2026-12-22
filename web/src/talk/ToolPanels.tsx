// On-screen side of the voice tools: the photo request, the marked sheet, the practice set.
import { itemStatus, visualOccurrences, voiceSheetOf, type GradedItem } from '@tutor/shared';
import { stageForVoice } from '../figure/stage';
import { loadFiguresFlag } from '../figure/enabled';
import { gradePhoto } from '../api';
import { shrinkPhoto } from '../photo';
import { PhotoPick } from '../components/PhotoPick';
import { Strokes } from '../components/Strokes';
import { markOf } from '../check/view';
import type { Mark, ToolView } from './tools';
import type { PhotoReply } from './held';

const PRACTICE_MARK: Record<Mark, string> = { right: '✓', hint: '💡', wrong: '✗' };


// Grade a photo through the normal Check pipeline and shape it as the check_homework tool reply.
export const gradeForTool = async (f: File): Promise<PhotoReply> => {
  try {
    const p = await shrinkPhoto(f);
    const r = await gradePhoto({ image: p.base64, mime: p.mime, subject: 'auto' });
    // figure.attach: the voice save binds the newest staged crop server side, so stage first; a failed upload is retryable.
    if (!(await loadFiguresFlag())) return { ok: true, sheet: voiceSheetOf(r) }; // FIGURES_ENABLED off: no staging, no figure wait
    if (!(await stageForVoice(p, r.worksheetId, visualOccurrences(r)))) return { ok: false, reason: '题目里的配图没能保存，请再拍一次。' };
    // The voice model never sees figure regions; the server alone knows which occurrences are visual (figure_occurrences).
    return { ok: true, sheet: voiceSheetOf(r) };
  } catch (e) {
    const reason = e instanceof TypeError
      ? '连不上服务器，请检查网络连接后重试。'
      : '照片不够清晰或无法识别，请拿稳手机对准作业重新拍一张。';
    return { ok: false, reason };
  }
};

// The tutor asked for a photo. The photo goes through the same held path as PhotoOffer (Talk.tsx).
export const PhotoAsk = ({ onFile, cancel }: { onFile: (f?: File) => void; cancel: () => void }) => (
  <div className="talk-photo row">
    <PhotoPick onFile={onFile} camera="拍作业" library="从相册选" />
    <button className="btn" onClick={cancel}>先不拍</button>
  </div>
);

// Always on during a chat: she can give the homework photo before the tutor asks for it.
export const PhotoOffer = ({ onFile }: { onFile: (f?: File) => void }) => (
  <div className="talk-photo row">
    <span>给喵老师看作业：</span>
    <PhotoPick onFile={onFile} camera="拍作业" library="从相册选" primary={false} />
  </div>
);

// A part label (算式 / 答) only helps when the question has more than one step.
const multiStep = (items: readonly GradedItem[], it: GradedItem) => Boolean(it.part) && items.filter((x) => x.n === it.n).length > 1;

export const SheetView = ({ sheet }: { sheet: NonNullable<ToolView['sheet']> }) => (
  <div className="talk-panel">
    <h3>{sheet.title || '作业'}</h3>
    {sheet.notes?.length ? <div className="talk-notes" aria-label="知识点">
      {sheet.notes.map((line, i) => <p key={i} lang={sheet.subject === 'english' ? 'en' : undefined}>{line}</p>)}</div> : null}
    {sheet.rightOptions?.length ? <details><summary>右边的选项</summary>
      {sheet.rightOptions.map((line, i) => <div key={i}>{line}</div>)}</details> : null}
    <ol className="talk-list">
      {sheet.items.map((it, i) => {
        const unsure = sheet.pending.includes(i + 1);
        return (
          <li key={i} className={`tl ${unsure ? 'unsure' : itemStatus(it)}`}>
            <span className="mk" aria-hidden="true">{unsure ? '？' : markOf(it)}</span>
            <span>{multiStep(sheet.items, it) ? `${it.part}：` : ''}{it.question}
              {it.options?.length ? <small className="talk-options">{it.options.map((o) => `○ ${o}`).join('　')}</small> : null}</span>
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

// show_writing (D30): the character with its stroke order, or the English word large and letter by letter.
export const WritingView = ({ writing }: { writing: NonNullable<ToolView['writing']> }) => (
  <div className="talk-panel writing">
    {writing.kind === 'hanzi'
      ? <><h3>怎么写 · {writing.text}</h3><Strokes text={writing.text} /></>
      : <><h3>怎么读</h3><div className="word-big" lang="en">{writing.text}</div><div className="word-letters" lang="en">{[...writing.text].join(' ')}</div></>}
  </div>
);
