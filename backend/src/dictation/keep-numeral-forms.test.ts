import { expect, it } from 'vitest';
import { keepCorrection } from './keep';

const refuseBoth = (pairs: readonly (readonly [string, string])[]) => {
  for (const [heard, corrected] of pairs) {
    expect.soft(keepCorrection(heard, corrected), `${heard} → ${corrected}`).toBe(false);
    expect.soft(keepCorrection(corrected, heard), `${corrected} → ${heard}`).toBe(false);
  }
};

it('protects 幺 as a numeral in both directions and keeps 要 editable', { meta: { guards: ['R383.71'] } }, () => {
  refuseBoth([
    ['着火要打幺幺九。', '着火要打幺九。'],
    ['记得号码是幺幺九啊', '记得号码是要要九啊'],
    ['记得号码是幺二零啊', '记得号码是要二零啊'],
    ['我家住幺零幺房间', '我家住要零要房间'],
  ]);
  expect(keepCorrection('我要去公圆', '我要去公园')).toBe(true);
  expect(keepCorrection('我们一共去了公圆', '我们一共去了公园')).toBe(true);
});

it('protects traditional numerals plus 两 and 亿 in both directions', { meta: { guards: ['R383.72'] } }, () => {
  refuseBoth([['我写了萬个字', '我写了億个字'], ['我买了兩百个苹果', '我买了參百个苹果']]);
  for (const numeral of '萬億兩參叄貳陸两亿') {
    expect.soft(keepCorrection(`我写了${numeral}个字`, '我写了蓝个字'), numeral).toBe(false);
    expect.soft(keepCorrection('我写了蓝个字', `我写了${numeral}个字`), numeral).toBe(false);
  }
  expect(keepCorrection('参家', '参加')).toBe(true);
});

it('treats ○ next to or between numerals as zero and keeps 〇 covered', { meta: { guards: ['R383.73'] } }, () => {
  refuseBoth([
    ['二○○六年', '二○六年'], ['一○○分', '一○分'], ['一○○○分', '一○○分'],
    ['○五', '五'], ['二〇〇六年', '二〇六年'], ['一○○分', '一○○米'], ['一○○%', '一○○'],
  ]);
  expect(keepCorrection('今天画了○', '今天画了圈')).toBe(true);
  expect(keepCorrection('第一题选一。○是错的', '第一题选一。圈是错的')).toBe(true);
  expect(keepCorrection('一，○不是数字', '一，圈不是数字')).toBe(true);
});

it('protects uppercase multi-letter Roman numerals and keeps single I and lowercase editable', { meta: { guards: ['R383.74'] } }, () => {
  refuseBoth([
    ['World War II', 'World War III'], ['Level II', 'Level IV'],
    ['World War II', 'World War ii'], ['We saw XIV birds', 'We saw XVI birds'],
    ['I MIX it', 'I FIX it'], ['I MIX it', 'I mix it'],
    ['World War II II', 'World War II'], ['World War II%', 'World War II'],
  ]);
  expect(keepCorrection('I MIX it', 'I MIX it')).toBe(true);
  expect(keepCorrection('I mix it', 'I fix it')).toBe(true);
  expect(keepCorrection('I like it', 'We like it')).toBe(true);
  expect(keepCorrection('I like it', 'I love it')).toBe(true);
  expect(keepCorrection('Look at DIM light', 'Look at BIG light')).toBe(true);
});

it('protects English number words written together or with possessive s', { meta: { guards: ['R383.75'] } }, () => {
  refuseBoth([
    ["I wrote two's down today", "I wrote ten's down today"],
    ['I wrote two’s down today', 'I wrote ten’s down today'],
    ["I wrote two's down today", "I wrote tom's down today"],
    ["I wrote two's down today", 'I wrote two down today'],
    ['We counted twentythree birds today', 'We counted twentytwo birds today'],
    ["We checked twentythree's spot today", "We checked twentytwo's spot today"],
    ['We saw onehundred stars tonight', 'We saw twohundred stars tonight'],
    ['She came twentyfirst in race', 'She came twentythird in race'],
  ]);
});

it('refuses adding or removing a leading decimal dot before a digit', { meta: { guards: ['R383.76'] } }, () => {
  refuseBoth([['5升', '.5升'], ['5升', '．5升'], ['I have .5 liters', 'I have 5 liters'], ['3.5升', '.5升']]);
  expect(keepCorrection('End. 5 apples', 'End 5 apples')).toBe(true);
});

it('refuses spaces inserted or removed between Chinese numerals', { meta: { guards: ['R383.77'] } }, () => {
  refuseBoth([['二十 三个人', '二十三个人'], ['二 十', '二十'], ['二　十', '二十'], ['二○ ○六年', '二○○六年'], ['一 ○', '一○']]);
  expect(keepCorrection('二十 三个人', '二十　三个人')).toBe(true);
  expect(keepCorrection('二十三 个人', '二十三个 人')).toBe(true);
});

it('refuses changing digits to or from superscripts and other NFKC digit forms', { meta: { guards: ['R383.78'] } }, () => {
  refuseBoth([
    ['32分', '3²分'], ['我得了3²分', '我得了3³分'], ['面积5m²', '面积5m2'],
    ['水是H₂O分子', '水是H2O分子'], ['题号①对了', '题号1对了'],
    ['我吃了12个', '我吃了½个'], ['数字12²在这里', '数字1²2在这里'],
  ]);
  expect(keepCorrection('今天 3²。', '今天，3²！')).toBe(true);
  expect(keepCorrection('３分', '3分')).toBe(true);
});
