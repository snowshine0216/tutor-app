import { useState } from 'react';
import type { PracticeItem } from '@tutor/shared';
import { t, type Lang } from '../i18n';
import { qSub, qText, type PState, type Subject } from './view';
import { VideoHelp } from '../reading/VideoHelp';

export type Feedback = { kind: 'ok' | 'bad' | 'help'; text: string } | null;

type Props = {
  it: PracticeItem; st: PState; total: number; subject: Subject; lang: Lang; feedback: Feedback;
  onCheck: (value: string) => void; onHint: () => void; onNext: () => void;
};

const Dots = ({ st, total }: { st: PState; total: number }) => (
  <span className="lv-dots" aria-hidden="true">
    {Array.from({ length: total }, (_, k) => <i key={k} className={k === st.i ? 'now' : st.res[k] === true ? 'r' : st.res[k] === false ? 'w' : ''} />)}
  </span>
);

export const Question = ({ it, st, total, subject, lang, feedback, onCheck, onHint, onNext }: Props) => {
  const [value, setValue] = useState('');
  const sub = qSub(it, subject, lang);
  return (
    <div className="pcard">
      <div className="lv">{t(lang, 'level')} {it.level || st.i + 1} <Dots st={st} total={total} /></div>
      {it.topic && <p className="note">知识点 · {it.topic}</p>}
      <div className="pq">{qText(it, subject, lang)}</div>
      {sub && <div className="psub">{sub}</div>}
      {it.choices.length ? (
        <div className="choices">
          {it.choices.map((c) => <button key={c} className="btn" aria-pressed={value === c} disabled={st.answered} onClick={() => setValue(c)}>{c}</button>)}
        </div>
      ) : (
        <div className="row">
          <input className="pin" value={value} disabled={st.answered} autoComplete="off" placeholder="?" aria-label={t(lang, 'typeAns')}
            inputMode={it.check?.kind === 'arith' ? 'numeric' : 'text'} onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onCheck(value)} />
        </div>
      )}
      <div className="row">
        {st.answered
          ? <button className="btn pri" autoFocus onClick={onNext}>{t(lang, 'next')}</button>
          : <button className="btn pri" onClick={() => onCheck(value)}>{t(lang, 'check')}</button>}
        {!st.answered && <button className="btn" onClick={onHint}>{t(lang, 'hint')}</button>}
      </div>
      {feedback && <div className={`fb ${feedback.kind}`} aria-live="polite">{feedback.text}</div>}
      {feedback && feedback.kind !== 'ok' && <VideoHelp topic={qText(it, subject, lang)} />}
    </div>
  );
};
