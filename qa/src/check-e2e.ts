// Pure: reconcile the raw Playwright report with the journeys the verify report claims. The receipt only hashes
// e2e/e2e.json, so its contents must be read with the producer's own parser (journeys.ts) and compared here.
import { journeysFrom } from './journeys';

type Row = { title: string; status: string };
const label = (rows: readonly Row[]) => rows.map((r) => `${r.title}=${r.status}`).join(', ') || 'none';

export const e2eProblems = (text: string | null, reportJourneys: readonly Row[]): string[] => {
  let parsed: unknown = { suites: [] };
  if (text !== null) {
    try { parsed = JSON.parse(text); } catch { return ['e2e/e2e.json is not valid JSON']; }
    if (!Array.isArray((parsed as { suites?: unknown } | null)?.suites)) return ['e2e/e2e.json is not a Playwright report'];
  }
  const native = journeysFrom(parsed, '');
  const failed = native.filter((j) => j.status !== 'passed').map((j) => `e2e/e2e.json journey "${j.title}" is ${j.status}`);
  const same = native.length === reportJourneys.length && native.every((j, i) => j.title === reportJourneys[i]?.title && j.status === reportJourneys[i]?.status);
  return [...failed, ...(same ? [] : [`e2e/e2e.json journeys do not match report.journeys (e2e: ${label(native)}; report: ${label(reportJourneys)})`])];
};
