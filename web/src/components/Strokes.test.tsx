import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { hanziOf, Strokes } from './Strokes';

describe('Strokes', () => {
  it('keeps at most 4 Chinese characters and drops everything else', () => {
    expect(hanziOf('树木的树怎么写')).toEqual(['树', '木', '的', '树']);
    expect(hanziOf('“树”abc')).toEqual(['树']);
  });
  it('renders one box per character with replay and step buttons', () => {
    const html = renderToStaticMarkup(<Strokes text="树木" />);
    expect(html.match(/strokes-box/g)).toHaveLength(2);
    expect(html).toContain('再看一遍');
    expect(html).toContain('一笔一笔');
  });
});
