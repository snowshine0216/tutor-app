import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { homeworkOccurrences, itemOccurrence, visualOccurrences, type GradedItem } from '@tutor/shared';
import { ApiError, explainItems, gradePhoto, regradeItems, saveAttempts, type GradeResult, type Subject } from '../api';
import { shrinkPhoto, type Photo } from '../photo';
import { t, type Key, type Lang } from '../i18n';
import { teachingSteps } from '../check/steps';
import { useTutor } from '../tutor';
import { allRight, applyEdits, exKey, explainInput, homeworkAttempts, mergeRegrade, practiceFromCheck, practiceSeed, questionScore, skippedNote, toExplain, withExplanations, type Explanations } from '../check/view';
import { useLastCheck } from '../check/LastCheck';
import { useKept } from '../keep';
import { PhotoPick } from '../components/PhotoPick';
import { ConfirmList, listenKey, ResultList } from '../check/Items';
import { useFigures } from '../figure/useFigures';
import { blockers, slotKey, withFigures } from '../figure/binding';
import { FigureCard } from '../figure/FigureCard';
import { figureNotice } from '../figure/notice';

const SUBJ_KEY = { auto: 'subjAuto', math: 'subjMath', chinese: 'subjChi', english: 'subjEng' } as const;

type Phase = 'pick' | 'reading' | 'confirm' | 'marking' | 'done';

// A save that fails must be visible: an expired or foreign crop ref rejects the whole save and nothing is written.
const saveFailure = (e: unknown): string =>
  e instanceof ApiError && (e.body.code === 'figure_expired' || e.body.code === 'figure_unknown')
    ? '配图已过期，没有保存到学习情况，请重新批改这张照片。'
    : '没能保存到学习情况，请检查网络后重新批改。';

const errorKey = (e: unknown): { key: Key; parent?: string } => {
  if (!(e instanceof ApiError)) return { key: 'errGen' };
  if (e.status === 422) return { key: 'noItems' };
  if (e.status === 503) return { key: 'errGen', parent: `家长：在 .env 里设置 ${e.body.missing ?? ''}` };
  return { key: e.status === 502 ? 'errBusy' : 'errGen' };
};

export const Check = () => {
  const tutor = useTutor();
  const lang = tutor.lang;
  const navigate = useNavigate();
  const lastCheck = useLastCheck();
  const [photo, setPhoto] = useKept<Photo | null>('check.photo', null);
  const [subject, setSubject] = useKept<Subject>('check.subject', 'auto');
  const [phase, setPhase] = useKept<Phase>('check.phase', 'pick');
  const [res, setRes] = useKept<GradeResult | null>('check.res', null);
  const [edits, setEdits] = useKept<Record<number, string>>('check.edits', {});
  const [status, setStatus] = useKept('check.status', '');
  const [ex, setEx] = useKept<Explanations>('check.ex', {});
  const [exPending, setExPending] = useKept<string[]>('check.exPending', []);
  const [exFailed, setExFailed] = useKept<string[]>('check.exFailed', []);

  // figure.extract / figure.attach: crops of the uploaded photo are staged while she confirms her readings.
  const occurrences = useMemo(() => (res ? visualOccurrences(res) : []), [res]);
  const figs = useFigures('check.figures', res?.worksheetId ?? '', photo, occurrences);
  const figureBlock = blockers(figs.state);
  const figureWait = figureNotice(figureBlock);

  // D27: explanations for wrong / blank items, fetched in the background; never blocks the marks.
  const fetchExplanations = async (r: GradeResult, items: GradedItem[], have: Explanations, pending: string[]): Promise<Explanations> => {
    const todo = toExplain(items, have, pending);
    if (!todo.length) return {};
    const keys = todo.map(exKey);
    const without = (xs: string[]) => xs.filter((k) => !keys.includes(k));
    setExPending((p) => [...p, ...keys]); setExFailed(without);
    try {
      const res = await explainItems({ worksheetId: r.worksheetId, subject: r.subject, items: todo.map(explainInput) });
      const got: Explanations = Object.fromEntries(keys.map((k, i) => [k, res.items[i] ?? {}]));
      setEx((e) => ({ ...e, ...got }));
      return got;
    } catch {
      setExFailed((f) => [...f, ...keys]);
      return {};
    } finally { setExPending(without); }
  };

  const onFile = async (f?: File) => {
    if (!f) return;
    setPhoto(await shrinkPhoto(f));
    setRes(null); setPhase('pick'); setStatus('');
  };

  const go = async () => {
    if (!photo) return;
    setPhase('reading'); setStatus(t(lang, 'reading')); setEdits({});
    tutor.think(true); tutor.say(t(lang, 'looking'), { speak: true });
    try {
      const r = await gradePhoto({ image: photo.base64, mime: photo.mime, subject });
      setRes(r); setPhase('confirm'); setStatus(r.cached ? '（这张照片之前批改过，用了缓存的结果）' : '');
      setEx({}); setExPending([]); setExFailed([]);
      void fetchExplanations(r, r.items, {}, []); // while she confirms her readings
      tutor.say(t(lang, 'confirmSay'), { speak: true });
    } catch (e) {
      const { key, parent } = errorKey(e);
      setPhase('pick'); setStatus(parent ? `${t(lang, key)}（${parent}）` : t(lang, key));
      tutor.say(t(lang, key));
    } finally { tutor.think(false); }
  };

  const confirm = async () => {
    if (!res) return;
    const { items, redo } = applyEdits(res.items, edits);
    setPhase('marking'); tutor.think(true);
    const marked = redo.length
      ? await regradeItems({ worksheetId: res.worksheetId, items: redo }).then((r) => mergeRegrade(items, r.items)).catch(() => items)
      : items;
    tutor.think(false);
    setRes({ ...res, items: marked }); setPhase('done');
    void fetchExplanations(res, marked, ex, exPending); // readings she corrected into a mistake
    const toSave = homeworkAttempts({ ...res, items: marked }); // saved after confirmation (SPEC §4.1)
    if (toSave.length) {
      const withFigure = withFigures(toSave, homeworkOccurrences({ ...res, items: marked }), figs.state);
      void saveAttempts(withFigure).catch((e) => setStatus(saveFailure(e)));
    }
    const req = practiceFromCheck({ ...res, items: marked });
    lastCheck.remember(req && { id: `${res.worksheetId}:${Date.now()}`, req }); // per check, not per sheet: re-checking a photo starts new practice
    tutor.say(t(lang, allRight(marked) ? 'allRight' : 'someWrong'), { speak: true });
  };

  const explain = async (it: GradedItem, l: Lang, index: number) => {
    const got = it.explain_zh || it.explain_en || !res ? {} : await fetchExplanations(res, [it], ex, exPending);
    const full = withExplanations([it], got)[0];
    const text = teachingSteps(full, l)[index] || t(l, 'explainFailed');
    tutor.say(text, { speak: true, lang: l, key: listenKey(it, l) });
  };
  const practice = (it: GradedItem) => res && navigate('/practice', { state: practiceSeed(res.subject, res.title, it) });
  const reset = () => { setPhoto(null); setRes(null); setPhase('pick'); setStatus(''); tutor.say(''); };

  const busy = phase === 'reading' || phase === 'marking';
  const score = res ? questionScore(res.items) : { right: 0, total: 0 }; // per problem, not per step

  return (
    <section className="card check">
      {phase !== 'done' && (
        <>
          <div className="drop">
            <span>
              <strong>{t(lang, 'upTitle')}</strong><span>{t(lang, 'upHint')}</span>
              <span className="row pick"><PhotoPick onFile={onFile} camera={t(lang, 'camera')} library={t(lang, 'library')} disabled={busy} primary={!photo} /></span>
            </span>
            {photo && <img src={photo.dataUrl} alt="" />}
          </div>
          <div className="row">
            <div className="seg" role="group" aria-label="科目">
              {(['auto', 'math', 'chinese', 'english'] as const).map((s) => (
                <button key={s} aria-pressed={subject === s} onClick={() => setSubject(s)} disabled={busy}>
                  {t(lang, SUBJ_KEY[s])}
                </button>
              ))}
            </div>
            <button className="btn pri" disabled={!photo || busy} onClick={go}>{t(lang, 'go')}</button>
          </div>
        </>
      )}
      {status && <div className="status" role="status">{status}</div>}
      {res && res.skipped?.length ? <div className="note skipped" role="note">{skippedNote(res.skipped, lang)}</div> : null}

      {res && (phase === 'confirm' || phase === 'marking') && (
        <>
          <h2 style={{ marginTop: 16 }}>{t(lang, 'confirmTitle')}</h2>
          <p className="note">{t(lang, 'confirmHint')}</p>
          {res.rightOptions?.length ? <details open className="choices-read"><summary>右边的选项 · 请确认连线的字母</summary>
            {res.rightOptions.map((line, i) => <div key={i}>{line}</div>)}</details> : null}
          <ConfirmList items={res.items} lang={lang} edits={edits} onEdit={(i, v) => setEdits((e) => ({ ...e, [i]: v }))}
            figureOf={(it, i) => {
              const occ = itemOccurrence(it);
              const slot = occ && figs.state.slots[slotKey(occ.n, occ.part)];
              const first = occ && res.items.findIndex((x) => { const o = itemOccurrence(x); return o?.n === occ.n && o.part === occ.part; }) === i;
              return slot && first ? <FigureCard slot={slot} onStage={(r) => figs.stage(slot, r)} onUpload={(f) => figs.upload(slot, f)} onMissing={() => figs.markMissing(slot)} /> : null;
            }} />
          {figureWait && <div className="note figure-wait" role="status">{figureWait}</div>}
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn pri" disabled={busy || Boolean(figureWait)} onClick={confirm}>{t(lang, 'confirmGo')}</button>
          </div>
        </>
      )}

      {res && phase === 'done' && (
        <>
          <div className="head">
            <div><h2>{t(lang, 'resultTitle')}</h2><div className="disp score">{t(lang, 'score', { a: score.right, b: score.total })}</div></div>
            {allRight(res.items) && <div className="stamp">{t(lang, 'stamp')}</div>}
          </div>
          <ResultList items={withExplanations(res.items, ex)} subject={res.subject} lang={lang} onExplain={(it, l, index) => void explain(it, l, index)} onPractice={practice}
            speech={tutor.speech} pending={exPending} failed={exFailed} onSay={(text, key) => tutor.say(text, { speak: true, lang: 'zh', key })} />
          <div className="row" style={{ marginTop: 16 }}><button className="btn" onClick={reset}>{t(lang, 'again')}</button></div>
        </>
      )}
    </section>
  );
};
