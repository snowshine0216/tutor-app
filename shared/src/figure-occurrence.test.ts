import { expect, it } from 'vitest';
import { visualOccurrences, type GradedItem } from './index';

const item = (n: number, part: string | undefined, figure?: GradedItem['figure']): GradedItem =>
  ({ n, ...(part ? { part } : {}), question: 'q', student_answer: '1', correct_answer: '1', is_correct: true, ...(figure ? { figure } : {}) });
const diagram: NonNullable<GradedItem['figure']> = { kind: 'diagram', regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] };

it('T106 C1 visualOccurrences: one entry per printed occurrence, text-only and absent figures skipped, steps share one picture', () => {
  const got = visualOccurrences({ items: [
    item(1, undefined, diagram), item(2, undefined, { kind: 'text-only' }), item(3, undefined),
    item(4, '(1)算式', { kind: 'uncertain' }), item(4, '(1)答'), item(4, '(2)算式', diagram),
  ] });
  expect(got).toEqual([
    { n: 1, part: '', figure: diagram }, { n: 4, part: '(1)', figure: { kind: 'uncertain' } }, { n: 4, part: '(2)', figure: diagram },
  ]);
});
