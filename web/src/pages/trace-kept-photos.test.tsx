// T127: 清除记录 never removes the pictures of 学习情况, and the page says so before and after.
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { CLEAR_QUESTION, clearResultText } from '../trace/view';
import { Trace } from './Trace';

it('KEEP: 清除记录 says that the pictures in 学习情况 stay', { meta: { guards: ['R322.3'] } }, () => {
  expect(CLEAR_QUESTION).toBe('清除所有提示词、回复、对话文字和调用记录里的照片？费用记录和学习情况里的配图会保留。');
  expect(clearResultText({ calls: 2, photos: 1 }, null)).toContain('（费用记录和学习情况里的配图保留）');
  const html = renderToStaticMarkup(<MemoryRouter><Trace /></MemoryRouter>);
  expect(html).toContain('学习情况里的配图另外保存，不会到期，也会进入每周的异地备份。');
});

it('KEEP: the trace note says offsite backups require server setup', { meta: { guards: ['R323.8'] } }, () => {
  const html = renderToStaticMarkup(<MemoryRouter><Trace /></MemoryRouter>);
  expect(html).toContain('学习情况里的配图另外保存，不会到期，也会进入每周的异地备份。异地备份要先在服务器上设置好才会运行。');
});
