import type { Script } from './fake-voice-script';

// Provider-only final transcripts selected by the first synthetic mic clip's duration.
// The real reading kit owns replies, focus, audio scheduling and storage.
const turns = (...lines: string[]) => lines.map(child => ({ child, reply: () => 'Provider fallback.' }));
export const READING_ACTION_SCRIPTS: readonly Script[] = [
  { name: 'reading-polite', minFirstMs: 2500, turns: turns('Orange', 'Yes, please.') },
  { name: 'reading-help', minFirstMs: 950, turns: turns('Orange', 'before 是什么意思', 'Yes.', 'Orange', 'Yes, next one.') },
  { name: 'reading-repeat', minFirstMs: 0, turns: turns('Repeat please', 'Orange', 'Repeat please', 'Yes, next one.') },
];

// T107 review N14 (J11 manual-review-receipt): a session focused on question 2 of that worksheet asks for help before any
// answer, so the real reading kit saves a help and the real server emits its `mistakeSaved` frame.
const HELP_FIRST: readonly Script[] = [{ name: 'reading-help-first', minFirstMs: 0, turns: turns('什么意思呀？') }];
// T112 (B9, J11 letter-blank): question 3 ("s o u ____", key p) refuses a wrong letter before answering right,
// confirms the wrong letter "o" with "yes" on a long opener (control world), and offers to move on after three unclear replies.
const LETTER_BLANK: readonly Script[] = [
  { name: 'reading-letter-blank-confirm', minFirstMs: 2500, turns: turns('o', 'yes') },
  { name: 'reading-letter-blank-unclear', minFirstMs: 1020, turns: turns('good', 'dog', 'bad', 'yes') },
  { name: 'reading-letter-blank', minFirstMs: 0, turns: turns('o', 'no', 'p') },
];
export const actionScripts = (instructions: string): readonly Script[] => {
  if (/"at":2\b/.test(instructions)) return HELP_FIRST;
  if (/"at":3\b/.test(instructions)) return LETTER_BLANK;
  return READING_ACTION_SCRIPTS;
};
