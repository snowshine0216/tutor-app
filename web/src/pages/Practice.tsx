import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { SKILLS, SUBJECTS, type Subject } from '@tutor/shared';
import { makePractice, saveAttempts, type PracticePhoto, type PracticeSet } from '../api';
import { t } from '../i18n';
import { useTutor } from '../tutor';
import type { PracticeSeed } from '../check/view';
import { useLastCheck } from '../check/LastCheck';
import { useKept } from '../keep';
import { isPhotoApiError, practiceErrorMessage, resolvePracticePhotos, type KeptPracticePhotos, type WorksheetDraft } from '../knowledge/worksheet-photos';
import { Question, type Feedback } from '../practice/Question';
import { PrintSheet } from '../practice/PrintSheet';
import { buildSheet } from '../practice/sheet';
import { firstTryScore, hintOf, isDone, judge, next, practiceAttempt, praise, qText, shouldSavePractice, start, type Lang } from '../practice/view';

type Source = Parameters<typeof makePractice>[0];
type SeedState = PracticeSeed & { photoToken?: string };

export const Practice = () => {
  const tutor = useTutor();
  const lang = tutor.lang;
  const location = useLocation();
  const navigate = useNavigate();
  const lastCheck = useLastCheck();
  const [set, setSet] = useKept<PracticeSet | null>('practice.set', null);
  const [src, setSrc] = useKept<Source | null>('practice.src', null);
  const [st, setSt] = useKept('practice.st', start());
  const [feedback, setFeedback] = useKept<Feedback>('practice.feedback', null);
  const [status, setStatus] = useKept('practice.status', '');
  const [keptPhotos, setKeptPhotos] = useKept<KeptPracticePhotos>('practice.photos', null);
  const [srcPhotoToken, setSrcPhotoToken] = useKept<string | null>('practice.photoToken', null);
  const [canGoBack, setCanGoBack] = useKept('practice.canGoBack', false);
  const [, setDraft] = useKept<WorksheetDraft | null>('worksheet.draft', null);
  const madeFor = useRef<string | null>(null);

  const lessonLang = (s: PracticeSet): Lang => (s.subject === 'english' || lang === 'en' ? 'en' : 'zh');

  const make = async (source: Source, photos?: PracticePhoto[], token?: string) => {
    setSrc(source); setSrcPhotoToken(token ?? null); setCanGoBack(false); setSet(null); setFeedback(null); setStatus(t(lang, 'making')); tutor.think(true);
    setKeptPhotos(photos?.length && token ? { token, photos } : null);
    try {
      const payload = photos?.length ? { ...source, photos } : source;
      const s = await makePractice(payload);
      setDraft(null); setSet(s); setSt(start()); setStatus('');
      tutor.say(t(lang, 'newSet'), { speak: true });
    } catch (e) {
      setStatus(practiceErrorMessage(e, t(lang, 'errGen')));
      setCanGoBack(isPhotoApiError(e));
    } finally { tutor.think(false); }
  };

  const remake = () => {
    if (!src) return;
    if (!srcPhotoToken) { void make(src); return; }
    const resolved = resolvePracticePhotos(srcPhotoToken, keptPhotos);
    if (!resolved.ok) { setStatus(resolved.message); setCanGoBack(true); return; }
    void make(src, resolved.photos, srcPhotoToken);
  };

  // Default source, once each: a single mistake passed from the Check page, else all mistakes of the latest sheet.
  useEffect(() => {
    const seed = location.state as SeedState | null;
    if (seed && madeFor.current !== location.key) {
      madeFor.current = location.key;
      if (lastCheck.last) lastCheck.markUsed(lastCheck.last.id);
      navigate(location.pathname, { replace: true, state: null });
      const { photoToken, ...cleanSeed } = seed;
      const resolved = resolvePracticePhotos(photoToken, keptPhotos);
      if (!resolved.ok) {
        setKeptPhotos(null); setSrcPhotoToken(null); setSet(null); setStatus(resolved.message); setCanGoBack(true);
        return;
      }
      void make(cleanSeed, resolved.photos, photoToken);
      return;
    }
    const last = lastCheck.last;
    // The ref stops a second run before markUsed lands (React StrictMode runs effects twice → two paid calls).
    if (!seed && last && last.id !== lastCheck.usedId && madeFor.current !== last.id) {
      madeFor.current = last.id;
      lastCheck.markUsed(last.id);
      void make(last.req);
    }
  }, [location.key, lastCheck.last?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const check = (value: string) => {
    if (!set) return;
    const it = set.items[st.i];
    const r = judge(st, set.items, value);
    if (r.outcome === 'blank') return;
    if (r.outcome === 'help') {
      const text = hintOf(it, set.subject, lang) || (lang === 'en' ? 'Let’s look at the question together.' : '我们一起看看题目。');
      setFeedback({ kind: 'help', text });
      tutor.say(text, { speak: true, lang: lessonLang(set) });
      return;
    }
    setSt(r.state);
    if (shouldSavePractice(st, r.state)) void saveAttempts([practiceAttempt(set, it, value, r.state, lang)]).catch(() => undefined);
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
          {src?.mistakes?.length ? <p className="note">{t(lang, 'fromSheet', { n: src.mistakes.length })}</p>
            : src?.question && <p className="note">{t(lang, 'fromMistake')}{src.question}</p>}
          {src?.focus && <p className="note">学习主题 · {src.focus}</p>}
        </div>
        {set && src && (
          <div className="row">
            <button className="btn sm" onClick={() => window.print()}>{t(lang, 'print')}</button>
            <button className="btn sm" onClick={remake}>{t(lang, 'newSetBtn')}</button>
          </div>
        )}
      </div>
      {status && <div className="status" role={canGoBack ? 'alert' : 'status'}>{status}</div>}
      {canGoBack && <div className="row"><button type="button" className="btn" onClick={() => navigate('/parent/dashboard')}>返回修改</button></div>}
      {!set && !status && <p className="note">{t(lang, 'practiceEmpty')}</p>}
      {lastCheck.last && src !== lastCheck.last.req && !status && (
        <div className="row"><button className="btn pri" onClick={() => lastCheck.last && make(lastCheck.last.req)}>{t(lang, 'sheetBtn')}（{lastCheck.last.req.mistakes.length}）</button></div>
      )}

      {set?.intro && <section className="worksheet-intro" aria-label="卷首内容">{set.intro.map((part, i) => <article key={i}><h3>{part.title}</h3><p style={{ whiteSpace: 'pre-wrap' }}>{part.body}</p></article>)}</section>}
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
        {SUBJECTS.map((subject) => (
          <div key={subject} className="skills">
            {SKILLS[subject].map((skill) => <button key={skill} className="btn sm" onClick={() => make({ subject, skill })}>{skill}</button>)}
          </div>
        ))}
      </details>
    </section>
  );
};
