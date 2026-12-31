import { expect, it } from 'vitest';
import { readingJobs, scripted } from './reading-jobs';
import { checkPassage, checkTurns, checkWorksheetRead, math, script, story, choices, translation, worksheetTruth } from './reading-checks';

it('requires the opening, middle, blank and ordered choices in both photo modes', () => {
  expect(checkPassage(story, choices)).toEqual([]);
  for (const bad of [story.slice(10), story.replace('His name is Bob.', ''), story.replace('___','cousin')]) {
    expect(checkPassage(bad, choices)).toContain('passage');
  }
  expect(checkPassage(story, choices.toReversed())).toContain('choices');
});

it('passes photo reading and grading checks across the scripted set', async () => {
  const provider = scripted();
  const result = await readingJobs({ provider, now: () => new Date(), record: () => {}, effort:'low' });
  expect(result.failures).toEqual({ reading:[], grade:[], math:[], worksheet:[] });
  expect(provider.calls).toHaveLength(8);
});

it('opens English maths with the printed sentence, and a Chinese translation on that first line fails', { meta: { guards: ['R405.1'] } }, async () => {
  expect(script[0].reply).toBe(math);
  expect(checkTurns(script)).toEqual([]);
  expect(checkTurns(script.map((turn, i) => i === 0 ? { ...turn, reply: translation } : turn))).toContain('translation');
  const source = scripted();
  const provider = { ...source, complete: async (request: Parameters<typeof source.complete>[0]) => {
    const response = await source.complete(request);
    if (source.calls.length === 3) {
      return { ...response, text: JSON.stringify({ ...JSON.parse(response.text), sentence: translation }) };
    }
    return response;
  } };
  const result = await readingJobs({ provider, now: () => new Date(), record: () => {}, effort: 'low' });
  expect(result.failures.math).toContain('translation');
});

it('catches a 2-question regression on the 6-question printed worksheet', { meta: { guards: ['R88.2'] } }, () => {
  const partial = {
    points: worksheetTruth.notes.map(text => ({ text })),
    questions: worksheetTruth.items.slice(0, 2).map(it => ({ label: String(it.n), sentence: it.question, options: it.options, answer: it.answer })),
  };
  expect(checkWorksheetRead(partial)).toContain('missing-questions(2/6)');
  expect(checkWorksheetRead(partial)).toContain('q3-missing');
});

it('B13: worksheet scorer rejects substituted text, repeated labels and unexpected extra questions', { meta: { guards: ['R107.1'] } }, () => {
  const complete = {
    points: worksheetTruth.notes.map(text => ({ text })),
    questions: worksheetTruth.items.map(it => ({ label: String(it.n), sentence: it.question, options: it.options, answer: it.answer })),
  };
  expect(checkWorksheetRead(complete)).toEqual([]);
  expect(checkWorksheetRead({ ...complete, questions: complete.questions.map((q, i) => i === 2 ? { ...q, sentence: 'A different invented question?' } : q) })).toContain('q3-text');
  expect(checkWorksheetRead({ ...complete, questions: complete.questions.map(q => ({ ...q, label: '1' })) })).toContain('duplicate-labels');
  expect(checkWorksheetRead({ ...complete, questions: [...complete.questions, complete.questions[0]] })).toContain('unexpected-questions(7/6)');
});

it('B13: production reading replay detects a page truncated after Q2', async () => {
  const source = scripted();
  const provider = { ...source, complete: async (request: Parameters<typeof source.complete>[0]) => {
    const response = await source.complete(request);
    if (source.calls.length === 5) {
      const value = JSON.parse(response.text);
      value.questions = value.questions.slice(0, 2);
      return { ...response, text: JSON.stringify(value) };
    }
    return response;
  } };
  const result = await readingJobs({ provider, now: () => new Date(), record: () => {}, effort: 'low' });
  expect(result.failures.worksheet).toContain('missing-questions(2/6)');
});
