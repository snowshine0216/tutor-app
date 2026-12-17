import { useState } from 'react';
import type { Lesson } from '@tutor/shared';
import { PhotoPick } from '../components/PhotoPick';
import { useKept } from '../keep';
import { readPhoto } from '../api';
import { shrinkPhoto, type Photo } from '../photo';
import { ReadAlong } from '../reading/ReadAlong';
import '../reading/learning.css';

export const Read = () => {
  const [photo, setPhoto] = useKept<Photo | null>('read.photo', null);
  const [lesson, setLesson] = useKept<Lesson | null>('read.lesson', null);
  const [busy, wait] = useKept('read.busy', false);
  const [focus, setFocus] = useKept('read.focus', '');
  const [error, fail] = useState('');
  const read = async (file?: File) => {
    wait(true); fail(''); setLesson(null);
    try {
      const source = file ? await shrinkPhoto(file) : photo;
      if (!source) return;
      setPhoto(source);
      setLesson(await readPhoto(source, focus));
    } catch (error) {
      fail(error instanceof TypeError ? '连不上服务器，请检查网络连接后重试。' : '照片不够清晰或没有读全题目，请拿稳手机对准题目重新拍一张清晰的，也可以填上题号再试一次。');
    }
    finally { wait(false); }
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
      {lesson && <ReadAlong key={lesson.id} lesson={lesson} focus={focus} />}
    </div>
  </section>;
};
