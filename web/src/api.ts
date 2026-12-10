// Thin fetch client for the backend API. No keys ever reach the browser.
import type { GradedItem } from '@tutor/shared';
import type { Choice, Effort, Provider } from './lab/view';

export type ApiErrorBody = { code?: string; message?: string; missing?: string };
export class ApiError extends Error {
  constructor(readonly status: number, readonly body: ApiErrorBody) { super(body.message ?? body.code ?? `HTTP ${status}`); }
}

const call = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(path, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body as ApiErrorBody);
  return body as T;
};
const post = <T>(path: string, body: unknown) =>
  call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export type ModelInfo = { id: Provider; model: string; label: string; available: boolean; missing?: string };
export const getModels = () => call<{ efforts: Effort[]; models: ModelInfo[] }>('/api/brain/models');

type Spend = { inputTokens: number; outputTokens: number; reasoningTokens: number; cost: number; currency: 'USD' | 'CNY'; latencyMs: number };
export type LabColumn = Choice & Spend & { model: string } & (
  | { ok: true; subject: 'math' | 'english'; title: string; items: GradedItem[] }
  | { ok: false; code: string; message: string; missing?: string }
);
export type LabResponse = { runId: string; columns: LabColumn[]; disagree: number[] };
export type Subject = 'auto' | 'math' | 'english';

export const runLab = (b: { image: string; mime: string; subject: Subject; runs: Choice[] }) => post<LabResponse>('/api/lab/run', b);
