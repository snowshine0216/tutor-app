import { expect, it } from 'vitest';
import { figureNotice, slotNotice } from './notice';

it('T106 C1 a save is held back with a visible reason while a crop uploads or after it fails, and free otherwise', () => {
  expect(figureNotice({ pending: ['1|'], failed: [] })).toContain('正在保存');
  expect(figureNotice({ pending: [], failed: ['1|'] })).toContain('重试');
  expect(figureNotice({ pending: [], failed: [] })).toBe('');
  expect(slotNotice({ status: 'staging' })).not.toBe('');
  expect(slotNotice({ status: 'failed' })).not.toBe('');
  expect(slotNotice({ status: 'staged' })).toBe('');
  expect(slotNotice({ status: 'missing' })).toBe('');
  expect(slotNotice(undefined)).toBe('');
});
