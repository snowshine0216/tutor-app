import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

const padding = ['早晨我们到海边散步', '傍晚回家吃饭画画', '妈妈打开窗户看着晚霞', '爸爸带着猫咪晒太阳'];
const endings = ['。', '！', '？', '；', '，', '、', '.', '!', '?', ';', ',', '\n', '\r\n', '\u2028', '\u2029'];

it('refuses whole-clause replacements in a longer dictation', { meta: { guards: ['R383.19'] } }, () => {
  for (const end of endings) {
    const before = padding[0] + end;
    const after = end + padding[1];
    expect(keepCorrection(before + '他没有哭' + after, before + '我不高兴' + after), JSON.stringify(end)).toBe(false);
  }
  expect(keepCorrection('早晨去散步。记下2,300步，天很晴。傍晚回家吃饭。', '早晨去散步。记下2,300步，乌云盖。傍晚回家吃饭。'))
    .toBe(false);
});

const seeded = (seed: number) => {
  let state = seed;
  return (limit: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * limit);
  };
};

it('refuses seeded swaps of unrelated two- to four-token clauses at any position', { meta: { guards: ['R383.20'] } }, () => {
  const pick = seeded(16038319);
  for (let run = 0; run < 150; run += 1) {
    const size = 2 + pick(3);
    const source = ['云厚花谢', '袋空盒满', '街静车停'][pick(3)].slice(0, size);
    const target = ['紫蝶飞舞', '红鱼游荡', '船靠码头'][pick(3)].slice(0, size);
    const at = pick(padding.length + 1);
    const separator = endings[pick(endings.length)];
    const clauses = [...padding.slice(0, at), source, ...padding.slice(at)];
    const heard = clauses.join(separator);
    const corrected = clauses.map((text, i) => i === at ? target : text).join(separator);
    expect(keepCorrection(heard, corrected), `${at}: ${source} → ${target}`).toBe(false);
  }
});

it('keeps a single-token clause, part of a clause, or a word-spacing correction', () => {
  expect(keepCorrection('我们出发。雾！大家回家。', '我们出发。雨！大家回家。')).toBe(false);
  expect(keepCorrection('我们出发。雾大！大家回家。', '我们出发。雾浓！大家回家。')).toBe(true);
  expect(keepCorrection('Read quietly. story book. Put it away.', 'Read quietly. storybook. Put it away.')).toBe(false);
  expect(keepCorrection('雨变大。云2,300很低。远处响起雷声。', '雨变大。云2,300厚沉。远处响起雷声。')).toBe(true);
  expect(keepCorrection('雨变大。云36.5很低。远处响起雷声。', '雨变大。云36.5厚沉。远处响起雷声。')).toBe(true);
});
