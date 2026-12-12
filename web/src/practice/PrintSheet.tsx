import { createPortal } from 'react-dom';
import { Cat } from '../components/Cat';
import type { Sheet, SheetQuestion } from './sheet';

const Box = () => <span className="box" />;

const QuestionCard = ({ q }: { q: SheetQuestion }) => (
  <li className="qcard">
    <span className="qn">{q.n}</span>
    <div>
      {q.topic && <p className="qs">{q.topic}</p>}
      <p className="qt">{q.parts.map((p, i) => (p === null ? <Box key={i} /> : <span key={i}>{p}</span>))}{q.trailing && <> <Box /></>}</p>
      {q.word && <p className="qw">列式：<span className="box wide" /> 答：<Box /></p>}
      {q.sub && <p className="qs">{q.sub}</p>}
      {q.choices.length > 0 && <p className="qc">{q.choices.map((c) => <span key={c}>○ {c}</span>)}</p>}
    </div>
  </li>
);

const TipBox = ({ tip }: { tip: NonNullable<Sheet['tip']> }) => (
  <section className="tip">
    <h2>💡 小提示</h2>
    <p>{tip.zh}</p>
    {tip.examples.map((e) => <p key={e} className="tip-ex">例：{e}</p>)}
    {tip.mistake && <p className="oops">✗ 小心：{tip.mistake}</p>}
  </section>
);

// Rendered straight into <body>: hidden on screen, the only thing printed (the app root is hidden in print).
export const PrintSheet = ({ sheet }: { sheet: Sheet }) => createPortal(
  <article className="print-sheet" aria-hidden="true">
    <header className="band">
      <Cat />
      <div className="bt"><small>喵老师练习卷</small><h1>{sheet.title}</h1></div>
    </header>
    <div className="meta"><span>姓名：{sheet.name || <i className="line" />}</span><span>日期：{sheet.date}</span><span>得分：<i className="line short" /></span></div>
    {sheet.intro?.map((part, i) => <section className="tip" key={i}><h2>{part.title}</h2><p style={{ whiteSpace: 'pre-wrap' }}>{part.body}</p></section>)}
    {sheet.tip && <TipBox tip={sheet.tip} />}
    {sheet.sections.map((s) => (
      <section key={s.key} className="sec">
        <h2><span className="badge">{s.key}</span>{s.title}</h2>
        <ol className="qgrid">{s.questions.map((q) => <QuestionCard key={q.n} q={q} />)}</ol>
      </section>
    ))}
    <footer className="foot">喵老师 · 做完记得从头检查一遍哦！加油 ✿</footer>
    <section className="key">
      <h2>答案（给爸爸妈妈）· {sheet.title}</h2>
      <ol>{sheet.answers.map((a) => <li key={a.n}><b>{a.n}.</b> {a.answer}</li>)}</ol>
    </section>
  </article>,
  document.body,
);
