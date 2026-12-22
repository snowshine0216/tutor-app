import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { z } from 'zod';
import { loadConfig } from '../../../backend/src/config';
import { pickBrain } from '../../../backend/src/brain/defaults';
import { DEFAULT_SETTINGS } from '../../../backend/src/settings/schema';
import { toBoth } from '../../../backend/src/usage/cost';
import { runDirName } from '../report';
import { estimateCny, liveRefusal, withinBudget } from './budget';
import { fromCaller } from './paths';
import { recording, replayProvider } from './replies';
import { reserveRunDir } from './run-directory';
import { readingJobs, scripted } from './reading-jobs';
import { figureJobs } from './figure-jobs';
import { checkVoice, script } from './reading-checks';
import { treeStatus } from '../tree-status';

const git = (...args: string[]) => execFileSync('git', args, { encoding:'utf8' }).trim();
const root = git('rev-parse', '--show-toplevel');
const fx = DEFAULT_SETTINGS.fxRate;
const capture = z.object({
  passage:z.string(),
  turns:z.array(z.object({ question:z.string(), reply:z.string() })),
});
const read = (file: string) => JSON.parse(readFileSync(fromCaller(file), 'utf8'));

const maxCalls = 12;
const live = (budgetCny: number) => {
  const path = join(root, '.env');
  const envFileText = existsSync(path) ? readFileSync(path, 'utf8') : '';
  // Four photo requests, each with at most one retry.
  const cost = estimateCny([{model:'qwen3.8-flash',calls:maxCalls}], {fx,at:new Date()});
  console.log(`Estimated ¥${cost.toFixed(4)} for up to ${maxCalls} brain calls. Voice is scored separately.`);
  const refusal = liveRefusal({env:process.env,envFileText,estimateCny:cost,budgetCny});
  if (refusal) throw new Error(refusal);
  const pick = pickBrain(loadConfig({...parseEnv(envFileText),...process.env}), {provider:'qwen',effort:'low'});
  if ('missing' in pick) throw new Error(pick.missing);
  const provider = pick.provider;
  let calls = 0;
  return {
    ...provider,
    complete: async (request: Parameters<typeof provider.complete>[0]) => {
      if (++calls > maxCalls) throw new Error('Reading eval reached its estimated call limit.');
      return provider.complete(request);
    },
  };
};

const replay = (file: string) => {
  const rec = read(file);
  if (rec?.case !== 'reading' || !Array.isArray(rec.calls)) throw new Error('Expected reading replies.json');
  return replayProvider(rec);
};

const voiceFailures = (file: string) => {
  const sessions = z.object({reading:capture,talk:capture}).parse(read(file));
  return { voiceReading: checkVoice(sessions.reading), voiceTalk: checkVoice(sessions.talk) };
};

export const runReading = async (args: string[]) => {
  const {values:v} = parseArgs({args, options:{
    mode:{type:'string',default:'scripted'}, budget:{type:'string'}, from:{type:'string'}, voice:{type:'string'},
  }});
  const mode = z.enum(['scripted','live','replay','voice']).parse(v.mode);
  if ((mode === 'replay') !== Boolean(v.from) || (mode === 'voice') !== Boolean(v.voice)) {
    throw new Error('Use --from only with replay and --voice only with voice.');
  }
  const sha = git('rev-parse','HEAD');
  const dirty = treeStatus().trim() !== '';
  const dir = reserveRunDir(join(root,'qa/runs'),runDirName(new Date().toISOString(),sha)+'-eval-reading-'+mode);
  const write = (name:string, data:unknown) => writeFileSync(join(dir,name+'.json'),JSON.stringify(data,null,2)+'\n');
  if (mode === 'scripted') {
    const blank = { passage:'', turns:script.map(({question}) => ({question,reply:''})) };
    write('voice-template',{reading:blank,talk:blank});
  }
  const budget = Number(v.budget);
  let spentCny = 0;
  const failures: Record<string,string[]> = {};
  let evidence: unknown;
  let figure: Record<string,string[]> | undefined;
  try {
    if (mode !== 'voice') figure = await figureJobs(); // scripted figure.extract controls: no model, no spend
    if (mode === 'voice') Object.assign(failures, voiceFailures(v.voice!));
    else {
      const provider = mode === 'live' ? live(budget) : mode === 'replay' ? replay(v.from!) : scripted();
      const rec = recording(provider);
      try {
        const result = await readingJobs({
          provider: withinBudget(rec.provider, () => spentCny, mode === 'live' ? budget : undefined),
          effort:'low', now:() => new Date(),
          record: row => { if (mode === 'live') spentCny += toBoth(row.cost,row.currency,fx).cny; },
        });
        Object.assign(failures,result.failures);
        evidence = result;
      } finally {
        if (mode === 'live') write('replies',{case:'reading',provider:provider.id,model:provider.model,effort:'low',repeat:1,calls:rec.calls});
      }
    }
  } catch (e) {
    failures.execution = [(e as Error).message];
  }
  const passed = [failures,...(figure ? [figure] : [])].every(g => Object.values(g).every(xs => xs.length === 0));
  const report = {suite:'reading',mode,voice:mode === 'voice' ? 'provided transcripts' : 'unverified',sha,dirty,spentCny,passed,failures,...(figure ? {figure} : {}),evidence};
  write('eval',report);
  console.log({mode,passed,failures,spentCny,dir});
  if (!passed) process.exitCode = 1;
};
