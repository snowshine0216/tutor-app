import { describe, expect, it } from 'vitest';
import { readingKit } from './reading';
import { parseLesson, type KeyedLesson } from '../../brain/reading';

const q = (n: number, options: string[], answer: string) => ({ n, sentence: `Question ${n}`, options, keywords: [], meaning: 'm', prompt: '?', answer, check: { kind: 'none' as const } });
const lesson: KeyedLesson = { id: 'r', subject: 'english', questions: [q(1, ['sister', 'grandfather', 'uncle'], 'grandfather'), q(2, ['aunt', 'uncle'], 'aunt'), q(3, [], '')] };
const run = async (args: Record<string, unknown>, name = 'check_answer') =>
  (await readingKit(lesson, { judgeAnswers: true }).run([{ callId: 'c', name, args }]))[0].output as Record<string, unknown>;

describe('readingKit (D69: 拍照读题 voice checks her answer by code)', () => {
  it('declares check_answer and get_method', () => {
    expect(readingKit(lesson, { judgeAnswers: true }).specs.map((s) => s.name)).toEqual(['check_answer', 'get_method']);
  });
  it('marks her answer against the key of the question she is on', { meta: { guards: ['R73.3'] } }, async () => {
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
  it('R76 (D71): a teacher-right 太阳 on a 语文 fill-in is never marked wrong against the model\'s 时间', { meta: { guards: ['R76.5'] } }, async () => {
    const yuwen: KeyedLesson = { id: 'y', ...parseLesson(JSON.stringify({ subject: 'chinese', questions: [{
      n: 4, label: '4(1)', sentence: '“明、晚、昨、春”都含有“日”字，意思都和___有关。', options: [], keywords: [], kind: 'fill',
      meaning: '日字旁的字和什么有关', prompt: '你觉得是什么？', answer: '时间',
    }] })) };
    const out = (await readingKit(yuwen, { judgeAnswers: true }).run([{ callId: 'c', name: 'check_answer', args: { n: 1, answer: '太阳' } }]))[0].output;
    expect(out).toMatchObject({ checked: false });
    expect(String((out as Record<string, unknown>).next)).toMatch(/填空[^\n]*不要说对或错[^\n]*怎么想/);
  });
  it('D71: n is the position, not the paper label', () => {
    expect(JSON.stringify(readingKit(lesson, { judgeAnswers: true }).specs[0].parameters)).toMatch(/第几道[^"]*不是 label/);
  });
  it('directAnswer responds concisely (<=2 sentences) when she says a bare option like "Yes, I am" without "对吗"', { meta: { guards: ['R89.1'] } }, () => {
    const q5 = q(5, ["No, he isn't.", 'Yes, he is.', 'Yes, I am.'], "No, he isn't.");
    const l: KeyedLesson = { id: 'e', subject: 'english', questions: [q5] };
    const saved: Array<[number, string]> = [];
    const kit = readingKit(l, { judgeAnswers: true, onAnswer: (n, answer) => saved.push([n, answer]) });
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
    const kit = readingKit(l, { judgeAnswers: true, autoNext: true, focus: () => 5 });
    expect(kit.specs.map((s) => s.name)).toEqual(['check_answer', 'get_method', 'next_question']);
    expect(kit.autoAdvance?.('Yes, I am', 5, 'Great job! Shall we do the next one?')).toBeUndefined();
    expect(kit.autoAdvance?.('Yes', 5, 'What is your answer?')).toBeUndefined();
    kit.noteBotTurn('Great job! Shall we do the next one?', 5);
    const adv = kit.autoAdvance?.('Yes', 5, 'Great job! Shall we do the next one?');
    expect(adv?.nextN).toBe(6);
    expect(adv?.speak).toContain('Question 6');
  });
  it('exposes make_video tool when video option is enabled and emits show video event', async () => {
    const shown: object[] = [];
    const kit = readingKit(lesson, { judgeAnswers: true,
      video: async () => ({ taskId: 'v1', status: 'PENDING', estimateCny: 1.5 }),
      show: (m) => shown.push(m),
    });
    expect(kit.specs.map((s) => s.name)).toEqual(['check_answer', 'get_method', 'make_video']);
    const [res] = await kit.run([{ callId: 'v', name: 'make_video', args: { topic: 'Explain uncle vs aunt' } }]);
    expect(res.output).toMatchObject({ started: true, taskId: 'v1' });
    expect(shown).toContainEqual(expect.objectContaining({ type: 'show', view: 'video', topic: 'Explain uncle vs aunt' }));
  });

  it('handles English fill-in answers, wrong letters, confirmation of uncertain speech, explicit word meaning, and answer+next cleanly', { meta: { guards: ['R124.2', 'R125.2'] } }, async () => {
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
    const kit = readingKit(fills, { judgeAnswers: true, onAnswer: (n, a) => saved.push([n, a]), autoNext: false });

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
    expect(r15Wrong).toBe('The blank is the letter "B". Right?');
    expect(saved).not.toContainEqual([3, 'b']);

    const savedBeforeConfirm = saved.length;
    const r15Uncertain = kit.directAnswer?.('bee', 3);
    expect(r15Uncertain).toBe('The blank is the letter "B". Right?');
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

  it('advances once on final Yes to either completion prompt even with autoNext off, preserves intermediate teaching and bare Yes answers, handles rotated order and single/final items', { meta: { guards: ['R126.1'] } }, () => {
    const q1 = q(1, ['Yes', 'No'], 'Yes');
    const q2 = q(2, ['cat', 'apple'], 'cat');
    const q3 = q(3, ['red', 'blue'], 'red');
    const multi: KeyedLesson = { id: 'm', subject: 'english', questions: [q1, q2, q3] };
    // Rotated order: [2, 3, 1]
    const kit = readingKit(multi, { judgeAnswers: true, autoNext: false, order: [2, 3, 1], focus: () => 2 });

    // Bare "Yes" on Q1 (yes/no exercise, awaiting answer) is NEVER autoAdvance
    expect(kit.autoAdvance?.('Yes', 1, 'What is your answer?')).toBeUndefined();

    // After right answer on Q2 -> no "Do you understand?", invites next, Yes advances to Q3 (rotated order!)
    const rightQ2 = kit.directAnswer?.('cat', 2);
    expect(rightQ2).not.toMatch(/Do you understand/i);
    expect(rightQ2).toMatch(/Shall we do the next one/i);
    for (const yes of ['Yes', 'yes.', '好', '耶下一题下一题']) {
      const k = readingKit(multi, { judgeAnswers: true, autoNext: false, order: [2, 3, 1] });
      k.directAnswer?.('cat', 2);
      const adv = k.autoAdvance?.(yes, 2, 'Great job! Shall we do the next one?');
      expect(adv?.nextN).toBe(3);
      expect(adv?.speak).toContain('Question 3');
    }

    // Completed explanation ending with "Do you understand?" (no remaining teaching) -> Yes advances to Q3
    const kDone = readingKit(multi, { judgeAnswers: true, autoNext: false, order: [2, 3, 1] });
    kDone.noteBotTurn('Cat is a pet, so "cat" is right. Do you understand?', 2);
    const advAfterUnderstand = kDone.autoAdvance?.('Yes', 2, 'Cat is a pet, so "cat" is right. Do you understand?');
    expect(advAfterUnderstand?.nextN).toBe(3);

    // Genuine intermediate teaching step (wrong answer on options question with options left to explain) -> Yes stays on Q2!
    const kTeach = readingKit(multi, { judgeAnswers: true, autoNext: false, order: [2, 3, 1] });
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
    const singleKit = readingKit(single, { judgeAnswers: true, autoNext: true });
    const singleReply = singleKit.directAnswer?.('cat', 2);
    expect(singleReply).not.toMatch(/Shall we do the next one|Do you understand/i);

    // "cat 下一题" grades cat AND advances once; clear skip "下一题" advances with no mistake
    const ansSaved: Array<[number, string]> = [];
    const kCombo = readingKit(multi, { judgeAnswers: true, autoNext: false, order: [2, 3, 1], onAnswer: (n, a) => ansSaved.push([n, a]) });
    const combo = kCombo.autoAdvance?.('cat 下一题', 2, 'What is your answer?');
    expect(combo?.nextN).toBe(3);
    expect(combo?.speak).toMatch(/Great job|right/i);
    expect(combo?.speak).toContain('Question 3');
    expect(ansSaved).toEqual([[2, 'cat']]);

    const skipSaved: Array<[number, string]> = [];
    const kSkip = readingKit(multi, { judgeAnswers: true, autoNext: false, order: [2, 3, 1], onAnswer: (n, a) => skipSaved.push([n, a]) });
    const skip = kSkip.autoAdvance?.('下一题', 2, 'What is your answer?');
    expect(skip?.nextN).toBe(3);
    expect(skipSaved).toEqual([]);
  });

  it('F9: routes pronunciation ("before 怎么读") separately from definition and refuses to grade or leak keys when check_answer receives a help question', { meta: { guards: ['R133.2'] } }, async () => {
    const l: KeyedLesson = { id: 'f9', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '1', kind: 'choose', sentence: 'Lucy washes hands before dinner. Which one is a pet?', options: ['cat', 'apple'], meaning: '哪一个是宠物？', prompt: '选哪个？', answer: 'cat' },
      ],
    })) };
    const saved: Array<[number, string]> = [];
    const kit = readingKit(l, { judgeAnswers: true, onAnswer: (n, a) => saved.push([n, a]) });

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

  it('F2/F3/F4/F9 review counterexamples: help Do-you-understand never skips unanswered Yes/No, check_answer blocks echoes/nav/missing-n, next_question blocks duplicate/premature calls, last-item answer+next writes once, and what-does-it-mean uses GENERAL_MEANING', { meta: { guards: ['R134.2'] } }, async () => {
    const l: KeyedLesson = { id: 'rev', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '1', kind: 'choose', sentence: 'Is Grandpa in the garden?', options: ['Yes', 'No'], meaning: '爷爷在花园里吗？', prompt: '选哪个？', answer: 'Yes' },
        { label: '2', kind: 'fill', sentence: 'Mia likes oranges. What fruit does Mia like? ____', options: [], meaning: '米娅喜欢什么水果？', prompt: '填什么？', answer: 'orange', evidence: 'Mia likes oranges' },
        { label: '3', kind: 'fill', sentence: 'Do you like pears? Yes, I ___.', options: [], meaning: '你喜欢梨吗？', prompt: '填什么？', answer: 'do' },
      ],
    })) };
    let cur = 1;
    const saved: Array<[number, string]> = [];
    const shown: object[] = [];
    const kit = readingKit(l, { judgeAnswers: true,
      autoNext: true,
      focus: () => cur,
      onAdvance: (n) => { cur = n; },
      onAnswer: (n, a) => saved.push([n, a]),
      show: (m) => shown.push(m),
    });

    // F4: Help turn ending in "Do you understand?" before answering Q1 must NOT skip Q1 on "Yes"
    expect(kit.resolveTurn('I do not understand.', 1, '')).toEqual({ kind: 'continue' });
    kit.noteBotTurn('It asks if Grandpa is in the garden. Do you understand?', 1);
    const yesOnQ1 = kit.resolveTurn('Yes', 1, 'It asks if Grandpa is in the garden. Do you understand?');
    expect(yesOnQ1.kind).toBe('reply');
    expect(yesOnQ1.kind === 'reply' && yesOnQ1.speak).toMatch(/Great job/i);
    expect(saved).toEqual([[1, 'Yes']]);

    // F4: next_question in parallel batch moves once and updates cur to 2 (duplicate ignored)
    const batch = await kit.run([
      { callId: 'n1', name: 'next_question', args: {} },
      { callId: 'n2', name: 'next_question', args: {} },
    ]);
    expect(batch[0].output).toMatchObject({ moved: true, n: 2 });
    expect(batch[1].output).toMatchObject({ moved: false });
    expect(cur).toBe(2);
    expect(shown.filter((m) => (m as { view?: string }).view === 'nextQuestion')).toHaveLength(1);

    // F4: check_answer with omitted n while focused on Q2 is rejected as stale (no write)
    const [missingN] = await kit.run([{ callId: 'm1', name: 'check_answer', args: { answer: 'orange' } }]);
    expect(missingN.output).toMatchObject({ checked: false, stale: true });

    // F3/F9: check_answer with navigation/echo ("Yes.", "skip", "Do you like pears?") refuses to grade or leak correct_answer
    for (const [n, answer] of [[2, 'Yes.'], [2, 'skip'], [3, 'Do you like pears?']] as const) {
      cur = n;
      const [res] = await kit.run([{ callId: `bad-${n}-${answer}`, name: 'check_answer', args: { n, answer } }]);
      const out = res.output as Record<string, unknown>;
      expect(out).toMatchObject({ checked: false });
      expect(out).not.toHaveProperty('correct_answer');
      expect(out).not.toHaveProperty('right');
    }
    expect(saved).toEqual([[1, 'Yes']]);

    // F2: Confirmed negation ("I do not." -> "Yes.") on Q3 must NOT praise as right
    cur = 3;
    const negAsk = kit.resolveTurn('I do not.', 3, '');
    expect(negAsk.kind).toBe('reply');
    expect(negAsk.kind === 'reply' && negAsk.speak).toMatch(/Did you say/i);
    const negConf = kit.resolveTurn('Yes.', 3, '');
    expect(negConf.kind).toBe('reply');
    expect(negConf.kind === 'reply' && negConf.speak).toMatch(/Not quite/i);
    expect(negConf.kind === 'reply' && negConf.speak).not.toMatch(/Great job/i);

    // F9: "what does it mean?" falls through to GENERAL_MEANING; "how do you read this word?" does not spell "this"
    expect(kit.guide('what does it mean?', 3)).toContain('你喜欢梨吗？');
    expect(kit.guide('how do you read this word?', 3)).toBeUndefined();

    // F3: Last-question "Orange 下一题" and "apple 下一题" call onAnswer once and return a controlled reply
    const single: KeyedLesson = { id: 'one', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '1', kind: 'fill', sentence: 'Mia likes oranges. What fruit does Mia like? ____', options: [], meaning: '米娅喜欢什么水果？', prompt: '填什么？', answer: 'orange', evidence: 'Mia likes oranges' },
      ],
    })) };
    const lastSaved: Array<[number, string]> = [];
    const lastKit = readingKit(single, { judgeAnswers: true, onAnswer: (n, a) => lastSaved.push([n, a]) });
    const rightLast = lastKit.resolveTurn('Orange 下一题', 1, '');
    expect(rightLast.kind).toBe('reply');
    expect(rightLast.kind === 'reply' && rightLast.speak).toMatch(/Great job/i);
    expect(lastSaved).toEqual([[1, 'orange']]);

    const wrongSaved: Array<[number, string]> = [];
    const wrongKit = readingKit(single, { judgeAnswers: true, onAnswer: (n, a) => wrongSaved.push([n, a]) });
    const wrongLast = wrongKit.resolveTurn('apple 下一题', 1, '');
    expect(wrongLast.kind).toBe('reply');
    expect(wrongLast.kind === 'reply' && wrongLast.speak).toMatch(/Not quite/i);
    expect(wrongSaved).toEqual([[1, 'apple']]);
  });

  it('Cycle 2 F2/F3/F4 counterexamples: labelled Yes/No check_answer, wrong-option intermediate teaching preserved across noteBotTurn, ambiguous confirm asks to pick one, and duplicate final returns ignore', { meta: { guards: ['R135.2'] } }, async () => {
    const l: KeyedLesson = { id: 'c2', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '1', kind: 'choose', sentence: 'Is Grandpa in the garden?', options: ['A. Yes', 'B. No'], meaning: '爷爷在花园里吗？', prompt: '选哪个？', answer: 'A. Yes' },
        { label: '2', kind: 'fill', sentence: 'Write the missing letter. s o u ____ .', options: [], meaning: '补全单词 soup', prompt: '缺哪个字母？', answer: 'p' },
      ],
    })) };
    let cur = 1;
    const saved: Array<[number, string]> = [];
    const kit = readingKit(l, { judgeAnswers: true, autoNext: true, focus: () => cur, onAdvance: (n) => { cur = n; }, onAnswer: (n, a) => saved.push([n, a]) });

    // F4: labelled option check_answer({ n: 1, answer: 'Yes' }) on ['A. Yes', 'B. No'] must grade, not reject as not_an_answer
    const [yesRes] = await kit.run([{ callId: 'c-yes', name: 'check_answer', args: { n: 1, answer: 'Yes' } }]);
    expect(yesRes.output).toMatchObject({ checked: true, right: true, her_answer: 'A. Yes' });

    // F4: wrong option via check_answer -> noteBotTurn(first explanation) -> child's first "Yes" stays on Q1 for remaining teaching!
    const kitTeach = readingKit(l, { judgeAnswers: true, autoNext: true, focus: () => 1 });
    const [noRes] = await kitTeach.run([{ callId: 'c-no', name: 'check_answer', args: { n: 1, answer: 'No' } }]);
    expect(noRes.output).toMatchObject({ checked: true, right: false });
    kitTeach.noteBotTurn('Not quite, "B. No" doesn\'t fit here. Do you understand?', 1);
    const firstYes = kitTeach.resolveTurn('Yes', 1, 'Not quite, "B. No" doesn\'t fit here. Do you understand?');
    expect(firstYes).toEqual({ kind: 'continue' });
    // After second/final explanation ends, NEXT "Yes" advances to Q2
    kitTeach.noteBotTurn('A. Yes fits because Grandpa is in the garden. Do you understand?', 1);
    const secondYes = kitTeach.resolveTurn('Yes', 1, 'A. Yes fits because Grandpa is in the garden. Do you understand?');
    expect(secondYes).toMatchObject({ kind: 'advance', nextN: 2 });

    // F3: duplicate final "Yes." immediately after advance returns { kind: 'ignore' } (not 'continue')
    const dupYes = kitTeach.resolveTurn('Yes', 2, '');
    expect(dupYes).toEqual({ kind: 'ignore' });

    // F2: competing guesses ("p or b") -> "Yes." must NOT praise as right or write a mistake; asks to choose one
    const savedC2: Array<[number, string]> = [];
    const kitAmb = readingKit(l, { judgeAnswers: true, onAnswer: (n, a) => savedC2.push([n, a]) });
    const amb1 = kitAmb.resolveTurn('p or b', 2, '');
    expect(amb1.kind).toBe('reply');
    const amb2 = kitAmb.resolveTurn('Yes.', 2, '');
    expect(amb2.kind).toBe('reply');
    expect(amb2.kind === 'reply' && amb2.speak).not.toMatch(/Great job/i);
    expect(savedC2).toEqual([]);
  });

  it('Cycle 3 D1/D2/D5/D7 counterexamples: finished Yes/No never writes a miss, awaiting_teaching No re-explains without grading, recentAdvance is one-shot, and completed questions reject late check_answer', { meta: { guards: ['R136.2'] } }, async () => {
    const single: KeyedLesson = { id: 'c3-one', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '1', kind: 'choose', sentence: 'Is Grandpa in the garden?', options: ['A. Yes', 'B. No'], meaning: '爷爷在花园里吗？', prompt: '选哪个？', answer: 'A. Yes' },
      ],
    })) };
    const saved1: Array<[number, string]> = [];
    const kit1 = readingKit(single, { judgeAnswers: true, onAnswer: (n, a) => saved1.push([n, a]) });
    // D1: After right answer on final Yes/No question (phase: finished), saying "No" must NOT re-grade or write a miss
    expect(kit1.resolveTurn('Yes', 1, '')).toMatchObject({ kind: 'reply' });
    expect(saved1).toEqual([[1, 'A. Yes']]);
    const afterDone = kit1.resolveTurn('No', 1, '');
    expect(afterDone.kind).toBe('reply');
    expect(afterDone.kind === 'reply' && afterDone.speak).not.toMatch(/Not quite/i);
    expect(saved1).toEqual([[1, 'A. Yes']]);
    // D7: Late check_answer on already-finished question is refused with zero write
    const [lateTool] = await kit1.run([{ callId: 'late-1', name: 'check_answer', args: { n: 1, answer: 'No' } }]);
    expect(lateTool.output).toMatchObject({ checked: false, not_an_answer: true });
    expect(saved1).toEqual([[1, 'A. Yes']]);

    // D2: In awaiting_teaching (after wrong option on ['A. Yes', 'B. No'] where key is B. No), saying "No" ("don't understand") stays for re-explanation and never falsely praises "No"
    const keyNo: KeyedLesson = { id: 'c3-no', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '1', kind: 'choose', sentence: 'Is Grandpa in the garden?', options: ['A. Yes', 'B. No'], meaning: '爷爷在花园里吗？', prompt: '选哪个？', answer: 'B. No' },
      ],
    })) };
    const saved2: Array<[number, string]> = [];
    const kit2 = readingKit(keyNo, { judgeAnswers: true, onAnswer: (n, a) => saved2.push([n, a]) });
    kit2.resolveTurn('Yes', 1, '');
    expect(saved2).toEqual([[1, 'A. Yes']]);
    expect(kit2.resolveTurn('No', 1, 'Not quite. Do you understand?')).toEqual({ kind: 'continue' });
    expect(saved2).toEqual([[1, 'A. Yes']]);

    // D5: recentAdvance is one-shot so a second barge-in "Yes" on Yes/No Q2 is graded rather than permanently swallowed
    const two: KeyedLesson = { id: 'c3-two', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '1', kind: 'fill', sentence: 'Mia likes oranges. What fruit does Mia like? ____', options: [], meaning: '喜欢什么水果？', prompt: '填什么？', answer: 'orange', evidence: 'Mia likes oranges' },
        { label: '2', kind: 'choose', sentence: 'Is Grandpa in the garden?', options: ['A. Yes', 'B. No'], meaning: '爷爷在花园里吗？', prompt: '选哪个？', answer: 'A. Yes' },
      ],
    })) };
    const kit3 = readingKit(two, { judgeAnswers: true, autoNext: true });
    kit3.resolveTurn('Orange', 1, '');
    expect(kit3.resolveTurn('Yes', 1, '')).toMatchObject({ kind: 'advance', nextN: 2 });
    expect(kit3.resolveTurn('Yes', 2, '')).toEqual({ kind: 'ignore' });
    const bargeInYes = kit3.resolveTurn('Yes', 2, '');
    expect(bargeInYes.kind).toBe('reply');
    expect(bargeInYes.kind === 'reply' && bargeInYes.speak).toMatch(/Great job/i);
  });
});
