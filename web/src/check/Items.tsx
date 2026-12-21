import { useState, type ReactNode } from 'react';
import type { GradedItem, Subject } from '@tutor/shared';
import { t, type Lang } from '../i18n';
import { teachingSteps } from './steps';
import { exKey, itemClass, markOf, needsHelp, showQuestion } from './view';
import { ListenButton, listenState, type Speech } from '../components/ListenButton';
import { ChineseHelp } from './ChineseHelp';
import { VideoHelp } from '../reading/VideoHelp';

const Question = ({ items, i }: { items: GradedItem[]; i: number }) => (
  <div className="q">{showQuestion(items, i) ? items[i].question : ''}{items[i].part && <span className="part-tag">{items[i].part}</span>}</div>
);

export const ConfirmList = ({ items, lang, edits, onEdit, figureOf }: {
  items: GradedItem[]; lang: Lang; edits: Record<number, string>; onEdit: (i: number, v: string) => void;
  figureOf?: (it: GradedItem, i: number) => ReactNode; // figure.extract: the crop preview beside its question
}) => (
  <div className="items">
    {items.map((it, i) => (
      <div key={i} className={`it ${itemClass(it, false)}`}>
        <div className="mark">{it.n ?? i + 1}</div>
        <div>
          <Question items={items} i={i} />
          {figureOf?.(it, i)}
          <label className="ans">{t(lang, 'iSaw')}{' '}
            <input value={edits[i] ?? it.student_answer} onChange={(e) => onEdit(i, e.target.value)} aria-label={`第 ${it.n ?? i + 1} 题的答案`} />
          </label>
        </div>
      </div>
    ))}
  </div>
);

type ResultProps = {
  items: GradedItem[]; subject: Subject; lang: Lang;
  onExplain: (it: GradedItem, lang: Lang, index: number) => void; onPractice: (it: GradedItem) => void;
  speech: Speech; pending: readonly string[]; failed: readonly string[]; // D27 / D33
  onSay: (text: string, key: string) => void; // 语文 怎么拼 read-aloud (D32)
};

// One read-aloud key per item and language, shared with Check.tsx.
export const listenKey = (it: GradedItem, l: Lang) => `${exKey(it)}|${l}`;

const ResultItem = ({ it, i, items, subject, lang, onExplain, onPractice, speech, pending, failed, onSay }: ResultProps & { it: GradedItem; i: number }) => {
  const [shown, setShown] = useState<Lang | null>(null);
  const explainLang: Lang = subject === 'english' ? 'en' : lang;
  const [index, move] = useState(0);
  const open = (l: Lang, n = 0) => { move(n); setShown(l); onExplain(it, l, n); };
  const steps = shown ? teachingSteps(it, shown) : [];
  const cls = itemClass(it, true);
  const help = needsHelp(it);
  const waiting = pending.includes(exKey(it));
  const listen = (l: Lang, label: string, primary = false) => (
    <ListenButton state={listenState(speech, listenKey(it, l), waiting)} label={label} primary={primary}
      loading={t(lang, 'preparing')} playing={t(lang, 'speaking')} onClick={() => open(l)} />
  );
  const text = steps[index];
  return (
    <div className={`it ${cls}`}>
      <div className="mark" aria-label={{ ok: '对', bad: '错', blank: '没写', unsure: '不确定', '': '' }[cls]}>{markOf(it)}</div>
      <div>
        <div className="q">{showQuestion(items, i) ? it.question : ''}{it.part && <span className="part-tag">{it.part}</span>}
          {it.verified && it.check?.kind !== 'match' && <span className="calc-tag">{t(lang, 'calc')}</span>}</div>
        <div className={cls === 'blank' ? 'ans muted' : 'ans'}>
          {cls === 'blank' ? t(lang, 'blank') : <>{t(lang, 'wrote')} <b>{it.student_answer}</b></>}
          {help && it.correct_answer && <> · {t(lang, 'should')} <b>{it.correct_answer}</b></>}
        </div>
        {it.suspect && <div className="note suspect">{t(lang, 'suspect')}</div>}
        {subject === 'chinese' && <ChineseHelp answer={it.correct_answer} speech={speech} keyBase={exKey(it)} onSay={onSay} />}
        {help && (
          <>
            <div className="row" style={{ marginTop: 8 }}>
              {listen(explainLang, t(lang, 'listen'), true)}
              {subject === 'english' && listen('zh', t(lang, 'listenZh'))}
              <button className="btn sm" onClick={() => onPractice(it)}>{t(lang, 'practiceThis')}</button>
            </div>
            {shown && text && (
              <div className="ex" key={`${i}-${shown}`}>
                {text}
                <div className="row">
                  {index > 0 && <button className="btn sm" onClick={() => open(shown, index - 1)}>上一步</button>}
                  {index + 1 < steps.length && <button className="btn sm" onClick={() => open(shown, index + 1)}>我试过了，下一步</button>}
                </div>
              </div>
            )}
            {shown && !text && !waiting && failed.includes(exKey(it)) && <div className="note">{t(lang, 'explainFailed')}</div>}
            {shown && <VideoHelp topic={it.question} />}
          </>
        )}
      </div>
    </div>
  );
};

export const ResultList = (p: ResultProps) => (
  <div className="items">{p.items.map((it, i) => <ResultItem key={i} it={it} i={i} {...p} />)}</div>
);
