import { describe, it, expect } from 'vitest';
import { explainPrompt, gradePrompt, practicePrompt, regradePrompt } from './prompts';

describe('prompts (ported from reference/prototype.html)', () => {
  it('grade prompt asks for JSON, read_confidence and the check spec', () => {
    const p = gradePrompt('auto');
    expect(p).toContain('read_confidence');
    expect(p).toContain('"kind":"arith"');
    expect(p).toContain('decide from the photo');
  });
  it('grade prompt offers word-problem skills, one skill per question, and a short new name when none fits', () => {
    const p = gradePrompt('math');
    expect(p).toContain('移多补少');
    expect(p).toContain('解决问题（应用题）');
    expect(p).toMatch(/same skill/);
    expect(p).toMatch(/none fits/);
  });
  it('grade prompt asks only for readings and marks: no explanations or hints (D27, speed)', () => {
    const p = gradePrompt('math');
    for (const f of ['explain_zh', 'explain_en', 'hint_zh', 'hint_en']) expect(p).not.toContain(f);
    for (const f of ['student_answer', 'correct_answer', 'is_correct', 'error_type', 'skill']) expect(p).toContain(f);
  });
  it('practice prompt targets the mistake when given', () => {
    const p = practicePrompt({ subject: 'math', skill: '20以内的进位加法', question: '8 + 5 =', student: '12', correct: '13' });
    expect(p).toContain('They just got this wrong: "8 + 5 ="');
  });
  it('a blank mistake reads as "left it blank"', () => {
    const p = practicePrompt({ subject: 'math', skill: '移多补少', mistakes: [{ question: 'Benny 给 Casey ___ 支飞镖', student: '', correct: '3' }] });
    expect(p).toContain('child left it blank, correct "3"');
  });
  it('practice prompt asks for a short printed tip with worked examples and one common mistake', () => {
    const p = practicePrompt({ subject: 'math', skill: '20以内的进位加法' });
    expect(p).toContain('"tip":{"zh"');
    expect(p).toMatch(/"examples"/);
    expect(p).toMatch(/"mistake"/);
  });
  it('T53c: a practice hint points to the next step and never gives the answer (25 of 36 hints did)', { meta: { guards: ['R30.3'] } }, () => {
    const p = practicePrompt({ subject: 'math', skill: '移多补少' });
    expect(p).toMatch(/"hint_zh":"one short question in Chinese that points to the next step, never the answer"/);
    expect(p).toMatch(/hint is shown after a wrong try.*never contains the answer.*finished calculation/);
  });
  it('G1a (R65): a tick on one printed choice is her answer, and the key is one printed choice, not the word\'s pinyin', { meta: { guards: ['R65.4'] } }, () => {
    const p = gradePrompt('chinese');
    expect(p).toMatch(/叔叔\(sū shū\)/);
    expect(p).toMatch(/tick \(✓\), circle or underline on one choice IS her answer/);
    expect(p).toMatch(/never all of them/);
    expect(p).toMatch(/correct_answer is exactly one printed choice \(shū, not the whole word's pinyin shū shu\)/);
  });
  it('G3 (R67): the character boxes of one blank are one item, named by the printed words next to it', { meta: { guards: ['R67.1'] } }, () => {
    const p = gradePrompt('chinese');
    expect(p).toMatch(/boxes \(田字格 \/ 方格\) that fill ONE blank are ONE item/);
    expect(p).toMatch(/"是东"/);
    expect(p).toMatch(/part names the blank by the printed words next to it \(前面___, ___面是北\)/);
    expect(p).toMatch(/blank by blank in printed order/);
  });
  it('G2 (R66): an unlettered 连线 uses the option text, and a top row / bottom row layout is left / right', { meta: { guards: ['R66.2'] } }, () => {
    const p = gradePrompt('chinese');
    expect(p).toMatch(/no letters.*selected and expected hold the option text verbatim/);
    expect(p).toMatch(/top row is the left column and the bottom row the options/);
    expect(p).toMatch(/options holds only the right \(or bottom\) column/);
  });
  it('B1 (R48): grading accepts an answer in the instruction\'s other language and lists it in accepted_answers', () => {
    const p = gradePrompt('auto');
    expect(p).toContain('accepted_answers');
    expect(p).toMatch(/size[^\n]*大小/);
    expect(p).toMatch(/Never list the other choices/);
  });
  it('B1 (R48): regrade sees the key and the accepted answers and accepts either language', { meta: { guards: ['R48.4'] } }, () => {
    const p = regradePrompt([{ n: 1, question: '图形是按照 ____ 分组的。', answer: '大小', correct_answer: 'size', accepted_answers: ['大小'] }]);
    expect(p).toContain('"accepted_answers":["大小"]');
    expect(p).toMatch(/either language/);
  });
  it('B3 (R49): grading keeps printed options per question and the instruction and knowledge boxes verbatim', () => {
    const p = gradePrompt('auto');
    expect(p).toMatch(/"options":\[/);
    expect(p).toMatch(/"notes":\[/);
    expect(p).toMatch(/知识点[^\n]*verbatim|verbatim[^\n]*知识点/);
  });
  it('review #3: a choice she answers by writing its letter is read as the letter she wrote', () => {
    expect(gradePrompt('auto')).toMatch(/writes a letter[^\n]*student_answer is that letter/);
  });
  it('B5b (R52): an explanation of a wrong answer starts with why it does not fit and what to watch, without the answer', { meta: { guards: ['R52.4'] } }, () => {
    const p = explainPrompt('english', [{ question: 'A: Where are you from? B: ___', student: 'I live in China.', correct: 'I am from Canada.' }]);
    expect(p).toMatch(/why her answer does not fit/);
    expect(p).toMatch(/one thing to watch/);
    expect(p).toMatch(/not a re-reading of the question/);
  });
  it('G1b (R64): regrade sees each item\'s position, part and options and echoes the position', { meta: { guards: ['R64.5'] } }, () => {
    const p = regradePrompt([{ i: 3, n: 2, part: '叔叔', question: '读生字选一选：叔叔', answer: 'shū', correct_answer: 'shū', options: ['sū', 'shū'] }]);
    expect(p).toContain('"i":3');
    expect(p).toContain('"options":["sū","shū"]');
    expect(p).toMatch(/with its i and n: \{"items":\[\{"i":0,"n":1,"is_correct"/);
    expect(p).toMatch(/one of the printed options/);
  });
  it('regrade prompt embeds the corrected answers', () => {
    expect(regradePrompt([{ n: 3, question: 'c_t', answer: 'cat' }])).toContain('"answer":"cat"');
  });
});

describe('grade prompt rules (2026-12-10 darts report)', () => {
  const p = gradePrompt('auto');
  it('one item per blank: formula and answer parts, with the equation check', () => {
    expect(p).toContain('"part"');
    expect(p).toContain('{"kind":"equation"}');
  });
  it('never guesses hidden questions and reports them in skipped', () => {
    expect(p).toContain('"skipped"');
    expect(p).toMatch(/do NOT guess/);
  });
  it('T52b (R6): a question cut by the photo edge is skipped even when its answer can still be read', { meta: { guards: ['R6.4'] } }, () => {
    expect(p).toMatch(/cut by the edge of the photo .*even if you can read/);
    expect(p).toMatch(/whole question, from its number to its answer/);
  });
  it('v0.6 live (R6): the cut-off rule comes first, before the longer v0.6 rules, and names the last row at the bottom edge', { meta: { guards: ['R57.1'] } }, () => {
    const rules = p.slice(p.indexOf('Rules:')).split('\n- ').slice(1);
    expect(rules[0]).toMatch(/^Only grade questions that are fully visible/);
    expect(rules[0]).toMatch(/last row[^.]*bottom edge[^.]*skipped/i);
  });
  it('v0.6 live (B3): notes never repeat the title', () => {
    expect(p).toMatch(/never the title/);
  });
  it('student_answer and correct_answer carry no notes', () => {
    expect(p).toMatch(/no notes/);
  });
});

describe('语文 prompts (D31, D32)', () => {
  it('auto detection includes chinese and the 语文 skills are offered', () => {
    const p = gradePrompt('auto');
    expect(p).toMatch(/math, chinese or english/);
    expect(p).toContain('"subject":"math"|"chinese"|"english"');
    expect(p).toContain('写字（笔画笔顺）');
  });
  it('grading keeps handwritten pinyin tone marks exactly and never adds a missing one', () => {
    const p = gradePrompt('chinese');
    expect(p).toMatch(/tone mark/);
    expect(p).toMatch(/missing tone/i);
    expect(p).toMatch(/wrong character/i);
  });
  it('explanations teach how to write a character and how to spell pinyin', () => {
    const p = explainPrompt('chinese', [{ question: '看拼音写汉字 shù', student: '村', correct: '树' }]);
    expect(p).toMatch(/结构/);
    expect(p).toMatch(/偏旁/);
    expect(p).toMatch(/笔顺/);
    expect(p).toMatch(/声母/);
    expect(p).toMatch(/标调/);
    expect(p).not.toContain('explain_en');
  });
  it('T53d: an explanation that crosses ten teaches 凑十法 / 破十法 through 10, not counting one by one', { meta: { guards: ['R32.1'] } }, () => {
    const p = explainPrompt('math', [{ question: '10 ○ 5 + 6', student: '>', correct: '<' }]);
    expect(p).toMatch(/凑十法/);
    expect(p).toMatch(/破十法/);
    expect(p).toContain('8 + 2 = 10');
    expect(p).toContain('10 - 7 = 3');
    expect(p).toMatch(/never by counting one by one/);
    expect(p).toMatch(/missing number.*through 10/);
    // one small step per sentence: comma-joined examples were copied into 31-46 character sentences (live run b45b6ef)
    expect(p).toContain('8 + 2 = 10。10 + 2 = 12。');
    expect(p).toMatch(/each step its own short sentence/);
  });
  it('语文 practice uses 3 choices with the Chinese question as the main line', () => {
    const p = practicePrompt({ subject: 'chinese', skill: '声调' });
    expect(p).toMatch(/For 语文 questions give 3 short choices/);
  });
});

describe('worksheet instructions and matching coverage', () => {
  it('reads the instruction and worked example before selecting an answer form', () => {
    const p = gradePrompt('math');
    expect(p).toMatch(/Read the instruction and worked example first/);
    expect(p).toContain('"kind":"representation"');
    expect(p).toContain('tens_ones');
    expect(p).not.toMatch(/7\+7|15的前一个数|toys you can build with/);
  });
  it('requires every matching row and verbatim right-column options in printed order', () => {
    const p = gradePrompt('english');
    expect(p).toContain('"matching"');
    expect(p).toMatch(/every left row/);
    expect(p).toMatch(/verbatim.*printed order/);
    expect(p).toMatch(/do not skip a whole matching section/);
  });
});

it('F5 (R59): an explanation of an options question goes through every other option, its meaning and why it does not fit', { meta: { guards: ['R59.6'] } }, () => {
  const p = explainPrompt('english', [{ question: 'Where are you from?', student: 'I live in China.', correct: 'I am from Canada.', options: ['I am from Canada.', 'I live in China.', 'I am in the U.K.'] }]);
  expect(p).toContain('"options":["I am from Canada.","I live in China.","I am in the U.K."]');
  expect(p).toMatch(/every other option.*what it means.*why it does not fit/);
});

describe('R94: English worksheet prompts forbid Chinese, allow no-options questions, and prioritize parent requirements', () => {
  it('R94: English practice prompt forbids Chinese and does not force 3 choices on every question', { meta: { guards: ['R94.4'] } }, () => {
    const p = practicePrompt({ subject: 'english', skill: 'Food' });
    expect(p).not.toContain('For English questions give 3 short choices');
    expect(p).not.toContain('q_zh a Chinese helper line');
    expect(p).toMatch(/NO Chinese/i);
    expect(p).toMatch(/"q_zh":""/);
    expect(p).toMatch(/"choices":\s*\[\]/);
  });
  it('R94: parent requirements appear with override precedence and explicit checklist items', () => {
    const req = '1. no more Chinese in the worksheet 2. Diversify the questions, to include 1) filling blanks - with or without options provided 2) dialogue - without or without options provided 3) Reading 4) spelling';
    const p = practicePrompt({ subject: 'english', skill: 'Food', requirements: req });
    expect(p).toContain(req);
    expect(p).toMatch(/OVERRIDE/i);
    expect(p).toMatch(/dialogue/i);
    expect(p).toMatch(/reading/i);
    expect(p).toMatch(/spelling/i);
    expect(p.indexOf('MANDATORY PARENT REQUIREMENTS')).toBeGreaterThan(p.indexOf('Return ONLY JSON'));
  });
});
