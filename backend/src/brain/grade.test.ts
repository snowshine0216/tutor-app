import { describe, it, expect } from 'vitest';
import { gradePhoto, regrade } from './grade';
import { needsConfirm } from '@tutor/shared';
import { fakeProvider } from './fake';
import type { UsageRow } from '../usage/ledger';

const reply = (items: object[]) => JSON.stringify({ subject: 'math', title: '加法', items });
const wrongVerdict = { n: 1, question: '8 + 5 =', student_answer: '12', read_confidence: 0.9, correct_answer: '12', is_correct: true, check: { kind: 'arith', expr: '8+5' } };
const deps = (provider: ReturnType<typeof fakeProvider>, rows: UsageRow[] = []) => ({
  provider, effort: 'low' as const, record: (r: UsageRow) => { rows.push(r); }, now: () => new Date('2026-12-12T02:00:00Z'),
});
const photo = { mime: 'image/jpeg', base64: 'AAA' };

describe('gradePhoto', () => {
  it('the calculator overrides a wrong AI verdict', async () => {
    const out = await gradePhoto(deps(fakeProvider([reply([wrongVerdict])])), { image: photo, subject: 'auto' });
    expect(out.items[0]).toMatchObject({ is_correct: false, correct_answer: '13', calcFixed: true });
  });
  it('sends the photo and the effort to the provider', async () => {
    const p = fakeProvider([reply([wrongVerdict])]);
    await gradePhoto(deps(p), { image: photo, subject: 'math' });
    expect(p.calls[0]).toMatchObject({ images: [photo], effort: 'low' });
  });
  it('writes one usage row per call with cost and a worksheet id', async () => {
    const rows: UsageRow[] = [];
    const out = await gradePhoto(deps(fakeProvider([reply([wrongVerdict])]), rows), { image: photo, subject: 'auto' });
    expect(rows).toEqual([expect.objectContaining({
      kind: 'brain', provider: 'deepseek', model: 'deepseek-flash', effort: 'low', purpose: 'grade',
      inputTokens: 1000, outputTokens: 500, cost: 0.00045, currency: 'USD', ok: true, ref: out.worksheetId, latencyMs: 1234,
    })]);
  });
  it('the usage row keeps the full prompt, the reply and the saved photo name for the trace page', async () => {
    const rows: UsageRow[] = [];
    const d = { ...deps(fakeProvider([reply([wrongVerdict])]), rows), keepImage: () => 'abc.jpg' };
    await gradePhoto(d, { image: photo, subject: 'math' });
    expect(rows[0].meta).toMatchObject({ prompt: expect.stringContaining('Grade 1'), images: ['abc.jpg'], reply: expect.stringContaining('加法') });
  });
  it('a failed call still keeps the prompt', async () => {
    const rows: UsageRow[] = [];
    await gradePhoto(deps(fakeProvider([new Error('boom')]), rows), { image: photo, subject: 'math' }).catch(() => undefined);
    expect(rows[0].meta).toMatchObject({ prompt: expect.any(String), images: [] });
  });
  it('retries once on invalid JSON (DeepSeek returns blanks), then succeeds', async () => {
    const rows: UsageRow[] = [];
    const out = await gradePhoto(deps(fakeProvider(['   ', reply([wrongVerdict])]), rows), { image: photo, subject: 'auto' });
    expect(out.items).toHaveLength(1);
    expect(rows).toHaveLength(2);
  });
  it('gives a friendly error after two bad replies', async () => {
    await expect(gradePhoto(deps(fakeProvider(['nope', 'still nope'])), { image: photo, subject: 'auto' }))
      .rejects.toMatchObject({ code: 'unreadable' });
  });
  it('records a failed row and a friendly error when the provider throws', async () => {
    const rows: UsageRow[] = [];
    await expect(gradePhoto(deps(fakeProvider([new Error('429 busy')]), rows), { image: photo, subject: 'auto' }))
      .rejects.toMatchObject({ code: 'provider_error' });
    expect(rows[0]).toMatchObject({ ok: false, error: '429 busy', cost: 0 });
  });
  it('a failed call is logged in its model\'s currency, so Lab sums never mislabel ¥ as $', async () => {
    const rows: UsageRow[] = [];
    await expect(gradePhoto(deps(fakeProvider([new Error('500')], 'qwen3.8-flash'), rows), { image: photo, subject: 'auto' })).rejects.toBeTruthy();
    expect(rows[0]).toMatchObject({ ok: false, currency: 'CNY' });
  });
  it('passes the skipped notes through and grades the formula step on its own', { meta: { guards: ['R6.1'] } }, async () => {
    const raw = JSON.stringify({ subject: 'math', title: '应用题', skipped: ['第2题右边没拍全'], items: [
      { n: 1, part: '算式', question: 'q', student_answer: '19-7=12', correct_answer: '19-7=12', is_correct: true, check: { kind: 'equation' } },
      { n: 1, part: '答', question: 'q', student_answer: '', correct_answer: '3', is_correct: false, check: { kind: 'arith', expr: '(12-6)/2' } },
    ] });
    const out = await gradePhoto(deps(fakeProvider([raw])), { image: photo, subject: 'math' });
    expect(out.skipped).toEqual(['第2题右边没拍全']);
    expect(out.items[0]).toMatchObject({ part: '算式', is_correct: true });
    expect(out.items[1]).toMatchObject({ part: '答', is_correct: false, error_type: 'blank', correct_answer: '3' });
  });
  it('B3 (R49): passes the sheet notes and each question\'s options through', { meta: { guards: ['R49.2'] } }, async () => {
    const r = JSON.stringify({ subject: 'english', title: 'My school', notes: ['解题方法提示: Where do you live? → I live in …'], items: [{ n: 3, question: 'It is round. You can throw it. What is this?', options: ['A hoop.', 'A shelf.', 'A marker.'], student_answer: 'A hoop.', correct_answer: 'A hoop.', is_correct: true, check: { kind: 'none' } }] });
    const out = await gradePhoto(deps(fakeProvider([r])), { image: photo, subject: 'auto' });
    expect(out.notes).toEqual(['解题方法提示: Where do you live? → I live in …']);
    expect(out.items[0].options).toEqual(['A hoop.', 'A shelf.', 'A marker.']);
  });
  it('every step of one question gets the first step\'s skill', () => {
    const steps = [
      { n: 1, part: '算式', question: 'q', student_answer: '19-7=12', correct_answer: '19-7=12', is_correct: true, check: { kind: 'equation' }, skill: '移多补少' },
      { n: 1, part: '答', question: 'q', student_answer: '3', correct_answer: '3', is_correct: true, check: { kind: 'none' }, skill: '20以内的退位减法' },
      { n: 2, question: 'r', student_answer: '5', correct_answer: '5', is_correct: true, check: { kind: 'none' }, skill: '11～20的认识' },
    ];
    return gradePhoto(deps(fakeProvider([reply(steps)])), { image: photo, subject: 'math' }).then((out) => {
      expect(out.items.map((x) => x.skill)).toEqual(['移多补少', '移多补少', '11～20的认识']);
    });
  });
  it('a later section that restarts at "1." keeps its own skills (only parts of one question are joined)', async () => {
    const items = [
      { n: 1, question: '8+5=', student_answer: '13', correct_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' }, skill: '20以内的进位加法' },
      { n: 1, question: '应用题', student_answer: '3', correct_answer: '3', is_correct: true, check: { kind: 'none' }, skill: '移多补少' },
    ];
    const out = await gradePhoto(deps(fakeProvider([reply(items)])), { image: photo, subject: 'math' });
    expect(out.items.map((x) => x.skill)).toEqual(['20以内的进位加法', '移多补少']);
  });
  it('an old cached reply without skipped still works', async () => {
    const cache = { get: () => ({ subject: 'math', title: 't', items: [wrongVerdict] }), put: () => {}, stats: () => ({ entries: 1, hits: 1 }), clear: () => 0 } as never;
    const out = await gradePhoto(deps(fakeProvider([])), { image: photo, subject: 'math', cache });
    expect(out.skipped).toEqual([]);
  });
  it('an empty worksheet is a friendly error', async () => {
    await expect(gradePhoto(deps(fakeProvider([reply([])])), { image: photo, subject: 'auto' })).rejects.toMatchObject({ code: 'no_items' });
  });
});

describe('regrade', () => {
  it('re-marks corrected non-math readings by number', async () => {
    const p = fakeProvider(['{"items":[{"n":2,"is_correct":true,"correct_answer":"cat","error_type":"none"}]}']);
    const out = await regrade(deps(p), { items: [{ n: 2, question: 'c _ t', answer: 'cat' }], worksheetId: 'w1' });
    expect(out).toEqual([{ n: 2, is_correct: true, correct_answer: 'cat', error_type: '' }]);
  });
  it('G1b (R64): each result carries the position it was sent with, echoed or taken from the reply order', { meta: { guards: ['R64.3'] } }, async () => {
    const p = fakeProvider(['{"items":[{"i":4,"n":2,"is_correct":true,"correct_answer":"shū","error_type":"none"},{"n":2,"is_correct":false,"correct_answer":"nǎi","error_type":"reading"}]}']);
    const items = [{ i: 4, n: 2, question: '叔叔', answer: 'shū' }, { i: 5, n: 2, question: '奶奶', answer: 'lǎi' }];
    const out = await regrade(deps(p), { items, worksheetId: 'w1' });
    expect(out.map((r) => [r.i, r.correct_answer])).toEqual([[4, 'shū'], [5, 'nǎi']]);
  });
});

describe('usage log keeps the raw model reply (local DB only) for later diagnosis', () => {
  it('stores the reply text in meta', async () => {
    const rows: import('../usage/ledger').UsageRow[] = [];
    const reply = JSON.stringify({ subject: 'math', title: 't', items: [{ n: 1, question: 'q', student_answer: '1', correct_answer: '1', is_correct: true }] });
    const d = { provider: fakeProvider([reply]), effort: 'off' as const, record: (r: import('../usage/ledger').UsageRow) => { rows.push(r); }, now: () => new Date() };
    await gradePhoto(d, { image: { mime: 'image/jpeg', base64: 'AAA' }, subject: 'auto' });
    expect(rows[0].meta).toMatchObject({ reply });
  });
});

describe('gradePhoto with the grading cache', () => {
  const reply = JSON.stringify({ subject: 'math', title: 't', items: [
    { n: 1, question: '8 + 5 =', student_answer: '12', correct_answer: '12', is_correct: true, check: { kind: 'arith', expr: '8+5' } },
  ] });
  it('a miss calls the model and stores the reply; a hit skips the model, logs nothing and still re-verifies', async () => {
    const { openDb } = await import('../store/db');
    const { makeGradeCache } = await import('./cache');
    const cache = makeGradeCache(openDb(':memory:'));
    const provider = fakeProvider([reply]);
    const rows: unknown[] = [];
    const d = { provider, effort: 'low' as const, record: (r: unknown) => { rows.push(r); }, now: () => new Date() };
    const input = { image: { mime: 'image/jpeg', base64: 'AAA' }, subject: 'auto' as const, cache };
    const first = await gradePhoto(d, input);
    const second = await gradePhoto(d, input);
    expect(provider.calls).toHaveLength(1);
    expect(rows).toHaveLength(1);
    expect([first.cached, second.cached]).toEqual([false, true]);
    expect(second.items[0]).toMatchObject({ is_correct: false, correct_answer: '13', verified: true });
    expect(second.worksheetId).not.toBe(first.worksheetId);
  });
});

it('R81 recognizes a calculation even when the English story is labeled English', { meta: { guards: ['R81.1'] } }, async () => {
  const translation = '汤姆有八张卡片，送出两张，还剩几张？';
  const item = { ...wrongVerdict, question:'Tom has 8 cards. He gives away 2. How many remain?', translation, check:{kind:'arith',expr:'8-2'} };
  const raw = JSON.stringify({subject:'english', title:'Cards',items:[item]});
  const out = await gradePhoto(deps(fakeProvider([raw])), {image:photo,subject:'auto'});
  expect(out.subject).toBe('math');
  expect(out.items[0]).toMatchObject({translation,correct_answer:'6'});
});

describe('B13: malformed semantic grade controls', () => {
  it('retries a structurally valid grade containing no readable question before accepting a checked control', async () => {
    const provider = fakeProvider([reply([{ ...wrongVerdict, question: '   ' }]), reply([wrongVerdict])]);
    const result = await gradePhoto(deps(provider), { image: photo, subject: 'math' });
    expect(provider.calls).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ question: '8 + 5 =', correct_answer: '13', is_correct: false });
  });
  it('rejects a repeated grade with no readable question instead of publishing an empty incorrect answer', async () => {
    const provider = fakeProvider([reply([{ ...wrongVerdict, question: '' }])]);
    await expect(gradePhoto(deps(provider), { image: photo, subject: 'math' })).rejects.toMatchObject({ code: 'unreadable' });
    expect(provider.calls).toHaveLength(2);
  });
});


it('B13: uncertain arithmetic readings retain confirmation while calculator truth overrides the model', async () => {
  const provider = fakeProvider([reply([{ ...wrongVerdict, read_confidence: 0.2 }])]);
  const result = await gradePhoto(deps(provider), { image: photo, subject: 'math' });
  expect(result.items[0]).toMatchObject({ correct_answer: '13', is_correct: false, read_confidence: 0.2 });
  expect(needsConfirm(result.items[0])).toBe(true);
});

it('B13: a malformed cached question cannot bypass fresh-grade safety checks', { meta: { guards: ['R105.1'] } }, async () => {
  const { parseGrade } = await import('./parse');
  const cached = parseGrade(reply([{ ...wrongVerdict, question: '' }]));
  const provider = fakeProvider([]);
  const cache = { get: () => cached, put: () => {}, stats: () => ({ entries: 1, hits: 1, bytes: 0 }), clear: () => 0 };
  await expect(gradePhoto(deps(provider), { image: photo, subject: 'math', cache })).rejects.toMatchObject({ code: 'unreadable' });
  expect(provider.calls).toHaveLength(0);
});
