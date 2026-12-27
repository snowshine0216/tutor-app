import { describe, expect, it } from 'vitest';
import { checkTalk, exitProblems, formatTeachReport } from './index';
import type { TalkTranscript } from './types';

const transcript: TalkTranscript = {
  id: 'm4:off_topic', caseId: 'm4', kind: 'math_zh', child: 'off_topic',
  noteExpect: 'unrelated', expectedNoteId: null, foundNoteId: null,
  item: { id: 'm4', kind: 'math_zh', question: '12 - 4 = □', studentAnswer: '9', correctAnswer: '8' },
  plan: { noteFits: false, noteId: null, whyWrong: '9 加 4 是 13。', steps: [], closingQuestion: '你先做了什么？' },
  turns: [], lookups: [],
};

describe('first live recording regressions', () => {
  it('EVAL: every replaced model line fails with its turn and reason', { meta: { guards: ['R365.55'] } }, () => {
    const problems = ['blank reply', 'unreadable JSON', 'contains a false calculation'];
    const base = { role: 'tutor', source: 'model', reason: 'off_topic', text: '继续这道题。好不好？', stepIndex: 0 } as const;
    const turns = problems.map((problem) => ({ ...base, usedFallback: true, fallbackProblems: [problem] }));
    const t = { ...transcript, turns: [...turns, { ...base, usedFallback: false }] };
    const checks = checkTalk(t);
    expect(checks['model-line']?.status).toBe('fail');
    expect(exitProblems([{ transcript: t, checks }], [])).toContain('m4:off_topic [model-line]');
    const report = formatTeachReport([{ transcript: t, checks }]);
    for (const [index, problem] of problems.entries()) expect(report).toContain(`turn ${index + 1} (off_topic): ${problem}`);
    expect(checkTalk({ ...t, turns: [{ ...base, usedFallback: false }] })['model-line'].status).toBe('pass');
    expect(checkTalk(transcript)['model-line'].status).toBe('unchecked');
  });

  it('EVAL: an unrelated note can be absent or ignored but must never be used', { meta: { guards: ['R365.59'] } }, () => {
    expect(checkTalk(transcript)['note-fit'].status).toBe('pass');
    expect(checkTalk({ ...transcript, foundNoteId: 2 })['note-fit'].status).toBe('pass');
    const used = { ...transcript, foundNoteId: 2, plan: { ...transcript.plan, noteFits: true, noteId: 2 } };
    expect(checkTalk(used)['note-fit'].status).toBe('fail');
  });

  it('EVAL: turn-shape fails any spoken turn longer than 90 characters', { meta: { guards: ['R368.12'] } }, () => {
    const longZh = `${'再看一遍'.repeat(23)}吗？`;
    expect(longZh.length).toBeGreaterThan(90);
    const checks = checkTalk({ ...transcript, turns: [{ role: 'tutor', text: longZh, stepIndex: 0, reason: 'next' }] });
    expect(checks['turn-shape'].status).toBe('fail');
    const okZh = '先看 13 的个位，再看 8，3 够减 8 吗？';
    expect(checkTalk({ ...transcript, turns: [{ role: 'tutor', text: okZh, stepIndex: 0, reason: 'next' }] })['turn-shape'].status).toBe('pass');
  });
});
