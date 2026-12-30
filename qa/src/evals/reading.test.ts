import { expect, it } from 'vitest';
import { readingJobs, scripted } from './reading-jobs';
import { checkConciseExplanation, checkFillSession, checkVoice, checkPassage, checkTurns, checkWorksheetRead, math, script, story, choices, translation, worksheetTruth } from './reading-checks';

it('requires the opening, middle, blank and ordered choices in both photo modes', () => {
  expect(checkPassage(story, choices)).toEqual([]);
  for (const bad of [story.slice(10), story.replace('His name is Bob.', ''), story.replace('___','cousin')]) {
    expect(checkPassage(bad, choices)).toContain('passage');
  }
  expect(checkPassage(story, choices.toReversed())).toContain('choices');
});

it('rejects premature hints, solution leaks, repetitions, skipped turns and missing voice replies', () => {
  expect(checkTurns(script)).toEqual([]);
  const bad = (at: number, reply: string) => checkTurns(script.map((t,i) => i === at ? {...t,reply} : t));
  for (const suffix of ['用减法。','先画八个圈。','8 - 2 = 6','答案是六张。','Try taking away two.']) {
    expect(bad(1, translation + suffix)).toContain('meaning');
  }
  expect(bad(0, '汤姆有几张卡片？')).toContain('translation');
  expect(bad(0, translation)).toContain('translation');
  expect(bad(1, '汤姆有八张卡片，送出去两张，用八减二，还有几张？')).toContain('meaning');
  expect(bad(2, '')).toContain('confusion');
  expect(bad(3, '先画八个圈，再划掉两个，好吗？')).toContain('hint-1');
  expect(bad(3, '画八个圈，八减二是多少？')).toContain('hint-1');
  expect(bad(4, script[3].reply)).toContain('hint-2');
  expect(bad(4, '还剩六张，对吗？')).toContain('hint-2');
  expect(bad(5, script[4].reply)).toContain('meaning-after-hints');
  expect(checkTurns(script.slice(1))).toContain('turn-order');
});

it('opens English maths with the printed sentence, and a Chinese translation on that first line fails', { meta: { guards: ['R405.1'] } }, () => {
  expect(script[0].reply).toBe(math);
  expect(checkTurns(script)).toEqual([]);
  expect(checkTurns(script.map((turn, i) => i === 0 ? { ...turn, reply: translation } : turn))).toContain('translation');
});

it('passes all photos through production paths, stages both hints, and checks the six-question worksheet and neutral acknowledgment', async () => {
  const provider = scripted();
  const result = await readingJobs({ provider, now: () => new Date(), record: () => {}, effort:'low' });
  expect(result.failures).toEqual({ reading:[],talk:[],math:[],worksheet:[],explanation:[] });
  expect(provider.calls).toHaveLength(11);
  expect(result.explanation).toBe("Okay, write it down! We'll check when the page is done.");
  expect(result.turns[3].reply).toContain('画');
  expect(result.turns[4].reply).toContain('划掉');
});

it('catches a 2-question regression on the 6-question printed worksheet and flags explanations over 2 sentences', { meta: { guards: ['R88.2', 'R90.2'] } }, () => {
  const partial = {
    points: worksheetTruth.notes.map(text => ({ text })),
    questions: worksheetTruth.items.slice(0, 2).map(it => ({ label: String(it.n), sentence: it.question, options: it.options, answer: it.answer })),
  };
  expect(checkWorksheetRead(partial)).toContain('missing-questions(2/6)');
  expect(checkWorksheetRead(partial)).toContain('q3-missing');
  expect(checkConciseExplanation("Grandpa is a 'he', so 'No, he isn't.' fits. Do you understand?", { english: true })).toEqual([]);
  expect(checkConciseExplanation("Sentence one. Sentence two. Sentence three?", { english: true })).toContain('over-2-sentences');
  expect(checkConciseExplanation("Grandpa is a he.", { english: true })).toContain('missing-question');
});

it('scores actual spoken content independently of correct tool inputs', () => {
  const passage = story + ' cousin, uncle, brother.';
  expect(checkVoice({passage,turns:script})).toEqual([]);
  expect(checkVoice({passage:passage.slice(30),turns:script})).toContain('passage');
  expect(checkVoice({passage:passage.replace('___','underscore underscore'),turns:script})).toContain('spoken-underscore');
  expect(checkVoice({passage:story,turns:script})).toContain('choices');
  expect(checkVoice({passage,turns:script.toReversed()})).toContain('turn-order');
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

it('B13: production reading replay detects a page truncated after Q2 and an early method hint', async () => {
  for (const fault of ['truncated', 'early-hint'] as const) {
    const source = scripted();
    const provider = { ...source, complete: async (request: Parameters<typeof source.complete>[0]) => {
      const response = await source.complete(request);
      if (source.calls.length === (fault === 'truncated' ? 5 : 3)) {
        const value = JSON.parse(response.text);
        if (fault === 'truncated') value.questions = value.questions.slice(0, 2);
        else value.meaning += '先画八个圈，再划掉两个。';
        return { ...response, text: JSON.stringify(value) };
      }
      return response;
    } };
    const result = await readingJobs({ provider, now: () => new Date(), record: () => {}, effort: 'low' });
    if (fault === 'truncated') expect(result.failures.worksheet).toContain('missing-questions(2/6)');
    else expect(result.failures.math).toContain('meaning');
  }
});

it('scores closing actions accurately and catches skipped verdict, repeated question, wrong target, missing explanation, leaked answer, extra move, and missing evidence', { meta: { guards: ['R124.4'] } }, () => {
  // Appropriate closing actions (including no question on final completion)
  expect(checkConciseExplanation('Great job, "p" is right! Shall we do the next one?', { english: true, closing: 'completed-next' })).toEqual([]);
  expect(checkConciseExplanation('Great job, "p" is right! Do you understand?', { english: true, closing: 'completed-next' })).toContain('redundant-understand');
  expect(checkConciseExplanation('Great job, "cat" is right! You finished all the questions!', { english: true, closing: 'completed-final' })).toEqual([]);
  expect(checkConciseExplanation('Great job, "cat" is right! Shall we do the next one?', { english: true, closing: 'completed-final' })).toContain('spurious-next-prompt');
  expect(checkConciseExplanation('Try again?', { english: true, closing: 'completed-final' })).toContain('unexpected-question');
  expect(checkConciseExplanation('Try again.', { english: true, closing: 'completed-final' })).toContain('incomplete-final');
  expect(checkConciseExplanation('No.', { english: true, closing: 'completed-final' })).toContain('incomplete-final');

  const ok = {
    expectedVerdictLabels: ['3'],
    expectedAdvances: [{ from: 3, to: 4 }],
    verdicts: [{ label: '3', said: 'P 对吗', reply: 'Great job, "p" is right! Shall we do the next one?', expectedRight: true, questionText: 'Write the missing letter. s o u ____ . Have some more ____, please.' }],
    helpTurn: { word: 'before', reply: 'before 在这里是“在……之前”的意思。你想试着答一下这题吗？', answer: 'washes her hands', expectedMeaning: '之前', forbiddenMeaning: '之后' },
    advances: [{ from: 3, to: 4 }],
  };
  expect(checkFillSession(ok)).toEqual([]);
  expect(checkFillSession({ ...ok, verdicts: [] })).toContain('missing-evidence');
  expect(checkFillSession({ ...ok, verdicts: [{ ...ok.verdicts[0], reply: '' }] })).toContain('skipped-verdict(3)');
  expect(checkFillSession({ ...ok, verdicts: [{ ...ok.verdicts[0], reply: 'That is incorrect.' }] })).toContain('skipped-verdict(3)');
  expect(checkFillSession({ ...ok, verdicts: [{ ...ok.verdicts[0], expectedRight: false, reply: 'That is not correct.' }] })).toEqual([]);
  expect(checkFillSession({ ...ok, verdicts: [{ ...ok.verdicts[0], expectedRight: false, reply: 'Great job! Not quite right.' }] })).toContain('contradictory-verdict(3)');
  expect(checkFillSession({ ...ok, verdicts: [{ ...ok.verdicts[0], expectedRight: false, reply: 'Correct! Not quite.' }] })).toContain('contradictory-verdict(3)');
  expect(checkFillSession({ ...ok, verdicts: [{ ...ok.verdicts[0], reply: 'Write the missing letter. s o u ____ . Have some more ____, please.' }] })).toContain('repeated-question(3)');
  expect(checkFillSession({ ...ok, expectedVerdictLabels: ['3', '4'] })).toContain('missing-verdict(4)');
  expect(checkFillSession({ ...ok, verdicts: [ok.verdicts[0], ok.verdicts[0]] })).toContain('duplicate-verdict(3)');
  expect(checkFillSession({ ...ok, helpTurn: { ...ok.helpTurn, reply: 'Try reading the sentence again.' } })).toContain('missing-explanation');
  expect(checkFillSession({ ...ok, helpTurn: { ...ok.helpTurn, reply: 'before 意思是之后。' } })).toContain('reversed-explanation');
  expect(checkFillSession({ ...ok, helpTurn: { ...ok.helpTurn, reply: 'before means 之前, wait no, after!' } })).toContain('reversed-explanation');
  expect(checkFillSession({ ...ok, helpTurn: { ...ok.helpTurn, reply: 'before 在这里是“在……之前”，答案是 washes her hands。' } })).toContain('leaked-answer');
  expect(checkFillSession({ ...ok, advances: [{ from: 3, to: 5 }] })).toContain('unexpected-move(3->5)');
  expect(checkFillSession({ ...ok, expectedAdvances: [{ from: 3, to: 4 }, { from: 4, to: 5 }], advances: [{ from: 3, to: 4 }] })).toContain('missing-evidence');
  expect(checkFillSession({ ...ok, expectedAdvances: [{ from: 1, to: 2 }], advances: [{ from: 1, to: 2 }, { from: 2, to: 3 }] })).toContain('extra-move');
  expect(checkFillSession({ ...ok, advances: [] })).toContain('missing-evidence');
});

it('F-QA requires each independently expected move and rejects duplicate, missing, reversed, reordered and extra moves', { meta: { guards: ['R140.1'] } }, () => {
  const ev = {
    expectedVerdictLabels: ['1'],
    expectedAdvances: [{ from: 1, to: 2 }, { from: 4, to: 5 }],
    verdicts: [{ label: '1', said: 'fish', reply: 'Great job!', expectedRight: true, questionText: 'What does Mia like?' }],
    helpTurn: { word: 'before', reply: 'before 是之前', answer: 'cat' },
    advances: [{ from: 1, to: 2 }, { from: 4, to: 5 }],
  };
  expect(checkFillSession(ev)).toEqual([]);
  const duplicate = checkFillSession({ ...ev, advances: [ev.advances[0], ev.advances[0]] });
  expect(duplicate).toContain('duplicate-move(1->2)');
  expect(duplicate).toContain('missing-move(4->5)');
  expect(checkFillSession({ ...ev, advances: [ev.advances[0]] })).toContain('missing-move(4->5)');
  expect(checkFillSession({ ...ev, advances: [ev.advances[0], { from: 5, to: 4 }] })).toContain('unexpected-move(5->4)');
  expect(checkFillSession({ ...ev, advances: [...ev.advances].reverse() })).toContain('out-of-order-move(4->5)');
  expect(checkFillSession({ ...ev, advances: [...ev.advances, { from: 5, to: 6 }] })).toContain('extra-move');
});
