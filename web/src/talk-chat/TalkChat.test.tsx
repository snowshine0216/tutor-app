import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { TalkChat } from './TalkChat';
import { bubbleContrast } from './contrast';

const html = (extra: Partial<Parameters<typeof TalkChat>[0]> = {}) => renderToStaticMarkup(
  <MemoryRouter><TalkChat label="帮我读懂" messages={[
    { who: 'tutor', text: 'left 是什么意思？' },
    { who: 'child', text: '剩下' },
  ]} mic="正在听你说…" ended={false} busy={false}
    answer={<input aria-label="你的回答" />} actions={<button>再说一遍</button>}
    underNewest={<ul className="understand-words"><li>left 剩下</li></ul>} {...extra} /></MemoryRouter>,
);

it('lays the talk out like a chat: tutor left with the cat, she right with 我', { meta: { guards: ['R404.25'] } }, () => {
  const page = html();
  expect(page).toContain('talk-chat');
  expect(page).toContain('talk-from-tutor');
  expect(page).toContain('talk-from-child');
  expect(page).toContain('猫咪老师');
  expect(page).toContain('>我<');
  expect(page).toContain('role="status"');
  expect(page).toContain('你的回答');
  expect(page).toContain('再说一遍');
});

it('puts key words under the newest tutor bubble and does not repeat the meaning', { meta: { guards: ['R404.26'] } }, () => {
  const page = html({
    messages: [{ who: 'tutor', text: '有 13 只鸟，飞走了 5 只，还剩几只？' }],
    meaning: '有 13 只鸟，飞走了 5 只，还剩几只？',
  });
  expect(page.indexOf('left 剩下')).toBeGreaterThan(page.indexOf('还剩几只？'));
  expect(page.split('有 13 只鸟，飞走了 5 只，还剩几只？').length).toBe(2);
});

it('shows leftover words only after the talk ends, as one card', { meta: { guards: ['R404.27'] } }, () => {
  const words = [{ word: 'birds', meaning: '鸟' }];
  expect(html({ forgotten: words, ended: false })).not.toContain('这些词再记一记');
  const done = html({ forgotten: words, ended: true, subject: 'math' });
  expect(done).toContain('这些词再记一记：');
  expect(done).toContain('birds 鸟');
  expect(done).toContain('记为生词 birds');
});

it('keeps green-bubble text readable in light and dark', { meta: { guards: ['R404.28'] } }, () => {
  expect(bubbleContrast('light')).toBeGreaterThanOrEqual(4.5);
  expect(bubbleContrast('dark')).toBeGreaterThanOrEqual(4.5);
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  expect(css).toContain('.talk-chat-list');
  expect(css).toContain('55vh');
});

it('labels hearing and thinking bubbles, and keeps the knowledge point', { meta: { guards: ['R404.29'] } }, () => {
  const page = html({
    messages: [
      { who: 'tutor', text: '3 够减 8 吗？' },
      { who: 'child', text: '…', label: '正在听你说' },
      { who: 'tutor', text: '…', label: '喵老师在想' },
    ],
    knowledge: '退位减法',
  });
  expect(page).toContain('正在听你说');
  expect(page).toContain('喵老师在想');
  expect(page).toContain('知识点 · 退位减法');
});
