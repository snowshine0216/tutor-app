import type { FormRequest } from './form';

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
  photos?: readonly TaskPhoto[];
};
export type Week = { days: { day: string; tasks: Task[] }[] };

const errorCode = async (response: Response) => {
  try {
    const code = ((await response.json()) as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  } catch { return undefined; }
};

const json = async <T>(response: Response): Promise<T> => {
  if (!response.ok) throw new TaskRequestError(response.status, await errorCode(response));
  return response.json() as Promise<T>;
};

export class TaskRequestError extends Error {
  constructor(readonly status: number, readonly code?: string) { super('Task request failed'); }
}

export const getWeek = async (from: string, to: string) =>
  json<Week>(await fetch(`/api/tasks?${new URLSearchParams({ from, to })}`));

export const putDay = async (id: string, day: string, fields: Patch) =>
  json<Task>(await fetch(`/api/tasks/${encodeURIComponent(id)}/days/${day}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(fields),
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
