import { expect, it } from 'vitest';
import { stampOccurrences, visualOccurrences, type GradedItem } from './index';

const item = (n: number, part: string | undefined, figure?: GradedItem['figure']): GradedItem =>
  ({ n, ...(part ? { part } : {}), question: 'q', student_answer: '1', correct_answer: '1', is_correct: true, ...(figure ? { figure } : {}) });
const diagram: NonNullable<GradedItem['figure']> = { kind: 'diagram', regions: [{ x: 0, y: 0, w: 0.5, h: 0.5 }] };

it('T107 C1 visualOccurrences: one entry per printed occurrence, text-only and absent figures skipped, steps share one picture', () => {
  const got = visualOccurrences({ items: stampOccurrences([
    item(1, undefined, diagram), item(2, undefined, { kind: 'text-only' }), item(3, undefined),
    item(4, '(1)算式', { kind: 'uncertain' }), item(4, '(1)答'), item(4, '(2)算式', diagram),
  ]) });
  expect(got).toEqual([
    { occ: 0, n: 1, part: '', figure: diagram }, { occ: 3, n: 4, part: '(1)', figure: { kind: 'uncertain' } }, { occ: 5, n: 4, part: '(2)', figure: diagram },
  ]);
});

// T107 review #3: the occurrence id is assigned once per printed occurrence (every step shares it), before filtering.
import { homeworkOccurrences, occurrenceIds } from './index';
it('T107 review #3 occurrenceIds: sections that both print "1." and an unnumbered item get distinct ids; steps share one', { meta: { guards: ['R192.1'] } }, () => {
  const items = [item(1, undefined, diagram), item(1, undefined, { kind: 'uncertain' }), item(4, '(1)算式'), item(4, '(1)答'), { ...item(1, undefined, diagram), n: undefined }];
  expect(occurrenceIds(items)).toEqual([0, 1, 2, 2, 4]);
  const stamped = items.map((it, i) => ({ ...it, occ: occurrenceIds(items)[i] }));
  expect(visualOccurrences({ items: stamped }).map((o) => o.occ)).toEqual([0, 1, 4]);
  expect(homeworkOccurrences({ items: stamped }).map((o) => o?.occ)).toEqual([0, 1, 2, 4]);
});
