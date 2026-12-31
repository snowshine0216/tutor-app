// Pure: render the top summary of a hosted verify-tutor run, naming failed steps, tests, journeys and flaky runs first.

export type SummaryTestRow = { file?: unknown; name?: unknown; status?: unknown };
export type SummaryStepRow = { name?: unknown; status?: unknown };
export type SummaryJourneyRow = { title?: unknown; status?: unknown; flaky?: unknown; firstError?: unknown };
export type SummaryReport = { steps?: unknown; journeys?: unknown; failed?: unknown };

const MAX_LISTED = 20;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const asList = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

const failedStepNames = (report: unknown): string[] => {
  if (!isObj(report)) return [];
  const fromSteps = asList(report.steps).filter((s) => s.status === 'fail').map((s) => str(s.name)).filter(Boolean);
  const fromList = Array.isArray(report.failed) ? report.failed.filter((n): n is string => typeof n === 'string' && n.length > 0) : [];
  return [...new Set([...fromSteps, ...fromList])];
};

const failedTestLines = (tests: unknown): string[] =>
  [...new Set(asList(tests)
    .filter((t) => t.status === 'failed')
    .map((t) => `- failed test: ${str(t.file)} :: ${str(t.name)}`))];

const failedJourneyKeys = (report: unknown): string[] => {
  if (!isObj(report)) return [];
  const keys = asList(report.journeys)
    .filter((j) => str(j.status) && j.status !== 'passed')
    .map((j) => `${str(j.title)} (${str(j.status)})`);
  return [...new Set(keys)];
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

const isRepeatedProblem = (problem: string, stepNames: ReadonlySet<string>, journeyKeys: ReadonlySet<string>): boolean => {
  const step = /^failed step "(.+)"$/.exec(problem);
  if (step) return stepNames.has(step[1]!);
  const journey = /^failed journey "(.+)" \(([^)]+)\)$/.exec(problem);
  return journey ? journeyKeys.has(`${journey[1]!} (${journey[2]!})`) : false;
};

const capped = (items: readonly string[]): string[] => {
  if (items.length <= MAX_LISTED) return [...items];
  return [...items.slice(0, MAX_LISTED), `- and ${items.length - MAX_LISTED} more`];
};

export type SummaryInput = { report?: unknown; tests?: unknown; problems: readonly string[] };

export const renderHostedSummary = ({ report, tests, problems }: SummaryInput): string => {
  const steps = failedStepNames(report);
  const journeys = failedJourneyKeys(report);
  const stepSet = new Set(steps);
  const journeySet = new Set(journeys);
  const failures = [
    ...steps.map((name) => `- failed step: ${name}`),
    ...failedTestLines(tests),
    ...journeys.map((key) => `- failed journey: ${key}`),
  ];
  const extras = [...new Set(problems)].filter((p) => !isRepeatedProblem(p, stepSet, journeySet));
  const primary = [...failures, ...extras.map((p) => `hosted report: ${p}`)];
  const lines = [...capped(primary), ...capped(flakyJourneyLines(report))];
  return lines.length ? `${lines.join('\n')}\n` : '';
};
