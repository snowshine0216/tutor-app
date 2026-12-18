import { describe, expect, it } from 'vitest';
import { readingKit } from './reading';
import { parseLesson, type KeyedLesson } from '../../brain/reading';

const q = (n: number, options: string[], answer: string) => ({ n, sentence: `Question ${n}`, options, keywords: [], meaning: 'm', prompt: '?', answer, check: { kind: 'none' as const } });
const lesson: KeyedLesson = { id: 'r', subject: 'english', questions: [q(1, ['sister', 'grandfather', 'uncle'], 'grandfather'), q(2, ['aunt', 'uncle'], 'aunt'), q(3, [], '')] };
const run = async (args: Record<string, unknown>, name = 'check_answer') =>
  (await readingKit(lesson).run([{ callId: 'c', name, args }]))[0].output as Record<string, unknown>;

describe('readingKit (D69: 拍照读题 voice checks her answer by code)', () => {
  it('declares only check_answer', () => {
    expect(readingKit(lesson).specs.map((s) => s.name)).toEqual(['check_answer']);
  });
  it('marks her answer against the key of the question she is on', async () => {
    expect(await run({ n: 1, answer: 'grandfather' })).toMatchObject({ right: true, correct_answer: 'grandfather' });
    const wrong = await run({ n: 2, answer: 'I choose uncle' });
    expect(wrong).toMatchObject({ right: false, her_answer: 'uncle', correct_answer: 'aunt', options: ['aunt', 'uncle'] });
    expect(String(wrong.next)).toMatch(/每个选项/);
    expect(String(wrong.next)).toMatch(/简单的英语/);
  });
  it('no key or no answer: never a verdict', async () => {
    expect(await run({ n: 3, answer: '7' })).toMatchObject({ checked: false });
    expect(await run({ n: 1, answer: '' })).toMatchObject({ checked: false });
  });
  it('an unknown question number falls back to the first; an unknown tool is an error result', async () => {
    expect(await run({ n: 9, answer: 'uncle' })).toMatchObject({ right: false, correct_answer: 'grandfather' });
    expect(await run({}, 'make_practice')).toHaveProperty('error');
  });
  it('R76 (D71): a teacher-right 太阳 on a 语文 fill-in is never marked wrong against the model\'s 时间', async () => {
    const yuwen: KeyedLesson = { id: 'y', ...parseLesson(JSON.stringify({ subject: 'chinese', questions: [{
      n: 4, label: '4(1)', sentence: '“明、晚、昨、春”都含有“日”字，意思都和___有关。', options: [], keywords: [], kind: 'fill',
      meaning: '日字旁的字和什么有关', prompt: '你觉得是什么？', answer: '时间',
    }] })) };
    const out = (await readingKit(yuwen).run([{ callId: 'c', name: 'check_answer', args: { n: 1, answer: '太阳' } }]))[0].output;
    expect(out).toMatchObject({ checked: false });
    expect(String((out as Record<string, unknown>).next)).toMatch(/填空[^\n]*不要说对或错[^\n]*怎么想/);
  });
  it('D71: n is the position, not the paper label', () => {
    expect(JSON.stringify(readingKit(lesson).specs[0].parameters)).toMatch(/第几道[^"]*不是 label/);
  });
  it('directAnswer responds concisely (<=2 sentences) when she says a bare option like "Yes, I am" without "对吗"', () => {
    const q5 = q(5, ["No, he isn't.", 'Yes, he is.', 'Yes, I am.'], "No, he isn't.");
    const l: KeyedLesson = { id: 'e', subject: 'english', questions: [q5] };
    const saved: Array<[number, string]> = [];
    const kit = readingKit(l, (n, answer) => saved.push([n, answer]));
    const reply = kit.directAnswer?.('Yes, I am', 5);
    expect(reply).toBeDefined();
    expect(reply).toContain("No, he isn't.");
    expect(reply).toContain('Do you understand?');
    expect(saved).toEqual([[5, 'Yes, I am.']]);
  });
  it('autoAdvance moves to the next question on pure "Yes" after "Shall we do the next one?" but NEVER on an option answer like "Yes, I am"', () => {
    const q5 = q(5, ["No, he isn't.", 'Yes, he is.', 'Yes, I am.'], "No, he isn't.");
    const q6 = q(6, ['Yes, I do.', 'Yes, I am.', "No, I don't."], 'Yes, I do.');
    const l: KeyedLesson = { id: 'e', subject: 'english', questions: [q5, q6] };
    const kit = readingKit(l, { autoNext: true, focus: () => 5 });
    expect(kit.specs.map((s) => s.name)).toEqual(['check_answer', 'next_question']);
    expect(kit.autoAdvance?.('Yes, I am', 5, 'Great job! Shall we do the next one?')).toBeUndefined();
    expect(kit.autoAdvance?.('Yes', 5, 'What is your answer?')).toBeUndefined();
    const adv = kit.autoAdvance?.('Yes', 5, 'Great job! Shall we do the next one?');
    expect(adv?.nextN).toBe(6);
    expect(adv?.speak).toContain('Question 6');
  });
  it('exposes make_video tool when video option is enabled and emits show video event', async () => {
    const shown: object[] = [];
    const kit = readingKit(lesson, {
      video: async () => ({ taskId: 'v1', status: 'PENDING', estimateCny: 1.5 }),
      show: (m) => shown.push(m),
    });
    expect(kit.specs.map((s) => s.name)).toEqual(['check_answer', 'make_video']);
    const [res] = await kit.run([{ callId: 'v', name: 'make_video', args: { topic: 'Explain uncle vs aunt' } }]);
    expect(res.output).toMatchObject({ started: true, taskId: 'v1' });
    expect(shown).toContainEqual(expect.objectContaining({ type: 'show', view: 'video', topic: 'Explain uncle vs aunt' }));
  });

  it('handles English fill-in answers, wrong letters, confirmation of uncertain speech, explicit word meaning, and answer+next cleanly', async () => {
    const fills: KeyedLesson = { id: 'fills', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '5', kind: 'fill', sentence: 'A: Can I have some water, please? B: ___', options: [], meaning: '请给我点水', prompt: '怎么回答？', answer: 'Sure, here you are.', accepted: ['Here you are.'] },
        { label: '14', kind: 'fill', sentence: 'A: Do you like apples? B: Yes, I ___.', options: [], meaning: '你喜欢苹果吗？', prompt: '横线上填什么？', answer: 'do' },
        { label: '15', kind: 'fill', sentence: 'Look and complete: sou___', options: [], meaning: '补全单词 soup', prompt: '少了哪个字母？', answer: 'p', accepted: ['soup'], evidence: 'soup' },
        { label: '17', kind: 'fill', sentence: 'Amy likes oranges. What fruit does Amy like? ___', options: [], meaning: 'Amy 喜欢什么水果？', prompt: '填什么？', answer: 'orange', evidence: 'Amy likes oranges' },
        { label: '18', kind: 'fill', sentence: 'Lucy washes her hands before dinner. What does Lucy do? ___', options: [], meaning: '露西晚饭前洗手。露西做什么？', prompt: '请回答？', answer: 'washes her hands', evidence: 'washes her hands' },
      ],
    })) };
    const saved: Array<[number, string]> = [];
    const kit = readingKit(fills, { onAnswer: (n, a) => saved.push([n, a]), autoNext: false });

    // Q5 polite dialogue reply in Chinese framing -> right, no "Do you understand?", invites next
    const r5 = kit.directAnswer?.('我觉得是 Sure, here you are', 1);
    expect(r5).toMatch(/Great job|right/i);
    expect(r5).toMatch(/Shall we do the next one/i);
    expect(r5).not.toMatch(/Do you understand/i);

    // Q14 Do / I do / Yes, I do
    for (const s of ['Do', 'I do', 'Yes, I do']) {
      expect(kit.directAnswer?.(s, 2)).toMatch(/Great job|right/i);
    }

    // Q15 P 对吗 / S O U P / soup / wrong letter b / uncertain bee
    for (const s of ['P 对吗', 'S O U P', 'soup']) {
      expect(kit.directAnswer?.(s, 3)).toMatch(/Great job|right/i);
    }
    const r15Wrong = kit.directAnswer?.('b 对吗', 3);
    expect(r15Wrong).toMatch(/Not quite|doesn't fit/i);
    expect(saved).toContainEqual([3, 'b']);

    const savedBeforeConfirm = saved.length;
    const r15Uncertain = kit.directAnswer?.('bee', 3);
    expect(r15Uncertain).toMatch(/Did you say|你是说/i);
    expect(saved.length).toBe(savedBeforeConfirm);

    // Q17 Orange / oranges
    expect(kit.directAnswer?.('Orange', 4)).toMatch(/Great job|right/i);
    expect(kit.directAnswer?.('oranges', 4)).toMatch(/Great job|right/i);

    // Q18 explicit meaning request "before 是什么意思" with guesses on both sides -> explains before first, never grades
    const helpReply = kit.guide?.('orange，before 是什么意思呀，apple', 5);
    expect(helpReply).toBeDefined();
    expect(helpReply).toContain('before');
    expect(helpReply).toContain('之前');
    expect(helpReply).not.toContain('washes her hands');
    expect(kit.directAnswer?.('orange，before 是什么意思呀，apple', 5)).toBeUndefined();

    // General 什么意思 / 意思呀 gets question meaning
    expect(kit.guide?.('什么意思', 5)).toContain('露西晚饭前洗手');
    expect(kit.guide?.('意思呀', 5)).toContain('露西晚饭前洗手');
  });

  it('advances once on final Yes to either completion prompt even with autoNext off, preserves intermediate teaching and bare Yes answers, handles rotated order and single/final items', () => {
    const q1 = q(1, ['Yes', 'No'], 'Yes');
    const q2 = q(2, ['cat', 'apple'], 'cat');
    const q3 = q(3, ['red', 'blue'], 'red');
    const multi: KeyedLesson = { id: 'm', subject: 'english', questions: [q1, q2, q3] };
    // Rotated order: [2, 3, 1]
    const kit = readingKit(multi, { autoNext: false, order: [2, 3, 1], focus: () => 2 });

    // Bare "Yes" on Q1 (yes/no exercise, awaiting answer) is NEVER autoAdvance
    expect(kit.autoAdvance?.('Yes', 1, 'What is your answer?')).toBeUndefined();

    // After right answer on Q2 -> no "Do you understand?", invites next, Yes advances to Q3 (rotated order!)
    const rightQ2 = kit.directAnswer?.('cat', 2);
    expect(rightQ2).not.toMatch(/Do you understand/i);
    expect(rightQ2).toMatch(/Shall we do the next one/i);
    for (const yes of ['Yes', 'yes.', '好', '耶下一题下一题']) {
      const k = readingKit(multi, { autoNext: false, order: [2, 3, 1] });
      k.directAnswer?.('cat', 2);
      const adv = k.autoAdvance?.(yes, 2, 'Great job! Shall we do the next one?');
      expect(adv?.nextN).toBe(3);
      expect(adv?.speak).toContain('Question 3');
    }

    // Completed explanation ending with "Do you understand?" (no remaining teaching) -> Yes advances to Q3
    const kDone = readingKit(multi, { autoNext: false, order: [2, 3, 1] });
    const advAfterUnderstand = kDone.autoAdvance?.('Yes', 2, 'Cat is a pet, so "cat" is right. Do you understand?');
    expect(advAfterUnderstand?.nextN).toBe(3);

    // Genuine intermediate teaching step (wrong answer on options question with options left to explain) -> Yes stays on Q2!
    const kTeach = readingKit(multi, { autoNext: false, order: [2, 3, 1] });
    kTeach.directAnswer?.('apple', 2);
    expect(kTeach.autoAdvance?.('Yes', 2, 'Not quite, "apple" is a fruit. Do you understand?')).toBeUndefined();

    // Final question in rotated order (Q1 is last in [2, 3, 1]) -> praise never invites next one
    const rightLast = kit.directAnswer?.('Yes', 1);
    expect(rightLast).toMatch(/Great job|right/i);
    expect(rightLast).not.toMatch(/Shall we do the next one|要做下一题/i);
    expect(rightLast).not.toMatch(/Do you understand/i);
    expect(kit.autoAdvance?.('Yes', 1, 'Great job!')).toBeUndefined();

    // Single-question lesson -> never invites next
    const single: KeyedLesson = { id: 's1', subject: 'english', questions: [q2] };
    const singleKit = readingKit(single, { autoNext: true });
    const singleReply = singleKit.directAnswer?.('cat', 2);
    expect(singleReply).not.toMatch(/Shall we do the next one|Do you understand/i);

    // "cat 下一题" grades cat AND advances once; clear skip "下一题" advances with no mistake
    const ansSaved: Array<[number, string]> = [];
    const kCombo = readingKit(multi, { autoNext: false, order: [2, 3, 1], onAnswer: (n, a) => ansSaved.push([n, a]) });
    const combo = kCombo.autoAdvance?.('cat 下一题', 2, 'What is your answer?');
    expect(combo?.nextN).toBe(3);
    expect(combo?.speak).toMatch(/Great job|right/i);
    expect(combo?.speak).toContain('Question 3');
    expect(ansSaved).toEqual([[2, 'cat']]);

    const skipSaved: Array<[number, string]> = [];
    const kSkip = readingKit(multi, { autoNext: false, order: [2, 3, 1], onAnswer: (n, a) => skipSaved.push([n, a]) });
    const skip = kSkip.autoAdvance?.('下一题', 2, 'What is your answer?');
    expect(skip?.nextN).toBe(3);
    expect(skipSaved).toEqual([]);
  });

  it('F9: routes pronunciation ("before 怎么读") separately from definition and refuses to grade or leak keys when check_answer receives a help question', async () => {
    const l: KeyedLesson = { id: 'f9', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '1', kind: 'choose', sentence: 'Lucy washes hands before dinner. Which one is a pet?', options: ['cat', 'apple'], meaning: '哪一个是宠物？', prompt: '选哪个？', answer: 'cat' },
      ],
    })) };
    const saved: Array<[number, string]> = [];
    const kit = readingKit(l, { onAnswer: (n, a) => saved.push([n, a]) });

    // Pronunciation must give reading/spelling guidance, NOT the definition "在……之前"
    const pron = kit.guide?.('before 怎么读', 1);
    expect(pron).toBeDefined();
    expect(pron).toContain('before');
    expect(pron).toMatch(/读|b-e-f-o-r-e/i);
    expect(pron).not.toContain('之前');

    // Calling check_answer with a help question must NOT grade it wrong or disclose correct_answer
    const [toolRes] = await kit.run([{ callId: 'h1', name: 'check_answer', args: { n: 1, answer: 'what does cat mean?' } }]);
    const out = toolRes.output as Record<string, unknown>;
    expect(out).toMatchObject({ checked: false, not_an_answer: true });
    expect(out).not.toHaveProperty('correct_answer');
    expect(out).not.toHaveProperty('right');
    expect(saved).toEqual([]);
  });
});
