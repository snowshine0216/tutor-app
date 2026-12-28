import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

it('preserves number signs and arithmetic words on the specified sides', { meta: { guards: ['R383.62'] } }, () => {
  const pairs = [
    ['现在零下五度', '现在零上五度'], ['负五度', '正五度'],
    ['minus five', 'plus five'], ['three point five', 'three plus five'],
    ['We recorded negative five today', 'We recorded positive five today'],
    ['We used five times the amount', 'We used five vivid the amount'],
    ['We used five divided by another', 'We used five painted by another'],
    ['写着五 * 猫的图案', '写着五 / 猫的图案'],
    ['写着猫 / 五的图案', '写着猫 * 五的图案'],
    ['写着五 < 猫的图案', '写着五 > 猫的图案'],
  ];
  for (const [heard, corrected] of pairs) expect.soft(keepCorrection(heard, corrected), heard).toBe(false);
  expect(keepCorrection('现在抬头看上面', '现在抬头看下面')).toBe(true);
  expect(keepCorrection('旁边写着负号提示', '旁边写着正号提示')).toBe(true);
  expect(keepCorrection('旁边写着五正字', '旁边写着五负字')).toBe(true);
  expect(keepCorrection('English words stay English 100 times', 'English words stay English 100, times')).toBe(false);
});

it('protects traditional numerals and keeps them in number groups', { meta: { guards: ['R383.63'] } }, () => {
  for (const numeral of '廿卅壹贰叁肆伍陆柒捌玖拾佰仟') {
    expect(keepCorrection(`我写了${numeral}个汉字`, '我写了蓝个汉字'), numeral).toBe(false);
    expect(keepCorrection('我写了蓝个汉字', `我写了${numeral}个汉字`), numeral).toBe(false);
  }
  expect(keepCorrection('我写了贰，拾个汉字', '我写了贰拾个汉字')).toBe(false);
});
