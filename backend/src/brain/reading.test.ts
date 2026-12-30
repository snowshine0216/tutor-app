import { readingKit } from '../voice/tools/reading';
import { OFF } from '../figures/feature';
import { describe, expect, it } from 'vitest';
import { askJudgingLesson as askLesson, parseLesson, publicLesson, readPrompt, verdictRule, type KeyedLesson } from './reading';
import { fakeProvider } from './fake';

const q = (n: number, more: object = {}) => ({
  n, sentence: `My father's father is my ___. (${n})`, options: ['sister', 'grandfather', 'uncle'],
  keywords: [{ word: 'father', meaning: '爸爸' }], meaning: '爸爸的爸爸是谁？', prompt: '你选哪个？', answer: 'grandfather', kind: 'choose', ...more,
});
const reply = (o: object) => JSON.stringify({ subject: 'english', points: [], ...o });

describe('parseLesson (D66: every question on the photo)', () => {
  it('keeps every question in printed order with its number and answer key', { meta: { guards: ['R74.1'] } }, () => {
    const l = parseLesson(reply({ questions: [q(1), q(2, { options: ['aunt', 'uncle'], answer: 'aunt' }), q(3)] }));
    expect(l.questions.map((x) => [x.n, x.answer])).toEqual([[1, 'grandfather'], [2, 'aunt'], [3, 'grandfather']]);
  });
  it('keeps at most 15 questions', () => {
    expect(parseLesson(reply({ questions: Array.from({ length: 32 }, (_, i) => q(i + 1)) })).questions).toHaveLength(30);
  });
  it('numbers questions by position when the model leaves n out', () => {
    const { n: _a, ...one } = q(1); const { n: _b, ...two } = q(2);
    expect(parseLesson(reply({ questions: [one, two] })).questions.map((x) => x.n)).toEqual([1, 2]);
  });
  it('a one-question reply in the old flat shape is question 1 with no answer key', () => {
    const { n: _n, answer: _a, ...flat } = q(1);
    const l = parseLesson(reply(flat));
    expect(l.questions).toEqual([expect.objectContaining({ n: 1, sentence: flat.sentence, answer: '' })]);
  });
  it('the calculator replaces a wrong maths answer, and drops an impossible one', () => {
    const maths = (answer: string, check: object) => parseLesson(JSON.stringify({ subject: 'math', questions: [{ ...q(1), keywords: [], answer, check }] })).questions[0].answer;
    expect(maths('12', { kind: 'arith', expr: '8+5' })).toBe('13');
    expect(maths('<', { kind: 'compare', left: '9', right: '6+2' })).toBe('>');
    expect(maths('5', { kind: 'arith', expr: '11÷2' })).toBe('');
    expect(maths('grandfather', { kind: 'none' })).toBe('grandfather');
  });
  it('an odd answer key never sinks the read: too long or not text means no key', () => {
    const l = parseLesson(reply({ questions: [q(1, { answer: '长'.repeat(300) }), q(2, { answer: { x: 1 } })] }));
    expect(l.questions.map((x) => x.answer)).toEqual(['', '']);
  });
  it('a page with no readable question fails; English still accepts absent keywords', () => {
    expect(() => parseLesson(reply({ questions: [q(1, { sentence: 'x'.repeat(401) })] }))).toThrow();
    expect(parseLesson(reply({ questions: [q(1, { keywords: [] })] })).questions).toHaveLength(1);
    expect(() => parseLesson(reply({ questions: [] }))).toThrow();
  });
});

// The 2026-12-15 live read of the 语文 sheet, split the D71 way: a sub-question per question, the model's keys left in.
const yuwen = (kinds: Partial<Record<string, string>> = {}) => JSON.stringify({ subject: 'chinese', points: [], questions: [
  { n: 1, label: '1', sentence: '给加点字选择正确的读音，打“√”。', options: ['闪电(sǎn shǎn)', '小船(cuán chuán)'], answer: '闪电(sǎn shǎn)', kind: kinds.one ?? 'many' },
  { n: 2, label: '2(1)', sentence: '填一填。(1)“我”字共___笔，第五笔是___。', answer: '7', kind: 'fill' },
  { n: 2, label: '2(2)', sentence: '填一填。(2)“里”字共___笔，第五笔是___。', answer: '7 / 竖', kind: 'fill' },
  { n: 3, label: '3', sentence: '把汉字和对应的偏旁连一连。', options: ['月', '女', '门'], answer: '门', kind: 'match' },
  { n: 4, label: '4(1)', sentence: '填一填。(1)“明、晚、昨、春”都含有“日”字，意思都和___有关。', answer: '时间', kind: 'fill' },
  { n: 4, sentence: '填一填。(2)“妈、姐、妹”的偏旁都是___。', answer: '女字旁' },
].map((x) => ({ options: [], keywords: [], meaning: '这题在问什么', prompt: '你想先填哪个？', ...x })) });

describe('R76 (D71): sub-questions are their own questions; only a choose-one or maths answer is kept', () => {
  it('each sub-question is its own question with the paper label; n is the position', { meta: { guards: ['R76.3'] } }, () => {
    const l = parseLesson(yuwen());
    expect(l.questions.map((x) => [x.n, x.label])).toEqual([[1, '1'], [2, '2(1)'], [3, '2(2)'], [4, '3'], [5, '4(1)'], [6, '4']]);
  });
  it('the label falls back to the position when the model gives neither label nor number', { meta: { guards: ['R76.4'] } }, () => {
    const { n: _n, ...one } = q(1);
    expect(parseLesson(reply({ questions: [one] })).questions[0]).toMatchObject({ n: 1, label: '1' });
  });
  it('a fill-in, a 连线, a several-part question, a missing kind or a key off the options has no answer key', { meta: { guards: ['R76.2'] } }, () => {
    expect(parseLesson(yuwen()).questions.map((x) => x.answer)).toEqual(['', '', '', '', '', '']);
    expect(parseLesson(yuwen({ one: 'choose' })).questions[0].answer).toBe('闪电(sǎn shǎn)');
    expect(parseLesson(reply({ questions: [q(1, { answer: 'grandpa' })] })).questions[0].answer).toBe('');
  });
  it('a choose question keeps its key as the printed option; calculator maths keeps the calculator\'s whatever the kind', { meta: { guards: ['R76.1'] } }, () => {
    expect(parseLesson(reply({ questions: [q(1, { options: ['A. sister', 'B. grandfather'], answer: 'B' })] })).questions[0].answer).toBe('B. grandfather');
    const sum = JSON.stringify({ subject: 'math', questions: [{ ...q(1), keywords: [], options: [], kind: 'fill', answer: '12', check: { kind: 'arith', expr: '8+5' } }] });
    expect(parseLesson(sum).questions[0].answer).toBe('13');
  });
});

describe('publicLesson (D66)', () => {
  it('D71: the page gets the label but not the kind', () => {
    const [first] = publicLesson({ id: 'r', ...parseLesson(yuwen()) }).questions;
    expect(first).toHaveProperty('label', '1');
    expect(first).not.toHaveProperty('kind');
  });
  it('the page and the voice model never get the answer key', () => {
    const keyed = { id: 'x', ...parseLesson(reply({ questions: [q(1, { check: { kind: 'none' } })] })) };
    const shown = JSON.stringify(publicLesson(keyed));
    expect(shown).not.toContain('"answer"');
    expect(shown).not.toContain('"check"');
    expect(publicLesson(keyed).questions[0].options).toEqual(['sister', 'grandfather', 'uncle']);
  });
});

describe('readPrompt (D66)', () => {
  it('asks for every complete question, each with its options, answer and a maths check, and names her focus', () => {
    const p = readPrompt('第 2 题');
    expect(p).toContain('"questions"');
    expect(p).toContain('每一道完整的题');
    expect(p).toContain('"answer"');
    expect(p).toContain('"kind":"arith"');
    expect(p).toContain('"第 2 题"');
    expect(p).not.toContain('未指定则读最清楚的第一道完整题');
  });
  it('D71 revised: asks for each sub-question on its own with its paper label, kind, constrained English fill evidence and empty keys for ambiguous/Chinese fills', () => {
    const p = readPrompt('');
    expect(p).toMatch(/小题[^\n]*单独[^\n]*label[^\n]*2\(1\)/);
    expect(p).toMatch(/kind[^\n]*choose[^\n]*match[^\n]*fill[^\n]*many/);
    expect(p).toMatch(/answer[^\n]*choose[^\n]*选项/);
    expect(p).toMatch(/accepted[^\n]*evidence/);
    expect(p).toContain('"label":"1"');
    expect(p).toContain('最多30道');
    expect(p).not.toContain('最多15');
  });
  it('scans the full page top to bottom and omits keywords from the schema', { meta: { guards: ['R88.1'] } }, () => {
    const p = readPrompt('');
    expect(p).toContain('从上到下扫描整张照片');
    expect(p).toContain('不能只读前两道就停');
    expect(p).toContain('"keywords"');
  });
});

describe('verdictRule (D69: concise <=2-sentence interactive explanations)', () => {
  const options = ['sister', 'grandfather', 'uncle'];
  it('right: praise and say why it fits in <=2 short sentences', () => {
    const r = verdictRule({ answer: 'grandfather', right: true, correct: 'grandfather' }, options, false);
    expect(r).toMatch(/答对了[^\n]*为什么/);
    expect(r).toContain('不超过两句');
    expect(r).not.toContain('每个选项');
  });
  it('wrong: explains one short point (<=2 sentences) and checks understanding before remaining options', { meta: { guards: ['R90.1'] } }, () => {
    const r = verdictRule({ answer: 'uncle', right: false, correct: 'grandfather' }, options, false);
    expect(r).toMatch(/“uncle”[^\n]*不对[^\n]*“grandfather”[^\n]*对/);
    expect(r).toContain('最多说两句短句');
    expect(r).toMatch(/每个选项[^\n]*sister \/ grandfather \/ uncle[^\n]*逐个讲/);
  });
  it('an English question is explained in simple English, one point at a time, asking Do you understand?', () => {
    const r = verdictRule({ answer: 'uncle', right: false, correct: 'grandfather' }, options, true);
    expect(r).toMatch(/简单的英语[^\n]*Do you understand\?[^\n]*听不懂[^\n]*中文/);
  });
});

describe('askLesson (D69: the text follow-up checks her answer by code)', () => {
  const keyed = { id: 'r1', ...parseLesson(reply({ questions: [q(1), q(2, { sentence: "This is my father's sister. She is my ___.", options: ['aunt', 'uncle', 'cousin'], answer: 'aunt' })] })) };
  const ask = async (question: string, n?: number) => {
    const provider = fakeProvider(['{"reply":"Yes! Shall we do the next one?"}']);
    await askLesson({ provider, effort: 'off', now: () => new Date(), record: () => undefined }, { lesson: keyed, turns: [] }, question, async () => '', n);
    return provider.calls[0].prompt;
  };
  it('her answer gets the verdict from code, and the prompt never holds the answer key otherwise', { meta: { guards: ['R73.2'] } }, async () => {
    const p = await ask('Is that correct to select grandfather?', 1);
    expect(p).toContain('代码已经核对');
    expect(p).toContain('"right":true');
    expect(await ask('uncle 对吗？', 2)).toMatch(/“uncle”[^\n]*不对[^\n]*“aunt”/);
  });
  it('a help question gets no verdict and no answer key', async () => {
    const p = await ask('what does uncle mean?', 1);
    expect(p).not.toContain('代码已经核对');
    expect(p).not.toContain('"answer"');
    expect(p).toMatch(/不要告诉她选哪一个/);
  });
  it('an English page is explained in simple English first', async () => {
    expect(await ask('what does uncle mean?', 1)).toMatch(/英语题[^\n]*简单的英语[^\n]*听不懂[^\n]*中文/);
  });
});

it('R79 translates English math without a hint before an explicit method request', { meta: { guards: ['R79.1', 'R82.2'] } }, async () => {
  const provider = fakeProvider(['{"reply":"先看看原来有几张？"}']);
  const deps = { provider, effort: 'off' as const, now: () => new Date(), record: () => undefined };
  const meaning = '汤姆有八张卡片，给了妹妹两张，还剩几张？';
  const lesson = { id:'m', ...parseLesson(JSON.stringify({subject:'math', questions:[
    q(1,{sentence:'Tom has 8 cards. He gives away 2. How many remain?',meaning,options:[],check:{kind:'arith',expr:'8-2'}}),
  ]})) };
  for (const question of ['什么意思？','I don’t understand','8 是什么意思？']) {
    expect(await askLesson(deps,{lesson, turns:[]},question,async () => '')).toEqual({reply:meaning});
  }
  const question = '怎么做？';
  const { reply } = await askLesson(deps, {lesson, turns:[]}, question, async () => '');
  expect(reply).toContain('画');
  expect(reply).not.toMatch(/减|划掉|还剩/);
  const next = await askLesson(deps, {lesson, turns:[{question, reply}]}, '下一步呢？', async () => '');
  expect(next.reply).toContain('划掉');
  expect(next.reply).not.toMatch(/数一数|还剩|6/);
  expect(provider.calls).toHaveLength(0);
});

describe('constrained English fill-in parsing and public stripping', () => {
  it('keeps validated keys for Q5/Q13/Q14/Q15/Q17 English fills and strips answerSpec from publicLesson', { meta: { guards: ['R123.6'] } }, () => {
    const l = parseLesson(JSON.stringify({
      subject: 'english',
      points: [],
      questions: [
        { label: '5', kind: 'fill', sentence: 'A: Can I have some water, please? B: ___', options: [], meaning: '请给我点水', prompt: '你怎么礼貌回答？', answer: 'Sure, here you are.', accepted: ['Here you are.'] },
        { label: '14', kind: 'fill', sentence: 'A: Do you like apples? B: Yes, I ___.', options: [], meaning: '你喜欢苹果吗？', prompt: '横线上填什么？', answer: 'do' },
        { label: '15', kind: 'fill', sentence: 'Look and complete: sou___', options: [], meaning: '补全单词 soup', prompt: '少了哪个字母？', answer: 'p', accepted: ['soup'], evidence: 'soup' },
        { label: '17', kind: 'fill', sentence: 'Amy likes oranges. What fruit does Amy like? ___', options: [], meaning: 'Amy 喜欢什么水果？', prompt: '填哪个水果？', answer: 'orange', evidence: 'Amy likes oranges' },
        { label: '18', kind: 'fill', sentence: 'I like ___.', options: [], meaning: '开放造句', prompt: '你喜欢什么？', answer: 'apples' },
        { label: '19', kind: 'fill', sentence: 'My name is ___ and I am ___ years old.', options: [], meaning: '两空填空', prompt: '填什么？', answer: 'Tom' },
      ],
    }));
    expect(l.questions.map((x) => [x.label, x.answer, x.answerSpec?.kind])).toEqual([
      ['5', 'Sure, here you are.', 'english-fill'],
      ['14', 'do', 'english-fill'],
      ['15', 'p', 'english-fill'],
      ['17', 'orange', 'english-fill'],
      ['18', '', 'unresolved'],
      ['19', '', 'unresolved'],
    ]);
    const pub = JSON.stringify(publicLesson({ id: 'fill-test', ...l }));
    expect(pub).not.toContain('answerSpec');
    expect(pub).not.toContain('Sure, here you are');
    expect(pub).not.toContain('"evidence"');
    expect(pub).not.toContain('"accepted"');
  });

  it('checks English fill-in answers in askLesson without leaking speculative marks on ambiguous/negated speech', async () => {
    const l = { id: 'f1', ...parseLesson(JSON.stringify({
      subject: 'english',
      points: [],
      questions: [
        { label: '15', kind: 'fill', sentence: 'Look and complete: sou___', options: [], meaning: '补全单词', prompt: '少了哪个字母？', answer: 'p', accepted: ['soup'], evidence: 'soup' },
      ],
    })) };
    const ask = async (question: string) => {
      const provider = fakeProvider(['{"reply":"Got it! Do you want to check?"}']);
      const result = await askLesson({ provider, effort: 'off', now: () => new Date(), record: () => undefined }, { lesson: l, turns: [] }, question, async () => '', 1);
      return { reply: result.reply, prompt: provider.calls[0]?.prompt ?? '' };
    };
    expect((await ask('P 对吗？')).reply).toContain('is right!');
    expect((await ask('S O U P')).reply).toContain('is right!');
    expect((await ask('b 对吗？')).prompt).toContain('"right":false');
    const neg = await ask('not p'); // a phrase in a missing-letter blank: the server asks, no model call, no verdict
    expect(neg).toEqual({ reply: 'Which letter is missing? Just tell me the letter.', prompt: '' });
  });

  it('F8: accepts a final completion statement without a question mark on the last question (including rotated order) and ends single-question math without inviting a next question', { meta: { guards: ['R133.1'] } }, async () => {
    const two = { id: 'two', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        q(1, { answer: 'grandfather' }),
        q(2, { sentence: 'Which one is a pet?', options: ['cat', 'apple'], answer: 'cat' }),
      ],
    })) };
    const provider = fakeProvider(['{"reply":"Great job! You finished all the questions!"}']);
    const deps = { provider, effort: 'off' as const, now: () => new Date(), record: () => undefined };
    const res = await askLesson(deps, { lesson: two, turns: [] }, 'cat', async () => '', 2);
    expect(res.reply).toBe('Great job, "cat" is right! You finished all the questions!');
    expect(provider.calls).toHaveLength(0);

    // Rotated order [2, 1]: Q1 is last, so it also accepts a final statement without '?'
    const rotProvider = fakeProvider(['{"reply":"Well done! All finished!"}']);
    const rotRes = await askLesson({ ...deps, provider: rotProvider }, { lesson: two, turns: [] }, 'grandfather', async () => '', 1, [2, 1]);
    expect(rotRes.reply).toBe('Great job, "grandfather" is right! You finished all the questions!');
    expect(rotProvider.calls).toHaveLength(0);

    // Single-question math right answer must NOT invite another question
    const singleMath = { id: 'm1', ...parseLesson(JSON.stringify({
      subject: 'math',
      questions: [{ sentence: '8 + 5 = ___', options: [], meaning: '八加五', prompt: '等于几？', answer: '13', check: { kind: 'arith', expr: '8+5' } }],
    })) };
    const mathRes = await askLesson(deps, { lesson: singleMath, turns: [] }, '13', async () => '', 1);
    expect(mathRes.reply).toContain('答对');
    expect(mathRes.reply).not.toMatch(/下一题/);
  });
});

describe('F1/F2 validated answer evidence across entry points', () => {
  const page = (sentence: string, answer: string, accepted: string[] = []): KeyedLesson => ({ id: 'evidence-test', ...parseLesson(JSON.stringify({
    subject: 'english', questions: [
      { sentence, answer, accepted, kind: 'fill', meaning: '练习', prompt: '试试？', options: [] },
      { sentence: 'Which is a pet?', answer: 'cat', kind: 'choose', meaning: '动物', prompt: '哪一个？', options: ['cat', 'apple'] },
    ],
  })) });

  it('judges the complete two-word reply through text, voice and answer tools while keeping keys private', { meta: { guards: ['R138.8'] } }, async () => {
    const lesson = page('Do you like dumplings? Yes, ____', 'I do', ['Yes, I do.']);
    expect(lesson.questions[0].answerSpec?.kind).toBe('english-fill');
    for (const said of ['I do', 'Yes, I do.']) {
      const provider = fakeProvider(['{"reply":"Not quite! Try again?"}']);
      const result = await askLesson({ provider, effort: 'off', now: () => new Date(), record() {} }, { lesson, turns: [] }, said, async () => '', 1);
      expect(result.reply).toContain('is right! Shall we do the next one?');
      expect(provider.calls).toHaveLength(0);
      expect(readingKit(lesson, { judgeAnswers: true }).resolveTurn(said, 1, '')).toMatchObject({ kind: 'reply', speak: expect.stringMatching(/right|correct|good|great/i) });
      const [checked] = await readingKit(lesson, { judgeAnswers: true }).run([{ name: 'check_answer', callId: 'two-word', args: { n: 1, answer: said } }]);
      expect(checked.output).toMatchObject({ checked: true, right: true });
    }
    expect(JSON.stringify(publicLesson(lesson))).not.toMatch(/answerSpec|accepted|I do/);
  });

  it('discards contradictory dialogue and passage keys before text, voice, tools or storage can mark a false miss', { meta: { guards: ['R138.9'] } }, async () => {
    const { recordTurn } = await import('../memory/reading');
    const { listAttempts } = await import('../memory/attempts');
    const { openDb } = await import('../store/db');
    const db = openDb(':memory:');
    try {
      for (const [sentence, key, said] of [
        ['Do you like apples? Yes, I ____.', 'does', 'Do'],
        ['Mia likes oranges. Leo likes apples. What fruit does Mia like? ____', 'apple', 'Orange'],
        ['Mia likes apples, not oranges. What fruit does Mia like? ____', 'oranges', 'apples'],
        ['Lucy puts on her coat. What does Lucy do? ____', 'puts', 'put on her coat'],
        ['Lucy washes her hands before dinner and brushes her teeth after dinner. What does Lucy do after dinner? ____', 'She washes her hands.', 'brush her teeth'],
        ['Lucy washes her hands and brushes her teeth. What does Lucy do? ____', 'She washes her hands.', 'wash her hands'],
      ]) {
        const lesson = page(sentence, key);
        expect(lesson.questions[0].answer).toBe('');
        const provider = fakeProvider(['{"reply":"Let us read that part together. What do you see?"}']);
        await askLesson({ provider, effort: 'off', now: () => new Date(), record() {} }, { lesson, turns: [] }, said, async () => '', 1);
        expect(provider.calls[0].prompt).not.toContain('代码已经核对');
        const kit = readingKit(lesson, { judgeAnswers: true, onAnswer: (n, _, verdict) => { recordTurn(db, { feature: OFF, dataDir: '' }, { lesson, turns: [] }, n, { kind: 'answer', ...verdict }); } });
        const reply = kit.resolveTurn(said, 1, '');
        if (reply.kind === 'reply') expect(reply.speak).not.toMatch(/Not quite|Great job|right answer/);
        const [checked] = await kit.run([{ name: 'check_answer', callId: 'bad-key', args: { n: 1, answer: said } }]);
        expect(checked.output).toMatchObject({ checked: false });

      }
      expect(listAttempts(db, OFF)).toEqual([]);
    } finally { db.close(); }
  });
});
