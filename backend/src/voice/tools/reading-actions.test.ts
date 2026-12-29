import { describe, expect, it } from 'vitest';
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

const lesson: KeyedLesson = { id: 'actions', ...parseLesson(JSON.stringify({ subject: 'english', questions: [
  { kind: 'fill', sentence: 'Mia likes oranges. What fruit does Mia like? ____', answer: 'orange', options: [], meaning: '米娅喜欢什么水果？', prompt: '填什么？' },
  { kind: 'choose', sentence: 'Would you like some tea?', answer: 'Yes, please.', options: ['Yes, please.', 'No, thanks.'], meaning: '要喝茶吗？', prompt: '选什么？' },
  { kind: 'choose', sentence: 'Is Grandpa in the garden?', answer: 'Yes', options: ['Yes', 'No'], meaning: '爷爷在花园里吗？', prompt: '选什么？' },
] })) };
const session = () => {
  let focus = 1;
  const answers: Array<[number, string]> = [];
  const helps: Array<[number, string]> = [];
  const kit = readingKit(lesson, { judgeAnswers: true, autoNext: true, focus: () => focus,
    onAnswer: (n, answer) => answers.push([n, answer]), onHelp: (n, text) => helps.push([n, text]),
    onAdvance: (n) => { focus = n; } });
  const say = (text: string) => {
    const turn = kit.resolveTurn(text, focus);
    if (turn.kind === 'advance') focus = turn.nextN;
    kit.noteAudioDone();
    return turn;
  };
  return { kit, say, answers, helps, focus: () => focus, select: (n: number) => { focus = n; kit.setFocus(n); } };
};

describe('F3/F4 prompt-owned reading actions', () => {
  it.each(['Yes, please.', 'Yes, next one.', 'Okay, please.', '好的，请继续'])('advances once on %s after praise without grading the confirmation', async (text) => {
    const s = session();
    expect(s.say('Orange')).toMatchObject({ kind: 'reply', speak: expect.stringContaining('Great job') });
    expect(s.say(text)).toMatchObject({ kind: 'advance', nextN: 2 });
    expect(s.answers).toEqual([[1, 'orange']]);
    const late = await s.kit.run([{ callId: 'late', name: 'next_question', args: {} }]);
    expect(late[0].output).toMatchObject({ moved: false });
    expect(s.focus()).toBe(2);
  });

  it.each(['Repeat please', 'Please repeat.', 'Read it again', '再读一遍'])('rereads for %s without verdict, answer disclosure or persistence', async (text) => {
    const s = session();
    expect(s.say(text)).toMatchObject({ kind: 'reply', speak: 'Question 1. Mia likes oranges. What fruit does Mia like? ____' });
    expect(s.focus()).toBe(1);
    expect(s.answers).toEqual([]);
    expect(s.helps).toEqual([]);
    const [tool] = await s.kit.run([{ callId: 'reread', name: 'check_answer', args: { n: 1, answer: text } }]);
    expect(tool.output).toMatchObject({ checked: false, not_an_answer: true });
    expect(tool.output).not.toHaveProperty('correct_answer');
    expect(s.answers).toEqual([]);
  });

  it('preserves completion when rereading and preserves Yes please as a real exercise answer', () => {
    const s = session();
    s.say('Orange');
    expect(s.say('Repeat please')).toMatchObject({ kind: 'reply', speak: expect.stringContaining('Question 1.') });
    expect(s.say('Yes, please.')).toMatchObject({ kind: 'advance', nextN: 2 });
    expect(s.say('Yes, please.')).toMatchObject({ kind: 'reply', speak: expect.stringContaining('Great job') });
    expect(s.answers).toEqual([[1, 'orange'], [2, 'Yes, please.']]);
  });

  it.each(['Yes.', 'No.', 'Yes, please.'])('replaces praise with the help retry prompt before %s and rejects a late next tool', async (answer) => {
    const s = session();
    s.say('Orange');
    expect(s.say('before 是什么意思')).toMatchObject({ kind: 'reply', speak: expect.stringContaining('之前') });
    const [late] = await s.kit.run([{ callId: 'old-next', name: 'next_question', args: {} }]);
    expect(late.output).toMatchObject({ moved: false });
    expect(s.say(answer)).toMatchObject({ kind: 'reply' });
    expect(s.focus()).toBe(1);
    expect(s.answers).toEqual([[1, 'orange']]);
    expect(s.helps).toEqual([[1, 'before 是什么意思']]);
  });

  it('consumes help retry Yes before a genuine Yes answer, and manual focus invalidates prior prose', { meta: { guards: ['R137.2'] } }, async () => {
    const s = session();
    s.select(3);
    s.say('before 是什么意思');
    expect(s.say('Yes')).toMatchObject({ kind: 'reply' });
    expect(s.answers).toEqual([]);
    expect(s.say('Yes')).toMatchObject({ kind: 'reply', speak: expect.stringContaining('Great job') });
    expect(s.answers).toEqual([[3, 'Yes']]);
    s.select(1);
    expect(s.kit.resolveTurn('Yes, please.', 1, 'Great job! Shall we do the next one?').kind).not.toBe('advance');
    expect(s.answers).toEqual([[3, 'Yes']]);
    const [late] = await s.kit.run([{ callId: 'old-answer', name: 'check_answer', args: { n: 3, answer: 'No' } }]);
    expect(late.output).toMatchObject({ checked: false, stale: true });
  });

  it('bounds praise, help and reread sequences by the latest pending action', { meta: { guards: ['R137.1'] } }, () => {
    for (const help of [false, true]) for (const reread of [false, true]) {
      for (const reply of ['Yes', 'Yes, please.', 'Yes, next one.', 'No']) {
        const s = session();
        s.say('Orange');
        if (help) s.say('before 是什么意思');
        if (reread) s.say('Repeat please');
        const result = s.say(reply);
        const shouldMove = !help && reply !== 'No';
        expect(result.kind, JSON.stringify({ help, reread, reply })).toBe(shouldMove ? 'advance' : 'reply');
        expect(s.focus()).toBe(shouldMove ? 2 : 1);
        expect(s.answers).toEqual([[1, 'orange']]);
        expect(s.helps).toHaveLength(help ? 1 : 0);
      }
    }
  });

});
