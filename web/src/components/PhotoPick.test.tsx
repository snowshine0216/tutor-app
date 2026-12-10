import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PhotoPick } from './PhotoPick';

const inputs = (html: string) => html.match(/<input[^>]*>/g) ?? [];

describe('PhotoPick', () => {
  // iPad Safari: capture="environment" opens the camera directly and its library thumbnail does nothing,
  // so the library needs its own input without capture (parent report, 2026-12-10).
  it('offers the camera and the photo library as two separate file inputs', () => {
    const html = renderToStaticMarkup(<PhotoPick onFile={() => {}} camera="拍照" library="从相册选" />);
    const all = inputs(html);
    expect(all).toHaveLength(2);
    expect(all.every((i) => i.includes('type="file"') && i.includes('accept="image/*"'))).toBe(true);
    expect(all.filter((i) => i.includes('capture='))).toHaveLength(1);
    expect(html).toContain('拍照');
    expect(html).toContain('从相册选');
  });
  it('disables both when busy', () => {
    const all = inputs(renderToStaticMarkup(<PhotoPick onFile={() => {}} camera="a" library="b" disabled />));
    expect(all.every((i) => i.includes('disabled'))).toBe(true);
  });
});
