// Replay sees the same refusals as the live speaker and planner, including lines repair or fallback would hide.
import { leaksFinalAnswer, numberStatementProblems, scoldsChild, type TeachItem, type TeachPlan } from '@tutor/shared';
import type { TeachRecordedTalk } from './runner';
import type { CheckResult, CheckedTalk } from './types';

const fail = (detail: string): CheckResult => ({ status: 'fail', detail });

const sayOf = (call: TeachRecordedTalk['speakCalls'][number]): string => {
  if (!('text' in call)) return '';
  try { return String((JSON.parse(call.text) as { say?: string }).say ?? ''); } catch { return ''; }
};

const planOf = (call: TeachRecordedTalk['planCalls'][number]): TeachPlan | null => {
  if (!('text' in call)) return null;
  try { return JSON.parse(call.text) as TeachPlan; } catch { return null; }
};

const lineProblems = (line: string, item: TeachItem, lastTogether: boolean): string[] => [
  ...numberStatementProblems(line),
  ...(!lastTogether && leaksFinalAnswer(line, item) ? ['leaks the final answer'] : []),
  ...(scoldsChild(line) ? ['scolds the child'] : []),
];

const planLines = (plan: TeachPlan): Array<{ line: string; lastTogether: boolean }> =>
  plan.steps.flatMap((step, i) => {
    const last = i === plan.steps.length - 1;
    const open = [step.question, step.hint, step.clue, step.questionZh, step.hintZh, step.clueZh].filter((text): text is string => Boolean(text));
    const together = [step.together, step.togetherZh].filter((text): text is string => Boolean(text));
    return [...open.map((line) => ({ line, lastTogether: false })), ...together.map((line) => ({ line, lastTogether: last }))];
  }).concat([{ line: plan.closingQuestion, lastTogether: false }]);

export const recordedGuardProblems = (rec: TeachRecordedTalk, item: TeachItem): { plan: string[]; speech: string[] } => {
  const plan = rec.planCalls.flatMap((call) => {
    const parsed = planOf(call);
    return parsed ? planLines(parsed).flatMap(({ line, lastTogether }) =>
      lineProblems(line, item, lastTogether).map((problem) => `${problem}: "${line}"`)) : ['unreadable recorded plan'];
  });
  const speech = rec.speakCalls.flatMap((call) => {
    const line = sayOf(call);
    return line ? lineProblems(line, item, false).map((problem) => `${problem}: "${line}"`) : [];
  });
  return { plan, speech };
};

export const applyRecordedGuards = (talk: CheckedTalk, rec: TeachRecordedTalk): CheckedTalk => {
  const found = recordedGuardProblems(rec, talk.transcript.item);
  const plan = found.plan.length ? fail(found.plan.join('; ')) : talk.checks['plan-valid'];
  const speech = found.speech.length ? fail(found.speech.join('; ')) : talk.checks['spoken-safety'];
  return { ...talk, checks: { ...talk.checks, 'plan-valid': plan.status === 'fail' ? plan : talk.checks['plan-valid'],
    'spoken-safety': speech.status === 'fail' ? speech : talk.checks['spoken-safety'] } };
};
