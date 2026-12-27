// Offline teaching eval. Adapts the historical plans and runs the same planner, session and checks.
import type { TeachPlan } from '@tutor/shared';
import type { BrainProvider, CompleteRequest, Effort } from '../../../../backend/src/brain/types';
import { recordedClosingEdits, recordedHintChecks, recordedPlanEdits } from './dry-hints';
import { runTeachTalkLive, type CaseCacheEntry, type TeachRecordedTalk } from './runner';
import type { CheckedTalk, TeachTalkSpec } from './types';

const recordedPlan = (recording: TeachRecordedTalk): TeachPlan => {
  const reply = recording.planCalls.at(-1);
  if (!reply || !('text' in reply)) throw new Error(`No recorded plan for ${recording.id}`);
  const plan = JSON.parse(reply.text) as TeachPlan;
  const checks = recordedHintChecks[recording.caseId];
  const edits = recordedPlanEdits[recording.caseId];
  const closingQuestion = recordedClosingEdits[recording.caseId] ?? plan.closingQuestion;
  if (plan.steps.length !== checks?.length) throw new Error(`Unexpected plan shape for ${recording.id}; dry mode needs recording 1`);
  return { ...plan, closingQuestion, steps: plan.steps.map((step, i) => ({ ...step, ...edits?.[i], hintCheck: checks[i] })) };
};

const fakeSpeaker = (prompt: string): string => {
  const question = prompt.match(/^必须回到的提问：(.+)$/m);
  if (!question) throw new Error('Dry speaker did not receive a return question');
  return JSON.stringify({ say: JSON.parse(question[1]!) });
};

const dryProvider = (recording: TeachRecordedTalk, plan: TeachPlan, speakerPrompts: string[]): BrainProvider => {
  const pick = recording.pickCalls[0];
  const dryText = ({ prompt }: CompleteRequest): string => {
    if (prompt.includes('必须回到的提问：')) {
      speakerPrompts.push(prompt);
      return fakeSpeaker(prompt);
    }
    if (prompt.includes('计划规则：')) return JSON.stringify(plan);
    if (!pick || !('text' in pick)) throw new Error(`Missing recorded pick for ${recording.id}`);
    return pick.text;
  };
  return { id: recording.provider, model: recording.model, complete: async (req) =>
    ({ text: dryText(req), usage: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 }, latencyMs: 0 }) };
};

export const dryTeachTalks = async (talks: readonly TeachTalkSpec[], records: readonly TeachRecordedTalk[]) => {
  const byId = new Map(records.map((record) => [record.id, record]));
  const cache = new Map<string, CaseCacheEntry>();
  const checked: CheckedTalk[] = [], speakerPrompts: string[] = [];
  for (const spec of talks) {
    const record = byId.get(spec.id);
    if (!record) throw new Error(`Missing recorded talk: ${spec.id}`);
    const plan = recordedPlan(record);
    const outcome = await runTeachTalkLive(spec, dryProvider(record, plan, speakerPrompts), record.effort as Effort, () => new Date(0), cache);
    checked.push(outcome.checked);
  }
  return { checked, speakerPrompts };
};

export const formatDryTalks = (results: readonly CheckedTalk[]) => [
  '| Talk | Tutor turns | Result |',
  '|---|---:|---|',
  ...results.map(({ transcript, checks }) => {
    const failures = Object.entries(checks).flatMap(([name, check]) => check.status === 'fail' ? [name] : []);
    return `| ${transcript.id} | ${transcript.turns.filter((turn) => turn.role === 'tutor').length} | ${failures.join(', ') || 'PASS'} |`;
  }),
].join('\n');
