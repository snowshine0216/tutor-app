import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promoteVoiceIncident } from '../src/voice/incident-replay';

const fail = (code: string): number => {
  process.stderr.write(`ERROR: ${code}\n`);
  return 1;
};

const classifyPromotionError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : '';
  if (/baselines or gold/i.test(message)) return 'reserved_destination';
  if (/conflict/i.test(message)) return 'conflicting_fixture';
  return 'invalid_voice_incident';
};

const main = (argv: readonly string[]): number => {
  const outIndex = argv.indexOf('--out-dir');
  if (outIndex >= 0 && !argv[outIndex + 1]) return fail('missing_out_dir');
  const source = argv.find((arg, index) => !arg.startsWith('--') && (outIndex < 0 || index !== outIndex + 1));
  if (!source) return fail('missing_input_path');
  const defaultDir = fileURLToPath(new URL('../../qa/fixtures/voice-incidents/', import.meta.url));
  const dir = outIndex >= 0 ? resolve(argv[outIndex + 1]!) : defaultDir;
  let text: string;
  try { text = readFileSync(source, 'utf8'); } catch { return fail('input_read_failed'); }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return fail('invalid_json'); }
  try {
    const result = promoteVoiceIncident(parsed, dir);
    process.stdout.write(`${result.id} ${result.created ? 'created' : 'already registered'}\n`);
    return 0;
  } catch (error) {
    return fail(classifyPromotionError(error));
  }
};

process.exitCode = main(process.argv.slice(2));
