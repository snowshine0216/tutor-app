import { TaskRequestError, type sendForm } from './api';
import { addDays } from './days';
import type { FormRequest } from './form';
import { newClientUuid } from './write-meta';

const ONWARD_ALREADY_SAVED_MSG = '上次的修改已经保存到以后的每一天了，请关掉再打开看看。';
export const DAY_ALREADY_SAVED_MSG = '上次的修改已经保存到这一天了，请关掉再打开看看。';
export const EDIT_ALREADY_SAVED_MSG = '上次的内容已经保存了，请关掉再打开看看。';

export class OnwardAlreadySavedError extends Error {
  constructor(message = ONWARD_ALREADY_SAVED_MSG) { super(message); }
}

export class DayAlreadySavedError extends OnwardAlreadySavedError {
  constructor() { super(DAY_ALREADY_SAVED_MSG); }
}

export type LastSubmittedForm = {
  request: FormRequest;
  sentKeys?: readonly string[];
  resolvedId?: string;
  patchKey?: string;
  patchNewId?: string;
  onwardStarted?: boolean;
  laterDay?: string;
  laterNewId?: string;
  laterKey?: string;
  laterRequest?: FormRequest;
  laterResolvedId?: string;
  laterPatchKey?: string;
  laterPatchNewId?: string;
};

const ALL_KEYS = ['title', 'subject', 'detail', 'repeat', 'weekdays', 'startDay', 'endDay'] as const;
const NON_SCHEDULE_KEYS = ['title', 'subject', 'detail'] as const;

const isAddUrl = (req: FormRequest) => req.method === 'POST' && req.url === '/api/tasks';

const attachClientId = (request: FormRequest, clientId: string): FormRequest => {
  if (isAddUrl(request)) return { ...request, payload: { ...request.payload, id: clientId } } as FormRequest;
  if (request.method === 'PATCH') return { ...request, payload: { ...request.payload, newId: clientId } } as FormRequest;
  return request;
};

const requestKey = (request: FormRequest): string =>
  JSON.stringify({ method: request.method, url: request.url, payload: request.payload });

const basePayload = (req: FormRequest) => req.payload as Record<string, unknown>;
const editableKeys = (req: FormRequest) =>
  Object.keys(basePayload(req)).filter((k) => (ALL_KEYS as readonly string[]).includes(k));
export const sentFormKeys = (last?: LastSubmittedForm): readonly string[] =>
  last ? [...new Set([...(last.sentKeys ?? []), ...editableKeys(last.request)])] : [];
const mergeSentKeys = (last: LastSubmittedForm | undefined, req: FormRequest): readonly string[] =>
  [...new Set([...sentFormKeys(last), ...editableKeys(req)])];

const diffFields = (prev: Record<string, unknown>, next: Record<string, unknown>, keys: readonly string[]) =>
  Object.fromEntries(keys.flatMap((k) => {
    if (next[k] === undefined) return [];
    return JSON.stringify(prev[k]) === JSON.stringify(next[k]) ? [] : [[k, next[k]]];
  }));

const buildFollowupPatch = (
  last: LastSubmittedForm, latest: FormRequest, resolvedId: string, patchNewId: string, keys: readonly string[] = ALL_KEYS,
): FormRequest | undefined => {
  const first = last.request;
  const firstBody = basePayload(first);
  const changed = diffFields(last.patchKey ? {} : firstBody, basePayload(latest), keys);
  if (!Object.keys(changed).length) return undefined;
  const day = typeof firstBody.startDay === 'string' ? firstBody.startDay : String(firstBody.day);
  const scope = isAddUrl(first) ? 'onward' : (firstBody.scope as 'day' | 'onward');
  return {
    method: 'PATCH',
    url: `/api/tasks/${encodeURIComponent(resolvedId)}`,
    payload: { day, scope, ...changed, newId: patchNewId },
  } as FormRequest;
};

const isNotOnDay = (err: unknown) => err instanceof TaskRequestError && err.status === 409 && err.code === 'not_on_day';

const scanLaterDays = async (
  send: typeof sendForm, first: FormRequest, changed: Record<string, unknown>, changedKey: string,
  state: LastSubmittedForm, startOffset: number, record: (next: LastSubmittedForm) => void,
): Promise<LastSubmittedForm | undefined> => {
  const baseDay = String(basePayload(first).day);
  const newId = state.laterNewId ?? newClientUuid();
  for (let i = startOffset; i < 7; i += 1) {
    const day = addDays(baseDay, i + 1);
    const laterReq = { method: 'PATCH', url: first.url, payload: { day, scope: 'onward', ...changed, newId } } as FormRequest;
    const tried: LastSubmittedForm = { ...state, onwardStarted: true, laterDay: day, laterNewId: newId, laterKey: changedKey, laterRequest: laterReq };
    record(tried);
    try {
      const res = await send(laterReq);
      const done: LastSubmittedForm = { ...tried, laterResolvedId: res.id };
      record(done);
      return done;
    } catch (err) {
      if (!isNotOnDay(err)) throw err;
    }
  }
  return undefined;
};

const resolveLaterSeries = async (
  send: typeof sendForm, first: FormRequest, changed: Record<string, unknown>, changedKey: string,
  state: LastSubmittedForm, record: (next: LastSubmittedForm) => void,
): Promise<{ state: LastSubmittedForm; alreadyLatest: boolean } | undefined> => {
  if (!state.laterRequest) {
    const found = await scanLaterDays(send, first, changed, changedKey, state, 0, record);
    return found ? { state: found, alreadyLatest: true } : undefined;
  }
  try {
    const res = await send(state.laterRequest);
    const resolved: LastSubmittedForm = { ...state, laterResolvedId: res.id };
    record(resolved);
    return { state: resolved, alreadyLatest: state.laterKey === changedKey };
  } catch (err) {
    if (!isNotOnDay(err)) throw err;
    const baseDay = String(basePayload(first).day);
    const offset = state.laterDay ? Math.max(0, Math.round((Date.parse(state.laterDay) - Date.parse(baseDay)) / 86_400_000)) : 0;
    const found = await scanLaterDays(send, first, changed, changedKey, state, offset, record);
    return found ? { state: found, alreadyLatest: true } : undefined;
  }
};

const patchLaterSeries = async (
  send: typeof sendForm, first: FormRequest, latest: FormRequest,
  state: LastSubmittedForm, probeKey: string, record: (next: LastSubmittedForm) => void,
) => {
  const changed = diffFields({}, basePayload(latest), NON_SCHEDULE_KEYS);
  if (!Object.keys(changed).length) return;
  const changedKey = JSON.stringify(changed);
  let cur = state;
  if (!cur.laterResolvedId) {
    const resolved = await resolveLaterSeries(send, first, changed, changedKey, cur, record);
    if (!resolved || resolved.alreadyLatest) return;
    cur = resolved.state;
  }
  if (!cur.laterResolvedId || !cur.laterDay) return;
  const patchNewId = cur.laterPatchKey === probeKey && cur.laterPatchNewId ? cur.laterPatchNewId : newClientUuid();
  record({ ...cur, laterPatchKey: probeKey, laterPatchNewId: patchNewId });
  await send({
    method: 'PATCH', url: `/api/tasks/${encodeURIComponent(cur.laterResolvedId)}`,
    payload: { day: cur.laterDay, scope: 'onward', ...changed, newId: patchNewId },
  } as FormRequest);
};

const scopeOf = (req: FormRequest) => (req.method === 'PATCH' ? String(basePayload(req).scope) : undefined);

const checkScope = (last: LastSubmittedForm, latest: FormRequest) => {
  const first = scopeOf(last.request);
  const next = scopeOf(latest);
  if ((first === 'onward' || last.onwardStarted || last.laterNewId || last.laterDay) && next === 'day') throw new OnwardAlreadySavedError();
  // 不重复 has split the series and recorded later days stay as they are, so nothing more can be joined to it.
  if (first === 'onward' && basePayload(last.request).repeat === 'none') throw new OnwardAlreadySavedError(EDIT_ALREADY_SAVED_MSG);
  const expanding = first === 'day' && next === 'onward';
  // The edited day already stands alone, so a new schedule cannot replace it: the parent looks first.
  if (expanding && basePayload(latest).repeat !== undefined) throw new DayAlreadySavedError();
  return expanding;
};
// The first version is stored and has moved the task to other days, so a later change of this day is refused for good.
const movedAway = (err: unknown): never => {
  throw isNotOnDay(err) ? new OnwardAlreadySavedError(EDIT_ALREADY_SAVED_MSG) : err;
};
const sendFollowup = async (
  send: typeof sendForm, last: LastSubmittedForm, latest: FormRequest, resolvedId: string, record: (next: LastSubmittedForm) => void,
) => {
  const expanding = checkScope(last, latest);
  const probeKey = requestKey(latest);
  const patchNewId = last.patchKey === probeKey && last.patchNewId ? last.patchNewId : newClientUuid();
  const patch = buildFollowupPatch(last, latest, resolvedId, patchNewId, expanding ? NON_SCHEDULE_KEYS : ALL_KEYS);
  const nextLast: LastSubmittedForm = { ...last, resolvedId, sentKeys: mergeSentKeys(last, latest), ...(patch ? { patchKey: probeKey, patchNewId } : {}) };
  record(nextLast);
  const res = patch ? await send(patch).catch(movedAway) : { id: resolvedId };
  if (expanding) await patchLaterSeries(send, last.request, latest, nextLast, probeKey, record);
  return { id: res.id ?? resolvedId };
};
const hasId = (res: unknown): res is { id: string } => typeof (res as { id?: unknown } | undefined)?.id === 'string';
const recordAttempt = (last: LastSubmittedForm | undefined, withId: FormRequest, record: (next: LastSubmittedForm) => void) => {
  const sentKeys = mergeSentKeys(last, withId);
  if (!last) record({ request: withId, sentKeys });
  else if (sentKeys.length > (last.sentKeys?.length ?? 0)) record({ ...last, sentKeys });
};
export const sendIdempotentForm = async (
  send: typeof sendForm, request: FormRequest, clientId: string, lastSubmitted: LastSubmittedForm | undefined, record: (next: LastSubmittedForm) => void,
): Promise<{ id?: string }> => {
  const withId = attachClientId(request, clientId);
  if (lastSubmitted?.resolvedId) return sendFollowup(send, lastSubmitted, withId, lastSubmitted.resolvedId, record);
  const changedAfterTry = Boolean(lastSubmitted && requestKey(lastSubmitted.request) !== requestKey(withId));
  recordAttempt(lastSubmitted, withId, record);
  try { return await send(withId); }
  catch (err) {
    if (!changedAfterTry || !(err instanceof TaskRequestError) || (err.status !== 400 && err.status !== 409)) throw err;
    const probe = await send(lastSubmitted!.request).catch((e: unknown) => e);
    // Both refused as 400: a version sent in between already uses this id, so it is stored.
    if ([err, probe].every((e) => e instanceof TaskRequestError && e.status === 400)) throw new OnwardAlreadySavedError(EDIT_ALREADY_SAVED_MSG);
    if (!hasId(probe)) throw err;
    return sendFollowup(send, lastSubmitted!, withId, probe.id, record);
  }
};
