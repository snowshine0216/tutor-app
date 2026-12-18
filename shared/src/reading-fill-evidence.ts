import { norm } from './verify';

const subjects = 'i|you|he|she|it|we|they';
const auxiliary = 'do|does|did|am|is|are|can|have|has|will|would';
const negative: Readonly<Record<string, string>> = {
  do: "don't", does: "doesn't", did: "didn't", am: 'am not', is: "isn't", are: "aren't",
  can: "can't", have: "haven't", has: "hasn't", will: "won't", would: "wouldn't",
};

/** A recognized dialogue returns only complete, grammatically supported replies; null means not this form. */
export const auxiliaryReplies = (sentence: string, answer: string): string[] | null => {
  const ending = sentence.match(new RegExp(`\\b(yes|no)[,\\s]+(?:(${subjects})\\s+)?_{2,}`, 'i'));
  if (!ending) return null;
  const ask = sentence.slice(0, ending.index).match(new RegExp(`\\b(${auxiliary})\\s+(${subjects})\\b[^?]*\\?`, 'i'));
  const repeated = sentence.slice(0, ending.index).match(new RegExp(`_{2,}\\s+(${subjects})\\b[^?]*\\?`, 'i'));
  if (!ask && !repeated) return [];
  const askedSubject = (ask?.[2] ?? repeated?.[1])!.toLowerCase();
  const subject = askedSubject === 'you' ? 'i' : askedSubject === 'i' ? 'you' : askedSubject;
  if (ending[2] && ending[2].toLowerCase() !== subject) return [];
  const questionAux = ask?.[1]?.toLowerCase() ?? (/^(?:he|she|it)$/.test(subject) ? 'does' : 'do');
  const agreed = /^(?:am|is|are)$/.test(questionAux)
    ? subject === 'i' ? 'am' : /^(?:he|she|it)$/.test(subject) ? 'is' : 'are'
    : questionAux;
  if (/^(?:do|does|have|has)$/.test(agreed)
    && /^(?:does|has)$/.test(agreed) !== /^(?:he|she|it)$/.test(subject)) return [];
  const yn = ending[1]!.toLowerCase();
  const verb = yn === 'no' ? negative[agreed] : agreed;
  if (!verb) return [];
  const phrase = `${subject} ${verb}`;
  const complete = [`${yn}, ${phrase}`, phrase];
  const allowed = ending[2] ? [verb, ...complete] : complete;
  return allowed.some((value) => norm(value) === norm(answer)) ? allowed : [];
};

/** Restrict simple comprehension keys to the named person's requested predicate. Unknown shapes stay untrusted. */
export const passageGrounding = (sentence: string): { source: string; predicate: boolean } | null => {
  const question = sentence.match(/\bWhat(?:\s+fruit)?\s+(?:does|do)\s+([A-Z][a-z]+)\s+(like|eat|have|do)\b([^?]*)\?/i);
  if (!question || question.index === undefined) {
    return /\b(?:what|which|who|when|where|why|how)\b[^?]*\?/i.test(sentence) ? { source: '', predicate: false } : null;
  }
  const name = question[1]!;
  const verb = question[2]!.toLowerCase();
  const clauses = sentence.slice(0, question.index).split(/[.!?]+/).map((line) => line.trim()).filter(Boolean);
  const matchVerb = verb === 'do' ? '[a-z]+' : verb === 'have' ? '(?:has|have)' : `${verb}s?`;
  const pattern = new RegExp(`^${name}\\s+(${matchVerb}\\b.*)$`, 'i');
  const candidates = clauses.flatMap((clause) => clause.match(pattern)?.[1] ?? []);
  if (candidates.length !== 1) return { source: '', predicate: verb === 'do' };
  const candidate = candidates[0]!;
  // Unsupported negative/contrastive clauses cannot establish a positive answer key.
  if (/\b(?:not|no|never|neither|nor|without|except|but|instead|rather)\b|n['’]t\b/i.test(candidate)) return { source: '', predicate: verb === 'do' };
  // A temporal/location qualifier in the question must also identify this same clause.
  // A compound clause with adjuncts needs clause-level parsing; never truncate it into a different answer.
  const adjuncts = candidate.match(/\b(?:before|after|at|in|on)\b/gi) ?? [];
  if (/\b(?:and|or|then|while|when|which|who|because|also)\b|[,;:]/i.test(candidate)
    && adjuncts.length > 0) return { source: '', predicate: verb === 'do' };
  if (adjuncts.length > 1) return { source: '', predicate: verb === 'do' };
  const qualifier = norm(question[3] ?? '');
  if (qualifier && !norm(candidate).includes(qualifier)) return { source: '', predicate: verb === 'do' };
  // Only a trailing, explicit mealtime qualifier is optional. Prepositions can be required verb particles.
  const core = candidate.replace(/\s+(?:before|after)\s+(?:breakfast|lunch|dinner)\s*$/i, '').replace(/\s+(?:very much|a lot)$/i, '');
  return { source: verb === 'do' ? core : core.replace(/^[a-z]+\s+/i, ''), predicate: verb === 'do' };
};

export const shortPredicate = (answer: string): string =>
  answer.replace(/^(?:he|she|it|they)\s+/i, '').trim();
