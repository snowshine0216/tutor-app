import { useEffect, useMemo, useRef, useState } from 'react';
import type { Lesson, VisualOccurrence } from '@tutor/shared';
import { PhotoPick } from '../components/PhotoPick';
import { useKept } from '../keep';
import { readPhoto } from '../api';
import { shrinkPhoto, type Photo } from '../photo';
import { ReadAlong } from '../reading/ReadAlong';
import { useFigures } from '../figure/useFigures';
import { useTutor } from '../tutor';
import { photoErrorText, usePhotoProgress } from '../photo-feedback';
import '../reading/learning.css';

const skippedText = (skipped?: string[]) =>
  skipped?.length ? `第 ${skipped.join('、')} 题我没读清楚。拍近一点再拍这几题吧。` : '';

const PhotoReadStatus = ({ progress, skipped }: { progress: string; skipped?: string[] }) => {
  if (progress) return <p role="status">{progress}</p>;
  const omitted = skippedText(skipped);
  return omitted ? <p role="status" className="alert-banner alert-warn">{omitted}</p> : null;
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
  return () => {
    const mine = ++requestId.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    return { signal: controller.signal, current: () => mine === requestId.current };
  };
};

type DeskProps = {
  photo: Photo | null; focus: string; busy: boolean; error: string;
  setFocus: (focus: string) => void; read: (file?: File) => Promise<void>;
};

const PhotoDesk = ({ photo, focus, busy, error, setFocus, read }: DeskProps) => (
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
);

export const Read = () => {
  const tutor = useTutor();
  const [photo, setPhoto] = useKept<Photo | null>('read.photo', null);
  const [lesson, setLesson] = useKept<(Lesson & import('../api').FeatureResponse) | null>('read.lesson', null);
  const figures = useFigures('read.figures', lesson?.id ?? '', photo, useMemo(() => visualQuestions(lesson), [lesson]), lesson);
  const [busy, wait] = useState(false);
  const progress = usePhotoProgress(busy ? '正在读题目和选项…' : '');
  const [focus, setFocus] = useKept('read.focus', '');
  const [error, fail] = useState('');
  const startRequest = useLatestRequest(wait);

  const read = async (file?: File) => {
    const { signal, current } = startRequest();
    // Retire any previous lesson's audio lock, fetch and playback immediately on replacement or retry.
    tutor.stopSpeech();
    wait(true); fail(''); setLesson(null);
    try {
      const source = file ? await shrinkPhoto(file) : photo;
      if (!current() || !source) return;
      setPhoto(source);
      const next = await readPhoto(source, focus, signal);
      if (current()) setLesson(next);
    } catch (e) {
      if (!current() || signal.aborted) return;
      fail(photoErrorText(e));
    } finally {
      if (current()) wait(false);
    }
  };
  return <section className="card reading">
    <h2>拍照读题</h2>
    <div className={photo ? 'reading-grid' : ''}>
      <PhotoDesk photo={photo} focus={focus} busy={busy} error={error} setFocus={setFocus} read={read} />
      {(progress || lesson) && <div>
        <PhotoReadStatus progress={progress} skipped={lesson?.skipped} />
        {lesson && <ReadAlong key={lesson.id} lesson={lesson} focus={focus} figures={figures} />}
      </div>}
    </div>
  </section>;
};
