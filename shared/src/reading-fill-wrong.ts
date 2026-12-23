// What the checker reads out of a fill-in reply that matches no accepted answer, after main's framing. Pure.
import { CHECKER_FRAMES, paused, type MissingLetters } from './letter-clean';
import { letterNamed, misheard } from './letter-mixed';
import type { ReadingAnswerSpec } from './reading-check';
import { norm } from './verify';

type Fill = Extract<ReadingAnswerSpec, { kind: 'english-fill' }>;
type Wrong = { candidate: string; uncertain: boolean } | null;

const CJK = /[\u4e00-\u9fff]/;
const FILLER_WORDS = new Set([
  'um', 'uh', 'hmm', 'hm', 'er', 'ah', 'oh', 'wait', 'hello', 'hi', 'sorry',
  'ok', 'okay', 'please', 'thanks', 'next', 'next one', 'skip',
  'yes', 'yeah', 'yep', 'yup', 'no', 'nope', 'nah', 'sure', 'go on', 'continue',
  'got it', 'understand', 'i understand', 'not yet',
]);
export const collapseSpacedLetters = (s: string, allowPair = false): string => {
  const collapsed = s.replace(/\b([a-zA-Z])(?:[\s,，\-]+([a-zA-Z])){2,}\b/g, (m) => m.replace(/[^a-zA-Z]/g, ''));
  if (allowPair && /^[a-zA-Z][\s,，\-]+[a-zA-Z]$/.test(collapsed.trim())) {
    return collapsed.replace(/[^a-zA-Z]/g, '');
  }
  return collapsed;
};

// Main's two letter names, for the sentences that only look like a missing-letter blank.
const HOMOPHONES = new Set(['pea', 'pee', 'bee', 'bea', 'see', 'sea', 'tea', 'tee', 'jay', 'kay', 'queue', 'cue', 'why', 'eye', 'oh', 'you', 'are']);

// The letter code strips these words and more (letter-clean.ts); more stripping here would grade phrases.
export const stripFraming = (said: string): { core: string; explicitFrame: boolean } => {
  const s = CHECKER_FRAMES.reduce((t, frame) => t.replace(frame, ''), said.trim()).trim();
  return { core: s, explicitFrame: s !== said.trim() };
};

const isFiller = (spec: Fill, s: string) => FILLER_WORDS.has(s) && !spec.accepted.some((a) => /^(?:yes|no)$/i.test(a.trim()));

// Nothing but Chinese is left after framing: the one English stretch of the reply, if she framed it.
const framedEnglish = (spec: Fill, letters: MissingLetters | undefined, said: string, framed: boolean): Wrong => {
  const found = said.match(/[a-zA-Z][a-zA-Z']*(?:\s+[a-zA-Z][a-zA-Z']*){0,5}/g) ?? [];
  const usable = found.filter((t) => !isFiller(spec, t.toLowerCase()));
  if (usable.length !== 1 || !usable[0] || !framed) return null;
  const c = usable[0].trim();
  return { candidate: c, uncertain: letters ? misheard(spec, c) : spec.mode === 'missing-letters' && HOMOPHONES.has(c.toLowerCase()) };
};

const unsure = (spec: Fill, candidate: string, name: boolean, framed: boolean): boolean => {
  const words = candidate.split(/\s+/);
  if (spec.mode === 'missing-letters') return name || (!(words.length === 1 && /^[a-zA-Z]+$/.test(candidate)) && !framed);
  return spec.mode === 'word' && words.length > 2 && !framed;
};

export const extractWrongFillCandidate = (spec: Fill, said: string, letters: MissingLetters | undefined): Wrong => {
  const allowPair = spec.mode === 'missing-letters';
  const heard = letters ? paused(said) : said;
  const { core: rawCore, explicitFrame } = stripFraming(heard);
  const collapsed = collapseSpacedLetters(rawCore, allowPair);
  // Letters said one by one are never a letter's name ("b e" is not B); the gate counts them.
  const apart = Boolean(letters) && collapsed !== rawCore;
  const unarticled = collapsed.replace(/^(?:a|an|the)\s+/i, '').trim();
  const cleaned = apart ? unarticled.replace(/[.!?。！？\s]+$/, '') : unarticled;
  if (!cleaned || CJK.test(cleaned)) return framedEnglish(spec, letters, collapseSpacedLetters(heard, allowPair), explicitFrame);
  const low = norm(cleaned);
  const name = letters ? !apart && Boolean(letterNamed(low)) : HOMOPHONES.has(low);
  if (isFiller(spec, low) && !(apart || (letters && name))) return null; // "oh" names O
  if (!/[a-zA-Z]/.test(cleaned) || cleaned.split(/\s+/).length > 6) return null;
  return { candidate: cleaned, uncertain: unsure(spec, cleaned, name, explicitFrame) };
};
