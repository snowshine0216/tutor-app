import { expect, it } from 'vitest';
import { keepCorrection } from './keep';
import { removesRepeat } from './keep-repeat';

it('requires half of every sentence to survive on both sides', { meta: { guards: ['R383.53'] } }, () => {
  const pairs = [
    ['今天下午我们全家一起去公园玩耍。', '今天下午我们全家一起去公园。我很累。'],
    ['我们去公园。累。', '我们去公园了。'],
    ['We went to the park today with my friends', 'We went to the park today. I am sad.'],
    ['我去公园玩了', '我去公园。真好'],
    ['快快快。快。我们走吧', '快快快。我们走吧'],
    ['清晨爸爸带我去公园看看。猫', '清晨爸爸带我去公园看看。'],
  ];
  for (const [heard, corrected] of pairs) {
    expect.soft(keepCorrection(heard, corrected), `${heard} → ${corrected}`).toBe(false);
  }
});

it('refuses a crossing replacement even when every sentence retains a majority', { meta: { guards: ['R383.54'] } }, () => {
  const prefix = '早饭后我们散步';
  const suffix = '妈妈在厨房备菜';
  expect(keepCorrection(prefix + '甲。乙' + suffix, prefix + '红蓝' + suffix)).toBe(false);
  expect(keepCorrection(prefix + '甲乙' + suffix, prefix + '红。蓝' + suffix)).toBe(false);
  expect(keepCorrection(prefix + '甲乙' + suffix, prefix + '红蓝' + suffix)).toBe(true);
});

const endings = ['。', '！', '？', ';', '.', '…', '\n'];
const contexts = ['早晨妈妈陪我在河边散步', '下午我们带小猫去公园玩', '周末爸爸陪大家出门看花'];
const seed = 16053;
const cases = () => Array.from({ length: 63 }, (_, i) => {
  const n = (Math.imul(seed + i, 1664525) + 1013904223) >>> 0;
  return { text: contexts[n % 3], end: endings[(n >>> 10) % endings.length], size: 1 + (n >>> 20) % 3 };
});

it('refuses a seeded short sentence substituted for the end of a longer one', { meta: { guards: ['R383.55'] } }, () => {
  for (const { text, end, size } of cases()) {
    expect(keepCorrection(text + '秋叶落'.slice(0, size), text + end + '雾真浓'.slice(0, size))).toBe(false);
  }
});

it('refuses folding a seeded one-token sentence into either neighbor', { meta: { guards: ['R383.56'] } }, () => {
  for (const { text, end } of cases()) {
    expect(keepCorrection(text + end + '累', text + '呀')).toBe(false);
    expect(keepCorrection('累' + end + text, '呀' + text)).toBe(false);
  }
});

it('refuses dropping a seeded single-token sentence from a repeat', { meta: { guards: ['R383.57'] } }, () => {
  for (const { text, end, size } of cases()) {
    const token = '快慢走'[size - 1];
    expect(keepCorrection(token.repeat(3) + end + token + end + text, token.repeat(3) + end + text)).toBe(false);
  }
});

it('keeps seeded anchored mishearings and punctuation edits', { meta: { guards: ['R383.58'] } }, () => {
  for (const { text, end, size } of cases()) {
    const heard = text.slice(0, size) + '花' + text.slice(size + 1);
    const corrected = heard.slice(0, size) + '华' + heard.slice(size + 1);
    expect(keepCorrection(heard + end, corrected + end)).toBe(true);
    expect(keepCorrection(heard, heard.slice(0, size) + end + heard.slice(size))).toBe(true);
  }
});

it('rejects repeats with an equivalent deletion across a boundary or of a whole sentence', { meta: { guards: ['R383.59'] } }, () => {
  expect(removesRepeat([... '我快快快快快走吧'], 1, 2, new Set([5]))).toBe(false);
  expect(removesRepeat([... '快快快快走吧'], 0, 1, new Set([3, 4]))).toBe(false);
});
