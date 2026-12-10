import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { SKILLS } from '@tutor/shared';
import { makePractice, type PracticeSet } from '../api';
import { t } from '../i18n';
import { useTutor } from '../tutor';
import type { PracticeSeed } from '../check/view';
import { Question, type Feedback } from '../practice/Question';
import { PrintSheet } from '../practice/PrintSheet';
import { buildSheet } from '../practice/sheet';
import { firstTryScore, hintOf, isDone, judge, next, praise, qText, start, type Lang } from '../practice/view';

type Source = { subject: 'math' | 'english'; skill: string; question?: string; student?: string; correct?: string };

export const Practice = () => {
  const tutor = useTutor();
  const lang = tutor.lang;
  const location = useLocation();
  const navigate = useNavigate();
  const [set, setSet] = useState<PracticeSet | null>(null);
  const [src, setSrc] = useState<Source | null>(null);
  const [st, setSt] = useState(start());
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [status, setStatus] = useState('');
  const madeFor = useRef<string | null>(null);

  const lessonLang = (s: PracticeSet): Lang => (s.subject === 'english' || lang === 'en' ? 'en' : 'zh');

  const make = async (source: Source) => {
    setSrc(source); setSet(null); setFeedback(null); setStatus(t(lang, 'making')); tutor.think(true);
    try {
      const s = await makePractice(source);
      setSet(s); setSt(start()); setStatus('');
      tutor.say(t(lang, 'newSet'), { speak: true });
    } catch { setStatus(t(lang, 'errGen')); }
    finally { tutor.think(false); }
  };

  // Arriving from a wrong answer on the Check page: make a set from that mistake once.
  useEffect(() => {
    const seed = location.state as PracticeSeed | null;
    if (!seed || madeFor.current === location.key) return;
    madeFor.current = location.key;
    navigate(location.pathname, { replace: true, state: null });
    void make(seed);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const check = (value: string) => {
    if (!set) return;
    const it = set.items[st.i];
    const r = judge(st, set.items, value);
    if (r.outcome === 'blank') return;
    setSt(r.state);
    const L = lessonLang(set);
    const text = r.outcome === 'right' ? praise(lang, Math.random())
      : r.outcome === 'hint' ? t(lang, 'wrong1') + hintOf(it, set.subject, lang)
      : t(lang, 'wrong2') + it.answer;
    setFeedback({ kind: r.outcome === 'right' ? 'ok' : 'bad', text });
    tutor.say(text, { speak: true, lang: r.outcome === 'right' ? lang : L });
  };
  const hint = () => {
    if (!set) return;
    const text = hintOf(set.items[st.i], set.subject, lang);
    setFeedback({ kind: 'bad', text });
    tutor.say(text, { speak: true, lang: lessonLang(set) });
  };
  const goNext = () => {
    if (!set) return;
    const s = next(st);
    setSt(s); setFeedback(null);
    const n = set.items[s.i];
    if (n) tutor.say(qText(n, set.subject, lang), { speak: true, lang: lessonLang(set) });
  };

  const done = set && isDone(st, set.items);
  const score = firstTryScore(st);

  return (
    <section className="card practice">
      <div className="head">
        <div>
          <h2>{set?.skill ?? src?.skill ?? t(lang, 'practiceSkill')}</h2>
          {src?.question && <p className="note">{t(lang, 'fromMistake')}{src.question}</p>}
        </div>
        {set && src && (
          <div className="row">
            <button className="btn sm" onClick={() => window.print()}>{t(lang, 'print')}</button>
            <button className="btn sm" onClick={() => make({ subject: src.subject, skill: src.skill })}>{t(lang, 'newSetBtn')}</button>
          </div>
        )}
      </div>
      {status && <div className="status" role="status">{status}</div>}
      {!set && !status && <p className="note">{t(lang, 'practiceEmpty')}</p>}

      {set && !done && (
        <Question key={st.i} it={set.items[st.i]} st={st} total={set.items.length} subject={set.subject} lang={lang}
          feedback={feedback} onCheck={check} onHint={hint} onNext={goNext} />
      )}
      {set && done && (
        <div className="pcard">
          <div className="pq">{t(lang, 'done')} {t(lang, 'score', { a: score, b: set.items.length })}</div>
          {score === set.items.length && <div className="stamp">{t(lang, 'stamp')}</div>}
        </div>
      )}

      {set && <PrintSheet sheet={buildSheet(set, { childName: tutor.childName, date: new Date(), lang })} />}
      <details className="skillpick" open={!set}>
        <summary className="disp">{t(lang, 'practiceSkill')}</summary>
        {(['math', 'english'] as const).map((subject) => (
          <div key={subject} className="skills">
            {SKILLS[subject].map((skill) => <button key={skill} className="btn sm" onClick={() => make({ subject, skill })}>{skill}</button>)}
          </div>
        ))}
      </details>
    </section>
  );
};
