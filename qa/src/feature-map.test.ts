import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { featureIds } from './journeys';
import { MAP_PATH } from './checks/coverage';

const source = new URL('../../' + MAP_PATH, import.meta.url);
const ids = featureIds(readFileSync(source, 'utf8'));

it('each journey has a complete four-section guide', () => {
  for (const file of readdirSync(new URL('.', source)).filter(f => /^j\d+-.*\.md$/.test(f))) {
    const guide = readFileSync(new URL(file, source), 'utf8');
    expect(guide.match(/^## .+$/gm), file).toEqual([
      '## Sub-features', '## How to get to it (user POV)', '## Driving it with Playwright', '## Gotchas',
    ]);
  }
});

it('the generated feature YAML matches the guides and all Playwright journeys', async () => {
  const yaml = readFileSync(new URL('../feature-map.yaml', import.meta.url), 'utf8');
  const { renderMap } = await import('./feature-map');
  expect(yaml, 'Refresh with npm run feature-map').toBe(renderMap());
  const mapped = parse(yaml).journeys.map((j: { id: string }) => j.id);
  expect(mapped).toEqual(ids);
  const specs = readdirSync(new URL('../e2e/journeys/', import.meta.url)).filter(f => f.endsWith('.spec.ts'));
  expect(mapped.toSorted()).toEqual(specs.map(f => f.split('-')[0].toUpperCase()).sort());
});
