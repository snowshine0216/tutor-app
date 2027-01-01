import { describe, expect, it } from 'vitest';
import { resolveProfile } from '@tutor/shared';
import { parseLesson, publicLesson, readPrompt } from './reading';

const oldMath = JSON.stringify({
  subject: 'math',
  questions: [{
    sentence: 'There are 13 birds. 5 fly away. How many are left?',
    meaning: '有 13 只鸟，飞走了 5 只，还剩几只？',
    prompt: '你能试试吗？',
    check: { kind: 'arith', expr: '13-5' },
    answer: '8',
  }],
});

const rich = JSON.stringify({
  subject: 'math',
  questions: [{
    sentence: 'There are 13 birds. 5 fly away. How many are left?',
    meaning: '有 13 只鸟，飞走了 5 只，还剩几只？',
    prompt: '你能试试吗？',
    check: { kind: 'arith', expr: '13-5' },
    answer: '8',
    keywords: [
      { word: 'fly away', meaning: '飞走' },
      { word: 'left', meaning: '剩下' },
      { word: 'remain', meaning: '剩下' },
      { word: 'left', meaning: '还剩 8 只' },
    ],
    parts: [
      { id: 'who', text: '有 13 只鸟' },
      { id: 'happens', text: '飞走了 5 只' },
      { id: 'asks', text: '还剩几只' },
    ],
  }],
});

describe('photo call key words and parts', () => {
  it('asks the photo call for every word above the profile grade with phrase and single-word guidance', { meta: { guards: ['R400.10'] } }, () => {
    const prompt = readPrompt('');
    expect(prompt).toMatch(/keywords|关键词|key words/i);
    expect(prompt).toMatch(/一年级/);
    expect(prompt).toContain('2-digit number');
    expect(prompt).toContain('digit');
    expect(prompt).toMatch(/20/);
    expect(prompt).toMatch(/parts|分成|who|什么人/i);
    const withNote = readPrompt('', false, resolveProfile({ learnerNote: '认识 cat 和 dog' }));
    expect(withNote).toBe(prompt); // photo reading never sees the parent's note (R364.4)
  });

  it('keeps more than five key words and never drops a question when too many are returned', () => {
    const words = Array.from({ length: 24 }, (_, i) => `word${i}`);
    const reply = JSON.stringify({
      subject: 'english',
      questions: [{
        sentence: words.join(' '),
        meaning: '测试长关键词。',
        prompt: '你来试试？',
        keywords: words.map((word) => ({ word, meaning: '词' })),
      }],
    });
    const lesson = parseLesson(reply);
    expect(lesson.questions).toHaveLength(1);
    expect(lesson.questions[0].keywords).toHaveLength(20);
  });

  it('an old recording without key words or parts still parses into a usable lesson', { meta: { guards: ['R400.11'] } }, () => {
    const lesson = parseLesson(oldMath);
    expect(lesson.questions[0].keywords).toEqual([]);
    expect(lesson.questions[0].parts).toEqual([{ id: 'all', text: '有 13 只鸟，飞走了 5 只，还剩几只？' }]);
    expect(lesson.questions[0].meaning).toBe('有 13 只鸟，飞走了 5 只，还剩几只？');
  });

  it('keeps checked key words and two to four meaning parts from a new reply', { meta: { guards: ['R400.12'] } }, () => {
    const [question] = parseLesson(rich).questions;
    expect(question.keywords).toEqual([
      { word: 'fly away', meaning: '飞走' },
      { word: 'left', meaning: '剩下' },
    ]);
    expect(question.parts).toEqual([
      { id: 'who', text: '有 13 只鸟' },
      { id: 'happens', text: '飞走了 5 只' },
      { id: 'asks', text: '还剩几只' },
    ]);
  });

  it('keeps a part from only when it stands word for word in the question', { meta: { guards: ['R401.20'] } }, () => {
    const reply = JSON.parse(rich) as { questions: Array<{ parts: Array<Record<string, string>> }> };
    reply.questions[0].parts = [
      { id: 'who', text: '有 13 只鸟', from: 'There are 13 birds.' },
      { id: 'happens', text: '飞走了 5 只', from: 'the birds flew' },
      { id: 'asks', text: '还剩几只', from: 'How many are left?' },
    ];
    expect(parseLesson(JSON.stringify(reply)).questions[0].parts).toEqual([
      { id: 'who', text: '有 13 只鸟', from: 'There are 13 birds.' },
      { id: 'happens', text: '飞走了 5 只' },
      { id: 'asks', text: '还剩几只', from: 'How many are left?' },
    ]);
  });
});

describe('HOLD: the page does not get the meaning yet', () => {
  it('publicLesson leaves out meaning and parts', { meta: { guards: ['R400.13'] } }, () => {
    const shown = publicLesson({ id: 'photo', ...parseLesson(rich) });
    const json = JSON.stringify(shown);
    expect(json).not.toContain('有 13 只鸟');
    expect(json).not.toContain('"parts"');
    expect(shown.questions[0]).not.toHaveProperty('meaning');
    expect(shown.questions[0]).not.toHaveProperty('parts');
    expect(shown.questions[0].sentence).toContain('How many are left');
  });

  it('the server copy still has the meaning for follow-up and review', { meta: { guards: ['R400.14'] } }, () => {
    const lesson = parseLesson(rich);
    expect(lesson.questions[0].meaning).toBe('有 13 只鸟，飞走了 5 只，还剩几只？');
    expect(lesson.questions[0].answer).toBe('8');
  });
});
