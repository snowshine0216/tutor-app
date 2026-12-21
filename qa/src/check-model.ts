// Pure: model.freshness through the pinned runner's own rule evaluator (qa/vendor/trust-loop/rules.mjs); the I/O edge supplies it.
import { createHash } from 'node:crypto';
import { FRESHNESS_RULE, type Obligation } from './check-obligations';

export type ModelDecl = {
  id: string; events: string[]; files: string[];
  reviewed?: { revision: string; events: string[]; files: Record<string, string> };
};
export type CurrentModel = { events: string[]; files: Record<string, string> };
type Row = { id: string; verdict: string; detail: string };
export type EvaluatePlan = (args: {
  plan: { obligations: Obligation[]; gaps: never[]; models: Record<string, ModelDecl> };
  currentModels: Record<string, CurrentModel>;
}) => { rules: Record<string, { obligations: Row[] }> };

export const measureModels = (
  models: Record<string, ModelDecl>,
  read: (path: string) => Uint8Array | null,
): Record<string, CurrentModel> =>
  Object.fromEntries(Object.entries(models).map(([id, m]) => [id, {
    events: m.events,
    files: Object.fromEntries(m.files.map((p) => [p, createHash('sha256').update(read(p) ?? '').digest('hex')])),
  }]));

export const freshnessProblems = (
  obligations: readonly Obligation[],
  models: Record<string, ModelDecl>,
  current: Record<string, CurrentModel>,
  evaluate: EvaluatePlan,
): string[] => {
  const mine = obligations.filter((o) => o.rule === FRESHNESS_RULE);
  if (!mine.length) return [];
  const result = evaluate({ plan: { obligations: [...mine], gaps: [], models }, currentModels: current });
  return (result.rules[FRESHNESS_RULE]?.obligations ?? [])
    .filter((r) => r.verdict !== 'PASS')
    .map((r) => `model ${r.id} freshness: ${r.detail}`);
};
