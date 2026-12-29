// Thin fetch client for the backend API. No keys ever reach the browser.
import { PHOTO_CLIENT_MS } from '@tutor/shared';
import type { Entry, Knowledge, Lesson, GradedItem, Subject as SheetSubject } from '@tutor/shared';
import { timedSignal } from './request-timeout';
import type { Choice, Effort, Provider, TruthItem } from './lab/view';

export type ApiErrorBody = { code?: string; message?: string; missing?: string };
export class ApiError extends Error {
  constructor(readonly status: number, readonly body: ApiErrorBody) { super(body.message ?? body.code ?? `HTTP ${status}`); }
}

export const call = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(path, init);
  const body = await res.json().catch((error: unknown) => {
    if (init?.signal?.aborted) throw init.signal.reason;
    if (!res.ok && error instanceof SyntaxError) return {};
    throw error;
  });
  if (!res.ok) throw new ApiError(res.status, body as ApiErrorBody);
  if (typeof body === 'object' && body !== null && typeof body.failedStatus === 'number') throw new ApiError(body.failedStatus, body);
  return body as T;
};
export const NETWORK_ERROR_ZH = '连不上，请再试一次。';
export const friendlyError = (err: unknown, fallback = '保存失败，请重试。'): string => {
  if (err instanceof TypeError) return NETWORK_ERROR_ZH;
  if (err instanceof ApiError) return err.message || fallback;
  if (err instanceof Error && /failed to fetch|load failed|network\s?error|fetch failed/i.test(err.message)) return NETWORK_ERROR_ZH;
  return err instanceof Error && err.message ? err.message : fallback;
};

export const post = <T>(path: string, body: unknown, signal?: AbortSignal) =>
  call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), ...(signal ? { signal } : {}) });

export type ModelInfo = { id: Provider; model: string; label: string; available: boolean; missing?: string };
export const getModels = () => call<{ efforts: Effort[]; models: ModelInfo[] }>('/api/brain/models');

type Spend = { inputTokens: number; outputTokens: number; reasoningTokens: number; cost: number; currency: 'USD' | 'CNY'; latencyMs: number };
export type ItemScore = { at: number | null; key: string; n: number; part?: string; expected: string; got: string | null; ok: boolean };
export type RunScore = { correct: number; total: number; accuracy: number; extra: number; items: ItemScore[] };
export type LabColumn = Choice & Spend & { model: string; score?: RunScore } & (
  | { ok: true; subject: SheetSubject; title: string; items: GradedItem[] }
  | { ok: false; code: string; message: string; missing?: string }
);
export type LabResponse = { runId: string; fixtureId: string | null; columns: LabColumn[]; disagree: number[] };
export type Subject = 'auto' | import('@tutor/shared').Subject; // the Check page's subject choice

export const runLab = (b: { image?: string; mime?: string; subject?: Subject; fixtureId?: string; runs: Choice[] }) =>
  post<LabResponse>('/api/lab/run', b);

export type Fixture = { id: string; ts: number; subject: string; note: string | null; truth: TruthItem[] };
export const listFixtures = () => call<{ fixtures: Fixture[] }>('/api/lab/fixtures');
export const saveFixture = (b: { image: string; mime: string; subject: Subject; truth: TruthItem[]; note?: string }) =>
  post<{ id: string }>('/api/lab/fixtures', b);
export const deleteFixture = (id: string) => call<{ ok: true }>(`/api/lab/fixtures/${encodeURIComponent(id)}`, { method: 'DELETE' });

export type Stat = { model: string; effort: Effort; runs: number; failed: number; accuracy: number; latencyMs: number; cost: number; currency: 'USD' | 'CNY' };
export const getLabStats = () => call<{ stats: Stat[] }>('/api/lab/stats');

export type Settings = {
  grading: Choice; practice: Choice; voice: string; speed: number;
  childName: string; tutorName: string; uiLang: 'zh' | 'en'; dailyLimitMin: number; fxRate: number; monthlyBudgetCny: number;
  cacheGrading: boolean; readAloud: 'doubao' | 'browser'; videoDemos: boolean;
};
export type Voice = { id: string; label: string; lang: 'zh' | 'en' };
// Server flags may be absent on an older backend, which means off.
export type SettingsResponse = { settings: Settings; voices: Voice[]; efforts: Effort[]; models: ModelInfo[]; features?: { figures: boolean; followup?: boolean } };
export const getSettings = () => call<SettingsResponse>('/api/settings');
export const putSettings = (patch: Partial<Settings>) =>
  call<{ settings: Settings }>('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
export const pingModel = (provider: Provider) =>
  post<{ ok: true; model: string; latencyMs: number; cost: number; currency: 'USD' | 'CNY' }>('/api/settings/ping', { provider });

export type Sums = { calls: number; usd: number; cny: number };
export type Keyed = Sums & { key: string };
export type Period = 'today' | '7d' | 'month';
export type UsageSummary = {
  period: Period; since: number; fx: number; child: Sums; lab: Sums;
  byModel: Keyed[]; byPurpose: Keyed[]; byDay: Keyed[];
  perWorksheet: { worksheets: number; usd: number; cny: number };
  budget: { limitCny: number; monthCny: number; over: boolean };
};
export const getUsageSummary = (period: Period) => call<UsageSummary>(`/api/usage/summary?period=${period}`);

export type FeatureResponse = { features?: { figures: boolean } };
export type GradeResult = FeatureResponse & { rightOptions?: string[]; notes?: string[]; points?: import('@tutor/shared').StudyPoint[]; worksheetId: string; subject: SheetSubject; title: string; items: GradedItem[]; skipped?: string[]; model: string; cached?: boolean };
export const gradePhoto = (b: { image: string; mime: string; subject: Subject }) => postPhoto<GradeResult>('/api/grade', b);
export const regradeItems = (b: { worksheetId: string; items: Array<{ i: number; n: number; part?: string; question: string; answer: string; correct_answer?: string; accepted_answers?: string[]; options?: string[] }> }) =>
  post<{ items: Array<{ i?: number; n: number; is_correct: boolean; correct_answer: string; error_type: string }> }>('/api/regrade', b);
export const explainItems = (b: { worksheetId: string; subject: GradeResult['subject']; items: Array<{ question: string; student: string; correct: string; part?: string; skill?: string; options?: string[] }> }) =>
  post<{ items: import('./check/view').Explanation[] }>('/api/explain', b);

export type PracticePhoto = { attempt: string } | { file: string } | { image: string };
export type PracticeSet = { setId: string; subject: SheetSubject; skill: string; items: import('@tutor/shared').PracticeItem[]; tip?: import('@tutor/shared').Tip | null; intro?: Array<{ title: string; body: string }>; model: string };
export const makePractice = (b: {
  subject: SheetSubject; skill: string; question?: string; student?: string; correct?: string; focus?: string;
  attemptIds?: string[];
  mistakes?: Array<{ id?: string; question: string; student?: string; correct?: string; saved?: boolean }>;
  photos?: PracticePhoto[];
  knowledgeId?: number; knowledgeIds?: number[]; count?: number; difficulty?: 'basic' | 'medium' | 'challenge' | 'progressive'; requirements?: string;
  includeSummary?: boolean; includeHints?: boolean; includeExamples?: boolean; usePitfalls?: boolean; useMistakes?: boolean; useMethods?: boolean;
}) => post<PracticeSet>('/api/practice', b);

export type CacheStats = { entries: number; hits: number; bytes: number };
export const getCacheStats = () => call<CacheStats>('/api/cache');
export const clearCache = () => call<{ removed: number }>('/api/cache', { method: 'DELETE' });

type StagedFigure = { ref: string; scope: string; occ: number; n: number; part: string; hash: string; mime: string; bytes: number; width: number; height: number; expiresAt: number };
// figure.attach: stage a bounded crop under a server-issued ref scoped to the lesson/worksheet and an occurrence id the
// server recorded when it read the photo (item.occ, or a reading question's n); an unknown id is refused.
export const stageFigure = (b: { scope: string; occ: number; mime: string; image: string }) => post<StagedFigure>('/api/figures', b);
type AttemptSave = import('./check/view').AttemptInput & { figure?: import('./figure/binding').FigureBinding };
export const saveAttempts = (attempts: AttemptSave[]) => post<{ saved: number }>('/api/attempts', { attempts });
export type SkillStat = { knowledgeId?: number; skill: string; subject: SheetSubject; n: number; ok: number; p: number };
export type LearnerSummary = {
  total: number; accuracy: number | null; days14: number; weakest: string | null; bySkill: SkillStat[]; historySkills: string[];
  errors: Array<{ err: string; count: number }>;
  recentMistakes: Array<{ question: string; student: string; correct: string; skill: string; subject: SheetSubject; day: string }>;
  reviewFirst: SkillStat[];
};
const qs = (q: Readonly<Record<string, string>>) => { const s = new URLSearchParams(q as Record<string, string>).toString(); return s ? `?${s}` : ''; };
export const getSummary = (q: Readonly<Record<string, string>> = {}) => call<LearnerSummary>(`/api/summary${qs(q)}`);

// D34: paged lists
export type Page<T> = { rows: T[]; total: number; page: number; size: number };
export type AddedKind = 'wrong' | 'right' | 'saved';
export type AttemptRow = {
  links?: Entry[]; suggestions?: Pick<Entry, 'id' | 'topic'>[];
  id: string; ts: number; day: string; source: 'homework' | 'practice'; added?: AddedKind; subject: SheetSubject; skill: string;
  question: string; student: string; correct: string; right: boolean; err: string; failCount?: number; explainedCount?: number;
  figure?: FigureView; // T107 C: the original diagram of a visual question (attempt-scoped image URL)
  photo?: { url: string }; // T127: the worksheet page photo (always shown, independent of FIGURES_ENABLED)
};
// figure.display: text-only rows say { available: false }; a visual row has a url (GET, private no-store);
// a known visual question saved without a crop says missing (offer manual reattachment: PUT /api/attempts/:id/figure).
type FigureView = { available: boolean; url?: string; missing?: boolean; occurrence?: { scope: string; occ: number } };
// figure.attach contract: POST /api/figures stages a crop and returns a ref; a save carries figure: { ref, occ } or
// { missing: true, occ } (occ = the occurrence id of the item); a foreign ref, an unknown occurrence or another question's
// text is rejected by code (figure_scope_mismatch, figure_occurrence_unknown, figure_occurrence_mismatch), nothing written.
// figure.display: manual reattachment of a missing figure; ref is a staged crop (POST /api/figures) of this attempt's own question.
export const replaceAttemptFigure = (id: string, b: { ref: string; occ: number }) =>
  call<{ figure: FigureView }>(`/api/attempts/${encodeURIComponent(id)}/figure`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
export const putAttemptPhoto = (id: string, image: string) =>
  call<{ photo: { url: string } }>(`/api/attempts/${encodeURIComponent(id)}/photo`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image, mime: 'image/jpeg' }) });
export const deleteAttemptPhoto = (id: string) =>
  call<{ removed: true }>(`/api/attempts/${encodeURIComponent(id)}/photo`, { method: 'DELETE' });
export const postAddedQuestion = (b: {
  id: string; kind: AddedKind; subject: SheetSubject; day: string;
  question: string; student: string; correct: string; err: string; topics: number[];
}) => post<{ id: string; saved: 1; skill: string }>('/api/attempts/added', b);
export const getAttempt = (id: string) => call<AttemptRow & { topics?: number[] }>(`/api/attempts/${encodeURIComponent(id)}`);
export const patchAttempt = (id: string, body: Record<string, unknown>) =>
  call<{ saved: 1 }>(`/api/attempts/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
export const getAttempts = (q: Readonly<Record<string, string>>) => call<Page<AttemptRow>>(`/api/attempts${qs(q)}`);
export const getCalls = (q: Readonly<Record<string, string>>) => call<Page<TraceRow>>(`/api/usage/calls${qs(q)}`);
export const getFacets = () => call<{ models: string[]; purposes: string[] }>('/api/usage/facets');

export type TraceRow = {
  id: number; ts: number; kind: string; provider: string; model: string; effort: string; purpose: string; ref: string;
  inputTokens: number; outputTokens: number; reasoningTokens: number; cost: number; currency: 'USD' | 'CNY'; latencyMs: number;
  ok: boolean; error: string; hasPrompt: boolean; imageCount: number;
  cachedInputTokens?: number; inputAudioTokens?: number; outputAudioTokens?: number;
};
export type AttemptOutcome = number | 'network' | 'timeout' | 'aborted';
export type CallAttempt = { ms: number; headersMs?: number; outcome: AttemptOutcome };
export type VoiceTurn = { who: 'child' | 'tutor'; text: string };
export type TraceDetail = TraceRow & {
  prompt: string; reply: string; images: string[]; turns?: VoiceTurn[];
  host?: string; attempts?: CallAttempt[];
};
export type TraceStatus = { enabled: boolean; waiting: number; skipped: number; clearing: boolean; lastError: string | null };
export const getTrace = (id: number) => call<TraceDetail>(`/api/trace/${id}`);
export const getTraceStatus = () => call<TraceStatus>('/api/trace/status');
export type OffsiteStatus = {
  setUp: boolean;
  database: { at: string } | null;
  photos: { at: string } | null;
  warning: null | 'database' | 'photos' | 'both';
};
export const getOffsiteStatus = () => call<OffsiteStatus>('/api/offsite/status');
export const traceImageUrl = (name: string) => `/api/trace/image/${name}`;
export const replayTrace = (id: number) => post<{ reply: string; model: string }>(`/api/trace/${id}/replay`, {});
export const clearTraces = () => call<{ calls: number; photos: number }>('/api/trace', { method: 'DELETE' });

export type Topic = Entry & { stats: { total: number; wrong: number; recent: { id: string; question: string; day: string }[] } };
export const getKnowledge = (query: Readonly<Record<string, string>> = {}) =>
  call<{ entries: Topic[]; page: number; size: number; total: number }>('/api/knowledge' + qs(query));
export const setKnowledgeLink = (attemptId: string, knowledgeId: number, linked: boolean) =>
  post('/api/knowledge/link', { attemptId, knowledgeId, linked });
export const saveKnowledge = (entry: Knowledge, suggested = false) => post<Entry>('/api/knowledge', { ...entry, suggested });
export type ReadingMistake = { status?: 'help' | 'review' | 'wrong' | 'resolved'; saved: true; updated: boolean; failCount: number; n: number; question: string };
const postPhoto = async <T>(path: string, body: unknown, outer?: AbortSignal): Promise<T> => {
  const { signal, clear } = timedSignal(PHOTO_CLIENT_MS, outer);
  try { return await post<T>(path, body, signal); }
  finally { clear(); }
};
export const readPhoto = (photo: import('./photo').Photo, focus: string, signal?: AbortSignal) =>
  postPhoto<Lesson & FeatureResponse>('/api/read', { image: photo.base64, mime: photo.mime, focus }, signal);
// A reading save names its question's figure: a staged ref, or { missing: true } for a known visual question without one.
export type ReadingFigure = string | { missing: true };
export const askReading = (id: string, question: string, n?: number, order?: readonly number[], figure?: ReadingFigure, auto?: boolean) =>
  post<{ reply: string; nextN?: number }>('/api/read/ask', { id, question, n, ...(auto ? { auto } : {}), ...(order && order.length > 1 ? { order } : {}), ...(figure ? { figure } : {}) }); // n: the question on screen (D69)

export type SavedPrompt = { id: string; name: string; prompt: string; subject: SheetSubject | ''; updated: number };
export const getSavedPrompts = () => call<{ prompts: SavedPrompt[] }>('/api/prompts');
export const saveCustomPrompt = (b: { id?: string; name: string; prompt: string; subject?: SheetSubject | '' }) =>
  post<SavedPrompt>('/api/prompts', b);
export const deleteCustomPrompt = (id: string) => call<{ deleted: true }>(`/api/prompts/${encodeURIComponent(id)}`, { method: 'DELETE' });
