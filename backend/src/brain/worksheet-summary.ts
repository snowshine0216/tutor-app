import { buildEnglishFillSpec, englishTaskType, givesAnswer, hasChinese, type PracticeItem } from '@tutor/shared';

const words = (s: string) => s.normalize('NFKC').replace(/[^a-zA-Z0-9'-]+/g, ' ').trim();

// Keep an English vocabulary entry when its translation is a separate trailing gloss.
const withoutGloss = (value: string) => {
  const part = value.trim();
  return part.match(/^([a-z][a-z' -]*?)(?:\s+\p{Script=Han}+|\s*[（(]\p{Script=Han}+[）)])$/iu)?.[1] ?? part;
};

const solutions = (item: PracticeItem) => {
  if (englishTaskType(item) !== 'spelling') return [item.answer];
  // A missing-letter answer like "u" also disallows the completed "d __ mplings".
  const fill = (sentence: string) => buildEnglishFillSpec({
    subject: 'english', kind: 'fill', sentence, options: [], answer: item.answer,
  });
  const spec = fill(item.q_en);
  const compact = spec.kind === 'unresolved' ? fill(item.q_en.replace(/\s*(_+)\s*/g, '$1')) : spec;
  return compact.kind === 'english-fill' && compact.mode === 'missing-letters' ? compact.accepted : [item.answer];
};

// English key points are a study list. Even a word printed in the passage can be
// the answer, so check against the final sheet without a question-text allowance.
export const englishSummary = (items: readonly PracticeItem[]) => {
  const answers = [...new Set(items.flatMap(solutions).map(words).filter(Boolean))];
  const leaks = (line: string) => {
    const text = words(line);
    return answers.some(answer => givesAnswer(text, answer));
  };
  const safe = (part: string) => /[a-z]/i.test(part) && !hasChinese(part) && !/[=＝]/.test(part) && !leaks(part);
  const points = (text: string) => {
    const lines = text.split(/[\n。！？]|(?<=[.!?])\s+/).map(line => line.trim()).filter(Boolean);
    return lines.flatMap(line => {
      if (safe(line)) return [line];
      // Filter whole list entries, including multi-word expressions. Never splice
      // individual words out of a sentence to manufacture a new statement.
      const parts = line.split(/[,，、;；：:–—]|\s+-\s+/).map(withoutGloss).filter(safe);
      const kept = parts.join(', ');
      return kept && !leaks(kept) ? [kept] : [];
    });
  };

  return (topic: string, note: string, tip: string, pitfall: string) => {
    const title = points(topic);
    const detail = points(note);
    const warnings = points(pitfall).map(line => 'Watch out: ' + line).filter(safe);
    const lines = [...new Set([...title, ...detail, ...points(tip), ...warnings])];
    return lines.join('\n');
  };
};
