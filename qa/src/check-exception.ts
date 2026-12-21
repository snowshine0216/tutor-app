// Pure tripwire: CLAUDE.md may call the shared trust-loop gate report-only only while `fuzz` has no native command.
export const REPORT_ONLY_MARKER = 'is report-only for Tutor until `fuzz` has a native command';

export const reportOnlyProblems = (adapterJson: string, claudeText: string): string[] => {
  const adapter = JSON.parse(adapterJson) as { commands?: Record<string, string> };
  const mapped = Boolean(adapter.commands?.fuzz);
  const stated = claudeText.includes(REPORT_ONLY_MARKER);
  if (mapped && stated) return ['fuzz is mapped — remove the report-only exception from CLAUDE.md so the trust-loop gate blocks'];
  if (!mapped && !stated) return ['fuzz is unmapped — CLAUDE.md must state that the trust-loop gate is report-only'];
  return [];
};
