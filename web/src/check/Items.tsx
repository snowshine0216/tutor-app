import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { GradedItem, Subject } from '@tutor/shared';
import { t, type Lang } from '../i18n';
import { exKey, itemClass, markOf, needsHelp, showQuestion } from './view';
import { type Speech } from '../components/ListenButton';
import { ChineseHelp } from './ChineseHelp';
import { VideoHelp } from '../reading/VideoHelp';
import { TalkPanel } from './TalkPanel';
import { openTalkMic, type TalkMic } from '../voice/talk-mic';
import { openSelection, type Selection } from './open-selection';
import { WrittenHelp } from './WrittenHelp';
import type { CheckResult } from './check-api';
import { useTutor } from '../tutor';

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
  items: CheckResult['items']; checkId: string; subject: Subject; lang: Lang;
  onPractice: (it: GradedItem, index: number) => void;
  speech: Speech; onAnswer: (index: number, answer: string) => void;
  onSay: (text: string, key: string) => void;
};
type Written = NonNullable<Selection['written']>;

const ResultItem = ({ i, selection, open, renewTalkMic, fallback, ...p }: ResultProps & {
  i: number; selection?: Selection; open: () => void; renewTalkMic: () => TalkMic | undefined; fallback: (reply: Written) => void;
}) => {
  const it = p.items[i];
  const cls = itemClass(it, true);
  const help = needsHelp(it);
  const selected = selection?.index === i;
  const written = selected ? selection.written : undefined;
  return <div className={`it ${cls}`}>
    <div className="mark" aria-label={{ ok: '对', bad: '错', blank: '没写', unsure: '不确定', '': '' }[cls]}>{markOf(it)}</div>
    <div>
      {selected && !showQuestion(p.items, i) ? <div className="q">{it.question} <span className="part-tag">{it.part}</span></div> : <Question items={p.items} i={i} />}
      {it.verified && !it.matching && <span className="calc-tag">{t(p.lang, 'calc')}</span>}
      <div className={cls === 'blank' ? 'ans muted' : 'ans'}>
        {cls === 'blank' ? t(p.lang, 'blank') : <>{t(p.lang, 'wrote')} <b>{it.student_answer}</b></>}
        {help && it.correct_answer && <> · {t(p.lang, 'should')} <b>{it.correct_answer}</b></>}
      </div>
      {it.suspect && <div className="note suspect">{t(p.lang, 'suspect')}</div>}
      {p.subject === 'chinese' && it.correct_answer && <ChineseHelp answer={it.correct_answer} speech={p.speech} keyBase={exKey(it)} onSay={p.onSay} />}
      {help && <div className="row" style={{ marginTop: 8 }}>
        <button className="btn sm pri" disabled={selected} onClick={open}>讲给我听</button>
        <button className="btn sm" onClick={() => p.onPractice(it, i)}>{t(p.lang, 'practiceThis')}</button>
      </div>}
      {selected && (written
        ? <WrittenHelp it={{ ...it, ...written.explanation }} subject={p.subject} lang={p.lang} index={i} />
        : <>
          <TalkPanel key={selection.key} mic={selection.mic} talkMic={selection.talkMic} onRenewTalkMic={renewTalkMic} target={{ checkId: p.checkId, item: i }} callbacks={{
            answer: answer => p.onAnswer(i, answer), written: fallback,
          }} />
          <VideoHelp topic={it.question} />
        </>)}
    </div>
  </div>;
};

export const ResultList = (p: ResultProps) => {
  const { pushToTalk } = useTutor();
  const [selection, select] = useState<Selection>();
  const live = useRef<Selection | undefined>(undefined);
  live.current = selection;
  useEffect(() => () => { live.current?.mic?.close(); live.current?.talkMic?.retire(); }, []);
  const renew = (i: number) => {
    if (!pushToTalk) return undefined;
    live.current?.talkMic?.retire();
    const talkMic = openTalkMic();
    if (live.current?.index === i) live.current = { ...live.current, talkMic };
    select(old => (old && old.index === i ? { ...old, talkMic } : old));
    return talkMic;
  };
  return <div className="items">{p.items.map((_, i) => <ResultItem key={i} i={i} {...p} selection={selection}
    renewTalkMic={() => renew(i)} open={() => select(openSelection(selection, i, pushToTalk))}
    fallback={written => { p.onAnswer(i, written.answer); select(old => old?.index === i ? { ...old, written } : old); }} />)}</div>;
};
