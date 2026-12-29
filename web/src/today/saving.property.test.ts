import { expect, it } from 'vitest';
import { task, day } from './fixtures.test-helper';
import { acknowledge, begin, edit, entryFor, failed, flush, overlay, weekDisposition, type Entry } from './saving';
import type { Fields, Patch } from './api';

type Reading = { epoch: number; snapshot: Fields };
type Model = {
  entry: Entry; server: Fields; entered: Fields; epoch: number; reading?: Reading; visible: Fields;
};
const fields = (t: Fields): Fields => ({ done: t.done, minutes: t.minutes, difficulty: t.difficulty, note: t.note });
const initial = (): Model => ({
  entry: entryFor(day, task), server: fields(task), entered: fields(task), visible: fields(task), epoch: 0,
});

const random = (seed: number) => {
  const state = { value: seed };
  return (limit: number) => {
    state.value = (Math.imul(1664525, state.value) + 1013904223) >>> 0;
    return Math.floor(state.value / 2 ** 32 * limit);
  };
};

const submit = (m: Model): Model => {
  const entry = begin(m.entry);
  return entry === m.entry ? m : { ...m, entry, epoch: m.epoch + 1 };
};

const answer = (m: Model, succeeds: boolean): Model => {
  if (!m.entry.sent) return m;
  if (!succeeds) return { ...m, entry: failed(m.entry, 500), epoch: m.epoch + 1 };
  const server = { ...m.server, ...m.entry.sent };
  const entry = acknowledge(m.entry, { ...task, ...server });
  return submit({ ...m, entry, server, visible: server, epoch: m.epoch + 1 });
};

const change = (m: Model, patch: Patch): Model =>
  submit({ ...m, entered: { ...m.entered, ...patch }, entry: edit(m.entry, patch) });

const read = (m: Model): Model => {
  if (!m.reading) return m;
  const disposition = weekDisposition(m.reading, m.reading, m.epoch);
  return disposition === 'apply'
    ? { ...m, visible: m.reading.snapshot, reading: undefined }
    : { ...m, reading: { epoch: m.epoch, snapshot: m.server } };
};

const event = (m: Model, pick: (n: number) => number): Model => {
  switch (pick(9)) {
    case 0: return change(m, { done: Boolean(pick(2)) });
    case 1: return change(m, { minutes: [null, 10, 20, 45][pick(4)]! });
    case 2: return change(m, { difficulty: [null, 'easy', 'right', 'hard'][pick(4)] as Fields['difficulty'] });
    case 3: return change(m, { note: ['', '一', '二', '三'][pick(4)]! });
    case 4: return answer(m, true);
    case 5: return answer(m, false);
    case 6: return { ...m, reading: { epoch: m.epoch, snapshot: m.server } };
    case 7: return read(m);
    default: return submit({ ...m, entry: flush(m.entry, undefined, true) });
  }
};

const screen = (m: Model) => fields(overlay(m.entry, { ...task, ...m.visible }));

const run = (seed: number) => {
  const pick = random(seed);
  const model = Array.from({ length: 45 }, (_, i) => i).reduce((prev, step) => {
    const next = event(prev, pick);
    expect(screen(next), `seed ${seed}, event ${step}`).toEqual(next.entered);
    return next;
  }, initial());
  const retried = submit({ ...model, entry: flush(model.entry, undefined, true) });
  const settled = read(answer(answer(retried, true), true));
  expect(settled.entry.pending, `seed ${seed}`).toEqual({});
  expect(settled.server, `seed ${seed}`).toEqual(settled.entered);
  expect(screen(settled), `seed ${seed}`).toEqual(settled.server);
};

it('converges with the last edits after 500 seeded histories of saves, failures and week reads', () => {
  Array.from({ length: 500 }, (_, i) => run(162_000 + i));
}, 5000);
