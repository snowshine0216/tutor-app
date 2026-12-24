export type TipDecision = { action: 'idle' } | { action: 'refuse'; reason: string } | { action: 'deploy'; sha: string };

export const decideTip = (input: { tip: string; live: string | null; failCount: number; descends: boolean; blocked?: string | null }): TipDecision => {
  if (input.live !== null && input.tip === input.live) return { action: 'idle' };
  if (input.blocked && input.tip === input.blocked) return { action: 'idle' };
  if (input.failCount >= 3) return { action: 'idle' };
  if (input.live !== null && !input.descends) return { action: 'refuse', reason: `refusing rewritten history: ${input.tip} does not descend from ${input.live}` };
  return { action: 'deploy', sha: input.tip };
};

export const bumpFail = (failed: Record<string, number>, sha: string): Record<string, number> =>
  ({ ...failed, [sha]: (failed[sha] ?? 0) + 1 });
