import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AttemptRow } from '../api';
import { AttemptEditor } from './AttemptEditor';
import { AddQuestionForm } from './AddQuestionForm';
import { History } from './History';

const savedRow: AttemptRow = {
  id: 's1', ts: 1, day: '2026-12-29', source: 'practice', added: 'saved', subject: 'math', skill: '口算',
  question: '6 + 7 =', student: '', correct: '13', right: false, err: '', failCount: 3,
};
const savedEmptyRow: AttemptRow = { ...savedRow, id: 's2', question: '小明有几颗糖？', correct: '' };
const ownWrongRow: AttemptRow = { ...savedRow, id: 'w1', added: 'wrong', student: '12', err: 'careless' };

describe('T157 History and forms rendering', () => {
  it('shows 自己添加 and 收藏 chips without ✓/✗ or 错 N 次 for saved rows', { meta: { guards: ['R394.16'] } }, () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <History rows={[savedRow, savedEmptyRow]} refresh={() => undefined} />
      </MemoryRouter>,
    );
    expect(html).toContain('自己添加');
    expect(html).toContain('收藏');
    expect(html).not.toContain('✓');
    expect(html).not.toContain('✗');
    expect(html).not.toContain('错 3 次');
    expect(html).toContain('正确答案 13');
    expect(html).not.toContain('正确答案 <');
  });

  it('shows kind buttons instead of 对错状态 when editing own questions and hides 孩子的答案 for saved', () => {
    const savedHtml = renderToStaticMarkup(<AttemptEditor row={savedRow} close={() => undefined} saved={() => undefined} />);
    expect(savedHtml).toContain('这道题是');
    expect(savedHtml).not.toContain('对错状态');
    expect(savedHtml).not.toContain('孩子的答案');
    expect(savedHtml).not.toContain('错误类型');

    const wrongHtml = renderToStaticMarkup(<AttemptEditor row={ownWrongRow} close={() => undefined} saved={() => undefined} />);
    expect(wrongHtml).toContain('这道题是');
    expect(wrongHtml).toContain('孩子的答案');
    expect(wrongHtml).toContain('错误类型');
  });

  it('renders 添加题目 form with kind buttons (错题 default), fields, and 保存/取消 buttons', () => {
    const html = renderToStaticMarkup(<AddQuestionForm close={() => undefined} closeSignal={0} saved={() => undefined} />);
    for (const text of ['添加题目', '这道题是', '错题', '做对了', '只是收藏', '科目', '日期', '题目', '孩子的答案', '正确答案', '错误类型', '知识点', '配图', '保存', '取消']) {
      expect(html).toContain(text);
    }
    expect(html).toMatch(/aria-pressed="true"[^>]*>错题</);
  });
});
