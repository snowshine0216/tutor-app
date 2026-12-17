import { createPortal } from 'react-dom';
import { Cat } from '../components/Cat';
import type { Sheet, SheetQuestion } from './sheet';

const Box = ({ wide = false }: { wide?: boolean }) => <span className={wide ? 'box wide' : 'box'} />;

const QuestionCard = ({ q }: { q: SheetQuestion }) => (
  <li className="qcard">
    <span className="qn">{q.n}</span>
    <div>
      <p className="qt">{q.parts.map((p, i) => (p === null ? <Box key={i} wide={q.wideBlank} /> : <span key={i}>{p}</span>))}{q.trailing && <> <Box wide={q.wideBlank} /></>}</p>
      {q.word && <p className="qw">列式：<span className="box wide" /> 答：<Box /></p>}
      {q.choices.length > 0 && <p className="qc">{q.choices.map((c) => <span key={c}>○ {c}</span>)}</p>}
    </div>
  </li>
);

const TipBox = ({ tip, en }: { tip: NonNullable<Sheet['tip']>; en: boolean }) => (
  <section className="tip">
    <h2>{en ? '💡 Study Tip' : '💡 小提示'}</h2>
    <p>{tip.zh}</p>
    {tip.examples.map((e) => <p key={e} className="tip-ex">{en ? 'Example: ' : '例：'}{e}</p>)}
    {tip.mistake && <p className="oops">{en ? '✗ Watch out: ' : '✗ 小心：'}{tip.mistake}</p>}
  </section>
);

export const PrintSheetContent = ({ sheet }: { sheet: Sheet }) => {
  const en = sheet.subject === 'english';
  return (
    <article className="print-sheet" aria-hidden="true">
      <header className="band">
        <Cat label={en ? 'Meow Tutor' : undefined} />
        <div className="bt"><small>{en ? 'Meow Tutor Worksheet' : '喵老师练习卷'}</small><h1>{sheet.title}</h1></div>
      </header>
      <div className="meta">
        <span>{en ? 'Name: ' : '姓名：'}{sheet.name || <i className="line" />}</span>
        <span>{en ? 'Date: ' : '日期：'}{sheet.date}</span>
        <span>{en ? 'Score: ' : '得分：'}<i className="line short" /></span>
      </div>
      {sheet.intro?.map((part, i) => <section className="tip" key={i}><h2>{part.title}</h2><p style={{ whiteSpace: 'pre-wrap' }}>{part.body}</p></section>)}
      {sheet.tip && <TipBox tip={sheet.tip} en={en} />}
      {sheet.sections.map((s) => (
        <section key={s.key} className="sec">
          <h2><span className="badge">{s.key}</span>{s.title}</h2>
          <ol className="qgrid">{s.questions.map((q) => <QuestionCard key={q.n} q={q} />)}</ol>
        </section>
      ))}
      <footer className="foot">{en ? 'Meow Tutor · Check your answers carefully! You got this! ✿' : '喵老师 · 做完记得从头检查一遍哦！加油 ✿'}</footer>
      <section className="key">
        <h2>{en ? `Answer Key (For Parents) · ${sheet.title}` : `答案（给爸爸妈妈）· ${sheet.title}`}</h2>
        <ol>{sheet.answers.map((a) => <li key={a.n}><b>{a.n}.</b> {a.answer}</li>)}</ol>
      </section>
    </article>
  );
};

// Rendered straight into <body>: hidden on screen, the only thing printed (the app root is hidden in print).
export const PrintSheet = ({ sheet }: { sheet: Sheet }) => createPortal(<PrintSheetContent sheet={sheet} />, document.body);
