import { expect, it } from 'vitest';
import { allowedHunk, keepCorrection } from './keep';
import { removesRepeat } from './keep-repeat';
import { tokenizeCorrection } from './keep-tokens';
import { qwenSpeechProvider } from './speech';

const allowed = (heard: string, next: string, deleted: number, inserted: number) =>
  allowedHunk(tokenizeCorrection(heard), tokenizeCorrection(next), { heardAt: 0, correctedAt: 0, deleted, inserted });

it('rejects a number on the corrected side of a replacement hunk', { meta: { guards: ['R383.38'] } }, () => {
  expect(allowed('猫', '三', 1, 1)).toBe(false);
});

it('caps each side of an individual replacement at four tokens', { meta: { guards: ['R383.39'] } }, () => {
  expect(allowed('满地落叶', '窗前白霜', 4, 4)).toBe(true);
  expect(allowed('满地落叶', '窗前白霜冷', 4, 5)).toBe(false);
  expect(allowed('满地落叶红', '窗前白霜', 5, 4)).toBe(false);
});

it('protects seventeen and 几 as number tokens', { meta: { guards: ['R383.40'] } }, () => {
  expect(keepCorrection('We saw seventeen birds today', 'We saw lovely birds today')).toBe(false);
  expect(keepCorrection('今天有几颗星星', '今天有亮颗星星')).toBe(false);
});

it('counts five changes exactly eleven tokens apart in a twelve-token window', { meta: { guards: ['R383.41'] } }, () => {
  const tail = '远处的树梢被风吹得轻轻摇摆';
  expect(keepCorrection('甲安乙乐丙吉丁祥安康乐戊' + tail, '黄安紫乐红吉青祥安康乐蓝' + tail)).toBe(false);
});

it('permits edits to one-token clauses inside a larger hunk', { meta: { guards: ['R383.42'] } }, () => {
  expect(keepCorrection('清晨回家，甲，乙坐在窗边。', '清晨回家，红，蓝坐在窗边。')).toBe(true);
});

it('refuses to collapse repeats of a seven-token fragment', { meta: { guards: ['R383.43'] } }, () => {
  const fragment = '清晨去河边散步';
  expect(keepCorrection(fragment.repeat(2), fragment)).toBe(false);
});

it('keeps joined decimals as one token with their punctuation', { meta: { guards: ['R383.44'] } }, () => {
  expect(tokenizeCorrection('记录36.5度和3.14').tokens).toEqual(['记', '录', '36.5', '度', '和', '3.14']);
});

it('discards negative seconds before speech billing', { meta: { guards: ['R383.45'] } }, async () => {
  const listen = qwenSpeechProvider({ apiKey: 'fixture', fetch: async () => Response.json({
    choices: [{ message: { content: '今天晴朗' } }], usage: { seconds: -7 },
  }) }).listen;
  expect((await listen(Buffer.alloc(0))).seconds).toBeUndefined();
});

it('rejects a number in the repeat-removal check itself', { meta: { guards: ['R383.46'] } }, () => {
  expect(removesRepeat(['三', '个', '三', '个', '猫'], 0, 2, new Set())).toBe(false);
});

it('keeps a repeat when only its right-hand fragment is eligible', { meta: { guards: ['R383.47'] } }, () => {
  expect(keepCorrection('加书加书3', '加书3')).toBe(true);
});
