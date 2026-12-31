// Pure: render the top summary of a hosted verify-tutor run, naming failed steps, tests, journeys and flaky runs first.

export type SummaryTestRow = { file?: unknown; name?: unknown; status?: unknown };
export type SummaryStepRow = { name?: unknown; status?: unknown };
export type SummaryJourneyRow = { title?: unknown; status?: unknown; flaky?: unknown; firstError?: unknown };
export type SummaryReport = { steps?: unknown; journeys?: unknown; failed?: unknown };

const MAX_LISTED = 20;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const asList = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

const failedStepLines = (report: unknown): string[] => {
  if (!isObj(report)) return [];
  const fromSteps = asList(report.steps).filter((s) => s.status === 'fail').map((s) => str(s.name)).filter(Boolean);
  const fromList = Array.isArray(report.failed) ? report.failed.filter((n): n is string => typeof n === 'string' && n.length > 0) : [];
  return [...new Set([...fromSteps, ...fromList])].map((name) => `- failed step: ${name}`);
};

const failedTestLines = (tests: unknown): string[] =>
  asList(tests)
    .filter((t) => t.status === 'failed')
    .map((t) => `- failed test: ${str(t.file)} :: ${str(t.name)}`);

const failedJourneyLines = (report: unknown): string[] => {
  if (!isObj(report)) return [];
  return asList(report.journeys)
    .filter((j) => str(j.status) && j.status !== 'passed')
    .map((j) => `- failed journey: ${str(j.title)} (${str(j.status)})`);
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
  const failures = [...failedStepLines(report), ...failedTestLines(tests), ...failedJourneyLines(report)];
  const flaky = flakyJourneyLines(report);
  const lines = [
    ...capped(failures),
    ...flaky,
    ...problems.map((p) => `hosted report: ${p}`),
  ];
  return lines.length ? `${lines.join('\n')}\n` : '';
};
