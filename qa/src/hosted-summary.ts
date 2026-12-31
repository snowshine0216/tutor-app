// Pure: render the top summary of a hosted verify-tutor run, naming failed steps, tests, journeys and flaky runs first.
import { failedJourneyProblem, failedStepProblem, reportFailures } from './blast/report-proof';
import { failedTestProblem, isNotRunStatus, notRunTestProblem } from './hosted-report';

export type SummaryTestRow = { file?: unknown; name?: unknown; status?: unknown };
export type SummaryStepRow = { name?: unknown; status?: unknown };
export type SummaryJourneyRow = { title?: unknown; status?: unknown; flaky?: unknown; firstError?: unknown };
export type SummaryReport = { steps?: unknown; journeys?: unknown; failed?: unknown };

const MAX_LISTED = 20;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const asList = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

const failedTestLines = (rows: readonly Record<string, unknown>[]): string[] =>
  [...new Set(rows.map((t) => `- failed test: ${str(t.file)} :: ${str(t.name)}`))];

const notRunTestLines = (rows: readonly Record<string, unknown>[]): string[] =>
  [...new Set(rows.map((t) => `- test did not run: ${str(t.file)} :: ${str(t.name)} (${str(t.status)})`))];

const summarizeTests = (tests: unknown) => {
  const rows = asList(tests);
  const failed = rows.filter((t) => t.status === 'failed');
  const notRun = rows.filter((t) => isNotRunStatus(t.status));
  return {
    lines: [...failedTestLines(failed), ...notRunTestLines(notRun)],
    problems: [
      ...failed.map((t) => failedTestProblem(str(t.file), str(t.name))),
      ...notRun.map((t) => notRunTestProblem(str(t.file), str(t.name), str(t.status))),
    ],
  };
};

const flakyJourneyLines = (report: unknown): string[] => {
  if (!isObj(report)) return [];
  return asList(report.journeys)
    .filter((j) => j.flaky === true)
    .map((j) => {
      const first = str(j.firstError).split('\n')[0] ?? '';
      return first ? `- flaky journey: ${str(j.title)} (first error: ${first})` : `- flaky journey: ${str(j.title)}`;
    });
};

const capped = (items: readonly string[]): string[] => {
  if (items.length <= MAX_LISTED) return [...items];
  return [...items.slice(0, MAX_LISTED), `- and ${items.length - MAX_LISTED} more`];
};

export type SummaryInput = { report?: unknown; tests?: unknown; problems: readonly string[] };

export const renderHostedSummary = ({ report, tests, problems }: SummaryInput): string => {
  const { steps, journeys } = reportFailures(report);
  const bad = summarizeTests(tests);
  const listed = new Set([...steps.map(failedStepProblem), ...journeys.map(failedJourneyProblem), ...bad.problems]);
  const failures = [
    ...steps.map((name) => `- failed step: ${name}`),
    ...bad.lines,
    ...journeys.map((j) => `- failed journey: ${j.title} (${j.status})`),
  ];
  const extras = [...new Set(problems)].filter((p) => !listed.has(p));
  const primary = [...failures, ...extras.map((p) => `hosted report: ${p}`)];
  const lines = [...capped(primary), ...capped(flakyJourneyLines(report))];
  return lines.length ? `${lines.join('\n')}\n` : '';
};
