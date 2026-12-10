import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Filters, Pager } from './ListControls';

describe('Pager', () => {
  it('shows page x of y and the total; prev disabled on page 1, next on the last page', () => {
    const first = renderToStaticMarkup(<Pager page={1} size={20} total={45} onPage={() => {}} />);
    expect(first).toContain('第 1 / 3 页');
    expect(first).toContain('共 45 条');
    expect(first).toMatch(/<button[^>]*disabled[^>]*>上一页/);
    const last = renderToStaticMarkup(<Pager page={3} size={20} total={45} onPage={() => {}} />);
    expect(last).toMatch(/<button[^>]*disabled[^>]*>下一页/);
  });
});

describe('Filters', () => {
  it('renders date inputs and selects with an "all" option, showing the current values', () => {
    const html = renderToStaticMarkup(<Filters query={{ from: '2026-12-01', model: 'qwen' }} onChange={() => {}} onClear={() => {}} fields={[
      { key: 'from', label: '从', type: 'date' },
      { key: 'model', label: '模型', type: 'select', options: [['qwen', 'Qwen'], ['ds', 'DeepSeek']] },
    ]} />);
    expect(html).toContain('type="date"');
    expect(html).toContain('value="2026-12-01"');
    expect(html).toContain('全部');
    expect(html).toMatch(/<option value="qwen" selected="">Qwen/);
    expect(html).toContain('清除筛选');
  });
});
