import { expect, it } from 'vitest';
import type { Task } from './api';
import { day, task } from './fixtures.test-helper';
import { buildDelete, buildRequest, formFor, type FormDraft } from './form';

const wednesday = '2026-12-30';
const friday = '2027-01-01';
const daily = { ...task, repeat: 'daily' as const, weekdays: [], endDay: friday };
const once = { ...task, repeat: 'none' as const, weekdays: [], endDay: null };
const add = (fields: Partial<FormDraft> = {}) => ({ ...formFor(day), title: '  练习  ', ...fields });
const edit = (base: Task = daily, fields: Partial<FormDraft> = {}, selected = wednesday) =>
  buildRequest({ ...formFor(selected, base), ...fields }, selected, base);

it('posts all fields with a trimmed title and a normalized one-off schedule', () => {
  expect(buildRequest(add({ weekdays: [1], endDay: friday }), day)).toEqual({
    request: { method: 'POST', url: '/api/tasks', payload: {
      title: '练习', detail: '', subject: 'other', repeat: 'none', weekdays: [], endDay: null, startDay: day,
    } },
  });
});

it('defaults the weekly choice to the selected weekday and only sends weekdays for weekly repeats', () => {
  expect(formFor(wednesday).weekdays).toEqual([3]);
  expect(buildRequest(add({ repeat: 'weekdays', weekdays: [1] }), day)).toMatchObject({
    request: { payload: { repeat: 'weekdays', weekdays: [] } },
  });
  expect(buildRequest(add({ repeat: 'weekly', weekdays: [3, 1, 3], endDay: wednesday }), day)).toMatchObject({
    request: { payload: { weekdays: [1, 3], endDay: wednesday } },
  });
});

it('sends no request for unchanged fields and sends only the changed text fields', () => {
  expect(edit(daily, { title: '  口算练习  ', scope: 'onward' })).toEqual({});
  expect(edit(daily, { subject: 'english', detail: '', scope: 'onward' })).toEqual({
    request: { method: 'PATCH', url: '/api/tasks/one',
      payload: { day: wednesday, scope: 'onward', subject: 'english', detail: '' } },
  });
});

it('omits every schedule field when editing only this day', () => {
  expect(edit(daily, { title: '这一天', repeat: 'weekly', weekdays: [], endDay: day, startDay: friday })).toEqual({
    request: { method: 'PATCH', url: '/api/tasks/one', payload: { day: wednesday, scope: 'day', title: '这一天' } },
  });
});

it('sends a one-off edit onward and keeps the selected date out of the schedule patch', () => {
  expect(edit(once, { repeat: 'daily', startDay: wednesday, scope: 'day' }, day)).toEqual({
    request: { method: 'PATCH', url: '/api/tasks/one', payload: {
      day, scope: 'onward', repeat: 'daily', weekdays: [], endDay: null,
    } },
  });
});

it('clears the schedule when changing daily to a one-off', () => {
  expect(edit(daily, { repeat: 'none', scope: 'onward' })).toMatchObject({
    request: { payload: { repeat: 'none', weekdays: [], endDay: null } },
  });
});

it('keeps an existing last day when weekly weekdays change', () => {
  const weekly = { ...task, endDay: friday };
  expect(edit(weekly, { weekdays: [3, 5], scope: 'onward' })).toEqual({
    request: { method: 'PATCH', url: '/api/tasks/one', payload: {
      day: wednesday, scope: 'onward', repeat: 'weekly', weekdays: [3, 5], endDay: friday,
    } },
  });
});

it('allows a text edit on a recorded day after the old rule ended', () => {
  expect(edit(daily, { title: '保留记录', scope: 'onward' }, '2027-01-03')).toEqual({
    request: { method: 'PATCH', url: '/api/tasks/one', payload: {
      day: '2027-01-03', scope: 'onward', title: '保留记录',
    } },
  });
});

it('refuses empty or overlong text and a missing or malformed start date at the field', () => {
  expect(buildRequest(add({ title: '  ' }), day)).toHaveProperty('errors.title');
  expect(buildRequest(add({ title: '字'.repeat(61) }), day)).toHaveProperty('errors.title');
  expect(buildRequest(add({ detail: '字'.repeat(201) }), day)).toHaveProperty('errors.detail');
  expect(buildRequest(add({ startDay: '' }), day)).toHaveProperty('errors.startDay');
  expect(buildRequest(add({ startDay: '2026-02-30' }), day)).toHaveProperty('errors.startDay');
});

it('refuses a weekly choice without any weekday', () => {
  expect(buildRequest(add({ repeat: 'weekly', weekdays: [] }), day)).toHaveProperty('errors.weekdays');
});

it('refuses an end before the later of the selected day and original start', () => {
  expect(edit(daily, { scope: 'onward', endDay: day })).toHaveProperty('errors.endDay');
  expect(edit({ ...daily, startDay: wednesday }, { scope: 'onward', endDay: day }, day)).toHaveProperty('errors.endDay');
});

it('refuses a bounded weekly rule that would never show a task', () => {
  expect(buildRequest(add({ repeat: 'weekly', weekdays: [3], endDay: day }), day)).toHaveProperty('errors.endDay');
  expect(edit(task, { scope: 'onward', weekdays: [1], endDay: friday })).toHaveProperty('errors.endDay');
});

it('builds a separate delete request with the selected day and scope', () => {
  expect(buildDelete(task, wednesday, 'day')).toEqual({
    method: 'POST', url: '/api/tasks/one/delete', payload: { day: wednesday, scope: 'day' },
  });
});

it('sends scope day when deleting a one-off task', { meta: { guards: ['R387.6'] } }, () => {
  expect(buildDelete(once, wednesday, 'onward')).toEqual({
    method: 'POST', url: '/api/tasks/one/delete', payload: { day: wednesday, scope: 'day' },
  });
  expect(buildDelete(once, wednesday, 'day')).toEqual({
    method: 'POST', url: '/api/tasks/one/delete', payload: { day: wednesday, scope: 'day' },
  });
});

it('requires a weekday in a bounded weekdays add or schedule change', { meta: { guards: ['R387.1'] } }, () => {
  const saturday = '2027-01-02';
  const sunday = '2027-01-03';
  const weekdays = { repeat: 'weekdays' as const, endDay: sunday };
  expect(buildRequest(add({ ...weekdays, startDay: saturday }), day)).toHaveProperty('errors.endDay');
  expect(edit(daily, { ...weekdays, scope: 'onward' }, saturday)).toHaveProperty('errors.endDay');
  const endDay = '2027-01-04';
  expect(buildRequest(add({ ...weekdays, startDay: saturday, endDay }), day)).toHaveProperty('request.payload.endDay', endDay);
  expect(edit(daily, { ...weekdays, endDay, scope: 'onward' }, saturday)).toHaveProperty('request.payload.endDay', endDay);
});
