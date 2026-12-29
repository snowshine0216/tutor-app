import { TaskRequestError, type sendForm } from './api';
import type { FormRequest } from './form';
import { newClientUuid } from './write-meta';

export type LastSubmittedForm = {
  request: FormRequest;
  resolvedId?: string;
  patchKey?: string;
  patchNewId?: string;
};

const isAddUrl = (req: FormRequest) => req.method === 'POST' && req.url === '/api/tasks';

const attachClientId = (request: FormRequest, clientId: string): FormRequest => {
  if (isAddUrl(request)) {
    return { ...request, payload: { ...request.payload, id: clientId } } as FormRequest;
  }
  if (request.method === 'PATCH') {
    return { ...request, payload: { ...request.payload, newId: clientId } } as FormRequest;
  }
  return request;
};

const requestKey = (request: FormRequest): string =>
  JSON.stringify({ method: request.method, url: request.url, payload: request.payload });

const basePayload = (req: FormRequest) => req.payload as Record<string, unknown>;

const diffFields = (prev: Record<string, unknown>, next: Record<string, unknown>) => {
  const keys = ['title', 'subject', 'detail', 'repeat', 'weekdays', 'startDay', 'endDay'] as const;
  return Object.fromEntries(keys.flatMap((k) => {
    if (next[k] === undefined) return [];
    return JSON.stringify(prev[k]) === JSON.stringify(next[k]) ? [] : [[k, next[k]]];
  }));
};

const buildFollowupPatch = (
  first: FormRequest, latest: FormRequest, resolvedId: string, patchNewId: string,
): FormRequest | undefined => {
  const prev = basePayload(first);
  const next = basePayload(latest);
  const changed = diffFields(prev, next);
  if (!Object.keys(changed).length) return undefined;
  const day = typeof prev.startDay === 'string' ? prev.startDay : String(prev.day);
  const scope = isAddUrl(first) || prev.scope === 'onward' ? 'onward' : 'onward';
  return {
    method: 'PATCH',
    url: `/api/tasks/${encodeURIComponent(resolvedId)}`,
    payload: { day, scope, ...changed, newId: patchNewId },
  } as FormRequest;
};

const sendFollowup = async (
  send: typeof sendForm,
  last: LastSubmittedForm,
  latest: FormRequest,
  resolvedId: string,
  record: (next: LastSubmittedForm) => void,
) => {
  const probeKey = requestKey(latest);
  const patchNewId = last.patchKey === probeKey && last.patchNewId ? last.patchNewId : newClientUuid();
  record({ ...last, resolvedId, patchKey: probeKey, patchNewId });
  const patch = buildFollowupPatch(last.request, latest, resolvedId, patchNewId);
  if (!patch) return { id: resolvedId };
  const res = await send(patch);
  return { id: res.id ?? resolvedId };
};

export const sendIdempotentForm = async (
  send: typeof sendForm,
  request: FormRequest,
  clientId: string,
  lastSubmitted: LastSubmittedForm | undefined,
  record: (next: LastSubmittedForm) => void,
): Promise<{ id?: string }> => {
  const withId = attachClientId(request, clientId);
  if (lastSubmitted?.resolvedId) {
    return sendFollowup(send, lastSubmitted, withId, lastSubmitted.resolvedId, record);
  }
  const changedAfterTry = Boolean(lastSubmitted && requestKey(lastSubmitted.request) !== requestKey(withId));
  if (!lastSubmitted) record({ request: withId });
  try {
    return await send(withId);
  } catch (err) {
    if (!changedAfterTry || !(err instanceof TaskRequestError) || (err.status !== 400 && err.status !== 409)) throw err;
    const probe = await send(lastSubmitted!.request).catch(() => undefined);
    if (!probe?.id) throw err;
    return sendFollowup(send, lastSubmitted!, withId, probe.id, record);
  }
};
