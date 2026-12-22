import { useEffect, useMemo, useRef, useState } from 'react';
import type { Lesson, VisualOccurrence } from '@tutor/shared';
import { PhotoPick } from '../components/PhotoPick';
import { useKept } from '../keep';
import { readPhoto } from '../api';
import { shrinkPhoto, type Photo } from '../photo';
import { ReadAlong } from '../reading/ReadAlong';
import { useFigures } from '../figure/useFigures';
import { useTutor } from '../tutor';
import '../reading/learning.css';

const readErrorText = (error: unknown): string => {
  if (error instanceof TypeError) return '连不上服务器，请检查网络连接后重试。';
  if (error instanceof DOMException && error.name === 'TimeoutError') return '识别超时了，请检查网络或重新拍一张清晰的照片再试。';
  return '照片不够清晰或没有读全题目，请拿稳手机对准题目重新拍一张清晰的，也可以填上题号再试一次。';
};

const visualQuestions = (lesson: Lesson | null): VisualOccurrence[] =>
  (lesson?.questions ?? []).flatMap((q) => (q.figure && q.figure.kind !== 'text-only' ? [{ occ: q.n, n: q.n, part: '', figure: q.figure }] : []));

// The photo request in flight: a newer request, a retry or leaving the page retires it.
const useLatestRequest = (wait: (on: boolean) => void) => {
  const requestId = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => {
    requestId.current += 1;
    controllerRef.current?.abort();
    wait(false);
  }, [wait]);
  return { requestId, controllerRef };
};

export const Read = () => {
  const tutor = useTutor();
  const [photo, setPhoto] = useKept<Photo | null>('read.photo', null);
  const [lesson, setLesson] = useKept<(Lesson & import('../api').FeatureResponse) | null>('read.lesson', null);
  const figures = useFigures('read.figures', lesson?.id ?? '', photo, useMemo(() => visualQuestions(lesson), [lesson]), lesson);
  const [busy, wait] = useState(false);
  const [focus, setFocus] = useKept('read.focus', '');
  const [error, fail] = useState('');
  const { requestId, controllerRef } = useLatestRequest(wait);

  const read = async (file?: File) => {
    const mine = ++requestId.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    // Retire any previous lesson's audio lock, fetch and playback immediately on replacement or retry.
    tutor.stopSpeech();
    wait(true); fail(''); setLesson(null);
    try {
      const source = file ? await shrinkPhoto(file) : photo;
      if (mine !== requestId.current || !source) return;
      setPhoto(source);
      const next = await readPhoto(source, focus, controller.signal);
      if (mine !== requestId.current) return;
      setLesson(next);
    } catch (e) {
      if (mine !== requestId.current || controller.signal.aborted) return;
      fail(readErrorText(e));
    } finally {
      if (mine === requestId.current) wait(false);
    }
  };
  return <section className="card reading">
    <h2>拍照读题</h2>
    <div className={photo ? 'reading-grid' : ''}>
      <div className="photo-desk">
        <p>把题目和选项一起拍进来。我们一句一句看。</p>
        {photo && <img src={photo.dataUrl} alt="这次拍下的题目" />}
        <label>想看哪一题？<input placeholder="可不填，例如 第 2 题" value={focus} maxLength={100} disabled={busy} onChange={e => setFocus(e.target.value)} /></label>
        <div className="row">
          <PhotoPick onFile={file => { if (file) void read(file); }} disabled={busy} camera={photo ? '换一张' : '拍题目'} library="从相册选" primary={!photo} />
          {photo && <button className="btn pri" disabled={busy} onClick={() => void read()}>重新识别</button>}
        </div>
        {error && <p role="alert" className="alert-banner alert-error">{error}</p>}
      </div>
      {busy && <p role="status">正在读题目和选项…</p>}
      {lesson && <ReadAlong key={lesson.id} lesson={lesson} focus={focus} figures={figures} />}
    </div>
  </section>;
};
