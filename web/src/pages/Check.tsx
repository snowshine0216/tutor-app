import { useNavigate } from 'react-router';
import type { GradedItem } from '@tutor/shared';
import { ApiError, gradePhoto, regradeItems, saveAttempts, type GradeResult, type Subject } from '../api';
import { shrinkPhoto, type Photo } from '../photo';
import { t, type Key, type Lang } from '../i18n';
import { useTutor } from '../tutor';
import { allRight, applyEdits, explainText, homeworkAttempts, mergeRegrade, practiceFromCheck, practiceSeed, questionScore, skippedNote } from '../check/view';
import { useLastCheck } from '../check/LastCheck';
import { useKept } from '../keep';
import { PhotoPick } from '../components/PhotoPick';
import { ConfirmList, ResultList } from '../check/Items';

type Phase = 'pick' | 'reading' | 'confirm' | 'marking' | 'done';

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
    const toSave = homeworkAttempts({ ...res, items: marked }); // saved after confirmation (SPEC §4.1)
    if (toSave.length) void saveAttempts(toSave).catch(() => undefined);
    const req = practiceFromCheck({ ...res, items: marked });
    lastCheck.remember(req && { id: `${res.worksheetId}:${Date.now()}`, req }); // per check, not per sheet: re-checking a photo starts new practice
    tutor.say(t(lang, allRight(marked) ? 'allRight' : 'someWrong'), { speak: true });
  };

  const explain = (it: GradedItem, l: Lang) => tutor.say(explainText(it, l), { speak: true, lang: l });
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
              {(['auto', 'math', 'english'] as const).map((s) => (
                <button key={s} aria-pressed={subject === s} onClick={() => setSubject(s)} disabled={busy}>
                  {t(lang, s === 'auto' ? 'subjAuto' : s === 'math' ? 'subjMath' : 'subjEng')}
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
          <ConfirmList items={res.items} lang={lang} edits={edits} onEdit={(i, v) => setEdits((e) => ({ ...e, [i]: v }))} />
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn pri" disabled={busy} onClick={confirm}>{t(lang, 'confirmGo')}</button>
          </div>
        </>
      )}

      {res && phase === 'done' && (
        <>
          <div className="head">
            <div><h2>{t(lang, 'resultTitle')}</h2><div className="disp score">{t(lang, 'score', { a: score.right, b: score.total })}</div></div>
            {allRight(res.items) && <div className="stamp">{t(lang, 'stamp')}</div>}
          </div>
          <ResultList items={res.items} subject={res.subject} lang={lang} onExplain={explain} onPractice={practice} />
          <div className="row" style={{ marginTop: 16 }}><button className="btn" onClick={reset}>{t(lang, 'again')}</button></div>
        </>
      )}
    </section>
  );
};
