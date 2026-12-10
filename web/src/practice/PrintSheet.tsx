import { createPortal } from 'react-dom';
import type { Sheet } from './sheet';

// Rendered straight into <body>: hidden on screen, the only thing printed (the app root is hidden in print).
export const PrintSheet = ({ sheet }: { sheet: Sheet }) => createPortal(
  <article className="print-sheet" aria-hidden="true">
    <h1>{sheet.title}</h1>
    <div className="meta"><span>姓名：{sheet.name || '__________'}</span><span>日期：{sheet.date}</span><span>得分：______</span></div>
    <ol>
      {sheet.questions.map((q) => (
        <li key={q.n}>
          <p>{q.text}</p>
          {q.sub && <p className="s">{q.sub}</p>}
          {q.choices.length ? <p>{q.choices.map((c) => `○ ${c}`).join('  ')}</p> : <p className="l">答：________________</p>}
        </li>
      ))}
    </ol>
    <section className="key">
      <h1>答案</h1>
      <ol>{sheet.answers.map((a, i) => <li key={i}>{a}</li>)}</ol>
    </section>
  </article>,
  document.body,
);
