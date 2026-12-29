import { useNavigate } from 'react-router';
import type { GradedItem } from '@tutor/shared';
import { ApiError, explainItems, gradePhoto, regradeItems, type GradeResult, type Subject } from '../api';
import { shrinkPhoto, type Photo } from '../photo';
import { t, type Key, type Lang } from '../i18n';
import { teachingSteps } from '../check/steps';
import { useTutor } from '../tutor';
import { allRight, applyEdits, exKey, explainInput, homeworkAttempts, mergeRegrade, practiceFromCheck, practiceSeed, questionScore, skippedNote, toExplain, withExplanations, type Explanations } from '../check/view';
import { useLastCheck } from '../check/LastCheck';
import { useKept } from '../keep';
import { PhotoPick } from '../components/PhotoPick';
import { listenKey, ResultList } from '../check/Items';
import { ConfirmPanel, saveWithFigures, useCheckFigures } from '../check/ConfirmPanel';
import { NotesResult, nothingToCheck } from '../check/NotesResult';
import { CHECK_PREPARING_MSG, useCheckPhoto } from '../check/photo-state';

const SUBJ_KEY = { auto: 'subjAuto', math: 'subjMath', chinese: 'subjChi', english: 'subjEng' } as const;

type Phase = 'pick' | 'reading' | 'confirm' | 'marking' | 'done' | 'notes';

const errorKey = (e: unknown): { key: Key; parent?: string } => {
  if (!(e instanceof ApiError)) return { key: 'errGen' };
  if (e.status === 422) return { key: 'noItems' };
  if (e.status === 503) return { key: 'errGen', parent: `家长：在 .env 里设置 ${e.body.missing ?? ''}` };
  return { key: e.status === 502 ? 'errBusy' : 'errGen' };
};

// Where a checked photo leads: her readings to confirm, or the study notes when the page has no questions (T143).
const landing = (r: GradeResult, lang: Lang): { to: Phase; note: string; say: string } => (r.items.length === 0 && r.points?.length
  ? { to: 'notes', note: r.cached ? '（这张照片之前看过，用了缓存的结果）' : '', say: nothingToCheck(lang, Boolean(r.skipped?.length)) }
  : { to: 'confirm', note: r.cached ? '（这张照片之前批改过，用了缓存的结果）' : '', say: t(lang, 'confirmSay') });

const ResultHead = ({ items, lang }: { items: GradedItem[]; lang: Lang }) => {
  const score = questionScore(items); // per problem, not per step
  return <div className="head">
    <div><h2>{t(lang, 'resultTitle')}</h2><div className="disp score">{t(lang, 'score', { a: score.right, b: score.total })}</div></div>
    {allRight(items) && <div className="stamp">{t(lang, 'stamp')}</div>}
  </div>;
};

const handleCheckFile = async (checkPhoto: ReturnType<typeof useCheckPhoto>, f?: File) => {
  if (!f) return;
  const token = checkPhoto.beginPick();
  if (token === undefined) return;
  try { checkPhoto.finishPick(token, await shrinkPhoto(f)); }
  catch { checkPhoto.failPick(token); }
};

export const Check = () => {
  const tutor = useTutor();
  const lang = tutor.lang;
  const navigate = useNavigate();
  const lastCheck = useLastCheck();
  const [photo] = useKept<Photo | null>('check.photo', null);
  const [subject, setSubject] = useKept<Subject>('check.subject', 'auto');
  const [phase, setPhase] = useKept<Phase>('check.phase', 'pick');
  const [res, setRes] = useKept<GradeResult | null>('check.res', null);
  const [edits, setEdits] = useKept<Record<number, string>>('check.edits', {});
  const [status, setStatus] = useKept('check.status', '');
  const [ex, setEx] = useKept<Explanations>('check.ex', {});
  const [exPending, setExPending] = useKept<string[]>('check.exPending', []);
  const [exFailed, setExFailed] = useKept<string[]>('check.exFailed', []);

  const { figs, figureWait } = useCheckFigures(res, photo);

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

  const checkPhoto = useCheckPhoto();
  const onFile = (f?: File) => handleCheckFile(checkPhoto, f);

  const go = async () => {
    if (!photo || checkPhoto.isBusy() || checkPhoto.isPreparing()) return;
    setPhase('reading'); setStatus(t(lang, 'reading')); setEdits({});
    tutor.think(true); tutor.say(t(lang, 'looking'), { speak: true });
    try {
      const r = await gradePhoto({ image: photo.base64, mime: photo.mime, subject });
      const { to, note, say } = landing(r, lang);
      setRes(r); setPhase(to); setStatus(note);
      setEx({}); setExPending([]); setExFailed([]);
      void fetchExplanations(r, r.items, {}, []); // while she confirms her readings
      tutor.say(say, { speak: true });
    } catch (e) {
      const { key, parent } = errorKey(e);
      setPhase('pick'); setStatus(parent ? `${t(lang, key)}（${parent}）` : t(lang, key));
      tutor.say(t(lang, key));
    } finally { tutor.think(false); }
  };

  const confirm = async () => {
    if (!res || checkPhoto.isPreparing()) return;
    const { items, redo } = applyEdits(res.items, edits);
    setPhase('marking'); tutor.think(true);
    const marked = redo.length
      ? await regradeItems({ worksheetId: res.worksheetId, items: redo }).then((r) => mergeRegrade(items, r.items)).catch(() => items)
      : items;
    tutor.think(false);
    setRes({ ...res, items: marked }); setPhase('done');
    void fetchExplanations(res, marked, ex, exPending); // readings she corrected into a mistake
    saveWithFigures(res, marked, figs, setStatus); // saved after confirmation (SPEC §4.1)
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
  const reset = () => { checkPhoto.reset(); tutor.say(''); };

  const busy = phase === 'reading' || phase === 'marking';
  const preparing = checkPhoto.preparing;
  const shownStatus = preparing ? CHECK_PREPARING_MSG : status;

  return (
    <section className="card check">
      {phase !== 'done' && phase !== 'notes' && (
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
            <button className="btn pri" disabled={!photo || busy || preparing} onClick={go}>{t(lang, 'go')}</button>
          </div>
        </>
      )}
      {shownStatus && <div className="status" role="status">{shownStatus}</div>}
      {res && res.skipped?.length ? <div className="note skipped" role="note">{skippedNote(res.skipped, lang)}</div> : null}

      {res && (phase === 'confirm' || phase === 'marking') && (
        <ConfirmPanel res={res} lang={lang} edits={edits} onEdit={(i, v) => setEdits((e) => ({ ...e, [i]: v }))} figs={figs} figureWait={figureWait} busy={busy || preparing} onConfirm={confirm} />
      )}

      {res && phase === 'notes' && <NotesResult points={res.points ?? []} subject={res.subject} lang={lang} cut={Boolean(res.skipped?.length)} onReset={reset} />}

      {res && phase === 'done' && (
        <>
          <ResultHead items={res.items} lang={lang} />
          <ResultList items={withExplanations(res.items, ex)} subject={res.subject} lang={lang} onExplain={(it, l, index) => void explain(it, l, index)} onPractice={practice}
            speech={tutor.speech} pending={exPending} failed={exFailed} onSay={(text, key) => tutor.say(text, { speak: true, lang: 'zh', key })} />
          <div className="row" style={{ marginTop: 16 }}><button className="btn" onClick={reset}>{t(lang, 'again')}</button></div>
        </>
      )}
    </section>
  );
};
