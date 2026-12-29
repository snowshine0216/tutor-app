import { describe, expect, it } from 'vitest';
import { canKeepalive } from './api';
import {
  diaryMaxLength,
  joinAppendedText,
  reconcileMerge,
  shortDayLabel,
} from './logic';

describe('diary pure helpers', () => {
  it('reconciles a server merge without ever replacing newer local typing', { meta: { guards: ['R392.3'] } }, () => {
    expect(reconcileMerge('我的', '我的', '我的\n\n他的', '他的')).toBe('我的\n\n他的');
    expect(reconcileMerge('我的', '我的', '他的\n\n我的', '他的')).toBe('他的\n\n我的');
    expect(reconcileMerge('我的补充', '我的', '我的\n\n他的', '他的')).toBe('我的补充\n\n他的');
    expect(reconcileMerge('我的补充', '我的', '他的\n\n我的', '他的')).toBe('我的补充\n\n他的');
    expect(reconcileMerge('我的补充', '我的', '我的', '我的')).toBe('我的补充');
    expect(reconcileMerge('新写的', '', '别处的', '别处的')).toBe('新写的\n\n别处的');
    expect(reconcileMerge('已有别处的', '旧', '旧\n\n别处的', '别处的')).toBe('已有别处的');
  });

  it('checks UTF-8 byte size for keepalive (< 60 KB)', () => {
    expect(canKeepalive('a'.repeat(59_999))).toBe(true);
    expect(canKeepalive('a'.repeat(60_000))).toBe(false);
    // 20,000 CJK chars are ~60,000 bytes in UTF-8, so keepalive must be false.
    expect(canKeepalive('字'.repeat(20_000))).toBe(false);
    expect(canKeepalive('字'.repeat(5_000))).toBe(true);
  });

  it('formats short day label, dynamic maxLength and append limit', () => {
    expect(shortDayLabel('2026-12-27')).toBe('12月27日');
    expect(shortDayLabel('2027-01-03')).toBe('1月3日');
    expect(diaryMaxLength('a'.repeat(5000))).toBe(5000);
    expect(diaryMaxLength('a'.repeat(5001))).toBeUndefined();
    expect(joinAppendedText('', '你好', 5000)).toEqual({ ok: true, text: '你好' });
    expect(joinAppendedText('第一句', '第二句', 5000)).toEqual({ ok: true, text: '第一句\n第二句' });
    expect(joinAppendedText('字'.repeat(4998), '一二三', 5000)).toEqual({ ok: false });
  });
});
