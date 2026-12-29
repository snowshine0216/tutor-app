import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { decReading, incReading, isDraftReading } from './worksheet-photos';
import { WorksheetPhotosField } from './WorksheetPhotosField';

const checkReadingMap = () => {
  let map: Record<string, number> = {};
  expect(isDraftReading(map, 'd1')).toBe(false);
  map = incReading(map, 'd1');
  expect([isDraftReading(map, 'd1'), isDraftReading(map, 'd2')]).toEqual([true, false]);
  map = incReading(map, 'd1');
  map = decReading(map, 'd1');
  expect(isDraftReading(map, 'd1')).toBe(true);
  map = decReading(map, 'd1');
  expect(isDraftReading(map, 'd1')).toBe(false);
  expect(decReading(map, 'd1')).toEqual({});
};

const checkBusyNotice = () => {
  const html = renderToStaticMarkup(createElement(WorksheetPhotosField, {
    groups: [], tickedUrls: [], uploads: [], modelName: 'Qwen', error: '', busy: true,
    onToggle: () => undefined, onFiles: () => undefined, onRemove: () => undefined,
  }));
  expect(html).toContain('正在读取图片…');
};

describe('F157.34 worksheet upload reading state survives navigation', () => {
  it('tracks active upload reads per draftId so returning stays locked and new drafts start unlocked', { meta: { guards: ['R395.38'] } }, () => {
    checkReadingMap();
    checkBusyNotice();
  });
});
