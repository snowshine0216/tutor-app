// The Lab journeys remove only the standard answers they saved, never one that was there before (T57, Codex P3 #1).
import type { APIRequestContext } from '@playwright/test';

export const addedFixtures = (before: readonly string[], after: readonly string[]): string[] =>
  after.filter((id) => !before.includes(id));

export const labFixtureIds = async (request: APIRequestContext): Promise<string[]> => {
  const { fixtures } = (await (await request.get('/api/lab/fixtures')).json()) as { fixtures: { id: string }[] };
  return fixtures.map((f) => f.id);
};

export const removeFixtures = (request: APIRequestContext, ids: readonly string[]) =>
  Promise.all(ids.map((id) => request.delete(`/api/lab/fixtures/${encodeURIComponent(id)}`)));
