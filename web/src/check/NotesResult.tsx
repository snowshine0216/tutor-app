import type { StudyPoint, Subject } from '@tutor/shared';
import { t, type Lang } from '../i18n';

const NONE = { en: 'This page only has key points, so there is nothing to check.', zh: '这一页只有知识点，没有需要批改的题目。' };
const CUT_OFF = {
  en: 'Here are the key points. A question was cut off in the photo, so please take that part again.',
  zh: '先看看这一页的知识点。有题目没拍全，请把那几道题重新拍一张。',
};

// cut: a question was left out of the photo (named in the skipped note above), so the page is not free of questions.
export const nothingToCheck = (lang: Lang, cut = false) => (cut ? CUT_OFF : NONE)[lang === 'en' ? 'en' : 'zh'];

export const NotesResult = ({ points, subject, lang, cut, onReset }: {
  points: readonly StudyPoint[]; subject: Subject; lang: Lang; cut?: boolean; onReset: () => void;
}) => (
  <div className="notes-result">
    <h2>{lang === 'en' ? 'Key points on this page' : '这一页的知识点'}</h2>
    <p className="note">{nothingToCheck(lang, cut)}</p>
    <div className="talk-notes" aria-label="知识点">
      {points.map((p, i) => (
        <article key={i} className="note-box">
          <p className="original" lang={subject === 'english' ? 'en' : undefined}>{p.text}</p>
          <p>{p.explain}</p>
        </article>
      ))}
    </div>
    <div className="row" style={{ marginTop: 16 }}>
      <button className="btn" onClick={onReset}>{t(lang, 'again')}</button>
    </div>
  </div>
);
