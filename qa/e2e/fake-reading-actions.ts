import type { Script } from './fake-voice-script';

// Provider-only final transcripts selected by the first synthetic mic clip's duration.
// The real reading kit owns replies, focus, audio scheduling and storage.
const turns = (...lines: string[]) => lines.map(child => ({ child, reply: () => 'Provider fallback.' }));
export const READING_ACTION_SCRIPTS: readonly Script[] = [
  { name: 'reading-polite', minFirstMs: 2500, turns: turns('Orange', 'Yes, please.') },
  { name: 'reading-help', minFirstMs: 950, turns: turns('Orange', 'before 是什么意思', 'Yes.', 'Orange', 'Yes, next one.') },
  { name: 'reading-repeat', minFirstMs: 0, turns: turns('Repeat please', 'Orange', 'Repeat please', 'Yes, next one.') },
];
