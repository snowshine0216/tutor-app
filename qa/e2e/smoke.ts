// Evidence for T43: boot the fake-mode server with an empty env, grade every synthetic sheet over real HTTP on
// 127.0.0.1, and print what the calculator decided. Capture: npm run evidence:log -- T43-fake-grade 'npm run -s qa:smoke'
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { bootFakeServer, FIXTURES } from './server';

type Item = { n: number; question: string; student_answer: string; correct_answer: string; is_correct: boolean; calcFixed?: boolean; read_confidence?: number };

const s = await bootFakeServer({ env: {} });
await s.app.listen({ port: 0, host: '127.0.0.1' });
const base = `http://127.0.0.1:${(s.app.server.address() as AddressInfo).port}`;
let failed = false;
try {
  const health = await (await fetch(`${base}/api/health`)).json() as { providers: unknown };
  console.log(`env: empty (no keys); providers: ${JSON.stringify(health.providers)}; dataDir: temp`);
  for (const sheet of ['sheet-1.png', 'sheet-2.png', 'sheet-3.png']) {
    const image = readFileSync(`${FIXTURES}/images/${sheet}`).toString('base64');
    const res = await fetch(`${base}/api/grade`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image, mime: 'image/png' }) });
    const body = await res.json() as { title?: string; skipped?: string[]; items?: Item[] };
    console.log(`\n${sheet}: HTTP ${res.status} "${body.title}"${body.skipped?.length ? `  skipped: ${body.skipped.join('; ')}` : ''}`);
    (body.items ?? []).forEach((i) => console.log(`  ${i.n}. ${i.question} wrote "${i.student_answer}" (conf ${i.read_confidence}) → ${i.is_correct ? '✓' : '✗'} ${i.correct_answer}${i.calcFixed ? '  [calculator overruled the model]' : ''}`));
    failed ||= res.status !== 200;
  }
  console.log(`\ngrading model (from settings): ${s.brain('grading').model}`);
} finally {
  await s.close();
}
process.exit(failed ? 1 : 0);
