import { useMemo } from 'react';
import type { Lesson, VisualOccurrence } from '@tutor/shared';
import { PhotoPick } from '../components/PhotoPick';
import { ReadAlong } from '../reading/ReadAlong';
import { useReadPage } from '../reading/useReadPage';
import { useFigures } from '../figure/useFigures';
import { useTutor } from '../tutor';
import { usePhotoProgress } from '../photo-feedback';
import type { Photo } from '../photo';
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

type DeskProps = {
  photo: Photo | null; focus: string; busy: boolean; error: string; hasWholePage: boolean;
  setFocus: (focus: string) => void; read: (file?: File) => Promise<void>; onRestore: () => void;
};

const PhotoDesk = ({ photo, focus, busy, error, hasWholePage, setFocus, read, onRestore }: DeskProps) => (
  <div className="photo-desk">
    <p>把题目和选项一起拍进来。我们一句一句看。</p>
    {photo && <img src={photo.dataUrl} alt="这次拍下的题目" />}
    <label>想看哪一题？<input placeholder="可不填，例如 第 2 题" value={focus} maxLength={100} disabled={busy} onChange={e => setFocus(e.target.value)} /></label>
    <div className="row">
      <PhotoPick onFile={file => { if (file) void read(file); }} disabled={busy} camera={photo ? '换一张' : '拍题目'} library="从相册选" primary={!photo} />
      {photo && <button className="btn pri" disabled={busy} onClick={() => void read()}>重新识别</button>}
      {hasWholePage && <button type="button" className="btn" onClick={onRestore}>回到整页题目</button>}
    </div>
    {error && <p role="alert" className="alert-banner alert-error">{error}</p>}
  </div>
);

export const Read = () => {
  const tutor = useTutor();
  const page = useReadPage(tutor.stopSpeech);
  const figures = useFigures('read.figures', page.lesson?.id ?? '', page.photo, useMemo(() => visualQuestions(page.lesson), [page.lesson]), page.lesson);
  const progress = usePhotoProgress(page.busy ? '正在读题目和选项…' : '');
  return <section className="card reading">
    <h2>拍照读题</h2>
    <div className={page.photo ? 'reading-grid' : ''}>
      <PhotoDesk photo={page.photo} focus={page.focus} busy={page.busy} error={page.error} hasWholePage={Boolean(page.wholePage)}
        setFocus={page.setFocus} read={(f) => page.read(f)} onRestore={page.restore} />
      {(progress || page.lesson) && <div>
        <PhotoReadStatus progress={progress} skipped={page.lesson?.skipped} />
        {page.lesson && <ReadAlong key={page.lesson.id} lesson={page.lesson} focus={page.focus} figures={figures}
          seen={page.seen} onMarkSeen={page.markSeen} onRetake={(label, file) => void page.read(file, label)} />}
      </div>}
    </div>
  </section>;
};
