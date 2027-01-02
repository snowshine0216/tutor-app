import type { TaskSection } from '@tutor/shared';
import type { FormRequest } from './form';
import type { WriteMeta } from './write-meta';

export type { TaskSection };

export type Difficulty = 'easy' | 'right' | 'hard';
export type TaskPhoto = { name: string; url: string };
export type Fields = { done: boolean; minutes: number | null; difficulty: Difficulty | null; note: string };
export type Patch = Partial<Fields>;
export type Task = Fields & {
  id: string;
  title: string;
  subject: 'chinese' | 'math' | 'english' | 'other';
  detail: string;
  repeat: 'none' | 'daily' | 'weekdays' | 'weekly';
  weekdays: number[];
  startDay: string;
  endDay: string | null;
  sectionId?: string | null;
  manualOrder?: number | null;
  photos?: readonly TaskPhoto[];
};
export type TaskPutReply = Task & { noteMerged?: boolean; noteOther?: string; stale?: readonly (keyof Fields)[] };
export type Week = { days: { day: string; tasks: Task[] }[]; sections?: TaskSection[] };

const errorBody = async (response: Response) => {
  try {
    const body = (await response.json()) as { code?: unknown; note?: unknown };
    return {
      code: typeof body.code === 'string' ? body.code : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
    };
  } catch { return {}; }
};

export const parseTaskJson = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    const { code, note } = await errorBody(response);
    throw new TaskRequestError(response.status, code, note);
  }
  return response.json() as Promise<T>;
};
const json = parseTaskJson;

export class TaskRequestError extends Error {
  constructor(readonly status: number, readonly code?: string, readonly note?: string) { super('Task request failed'); }
}

export const getWeek = async (from: string, to: string) =>
  json<Week>(await fetch(`/api/tasks?${new URLSearchParams({ from, to })}`));

export const putDay = async (id: string, day: string, fields: Patch, meta?: WriteMeta) =>
  json<TaskPutReply>(await fetch(`/api/tasks/${encodeURIComponent(id)}/days/${day}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(meta ? { ...fields, ...meta } : fields),
    keepalive: true,
  }));

export const postPhoto = async (id: string, day: string, image: string, mime = 'image/jpeg') =>
  json<{ photos: TaskPhoto[] }>(await fetch(`/api/tasks/${encodeURIComponent(id)}/days/${day}/photos`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ image, mime }),
  }));

export const deletePhoto = async (id: string, day: string, name: string) =>
  json<{ photos: TaskPhoto[] }>(await fetch(`/api/tasks/${encodeURIComponent(id)}/days/${day}/photos/${encodeURIComponent(name)}`, {
    method: 'DELETE',
  }));

export const sendForm = async ({ method, url, payload }: FormRequest) =>
  json<{ id?: string }>(await fetch(url, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  }));
