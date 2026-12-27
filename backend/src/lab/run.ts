// Run one worksheet photo through several model/effort choices in parallel (purpose = lab).
import type { GradedItem, ResolvedProfile, Subject } from '@tutor/shared';
import type { BrainPick } from '../deps';
import type { BrainChoice } from '../brain/defaults';
import type { ImageInput } from '../brain/types';
import type { GradeSubject } from '../brain/prompts';
import type { UsageRow } from '../usage/ledger';
import type { Currency } from '../usage/prices';
import { gradePhoto } from '../brain/grade';
import { FriendlyError } from '../brain/call';

export type LabDeps = {
  pick: (c: BrainChoice) => BrainPick; record: (r: UsageRow) => void; now: () => Date;
  keepImage?: (img: ImageInput) => string; profile: ResolvedProfile; figures?: boolean;
};
export type LabInput = { runId: string; image: ImageInput; subject: GradeSubject; choices: readonly BrainChoice[] };

type Spend = { inputTokens: number; outputTokens: number; reasoningTokens: number; cost: number; currency: Currency; latencyMs: number };
type Head = { provider: BrainChoice['provider']; model: string; effort: BrainChoice['effort'] };
export type LabColumn = Head & Spend & (
  | { ok: true; subject: Subject; title: string; items: GradedItem[] }
  | { ok: false; code: string; message: string; missing?: string }
);

const ZERO: Spend = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cost: 0, currency: 'USD', latencyMs: 0 };

export const sumSpend = (rows: readonly UsageRow[]): Spend => rows.reduce<Spend>((s, r) => ({
  inputTokens: s.inputTokens + (r.inputTokens ?? 0),
  outputTokens: s.outputTokens + (r.outputTokens ?? 0),
  reasoningTokens: s.reasoningTokens + (r.reasoningTokens ?? 0),
  cost: s.cost + r.cost,
  currency: r.currency,
  latencyMs: s.latencyMs + (r.latencyMs ?? 0),
}), ZERO);

const failed = (head: Head, spend: Spend, e: unknown): LabColumn => ({
  ...head, ...spend, ok: false,
  code: e instanceof FriendlyError ? e.code : 'provider_error',
  message: (e as Error).message,
});

const runColumn = async (d: LabDeps, input: LabInput, choice: BrainChoice): Promise<LabColumn> => {
  const pick = d.pick(choice);
  if ('missing' in pick) {
    return { ...choice, model: '', ...ZERO, ok: false, code: 'provider_unavailable', message: `Missing ${pick.missing}`, missing: pick.missing };
  }
  const head: Head = { ...choice, model: pick.provider.model };
  const rows: UsageRow[] = []; // this column's calls, collected at the I/O edge
  const record = (r: UsageRow) => { rows.push(r); d.record(r); };
  try {
    const g = await gradePhoto({ ...pick, record, now: d.now, keepImage: d.keepImage, profile: d.profile, figures: d.figures },
      { image: input.image, subject: input.subject, purpose: 'lab', worksheetId: input.runId });
    return { ...head, ...sumSpend(rows), ok: true, subject: g.subject, title: g.title, items: g.items };
  } catch (e) {
    return failed(head, sumSpend(rows), e);
  }
};

export const runLab = (d: LabDeps, input: LabInput): Promise<LabColumn[]> =>
  Promise.all(input.choices.map((c) => runColumn(d, input, c)));
