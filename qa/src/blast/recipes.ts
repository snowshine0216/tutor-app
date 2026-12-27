import { parse } from 'yaml';
import { z } from 'zod';

export const FEATURE_MAP = 'qa/feature-map.yaml';
const step = z.string().min(1);
const recipe = z.object({
  id: z.string().regex(/^J\d+$/),
  spec: z.string().regex(/^qa\/e2e\/journeys\/j\d+-[a-z0-9-]+\.spec\.ts$/),
  routes: z.array(z.string().startsWith('/')).min(1), cases: z.array(step).min(1),
  steps: z.array(step).min(1), caseSteps: z.record(step, z.array(step)),
});

export type Recipe = z.output<typeof recipe>;
export const readRecipes = (bytes: string): Recipe[] => {
  const { journeys } = z.object({ journeys: z.array(recipe).min(1) }).parse(parse(bytes));
  if (new Set(journeys.map(r => r.id)).size !== journeys.length || new Set(journeys.map(r => r.spec)).size !== journeys.length) {
    throw new Error('duplicate feature-map journey');
  }
  return journeys;
};
