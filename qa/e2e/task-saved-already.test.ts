import { describe, expect, it } from 'vitest';
import { formFor, type FormDraft } from '../../web/src/today/form';
import { DAY_ALREADY_SAVED_MSG, EDIT_ALREADY_SAVED_MSG } from '../../web/src/today/parent-idempotency';
import { baseDaily, createTask, DAY, dayTasks, newSession, NEXT, recordDay, reset, runTry } from './task-form.helper';

const checkDayToNewSchedule = async () => {
  for (const patch of [{ repeat: 'weekly', weekdays: [4] }, { repeat: 'daily' }, { endDay: '2026-03-20' }] as const) {
    const task = await createTask(baseDaily({ title: 'DDD', repeat: 'weekly', weekdays: [3, 6] }));
    const s = newSession(task);
    await runTry(s, { ...formFor(DAY, task), title: 'DDD 1', scope: 'day' }, ['lost']);
    await runTry(s, { ...formFor(DAY, task), title: 'DDD 1', scope: 'onward', ...patch } as FormDraft, ['ok']);
    expect(s.feedback).toBe(DAY_ALREADY_SAVED_MSG);
    expect((await dayTasks('2026-03-07')).map((t) => [t.title, t.weekdays])).toEqual([['DDD', [3, 6]]]);
  }
};

const checkOnwardToUntouchedDay = async () => {
  const task = await createTask(baseDaily({ title: 'EEE' }));
  const s = newSession(task);
  await runTry(s, { ...formFor(DAY, task), scope: 'onward', repeat: 'none' }, ['lost']);
  const res = await runTry(s, { ...formFor(DAY, task), scope: 'day' }, ['ok']);
  expect(res.skipped).toBe(false);
  expect(s.feedback).toBe('上次的修改已经保存到以后的每一天了，请关掉再打开看看。');
  expect(s.closed).toBe(0);
};

const checkAfterOneOff = async () => {
  const task = await createTask(baseDaily({ title: 'HHH' }));
  await recordDay(task, NEXT);
  const s = newSession(task);
  await runTry(s, { ...formFor(DAY, task), scope: 'onward', repeat: 'none' }, ['lost']);
  await runTry(s, { ...formFor(DAY, task), scope: 'onward', title: 'HHH 2' }, ['ok']);
  expect(s.feedback).toBe(EDIT_ALREADY_SAVED_MSG);
  expect(await dayTasks(NEXT)).toEqual([expect.objectContaining({ title: 'HHH', done: true, note: '记录' })]);
};

const checkMovedAway = async () => {
  const task = await createTask(baseDaily({ title: 'FFF' }));
  const edit = newSession(task);
  const monday = { ...formFor(DAY, task), scope: 'onward' as const, repeat: 'weekly' as const, weekdays: [1] };
  await runTry(edit, monday, ['lost']);
  await runTry(edit, { ...monday, title: 'FFF 2' }, ['ok']);
  expect(edit.feedback).toBe(EDIT_ALREADY_SAVED_MSG);
  reset();
  const add = newSession();
  const draft = { ...formFor(DAY), title: 'GGG', repeat: 'weekly' as const, weekdays: [1] };
  await runTry(add, draft, ['lost']);
  await runTry(add, { ...draft, detail: 'x' }, ['ok']);
  expect(add.feedback).toBe(EDIT_ALREADY_SAVED_MSG);
  expect((await dayTasks('2026-03-09')).map((t) => t.title)).toEqual(['GGG']);
};

const checkTwoFailures = async () => {
  const task = await createTask(baseDaily({ title: 'III', repeat: 'none', startDay: DAY }));
  const s = newSession(task);
  const draft = (title: string) => ({ ...formFor(DAY, task), title });
  await runTry(s, draft('III 1'), ['drop']);
  await runTry(s, draft('III 2'), ['lost']);
  await runTry(s, draft('III 3'), ['ok']);
  expect(s.feedback).toBe(EDIT_ALREADY_SAVED_MSG);
  expect((await dayTasks(DAY)).map((t) => t.title)).toEqual(['III 2']);
};

describe('T162 a changed parent form after a save without an answer', () => {
  it('says that the first version is stored instead of closing, saving half or failing for ever', { meta: { guards: ['R397.24'] } }, async () => {
    await checkDayToNewSchedule();
    await checkOnwardToUntouchedDay();
    await checkMovedAway();
    await checkAfterOneOff();
    await checkTwoFailures();
  });
});
