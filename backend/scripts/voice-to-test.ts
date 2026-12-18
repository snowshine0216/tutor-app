import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { promoteVoiceIncident } from '../src/voice/incident-replay';

const source = process.argv[2];
if (!source) throw new Error('Supply a local voice incident JSON path');
const dir = fileURLToPath(new URL('../../qa/fixtures/voice-incidents/', import.meta.url));
const result = promoteVoiceIncident(JSON.parse(readFileSync(source, 'utf8')), dir);
console.log(result.id, result.created ? 'created' : 'already registered');
