import { useState } from 'react';
import type { GradedItem } from '@tutor/shared';
import { t, type Lang } from '../i18n';
import { explainText, itemClass, markOf, needsHelp, showQuestion } from './view';

const Question = ({ items, i }: { items: GradedItem[]; i: number }) => (
  <div className="q">{showQuestion(items, i) ? items[i].question : ''}{items[i].part && <span className="part-tag">{items[i].part}</span>}</div>
);

export const ConfirmList = ({ items, lang, edits, onEdit }: {
  items: GradedItem[]; lang: Lang; edits: Record<number, string>; onEdit: (i: number, v: string) => void;
}) => (
  <div className="items">
    {items.map((it, i) => (
      <div key={i} className={`it ${itemClass(it, false)}`}>
        <div className="mark">{it.n ?? i + 1}</div>
        <div>
          <Question items={items} i={i} />
          <label className="ans">{t(lang, 'iSaw')}{' '}
            <input value={edits[i] ?? it.student_answer} onChange={(e) => onEdit(i, e.target.value)} aria-label={`第 ${it.n ?? i + 1} 题的答案`} />
          </label>
        </div>
      </div>
    ))}
  </div>
);

type ResultProps = {
  items: GradedItem[]; subject: 'math' | 'english'; lang: Lang;
  onExplain: (it: GradedItem, lang: Lang) => void; onPractice: (it: GradedItem) => void;
};

const ResultItem = ({ it, i, items, subject, lang, onExplain, onPractice }: ResultProps & { it: GradedItem; i: number }) => {
  const [shown, setShown] = useState<Lang | null>(null);
  const explainLang: Lang = subject === 'english' ? 'en' : lang;
  const open = (l: Lang) => { setShown(l); onExplain(it, l); };
  const hint = shown === 'en' ? it.hint_en || it.hint_zh : it.hint_zh || it.hint_en;
  const cls = itemClass(it, true);
  const help = needsHelp(it);
  return (
    <div className={`it ${cls}`}>
      <div className="mark" aria-label={{ ok: '对', bad: '错', blank: '没写', unsure: '不确定', '': '' }[cls]}>{markOf(it)}</div>
      <div>
        <div className="q">{showQuestion(items, i) ? it.question : ''}{it.part && <span className="part-tag">{it.part}</span>}
          {it.verified && <span className="calc-tag">{t(lang, 'calc')}</span>}</div>
        <div className={cls === 'blank' ? 'ans muted' : 'ans'}>
          {cls === 'blank' ? t(lang, 'blank') : <>{t(lang, 'wrote')} <b>{it.student_answer}</b></>}
          {help && it.correct_answer && <> · {t(lang, 'should')} <b>{it.correct_answer}</b></>}
        </div>
        {it.suspect && <div className="note suspect">{t(lang, 'suspect')}</div>}
        {help && (
          <>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn sm pri" onClick={() => open(explainLang)}>{t(lang, 'listen')}</button>
              {subject === 'english' && <button className="btn sm" onClick={() => open('zh')}>{t(lang, 'listenZh')}</button>}
              <button className="btn sm" onClick={() => onPractice(it)}>{t(lang, 'practiceThis')}</button>
            </div>
            {shown && (
              <div className="ex" key={`${i}-${shown}`}>
                {explainText(it, shown)}
                {hint && <div className="note">{t(lang, 'hint')}：{hint}</div>}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export const ResultList = (p: ResultProps) => (
  <div className="items">{p.items.map((it, i) => <ResultItem key={i} it={it} i={i} {...p} />)}</div>
);
