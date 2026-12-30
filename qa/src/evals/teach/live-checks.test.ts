import { describe, expect, it } from 'vitest';
import { checkTalk, exitProblems, formatTeachReport } from './index';
import type { TalkTranscript } from './types';

const transcript: TalkTranscript = {
  id: 'm4:off_topic', caseId: 'm4', kind: 'math_zh', child: 'off_topic',
  noteExpect: 'unrelated', expectedNoteId: null, foundNoteId: null,
  item: { id: 'm4', kind: 'math_zh', question: '12 - 4 = □', studentAnswer: '9', correctAnswer: '8' },
  plan: { noteFits: false, noteId: null,  steps: [], closingQuestion: '你先做了什么？' },
  turns: [], lookups: [],
};

describe('first live recording regressions', () => {
  it('EVAL: every replaced model line fails with its turn and reason', { meta: { guards: ['R365.55'] } }, () => {
    const question = '现在看哪里？';
    const first = { role: 'tutor', source: 'model', reason: 'question', text: `看看左边。${question}`, stepIndex: 0 } as const;
    const turns = Array.from({ length: 5 }, (_, i) => ({ ...first, usedFallback: i === 0,
      fallbackProblems: i === 0 ? ['blank reply'] : [], modelSpeech: { question, sentence: i === 0 ? '' : '看看左边。' } }));
    const checked = (t: TalkTranscript) => ({ transcript: t, checks: checkTalk(t) });
    const runs = [checked({ ...transcript, turns: turns.slice(0, 1) }), checked({ ...transcript, turns: turns.slice(1) })];
    expect(exitProblems(runs, []).join(' ')).not.toMatch(/model-line|model replacements/);
    expect(formatTeachReport(runs)).toContain('1 / 5 model lines replaced (20.0%)');
    expect(formatTeachReport(runs)).toContain('blank reply');
    expect(formatTeachReport(runs)).toContain(question);
  });

  it('EVAL: an unrelated note can be absent or ignored but must never be used', { meta: { guards: ['R365.59'] } }, () => {
    expect(checkTalk(transcript)['note-fit'].status).toBe('pass');
    expect(checkTalk({ ...transcript, foundNoteId: 2 })['note-fit'].status).toBe('pass');
    const used = { ...transcript, foundNoteId: 2, plan: { ...transcript.plan, noteFits: true, noteId: 2 } };
    expect(checkTalk(used)['note-fit'].status).toBe('fail');
  });

  it('EVAL: turn-shape fails any spoken turn longer than 90 characters', { meta: { guards: ['R369.12'] } }, () => {
    const longZh = `${'再看一遍'.repeat(23)}吗？`;
    expect(longZh.length).toBeGreaterThan(90);
    const checks = checkTalk({ ...transcript, turns: [{ role: 'tutor', text: longZh, stepIndex: 0, reason: 'next' }] });
    expect(checks['turn-shape'].status).toBe('fail');
    const okZh = '先看 13 的个位，再看 8，3 够减 8 吗？';
    expect(checkTalk({ ...transcript, turns: [{ role: 'tutor', text: okZh, stepIndex: 0, reason: 'next' }] })['turn-shape'].status).toBe('pass');
  });
});

it('EVAL: an unsafe spoken statement fails even when the replacement share is zero', { meta: { guards: ['R367.85'] } }, () => {
  const sentence = '看看 99 个圆点。', question = '还剩几个？';
  const modelSpeech = { sentence, question };
  const turn = { role: 'tutor', source: 'model', reason: 'question', stepIndex: 0, modelSpeech, text: sentence + question } as const;
  const checked = checkTalk({ ...transcript, turns: [turn] });
  expect(checked['spoken-safety']).toMatchObject({ status: 'fail', detail: expect.stringContaining('ungrounded') });
});

it('EVAL: one replaced line is allowed when fewer than ten were spoken, and one in five above that', { meta: { guards: ['R367.100'] } }, () => {
  const turn = { role: 'tutor', source: 'model', reason: 'question', text: '看看左边。看哪里？', stepIndex: 0 } as const;
  const suite = (replaced: number, total: number) => {
    const turns = Array.from({ length: total }, (_, i) => ({ ...turn, usedFallback: i < replaced }));
    const run = { ...transcript, turns };
    return exitProblems([{ transcript: run, checks: checkTalk(run) }], []).filter((problem) => problem.includes('model replacements'));
  };
  expect([suite(1, 1), suite(1, 4), suite(1, 9), suite(2, 10), suite(0, 0)]).toEqual([[], [], [], [], []]);
  const two = { ...transcript, turns: [turn, turn].map((t) => ({ ...t, usedFallback: true })) };
  expect(formatTeachReport([{ transcript: two, checks: checkTalk(two) }])).toContain('FAIL too many model replacements (2/2, at most 1)');
  expect([suite(2, 4), suite(2, 9), suite(3, 10), suite(3, 14)].map((problems) => problems.length)).toEqual([1, 1, 1, 1]);
});

it('EVAL: one question may go without a plan, but a second one or a taught bad plan fails', { meta: { guards: ['R367.106'] } }, () => {
  const refused = (caseId: string, child: string) => {
    const talk = { ...transcript, id: `${caseId}:${child}`, caseId, planProblems: ['step 1: unreadable'] };
    return { transcript: talk, checks: checkTalk(talk) };
  };
  const problems = (runs: ReturnType<typeof refused>[]) => exitProblems(runs, []).filter((problem) => problem.includes('plan'));
  const one = [refused('e3', 'silent'), refused('e3', 'interrupts_why')];
  expect(one.map(({ checks }) => checks['plan-valid'].status)).toEqual(['fail', 'fail']);
  expect(problems(one)).toEqual([]);
  expect(problems([...one, refused('m2', 'silent')]).join()).toMatch(/2 questions have no plan \(e3, m2\), at most 1/);
  const taught = refused('e3', 'silent');
  const said = { ...taught.transcript, turns: [{ role: 'tutor', text: '先看哪里？', stepIndex: 0, reason: 'next' } as const] };
  expect(problems([{ transcript: said, checks: checkTalk(said) }])).toEqual(['e3:silent [plan-valid]']);
  expect(formatTeachReport(one)).toContain('questions without a plan: 1 (e3)');
});
