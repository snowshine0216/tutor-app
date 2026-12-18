import { norm } from './verify';

export type ListEvidence = { required: readonly string[]; speaker: string; pronoun?: string };
type Context = { accepted: string[]; list?: ListEvidence };

// Only unambiguous, local relationships may establish a positive response.
// Failure to match these shapes must never provide evidence for a miss.
export const contextualReply = (sentence: string, answer: string): Context | undefined => {
  const key = norm(answer);
  const request = /\b(?:may|can|could) i (?:have|get|borrow) [^?]+\?\s*(?:B:\s*)?_+[,，]?\s*here you are[.!]?$/i;
  if (request.test(sentence) && (!key || /^(sure|yes|of course|ok|okay)( here you are)?$/.test(key))) {
    return { accepted: ['Sure', 'Yes', 'Of course', 'OK', 'Okay'].flatMap(word => [word, word + ', here you are.']) };
  }

  const sharing = /\bis [a-z]+ (?:mean|selfish|unkind)\?\s*(?:B:\s*)?no,? (he|she) is not\.\s*\1 is _+\.\s*\1 shares (?:his|her) [a-z]+ with (?:me|us|others|friends)[.!]?$/i.exec(sentence);
  const kindWords = ['kind', 'nice', 'generous', 'friendly', 'helpful'];
  if (sharing && (!key || kindWords.includes(key))) {
    return { accepted: kindWords.flatMap(word => [word, sharing[1] + ' is ' + word]) };
  }

  const count = /\bhow many ([a-z]+s) do you have\?\s*I have (two|three|four|five|six|seven|eight|nine|ten|\d+) _+[.!]?$/i.exec(sentence);
  if (count && (!key || norm(count[1]) === key)) {
    return countedAnswer(norm(count[1]), count);
  }

  return placedObject(sentence, answer) ?? quotedList(sentence, key);
};

const countedAnswer = (key: string, count: RegExpExecArray): Context => {
    return { accepted: [key, 'I have ' + count[2] + ' ' + key] };
};

const placedObject = (sentence: string, answer: string): Context | undefined => {
  const key = norm(answer);
  const placement = /\b([a-z]+) puts (?:a|an|the) ([a-z-]+) on it\.\s*what does \1 put on ([a-z]+)['’]s ([a-z]+)\?\s*_*\s*$/i.exec(sentence);
  if (placement?.[2] && (!key || norm(placement[2]) === key.replace(/^(?:an?|the) /, ''))) {
    const owner = placement[3];
    const body = placement[4];
    const injury = new RegExp(`^${owner} (?:is (?:in|at|on) (?:the )?[a-z]+[.] (?:she|he) )?falls down[.] (?:his|her) ${body} hurts[.]$`, 'i');
    const prefix = sentence.slice(0, placement.index).replace(/^Read:\s*/i, '').trim().replace(/\s+/g, ' ');
    if (injury.test(prefix)) {
      const printed = placement[0].split(/ puts | on it/i)[1]!;
      return { accepted: [placement[2], printed] };
    }
  }
  return undefined;
};

// A single named speaker followed by an explicit first-person list.
// Never infer the speaker across another character, negation or a change of subject.
const quotedList = (sentence: string, key: string): Context | undefined => {
  const passage = sentence.replace(/^\s*(?:Read\s*:\s*)?/i, '');
  const quote = /\b([a-z]+) (?:says|said),?\s*['"“‘]I like ([a-z]+(?:,\s*[a-z]+)*,? and [a-z]+)\.?['"”’]\.?\s*What does ([a-z]+) like\?\s*_*\s*$/i.exec(passage);
  if (!quote?.[2] || !quote[3]) return undefined;
  const speaker = norm(quote[3]);
  const actor = norm(quote[1]);
  const intro = norm(passage.slice(0, quote.index));
  const pronoun = /^(he|she)$/.test(actor) ? actor : undefined;
  if (!pronoun && actor !== speaker) return undefined;
  if (intro || pronoun) {
    const subject = pronoun ?? speaker;
    const setup = new RegExp(`^${speaker} (?:comes home(?: late)?|is hungry|is at home)(?: ${subject} is (?:hungry|thirsty))?$`);
    if (!setup.test(intro)) return undefined;
  }
  const required = quote[2].toLowerCase().split(/,?\s+and\s+|,\s*/);
  if (new Set(required).size !== required.length) return undefined;
  const list = { required, speaker, pronoun };
  if (key && !matchesList(list, key)) return undefined;
  return { accepted: [quote[2]], list };
};

export const matchesList = ({ required, speaker, pronoun }: ListEvidence, said: string): boolean => {
  const text = said.toLowerCase().replace(/[，,]/g, ' ');
  // Strip only known framing, so a denial or extra food in Chinese cannot vanish.
  const framing = /^(?:我(?:觉得|认为|想|说)(?:是)?|答案是|[他她]喜欢(?:用英语)?|的|和|还有|对吗|对不对|用英语)$/;
  const fragments = text.match(/\p{Script=Han}+/gu) ?? [];
  if (/[0-9]/.test(text) || fragments.some(fragment => !framing.test(fragment))) return false;
  const words = text.match(/[a-z'-]+/g) ?? [];
  const subjects = [speaker, pronoun];
  // Only discard restarts which repeat the same subject and a prefix of the final answer.
  const starts = words.flatMap((w, i) => subjects.includes(w) && /^likes?$/.test(words[i + 1] ?? '') ? [i] : []);
  const last = starts.at(-1);
  const content = last === undefined ? words : words.slice(last + 2);
  if (starts.length && starts[0] !== 0) return false;
  for (const [i, start] of starts.slice(0, -1).entries()) {
    if (words[start] !== words[last!] || words.slice(start + 2, starts[i + 1]).some((w, j) => w !== content[j])) return false;
  }
  const items = content.filter(word => word !== 'and');
  return items.length === required.length && required.every(item => items.includes(item));
};
