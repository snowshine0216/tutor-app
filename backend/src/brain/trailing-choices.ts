// A choose question sometimes comes back with its choices written again after the sentence ("... left? 6 8 9").
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LABEL = '(?:[(（]?[A-Da-d1-4①②③④][.、．)）]\\s*)?';

export const withoutTrailingChoices = (sentence: string, options: readonly string[]): string => {
  if (options.length < 2) return sentence;
  const list = options.map((option) => `${LABEL}${escape(option)}`).join('[\\s、,，;；/|]+');
  const rest = sentence.replace(new RegExp(`[\\s(（]*${list}[\\s)）]*$`), '').trim();
  return rest && /[.?!。？！：:)）_□]$/.test(rest) ? rest : sentence;
};

export const withoutListedChoices = <Q extends { kind: string; sentence: string; options: readonly string[] }>(q: Q): Q =>
  ['choose', 'fill'].includes(q.kind) ? { ...q, sentence: withoutTrailingChoices(q.sentence, q.options) } : q;
