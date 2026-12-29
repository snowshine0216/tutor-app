import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as wsPhotos from './worksheet-photos';
import { WorksheetPhotosField } from './WorksheetPhotosField';

describe('F157.34 worksheet upload reading state survives navigation', () => {
  it('tracks active upload reads per draftId so returning stays locked and new drafts start unlocked', { meta: { guards: ['R395.38'] } }, () => {
    const { incReading, decReading, isDraftReading } = wsPhotos as unknown as {
      incReading: (map: Record<string, number>, draftId: string) => Record<string, number>;
      decReading: (map: Record<string, number>, draftId: string) => Record<string, number>;
      isDraftReading: (map: Record<string, number>, draftId: string | undefined) => boolean;
    };
    expect(typeof incReading).toBe('function');

    let map: Record<string, number> = {};
    expect(isDraftReading(map, 'd1')).toBe(false);
    map = incReading(map, 'd1');
    expect(isDraftReading(map, 'd1')).toBe(true);
    expect(isDraftReading(map, 'd2')).toBe(false);

    // Two overlapping uploads: unlocked only after both finish.
    map = incReading(map, 'd1');
    map = decReading(map, 'd1');
    expect(isDraftReading(map, 'd1')).toBe(true);
    map = decReading(map, 'd1');
    expect(isDraftReading(map, 'd1')).toBe(false);
    expect(decReading(map, 'd1')).toEqual({});

    const busyHtml = renderToStaticMarkup(createElement(WorksheetPhotosField, {
      groups: [], tickedUrls: [], uploads: [], modelName: 'Qwen', error: '', busy: true,
      onToggle: () => undefined, onFiles: () => undefined, onRemove: () => undefined,
    }));
    expect(busyHtml).toContain('正在读取图片…');
  });
});
