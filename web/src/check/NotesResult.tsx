import type { StudyPoint, Subject } from '@tutor/shared';
import { t, type Lang } from '../i18n';

export const nothingToCheck = (lang: Lang) =>
  (lang === 'en' ? 'This page only has key points, so there is nothing to check.' : '这一页只有知识点，没有需要批改的题目。');

export const NotesResult = ({ points, subject, lang, onReset }: {
  points: readonly StudyPoint[]; subject: Subject; lang: Lang; onReset: () => void;
}) => (
  <div className="notes-result">
    <h2>{lang === 'en' ? 'Key points on this page' : '这一页的知识点'}</h2>
    <p className="note">{nothingToCheck(lang)}</p>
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
