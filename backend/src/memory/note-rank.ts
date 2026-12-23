// Pure: rank one subject's notes for one question and pick at most two. An exact topic match first, then BM25 keyword
// score above a minimum. No length normalisation: a long, full note is not a worse match than a short one.
import type { Entry } from '@tutor/shared';
import { clean } from './links';
import { askedParts, askedTerms, methodTerms, termsOf } from './note-terms';

export type NoteQuery = { question: string; skill?: string };
export type Scored = { entry: Entry; score: number; exact: boolean; matched: string[] };

export const SEARCH = {
  minScore: 3.5, topicWeight: 3, skillWeight: 0.5, methodWeight: 2, saturation: 2, smallSubject: 20, commonShare: 0.2,
};

const countsOf = (entry: Entry) => [
  ...termsOf(entry.topic).map((t) => [t, SEARCH.topicWeight] as const),
  ...termsOf(entry.note + ' ' + entry.pitfalls).map((t) => [t, 1] as const),
].reduce((counts, [t, w]) => counts.set(t, (counts.get(t) ?? 0) + w), new Map<string, number>());

// Each term counts once, at the strongest weight of the places it came from. Skill names are weak evidence.
const queryOf = ({ question, skill }: NoteQuery) => [
  ...askedTerms(skill ?? '').map((t) => [t, SEARCH.skillWeight] as const),
  ...methodTerms(question).map((t) => [t, SEARCH.methodWeight] as const),
  ...askedTerms(question).map((t) => [t, 1] as const),
].reduce((q, [t, w]) => q.set(t, Math.max(w, q.get(t) ?? 0)), new Map<string, number>());

// A word most notes share says nothing. Rarity is measured as if the subject had at least `smallSubject` notes,
// so a parent with three notes still gets matches.
const rarity = (df: number, count: number) => {
  const total = Math.max(count, SEARCH.smallSubject);
  return df > total * SEARCH.commonShare ? 0 : Math.log(1 + (total - df + 0.5) / (df + 0.5));
};

const weightsOf = (query: Map<string, number>, docs: readonly Map<string, number>[]) =>
  [...query].map(([t, w]) => [t, w * rarity(docs.filter((d) => d.has(t)).length, docs.length)] as const);

const scoreOf = (counts: Map<string, number>, weights: readonly (readonly [string, number])[]) => {
  const hits = weights.filter(([t, w]) => w > 0 && counts.has(t));
  const score = hits.reduce((sum, [t, w]) => {
    const tf = counts.get(t)!;
    return sum + (w * tf * (SEARCH.saturation + 1)) / (tf + SEARCH.saturation);
  }, 0);
  return { score, matched: hits.map(([t]) => t) };
};

const byScore = (a: Scored, b: Scored) => Number(b.exact) - Number(a.exact) || b.score - a.score
  || b.entry.learnedOn.localeCompare(a.entry.learnedOn) || b.entry.updated - a.entry.updated || b.entry.id - a.entry.id;

/** Every note of the subject, best first. A note matched by the skill name alone scores nothing. */
export const rankNotes = (entries: readonly Entry[], query: NoteQuery): Scored[] => {
  const names = [clean(query.question), clean(query.skill ?? '')].filter(Boolean);
  const own = new Set([...askedTerms(query.question), ...methodTerms(query.question)]);
  const docs = entries.map(countsOf);
  const weights = weightsOf(queryOf(query), docs);
  return entries.map((entry, i) => {
    const { score, matched } = scoreOf(docs[i], weights);
    const exact = names.includes(clean(entry.topic));
    return { entry, exact, matched, score: matched.some((t) => own.has(t)) ? score : 0 };
  }).sort(byScore);
};

const covers = (x: Scored, part: readonly string[]) => x.matched.some((t) => part.includes(t));

/** A second note only if it fits exactly as well as the first, or covers another thing the question asks for. */
export const searchNotes = (entries: readonly Entry[], query: NoteQuery): Entry[] => {
  const [first, ...rest] = rankNotes(entries, query).filter((x) => x.exact || x.score >= SEARCH.minScore);
  if (!first) return [];
  const open = askedParts(query.question).filter((part) => !covers(first, part));
  const second = rest.find((x) => x.exact || x.score >= first.score || open.some((part) => covers(x, part)));
  return second ? [first.entry, second.entry] : [first.entry];
};
