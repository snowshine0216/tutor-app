import { expect, it } from 'vitest';
import type { Task } from './api';
import { buildRequest, formFor } from './form';
import { submitParentSave } from './parent-submit';
import { isPhotoBusy } from './photo-state';
import {
  applyParentEdit, buildApi, DAYS, drain, enqueue, keyOf, makeSim, photoName, pop, serverDeleteTask, type Picked, type Sim,
} from './photos.property.helper';
import { createTodayStore } from './store';
import { unsavedItems } from './unsaved';
import { dayTasks } from './view';

type Store = ReturnType<typeof createTodayStore>;

const onServer = (sim: Sim, rec: Picked) =>
  [...sim.server.entries()].some(([k, row]) => k.startsWith(`${rec.day}/`) && (row.photos ?? []).some((p) => p.name === rec.name));

const heldOnPage = (store: Store, rec: Picked) => {
  const state = store.snapshot();
  const key = keyOf(rec.day, rec.taskId);
  const held = state.heldPhotos?.[key];
  const photo = state.photos?.[key];
  if (held?.photo.base64 === rec.name) {
    const shown = dayTasks(state, state.day).some((t) => t.id === rec.taskId && state.day === rec.day && state.entries[key]?.status !== 'gone-note');
    if (shown && !photo?.missing) return Boolean(held.message);
    return unsavedItems(state).some((item) => item.kind === 'photo' && item.key === key);
  }
  return Boolean(photo?.lost) && unsavedItems(state).some((item) => item.kind === 'photo' && item.key === key);
};

const assertNoCrossTalk = (store: Store, seed: number) => {
  for (const d of DAYS) {
    for (const row of dayTasks(store.snapshot(), d)) {
      for (const p of row.photos ?? []) {
        expect(p.name.startsWith(`${d}-`), `seed ${seed}: ${p.name} leaked to ${d}/${row.id}`).toBe(true);
      }
    }
  }
};

const assertEveryPicked = (sim: Sim, store: Store, seed: number) => {
  assertNoCrossTalk(store, seed);
  for (const rec of sim.picked) {
    if (rec.full || sim.removedPhotos.has(rec.name) || sim.dismissed.has(rec.name)) continue;
    const safe = onServer(sim, rec) || sim.inFlight.has(rec.name) || heldOnPage(store, rec);
    expect(safe, `seed ${seed}: lost ${rec.name} on ${rec.day}/${rec.taskId}`).toBe(true);
  }
};

const serverTasksOn = (sim: Sim, day: string): Task[] =>
  [...sim.server.entries()].filter(([k]) => k.startsWith(`${day}/`)).map(([, row]) => row);

const whyRefused = (store: Store, key: string, id: string) => {
  const snap = store.snapshot();
  const heldMsg = snap.heldPhotos?.[key]?.message;
  const notice = unsavedItems(snap).some((u) => u.kind === 'photo' && u.key === key);
  const blocked = snap.lockedIds?.has(id) || isPhotoBusy(snap.photos?.[key]) || ['gone', 'gone-note'].includes(snap.entries[key]?.status ?? '');
  return Boolean(heldMsg) || notice || blocked;
};

const tryPick = (sim: Sim, store: Store, d: string, row: Task) => {
  const key = keyOf(d, row.id);
  const st = store.snapshot().photos?.[key];
  if (st?.busy || st?.lost || store.snapshot().lockedIds?.has(row.id)) return;
  sim.seq += 1;
  const name = photoName(d, row.id, sim.seq);
  const rec: Picked = { name, day: d, taskId: row.id, title: row.title };
  const heldBefore = Boolean(store.snapshot().heldPhotos?.[key]);
  const refusedReason = whyRefused(store, key, row.id);
  sim.picked.push(rec);
  sim.inFlight.add(name);
  void store.photoActions(d, row).pick(new File(['x'], name)).then((accepted) => {
    if (!accepted) { expect(refusedReason, `refused pick ${name} without reason`).toBe(true); sim.dismissed.add(name); }
    else if (!heldBefore && store.snapshot().photos?.[key]?.message === '最多放 6 张。') rec.full = true;
  }).finally(() => { sim.inFlight.delete(name); });
};

const tryDismiss = (sim: Sim, store: Store) => {
  const snap = store.snapshot();
  const heldKeys = Object.keys(snap.heldPhotos ?? {});
  const notice = unsavedItems(snap).find((i) => i.kind === 'photo');
  const key = heldKeys[0] ?? (notice?.kind === 'photo' ? notice.key : undefined);
  if (!key) return;
  const held = snap.heldPhotos?.[key];
  if (held && snap.photos?.[key]?.busy === 'saving') return;
  if (held) sim.dismissed.add(held.photo.base64);
  else sim.picked.filter((r) => keyOf(r.day, r.taskId) === key && !onServer(sim, r) && !sim.inFlight.has(r.name)).forEach((r) => sim.dismissed.add(r.name));
  store.dismissPhoto(key);
};

const tryRetry = (sim: Sim, store: Store) => {
  const snap = store.snapshot();
  const key = Object.keys(snap.heldPhotos ?? {})[0];
  if (!key) return;
  const held = snap.heldPhotos?.[key];
  const st = snap.photos?.[key];
  if (!held || st?.busy || st?.missing || snap.lockedIds?.has(key.slice(key.indexOf('/') + 1))) return;
  const slash = key.indexOf('/');
  const day = key.slice(0, slash);
  const id = key.slice(slash + 1);
  sim.inFlight.add(held.photo.base64);
  void store.retryPhoto(day, id).finally(() => sim.inFlight.delete(held.photo.base64));
};

const tryParentEdit = (sim: Sim, store: Store, d: string, row: Task) => {
  if (sim.parentRunning) return;
  const scope = sim.pick(2) === 0 ? 'day' : 'onward';
  const draft = { ...formFor(d, row), title: `${row.title}改${sim.nextId}`, scope } as const;
  const request = buildRequest(draft, d, row).request;
  if (!request) return;
  sim.parentRunning = true;
  const access = {
    running: { current: false }, revision: { current: 0 }, mounted: { current: true },
    setBusy: () => undefined, setFeedback: () => undefined, close: () => undefined, store,
  };
  void submitParentSave(access, { key: `p-${sim.nextId}`, day: d, request, deleting: false, draft, task: row },
    (req) => enqueue(sim, () => applyParentEdit(sim, req))).finally(() => { sim.parentRunning = false; });
};

const tryOtherDevice = (sim: Sim, d: string, row: Task) => {
  const photos = row.photos ?? [];
  if (photos.length && sim.pick(2) === 0) {
    const victim = photos[sim.pick(photos.length)]!;
    sim.removedPhotos.add(victim.name);
    sim.server.set(keyOf(d, row.id), { ...row, photos: photos.filter((p) => p.name !== victim.name) });
    return;
  }
  serverDeleteTask(sim, d, row.id, sim.pick(3) === 0 ? 'onward' : 'day');
};

const tryRemove = (sim: Sim, store: Store, d: string, row: Task) => {
  const first = row.photos?.[0];
  if (!first || store.snapshot().photos?.[keyOf(d, row.id)]?.busy) return;
  sim.removedPhotos.add(first.name);
  void store.photoActions(d, row).remove(first.name);
};

const tryLeaveOrShow = (sim: Sim, store: Store, d: string, row?: Task) => {
  if (sim.pick(2) === 0) store.leave(); else store.show(d);
  if (row) store.setPhotoError(d, row.id, '检查作业正在看另一张，等一下再来。');
};

const stepSim = async (sim: Sim, store: Store, i: number) => {
  const d = DAYS[sim.pick(DAYS.length)]!;
  const rows = serverTasksOn(sim, d);
  const row = rows.length ? rows[sim.pick(rows.length)] : undefined;
  const act = sim.pick(11);
  if (act <= 1 && row) tryPick(sim, store, d, row);
  else if (act === 2) tryRetry(sim, store);
  else if (act === 3 && row) tryRemove(sim, store, d, row);
  else if (act === 4 && row) store.actions(d, row).set({ done: Boolean(i % 2) });
  else if (act === 5 && row) tryParentEdit(sim, store, d, row);
  else if (act === 6 && row) tryOtherDevice(sim, d, row);
  else if (act === 7) store.select(d);
  else if (act === 8) tryLeaveOrShow(sim, store, d, row);
  else if (act === 9) tryDismiss(sim, store);
  else await pop(sim);
};

const settleAndVerifyServer = async (sim: Sim, store: Store, seed: number) => {
  sim.faults = false;
  await drain(sim);
  for (const d of DAYS) {
    store.show(d); store.select(d); store.refresh();
    await drain(sim);
    for (const row of serverTasksOn(sim, d)) {
      const k = keyOf(d, row.id);
      if (store.snapshot().heldPhotos?.[k] || store.snapshot().entries[k]) continue;
      const shown = dayTasks(store.snapshot(), d).find((t) => t.id === row.id);
      expect(shown?.done, `seed ${seed} ${k} done`).toBe(row.done);
      expect(shown?.note, `seed ${seed} ${k} note`).toBe(row.note);
      expect(shown?.photos, `seed ${seed} ${k} photos`).toEqual(row.photos);
    }
  }
};

const runHistory = async (seed: number) => {
  const sim = makeSim(seed);
  const store = createTodayStore(buildApi(sim), DAYS[0]);
  store.show(DAYS[0]);
  for (let i = 0; i < 60; i += 1) {
    await stepSim(sim, store, i);
    await Promise.resolve();
    assertEveryPicked(sim, store, seed);
  }
  await settleAndVerifyServer(sim, store, seed);
  assertEveryPicked(sim, store, seed);
};

it('preserves every picked photo across lost/reordered answers, parent edits, second device, day changes and leaving', { meta: { guards: ['R391.23'] }, timeout: 60_000 }, async () => {
  for (let i = 0; i < 6000; i += 1) await runHistory(163_000 + i);
});
