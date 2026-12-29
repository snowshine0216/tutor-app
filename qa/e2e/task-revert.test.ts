import { describe, expect, it } from 'vitest';
import type { Task } from '../../web/src/today/api';
import { formFor, type FormDraft } from '../../web/src/today/form';
import { DAY_ALREADY_SAVED_MSG } from '../../web/src/today/parent-idempotency';
import { baseDaily, createTask, DAY, dayTasks, newSession, NEXT, reset, runTry } from './task-form.helper';

const checkRevertField = async (
  name: string, base: object, first: Partial<FormDraft>, second: Partial<FormDraft>, check: (t: Task) => void,
) => {
  const task = await createTask(base);
  const s = newSession(task);
  const open = formFor(DAY, task);
  await runTry(s, { ...open, ...first }, ['lost']);
  expect(s.feedback, name).toBe('没有保存好。请再试一次。');
  const res = await runTry(s, { ...open, ...second }, ['ok']);
  expect(res.skipped, name).toBe(false);
  expect(s.feedback, name).toBe('已保存。');
  const [saved] = await dayTasks(DAY);
  expect(saved, name).toBeDefined();
  check(saved!);
};

const checkAllFields = async () => {
  await checkRevertField('title', baseDaily({ repeat: 'none', startDay: DAY, detail: '' }),
    { title: 'AAA new', detail: 'p3' }, { title: 'AAA', detail: 'p3' }, (t) => { expect(t.title).toBe('AAA'); expect(t.detail).toBe('p3'); });
  await checkRevertField('subject', baseDaily({ repeat: 'none', startDay: DAY, detail: '' }),
    { subject: 'english', detail: 'p3' }, { subject: 'math', detail: 'p3' }, (t) => { expect(t.subject).toBe('math'); expect(t.detail).toBe('p3'); });
  await checkRevertField('detail', baseDaily({ repeat: 'none', startDay: DAY }),
    { detail: 'new', title: 'T2' }, { detail: 'old', title: 'T2' }, (t) => { expect(t.detail).toBe('old'); expect(t.title).toBe('T2'); });
  await checkRevertField('repeat', baseDaily(),
    { scope: 'onward', repeat: 'weekdays', detail: 'p3' }, { scope: 'onward', repeat: 'daily', detail: 'p3' }, (t) => { expect(t.repeat).toBe('daily'); expect(t.detail).toBe('p3'); });
  await checkRevertField('weekdays', baseDaily({ repeat: 'weekly', weekdays: [1, 3] }),
    { scope: 'onward', weekdays: [1, 3, 5], detail: 'p3' }, { scope: 'onward', weekdays: [1, 3], detail: 'p3' }, (t) => { expect(t.weekdays).toEqual([1, 3]); expect(t.detail).toBe('p3'); });
  await checkRevertField('endDay', baseDaily({ endDay: '2026-03-10' }),
    { scope: 'onward', endDay: '2026-03-20', detail: 'p3' }, { scope: 'onward', endDay: '2026-03-10', detail: 'p3' }, (t) => { expect(t.endDay).toBe('2026-03-10'); expect(t.detail).toBe('p3'); });
  await checkRevertField('endDay-null', baseDaily(),
    { scope: 'onward', endDay: '2026-03-20', detail: 'p3' }, { scope: 'onward', endDay: '', detail: 'p3' }, (t) => { expect(t.endDay).toBeNull(); expect(t.detail).toBe('p3'); });
};

const checkFullRevert = async () => {
  const t1 = await createTask(baseDaily({ repeat: 'none', startDay: DAY, detail: '' }));
  const s1 = newSession(t1);
  await runTry(s1, { ...formFor(DAY, t1), title: 'AAA new' }, ['lost']);
  const r1 = await runTry(s1, formFor(DAY, t1), ['ok']);
  expect(r1.skipped).toBe(false);
  expect(s1.feedback).toBe('已保存。');
  expect((await dayTasks(DAY))[0]?.title).toBe('AAA');
};

const checkRepeatedLost = async () => {
  const t2 = await createTask(baseDaily({ repeat: 'none', startDay: DAY, detail: '' }));
  const s2 = newSession(t2);
  await runTry(s2, { ...formFor(DAY, t2), title: 'AAA 1' }, ['lost']);
  await runTry(s2, { ...formFor(DAY, t2), title: 'AAA 2', detail: 'd1' }, ['ok', 'ok', 'lost']);
  await runTry(s2, { ...formFor(DAY, t2), title: 'AAA', detail: 'd2' }, ['lost']);
  await runTry(s2, { ...formFor(DAY, t2), title: 'AAA', detail: '' }, ['ok']);
  expect(s2.feedback).toBe('已保存。');
  expect((await dayTasks(DAY))[0]).toMatchObject({ title: 'AAA', detail: '' });
};

const checkUnstoredLoss = async () => {
  const t3 = await createTask(baseDaily({ repeat: 'none', startDay: DAY, detail: '' }));
  const s3 = newSession(t3);
  await runTry(s3, { ...formFor(DAY, t3), title: 'AAA 1' }, ['drop']);
  await runTry(s3, { ...formFor(DAY, t3), title: 'AAA', detail: 'p3' }, ['ok']);
  expect((await dayTasks(DAY))[0]).toMatchObject({ title: 'AAA', detail: 'p3' });
  const t4 = await createTask(baseDaily({ repeat: 'none', startDay: DAY, detail: '' }));
  const s4 = newSession(t4);
  await runTry(s4, { ...formFor(DAY, t4), title: 'AAA 1' }, ['drop']);
  expect((await runTry(s4, formFor(DAY, t4), ['ok'])).skipped).toBe(false);
  expect((await dayTasks(DAY))[0]?.title).toBe('AAA');
};

const checkFullRevertAndSequences = async () => { await checkFullRevert(); await checkRepeatedLost(); await checkUnstoredLoss(); };

const checkPostEmptiedField = async () => {
  reset();
  const s = newSession();
  const base = { ...formFor(DAY), title: '新任务', detail: '说明1', repeat: 'daily' as const, endDay: '2026-03-10' };
  await runTry(s, base, ['lost']);
  await runTry(s, { ...base, detail: '', endDay: '' }, ['ok']);
  expect(s.feedback).toBe('已保存。');
  const tasks = await dayTasks(DAY);
  expect(tasks).toHaveLength(1);
  expect(tasks[0]).toMatchObject({ title: '新任务', detail: '', endDay: null });
};

const checkDayToOnwardNone = async () => {
  const task = await createTask(baseDaily({ title: 'BBB', detail: '' }));
  const s = newSession(task);
  await runTry(s, { ...formFor(DAY, task), title: 'BBB new', scope: 'day' }, ['lost']);
  const beforeCount = s.sent.length;
  await runTry(s, { ...formFor(DAY, task), title: 'BBB new', scope: 'onward', repeat: 'none' }, ['ok']);
  expect(s.feedback).toBe(DAY_ALREADY_SAVED_MSG);
  expect(s.closed).toBe(0);
  expect(s.sent.length).toBe(beforeCount + 2);
  expect((await dayTasks(NEXT)).map((t) => t.title)).toEqual(['BBB']);
};

const checkDayToOnwardOtherRepeats = async () => {
  for (const [repeat, weekdays, later] of [['daily', [], NEXT], ['weekdays', [], NEXT], ['weekly', [3, 6], '2026-03-07']] as const) {
    const task = await createTask(baseDaily({ title: 'CCC', detail: '', repeat, weekdays: [...weekdays] }));
    const s = newSession(task);
    await runTry(s, { ...formFor(DAY, task), title: 'CCC 1', scope: 'day' }, ['lost']);
    await runTry(s, { ...formFor(DAY, task), title: 'CCC 2', scope: 'onward' }, ['ok']);
    expect(s.feedback, repeat).toBe('已保存。');
    expect((await dayTasks(DAY)).map((t) => t.title), repeat).toEqual(['CCC 2']);
    expect(await dayTasks(later), repeat).toEqual([expect.objectContaining({ title: 'CCC 2', repeat })]);
  }
};

describe('T162 form revert and day->onward one-off repair', () => {
  it('sends reverted fields, handles full revert, repeated lost answers, unstored loss, and emptied add fields', { meta: { guards: ['R397.19'] } }, async () => {
    await checkAllFields();
    await checkFullRevertAndSequences();
    await checkPostEmptiedField();
  });

  it('refuses day->onward with repeat none after a lost day edit while keeping other repeats working', { meta: { guards: ['R397.20'] } }, async () => {
    await checkDayToOnwardNone();
    await checkDayToOnwardOtherRepeats();
  });
});
