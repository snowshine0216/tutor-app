// Private, local-only family regression set. The screenshot documents bad verdicts and is never uploaded.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { loadConfig } from '../../../backend/src/config';
import { pickBrain, DEFAULT_BRAIN } from '../../../backend/src/brain/defaults';
import { gradePhoto } from '../../../backend/src/brain/grade';
import { askLesson, readLesson } from '../../../backend/src/brain/reading';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { BrainDeps } from '../../../backend/src/brain/call';
import { estimateCny, liveRefusal, withinBudget } from './budget';
import { worksheetCases, expressionFailures, optionFailures, matchFailures } from './worksheet';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const dir = root + 'qa/evals/private/worksheet-tutor/';
const mode = process.argv[2] ?? 'replay';
if (!['live', 'replay', 'estimate'].includes(mode)) throw new Error('Choose estimate, replay or live');
const files = readFileSync(dir + 'SHA256SUMS', 'utf8');
for (const name of Object.keys(worksheetCases)) {
  const digest = createHash('sha256').update(readFileSync(dir + name)).digest('hex');
  if (!files.split('\n').includes(digest + '  ' + name)) throw new Error('Check private fixture ' + name);
}
const estimate = estimateCny([{ model: 'qwen3.8-flash', calls: 8 }], { fx: 7, at: new Date() });
const budget = Number(process.argv[3]);
if (mode !== 'replay') console.log('Estimated CNY incl. one parse retry per call', estimate);
if (mode === 'estimate') process.exit(0);
const recordPath = dir + 'cost-cny.txt';
let spent = existsSync(recordPath) ? Number(readFileSync(recordPath, 'utf8')) : 0;
const start = spent;
const live = () => {
  const envFileText = readFileSync(root + '.env', 'utf8');
  const refusal = liveRefusal({ env: process.env, envFileText, estimateCny: estimate, budgetCny: budget - spent });
  if (refusal) throw new Error(refusal);
  const pick = pickBrain(loadConfig({ ...parseEnv(envFileText), ...process.env }), DEFAULT_BRAIN.grading);
  if ('missing' in pick) throw new Error(pick.missing);
  return withinBudget(pick.provider, () => spent, budget);
};
const provider = mode === 'live' ? live() : undefined;
const deps = (name: string): BrainDeps => {
  const path = dir + name + '.json';
  return {
    provider: provider ?? fakeProvider([readFileSync(path, 'utf8')]), effort: 'low', now: () => new Date(),
    record: row => {
      if (!provider) return;
      spent += row.cost;
      writeFileSync(recordPath, String(spent));
      const reply = (row.meta as { reply?: string } | undefined)?.reply;
      if (reply) writeFileSync(path, reply);
    },
  };
};
const image = (name: 'expressions.png' | 'matching.jpg') => ({
  mime: name.endsWith('png') ? 'image/png' : 'image/jpeg', base64: readFileSync(dir + name).toString('base64'),
});
const math = await gradePhoto(deps('math'), { image: image('expressions.png'), subject: 'auto' });
const english = await gradePhoto(deps('english'), { image: image('matching.jpg'), subject: 'auto' });
const lesson = await readLesson(deps('lesson'), image('matching.jpg'), '第1大题 Match the word');
const { reply } = await askLesson(deps('lesson'), { lesson, turns: [] }, '右边从上数第二个选项的字母和英文原文是什么？', async () => '');
const meaning = await askLesson(deps('followup'), { lesson, turns: [{ question: '第二个选项是什么？', reply }] }, '这里的 build 是什么意思？', async () => '');
const failures = {
  vocabulary: /搭|建|造/.test(meaning.reply) && !/blocks|应该连/i.test(meaning.reply) && /[?？]/.test(meaning.reply) ? [] : ['hint or turn'],
  expressions: expressionFailures(math.items), endpoints: matchFailures(english.items),
  choices: optionFailures(english.rightOptions ?? []), reading: optionFailures(lesson.questions[0].options),
  followup: /\bh\b/i.test(reply) && reply.includes('toys you can build with') && !/blocks|积木|应该连/i.test(reply) && /[?？]/.test(reply) ? [] : ['missing option or turn'],
};
const report = { mode, failures, costCny: spent - start, totalCny: spent, model: provider?.model, reply };
writeFileSync(dir + mode + '-report.json', JSON.stringify(report, null, 2));
console.log(report);
if (Object.values(failures).some(xs => xs.length)) process.exitCode = 1;
