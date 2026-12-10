import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChineseHelp, PinyinBreakdown } from './ChineseHelp';
import { pinyinOf } from './chinese';

const idle = { key: '', state: 'idle' as const };

describe('ChineseHelp (D32)', () => {
  it('offers 怎么写 for a character answer and 怎么拼 for a pinyin answer', () => {
    const han = renderToStaticMarkup(<ChineseHelp answer="树" speech={idle} keyBase="k" onSay={() => {}} />);
    expect(han).toContain('怎么写');
    expect(han).not.toContain('怎么拼');
    const py = renderToStaticMarkup(<ChineseHelp answer="shù" speech={idle} keyBase="k" onSay={() => {}} />);
    expect(py).toContain('怎么拼');
    expect(py).not.toContain('怎么写');
  });
  it('renders nothing when the answer is neither', () => {
    expect(renderToStaticMarkup(<ChineseHelp answer="3" speech={idle} keyBase="k" onSay={() => {}} />)).toBe('');
  });
  it('the breakdown shows the formula and the notes', () => {
    const html = renderToStaticMarkup(<PinyinBreakdown parts={pinyinOf('xué')} />);
    expect(html).toContain('x + üe → xué');
    expect(html).toContain('去掉两点');
  });
});
