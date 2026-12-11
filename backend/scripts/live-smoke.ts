// Opt-in live check: one grading call per provider on the synthetic worksheet (qa/fixtures/images/sheet-1.png). Costs a fraction of a cent.
// Usage: ALLOW_SPEND=1 npm run test:live -- [deepseek|qwen ...]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { verifyItem } from '@tutor/shared';
import { loadConfig } from '../src/config';
import { makeProvider } from '../src/brain/registry';
import { gradePrompt } from '../src/brain/prompts';
import { parseGrade } from '../src/brain/parse';
import { brainCost } from '../src/usage/cost';
import type { BrainProviderId } from '../src/brain/types';
import { spendGate } from './spend-gate';

spendGate();
// A committed synthetic sheet (qa/fixtures/make-images.py), so the smoke runs in any checkout without private data.
const image = readFileSync(fileURLToPath(new URL('../../qa/fixtures/images/sheet-1.png', import.meta.url))).toString('base64');
const ids = (process.argv.slice(2).length ? process.argv.slice(2) : ['deepseek', 'qwen']) as BrainProviderId[];
const cfg = loadConfig(process.env);

for (const id of ids) {
  const p = makeProvider(id, cfg);
  if (!p) { console.log(`${id}: no key`); continue; }
  try {
    const r = await p.complete({ prompt: gradePrompt('math'), images: [{ mime: 'image/png', base64: image }], effort: 'off' });
    const g = parseGrade(r.text);
    const items = g.items.map(verifyItem);
    console.log(`\n== ${p.model}  ${r.latencyMs} ms  usage ${JSON.stringify(r.usage)}  cost $${brainCost(p.model, r.usage, new Date()).cost.toFixed(6)}`);
    items.forEach((it) => console.log(`  ${it.n}. ${it.question}  wrote "${it.student_answer}" (conf ${it.read_confidence})  → ${it.is_correct ? '✓' : '✗'} ${it.correct_answer}${it.calcFixed ? '  [calc fixed]' : ''}`));
  } catch (e) {
    console.log(`\n== ${p.model} FAILED: ${(e as Error).message}`);
  }
}
