import { expect, it } from 'vitest';
import { ApiError } from './api';
import { photoErrorText } from './photo-feedback';

it('G6: distinguishes every photo error and gives unfamiliar failures neutral wording', { meta: { guards: ['R354.6'] } }, () => {
  const codes = ['unreadable', 'no_items', 'bad_reply', 'timeout', 'provider_error', 'provider_unavailable', 'future_error'];
  const messages = codes.map(code => photoErrorText(new ApiError(502, { code, missing: 'QWEN_API_KEY' })));
  expect(new Set(messages).size).toBe(codes.length);
  expect(messages[0]).toMatch(/照片.*(?:清晰|模糊)/);
  expect(messages[1]).toMatch(/照片.*题/);
  expect(messages[2]).toBe('喵老师这次没读好，照片没问题，请再试一次');
  expect(messages[3]).toContain('超时');
  expect(messages[4]).toContain('服务');
  expect(messages[5]).toContain('QWEN_API_KEY');
  expect(messages.slice(3).every(text => !/照片|拍/.test(text))).toBe(true);
});
