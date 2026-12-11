// Opt-in live measurement for D27: the same real photos (from 调用记录) graded with the stored old prompt and with the
// current compact prompt, interleaved, then the wrong/blank items explained. Reads the DB read-only, writes nothing.
// Usage: ALLOW_SPEND=1 TUTOR_DATA_DIR=<dir with tutor.sqlite and trace/> tsx --env-file=../.env scripts/grade-timing.ts [n=5]
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { itemStatus, verifyItem, type GradedItem } from '@tutor/shared';
import { loadConfig } from '../src/config';
import { makeProvider } from '../src/brain/registry';
import { gradePrompt } from '../src/brain/prompts';
import { parseGrade } from '../src/brain/parse';
import { brainCost } from '../src/usage/cost';
import { readImage } from '../src/trace/images';
import { requireSpend } from '../src/safety';
import type { BrainProvider, Effort, ImageInput } from '../src/brain/types';

try { requireSpend(process.env); } catch (e) { console.error((e as Error).message); process.exit(1); }
const cfg = loadConfig(process.env);
const n = Number(process.argv[2] ?? 5);
const only = (process.env.TRACE_IDS ?? '').split(',').filter(Boolean).map(Number);
const dump = process.env.DUMP; // optional JSON file with both item lists per photo
const effort = (process.env.EFFORT ?? 'low') as Effort;
const db = new DatabaseSync(join(cfg.dataDir, 'tutor.sqlite'), { readOnly: true });

type Row = { id: number; meta: string };
const rows = (db.prepare("SELECT id, meta FROM usage WHERE purpose = 'grade' AND ok = 1 AND meta LIKE '%images%' ORDER BY id DESC").all() as Row[]);
const seen = new Set<string>();
const photos = rows.flatMap((r) => {
  const m = JSON.parse(r.meta) as { prompt?: string; images?: string[] };
  const name = m.images?.[0];
  if (!name || !m.prompt || seen.has(name)) return [];
  seen.add(name);
  const img = readImage(cfg.dataDir, name);
  return img ? [{ id: r.id, oldPrompt: m.prompt, img }] : [];
}).filter((p) => !only.length || only.includes(p.id)).slice(0, n);

const qwen = makeProvider('qwen', cfg) as BrainProvider;
const run = async (prompt: string, img: ImageInput) => {
  const r = await qwen.complete({ prompt, images: [img], effort });
  const items = parseGrade(r.text).items.map(verifyItem);
  return { ms: r.latencyMs, out: r.usage.outputTokens, cost: brainCost(qwen.model, r.usage, new Date()).cost, items };
};
const key = (it: GradedItem) => `${it.n ?? ''}|${it.student_answer.trim()}|${itemStatus(it)}`; // part labels are free text
const agree = (a: GradedItem[], b: GradedItem[]) => {
  const kb = new Set(b.map(key));
  return a.filter((it) => kb.has(key(it))).length / Math.max(a.length, b.length);
};
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const results = [];
for (const p of photos) {
  const oldR = await run(p.oldPrompt, p.img);
  const newR = await run(gradePrompt('auto'), p.img);
  results.push({ id: p.id, oldR, newR });
  console.log(`trace ${p.id}: old ${oldR.ms} ms / ${oldR.out} out · new ${newR.ms} ms / ${newR.out} out · `
    + `items ${oldR.items.length}→${newR.items.length} · same reading+mark ${(agree(oldR.items, newR.items) * 100).toFixed(0)}%`);
}
if (dump) writeFileSync(dump, JSON.stringify(results, null, 1));
const cost = results.reduce((s, r) => s + r.oldR.cost + r.newR.cost, 0);
console.log(`\nmedian old ${median(results.map((r) => r.oldR.ms))} ms · median new ${median(results.map((r) => r.newR.ms))} ms`
  + ` · effort ${effort} · ${photos.length} photos · cost ¥${cost.toFixed(4)}`);
