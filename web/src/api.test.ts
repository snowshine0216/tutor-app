import { describe, it, expect, afterEach, vi } from 'vitest';
import { ApiError, makePractice } from './api';

afterEach(() => { vi.unstubAllGlobals(); });

const sampleSet = {
  setId: 's1', subject: 'math' as const, skill: '加法', model: 'deepseek-flash',
  items: [{ level: 1, q_zh: '9 + 1 = ?', q_en: '', answer: '10', hint: '', choices: [] }],
};

describe('makePractice keep-alive responses', () => {
  it('R343 rejects with ApiError and failedStatus on late failure body', { meta: { guards: ['R343.8'] } }, async () => {
    const body = { failedStatus: 422, code: 'no_items', message: '题目太少啦' };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(`   ${JSON.stringify(body)}`, {
      status: 200, headers: { 'content-type': 'application/json; charset=utf-8' },
    })));
    await expect(makePractice({ subject: 'math', skill: '加法' })).rejects.toMatchObject({
      name: 'Error',
      status: 422,
      message: '题目太少啦',
      body,
    });
    await makePractice({ subject: 'math', skill: '加法' }).catch((e: unknown) => {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).status).toBe(422);
    });
  });

  it('R343 resolves when response body has leading whitespace', { meta: { guards: ['R343.9'] } }, async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(`   ${JSON.stringify(sampleSet)}`, {
      status: 200, headers: { 'content-type': 'application/json; charset=utf-8' },
    })));
    await expect(makePractice({ subject: 'math', skill: '加法' })).resolves.toEqual(sampleSet);
  });
});
