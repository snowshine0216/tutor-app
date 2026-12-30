// Offline teaching eval. Adapts plans recorded before hints had their own check, uses newer ones as written, and runs the same planner, session and checks.
import type { TeachPlan } from '@tutor/shared';
import type { BrainProvider, CompleteRequest, Effort } from '../../../../backend/src/brain/types';
import { extractJson } from '../../../../backend/src/brain/parse';
import { recordedClosingEdits, recordedHintChecks, recordedPlanEdits } from './dry-hints';
import { fakeReader, recordReader } from './reader-suite';
import { runTeachTalkLive, type CaseCacheEntry, type TeachRecordedTalk } from './runner';
import type { CheckedTalk, TeachTalkSpec } from './types';

const fixtureClue = (kind: TeachTalkSpec['kind']) => kind === 'english'
  ? { clue: 'Look at the words around the blank.', clueZh: '看看空格前后的词。' }
  : { clue: kind === 'chinese' ? '看看题上的字。' : '看看题上的数字。' };

export const recordedPlan = (recording: TeachRecordedTalk, kind: TeachTalkSpec['kind']): TeachPlan => {
  const reply = recording.planCalls.at(-1);
  if (!reply || !('text' in reply)) throw new Error(`No recorded plan for ${recording.id}`);
  const plan = extractJson(reply.text) as TeachPlan;
  if (plan.steps.every((step) => step.hintCheck)) return plan;
  const checks = recordedHintChecks[recording.caseId];
  const edits = recordedPlanEdits[recording.caseId];
  const closingQuestion = recordedClosingEdits[recording.caseId] ?? plan.closingQuestion;
  if (plan.steps.length !== checks?.length) throw new Error(`Unexpected plan shape for ${recording.id}; dry mode needs recording 1`);
  return { ...plan, closingQuestion, steps: plan.steps.map((step, i) => ({ ...step, ...fixtureClue(kind), ...edits?.[i], hintCheck: checks[i] })) };
};

const dryPlanner = (recording: TeachRecordedTalk, kind: TeachTalkSpec['kind']) => {
  let attempt = 0;
  return () => {
    const reply = recording.planCalls[attempt++];
    if (!reply) throw new Error(`Missing recorded planner attempt for ${recording.id}`);
    if ('error' in reply) throw new Error(reply.error);
    return JSON.stringify(recordedPlan({ ...recording, planCalls: [reply] }, kind));
  };
};

const dryProvider = (recording: TeachRecordedTalk, kind: TeachTalkSpec['kind']): BrainProvider => {
  const pick = recording.pickCalls[0];
  const nextPlan = dryPlanner(recording, kind);
  const dryText = ({ prompt }: CompleteRequest): string => {
    const child = prompt.match(/^孩子回复：(.+)$/m)?.[1];
    if (child) return JSON.stringify({ said: fakeReader(JSON.parse(child)) });
    if (prompt.includes('程序将追加：')) {
      const sentence = recording.id === 'm1:interrupts_why' ? '这是第二个问题吗？' :
        prompt.includes('非常简单的英文') ? 'Look at the clue.' : '看看提示里的线索。';
      return JSON.stringify({ say: sentence });
    }
    if (prompt.includes('计划规则：')) return nextPlan();
    if (!pick || !('text' in pick)) throw new Error(`Missing recorded pick for ${recording.id}`);
    return pick.text;
  };
  return { id: recording.provider, model: recording.model, complete: async (req) =>
    ({ text: dryText(req), usage: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 }, latencyMs: 0 }) };
};

export const dryTeachTalks = async (talks: readonly TeachTalkSpec[], records: readonly TeachRecordedTalk[]) => {
  const byId = new Map(records.map((record) => [record.id, record]));
  const cache = new Map<string, CaseCacheEntry>();
  const checked = await talks.reduce<Promise<CheckedTalk[]>>(async (prior, spec) => {
    const list = await prior;
    const record = byId.get(spec.id);
    if (!record) throw new Error(`Missing recorded talk: ${spec.id}`);
    const outcome = await runTeachTalkLive(spec, dryProvider(record, spec.kind), record.effort as Effort, () => new Date(0), cache);
    return [...list, outcome.checked];
  }, Promise.resolve([]));
  const first = records[0];
  if (!first) throw new Error('Dry mode needs a recorded provider');
  return { checked, reader: await recordReader(dryProvider(first, talks[0]!.kind), first.effort as Effort) };
};

export const formatDryTalks = (results: readonly CheckedTalk[]) => [
  '| Talk | Tutor turns | Result |',
  '|---|---:|---|',
  ...results.map(({ transcript, checks }) => {
    const failures = Object.entries(checks).flatMap(([name, check]) => check.status === 'fail' ? [name] : []);
    return `| ${transcript.id} | ${transcript.turns.filter((turn) => turn.role === 'tutor').length} | ${failures.join(', ') || 'PASS'} |`;
  }),
].join('\n');
