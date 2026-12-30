import { expect, it } from 'vitest';
import { aAnItem, amIsAreItem, birdsChoiceItem } from './__fixtures__/choice-items';
import { startUnderstand, stepUnderstand } from './engine';
import { lineLeaks, safeLine } from './leak';
import { photoLeaks } from './photo-leak';
import { sentenceQuestion, WRITE_LINE } from './lines';

it('does not treat an inside orange or 8 inside 18 as the answer', { meta: { guards: ['R402.6'] } }, () => {
  expect(lineLeaks('orange 是橙子。', aAnItem())).toBe(false);
  expect(lineLeaks('有 18 只鸟。', birdsChoiceItem())).toBe(false);
  expect(lineLeaks('choose an.', aAnItem())).toBe(true);
  expect(lineLeaks('答案是 8。', birdsChoiceItem())).toBe(true);
});

it('lets the photo translation repeat printed numbers and choices, and refuses only a named answer or a result', { meta: { guards: ['R402.7'] } }, () => {
  expect(photoLeaks('有 18 只鸟', birdsChoiceItem())).toBe(false);
  expect(photoLeaks('选项是 am、is 和 are', amIsAreItem())).toBe(false);
  expect(photoLeaks('我看见一个橙子', aAnItem())).toBe(false);
  expect(photoLeaks('答案是 8', birdsChoiceItem())).toBe(true);
  expect(photoLeaks('应该选 is', amIsAreItem())).toBe(true);
  expect(photoLeaks('choose is', amIsAreItem())).toBe(true);
  expect(photoLeaks('13 - 8 = 5', birdsChoiceItem())).toBe(true);
});

it('never leak-checks a fixed line, and checks text and question apart', { meta: { guards: ['R402.8'] } }, () => {
  const item = amIsAreItem();
  expect(safeLine(sentenceQuestion('en'), item, 'Let us look at this question.')).toBe(sentenceQuestion('en'));
  const start = startUnderstand(item);
  const look = stepUnderstand(start.state, { type: 'child', text: 'ok' });
  const sentence = stepUnderstand(look.state, { type: 'child', text: '老师' });
  const line = sentence.effects.find((e) => e.kind === 'say');
  expect(line && line.kind === 'say' ? line.question : '').toBe(sentenceQuestion('en'));
  expect(line && line.kind === 'say' ? line.text : '').toMatch(/What is this whole sentence about/);
  const birds = birdsChoiceItem();
  const ready = startUnderstand({ ...birds, keywords: [] });
  const pending = stepUnderstand(ready.state, { type: 'child', text: birds.meaning });
  const end = stepUnderstand(pending.state, { type: 'compared', result: { kind: 'parts', present: ['who', 'asks'], missing: [] } });
  const last = end.effects.find((e) => e.kind === 'say');
  expect(last && last.kind === 'say' ? last.text : '').toContain('有 18 只鸟');
  expect(last && last.kind === 'say' ? last.text : '').toContain(WRITE_LINE.zh);
});
