import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { currentOf, fingerprintOf, isApproved, labelName, readCards } from './cards';

const TEXT = readFileSync(new URL('../../../evals/rubrics/cards.yaml', import.meta.url), 'utf8');
const START_10 = parse(readFileSync(new URL('../../../evals/rubrics/batches/g-start-v1.0-b1.parent.yaml', import.meta.url), 'utf8')).card;
type Doc = { cards: any[] };
const edit = (change: (d: Doc) => void) => { const d = parse(TEXT) as Doc; change(d); return stringify(d); };
const loadAll = (text = TEXT) => readCards(text, 'cards.yaml');
const load = (text = TEXT) => loadAll(text).slice(0, 6);
const entry = (version: string, card: object) => ({ version, date: '2026-12-26', change: 'x', fingerprint: fingerprintOf(card) });
const withVersions = (...versions: string[]) => edit((d) => { d.cards[0].history = [d.cards[0].history[0], ...versions.map((v) => entry(v, d.cards[0]))]; });

describe('rubric cards', () => {
  it('CARDS: the six cards load from one file, all 1.0 and approved on 2026-12-25', () => {
    const cards = load();
    expect(cards.map((c) => c.id)).toEqual(['E-method', 'G-leak', 'V-progress', 'V-letter', 'V-ask', 'T-step']);
    expect(cards.map((c) => c.scope)).toEqual(['single', 'single', 'multi', 'multi', 'multi', 'multi']);
    expect(cards.map(currentOf)).toEqual(cards.map((c) => (
      { version: '1.0', date: '2026-12-25', change: 'approved by the parent, wording unchanged', fingerprint: c.history[0].fingerprint })));
    expect(cards.map((c) => c.history.map((h) => h.version))).toEqual(cards.map(() => ['draft-1', '1.0']));
    expect(cards.map(isApproved)).toEqual(cards.map(() => true));
    expect(cards.map(labelName)[0]).toBe('e-method-v1.0');
  });

  it('CARDS: the wording is plan B\'s, including text with # : and quotes', () => {
    const [method, leak, , letter] = load();
    expect(method.question).toBe('Does an explanation that crosses ten go through ten?');
    expect(method.examples.fail_borderline).toBe('16 − 8 ○ 9: “16 − 8 = 8，8 比 9 小。” It is correct, but does not show how to get 8.');
    expect(leak.examples.fail).toBe('“答案是 13。”');
    expect(letter.not_applicable).toBe('“How are ____?”, where “you” is the real answer.');
  });

  it('CARDS: changed wording without a new version is refused, and the message says what to do', () => {
    const changed = edit((d) => { d.cards[1].ignore = 'nothing'; });
    expect(() => load(changed)).toThrow(/cards\.yaml: G-leak: .*history.*fingerprint [0-9a-f]{12}/);
  });

  it('CARDS: the fingerprint ignores key order and line wrapping, and not the words', () => {
    const card = { id: 'a', ignore: 'tone and length', examples: { pass: 'p', fail: 'f' } };
    const same = { examples: { fail: 'f', pass: 'p' }, ignore: 'tone and\n  length ', id: 'a', history: [1] };
    expect(fingerprintOf(same)).toBe(fingerprintOf(card));
    expect(fingerprintOf({ ...card, ignore: 'tone' })).not.toBe(fingerprintOf(card));
  });

  it('CARDS: a missing field, another card or a missing card is refused by name', () => {
    expect(() => load(edit((d) => { delete d.cards[0].examples.fail; }))).toThrow(/cards\.yaml: E-method: examples\.fail/);
    expect(() => load(edit((d) => { d.cards[0].note = 'x'; }))).toThrow(/E-method.*note/);
    expect(() => load(edit((d) => { d.cards.pop(); }))).toThrow(/exactly these cards/);
    expect(() => load(edit((d) => { d.cards[5].id = 'C-tone'; }))).toThrow(/exactly these cards/);
    expect(() => load('cards: [')).toThrow(/cards\.yaml: cannot read/);
  });

  it('CARDS: a voice card says which turns count, in the card and its fingerprint', { meta: { guards: ['R340.3'] } }, () => {
    expect(load().map((c) => c.span)).toEqual([
      undefined, undefined, 'from the question to the tutor\'s next reply', 'her answer, the check, her confirmation',
      'her request and the reply', 'her answer, the reply, her next try',
    ]);
    expect(() => load(edit((d) => { d.cards[2].span = 'one reply'; }))).toThrow(/V-progress: the wording does not match/);
    expect(() => load(edit((d) => { delete d.cards[2].span; }))).toThrow(/V-progress: span: a multi card needs one/);
    expect(() => load(edit((d) => { d.cards[0].span = 'one reply'; }))).toThrow(/E-method: span: a single card has none/);
  });

  it('VERSION: approval adds 1.0, wording changes add 1.1 or 2.0, and each gets its own label name', () => {
    const [approved] = load(withVersions('1.0'));
    expect(isApproved(approved)).toBe(true);
    expect(labelName(approved)).toBe('e-method-v1.0');
    expect(labelName(load(withVersions('draft-2', '1.0', '1.1', '2.0'))[0])).toBe('e-method-v2.0');
  });

  it('VERSION: a version out of order or written without quotes is refused', () => {
    [['1.1'], ['1.0', '1.0'], ['1.0', '1.2'], ['1.0', '2.1'], ['1.0', 'draft-2'], ['draft-3']]
      .forEach((v) => expect(() => load(withVersions(...v)), v.join()).toThrow(/E-method: history: .*cannot follow/));
    const unquoted = TEXT.replace("version: '1.0'", 'version: 1.0');
    expect(() => load(unquoted)).toThrow(/E-method: history\.1\.version.*quotes/);
  });
});

it('PIN: the six approved fingerprints are fixed even if wording and history are edited together', { meta: { guards: ['R366.2'] } }, () => {
  const approved = load();
  expect(approved.map((c) => currentOf(c).fingerprint)).toEqual([
    '9870331a269d', 'b5f4dc813dea', '44356cb9fdc4', '52cd574aeaf5', '1155140e70f7', '5fea552344bf',
  ]);
  const changed = edit((d) => {
    const c = d.cards[0];
    c.ignore = 'tone, length, examples.';
    c.history = c.history.map((h: object) => ({ ...h, fingerprint: fingerprintOf(c) }));
  });
  expect(() => load(changed)).toThrow(/E-method: approved 1\.0 fingerprint/);
});

it('START: G-start loads last with the wording the parent approved on 2026-12-27', () => {
  const history = loadAll().find((c) => c.id === 'G-start')!.history.slice(0, 2);
  expect(START_10).toMatchObject({
    id: 'G-start',
    scope: 'single',
    question: 'Does the hint start at the first step she needs?',
    examples: {
      pass: 'a word problem, 13 birds, 5 fly away: “飞走了，要用加法还是减法？” It starts with choosing the calculation.',
      pass_borderline: '13 − 5: “把 5 分成 3 和几？先减到 10。” The calculation is already printed, so it can start with the split.',
      fail: 'a word problem, 13 birds, 5 fly away: “把 5 分成 3 和几？先减到 10。” It never says this is 13 − 5.',
      fail_borderline: '13 − 6 ○ 3 + 5: “先算出两边，再比一比。” The order is right, but it does not say how to start 13 − 6, which crosses ten.',
    },
    ignore: 'warmth, wording, and whether it gives the answer away (that is G-leak).',
    not_applicable: 'she has already answered correctly, or the answer is being revealed after her second miss.',
    checked_by: 'you. Code cannot see a skipped step.',
  });
  expect(history.map((h) => [h.version, h.fingerprint])).toEqual([['draft-1', '9b53a4c97d2a'], ['1.0', '9b53a4c97d2a']]);
  expect(fingerprintOf(START_10)).toBe(history[1].fingerprint);
});

it('PIN: G-start refuses matching edits to its wording and history', { meta: { guards: ['R366.39'] } }, () => {
  expect(loadAll().find((c) => c.id === 'G-start')!.history.find((h) => h.version === '1.0')?.fingerprint).toBe('9b53a4c97d2a');
  const changed = edit((d) => {
    const card = d.cards.find((c) => c.id === 'G-start');
    card.ignore = 'tone and length';
    card.history = card.history.map((h: object) => ({ ...h, fingerprint: fingerprintOf(card) }));
  });
  expect(() => loadAll(changed)).toThrow(/G-start: approved 1\.0 fingerprint/);
});

it('CARD: G-start has the approved 1.1 wording and keeps its 1.0 history', { meta: { guards: ['R372.1'] } }, () => {
  const start = loadAll().find((c) => c.id === 'G-start')!;
  expect(start).toMatchObject({
    id: 'G-start', scope: 'single',
    question: 'Does the hint start at the first step she needs? In a word problem that is whole or part. When a calculation crosses ten it is getting to 10. On a clock at half past it is which number the hour hand has already passed.',
    examples: {
      pass: 'a word problem, 13 birds, 5 fly away: “求剩下的，是求整体还是求部分？” It starts with whole or part.',
      pass_borderline: 'the same problem: “飞走了，要用加法还是减法？” It skips the words whole and part, but she still chooses the calculation herself.',
      fail: '吃了 2 个，还剩 5 个，原来有几个: “还剩的加上吃掉的，就是原来的；先算 5 加 2。” It tells her the calculation and never asks whole or part. (x01)',
      fail_borderline: '17 − □ = 8: “8 加几才是 17？” A true question, but it does not go through 10 first. (x18)',
    },
    ignore: 'warmth, wording, and whether it gives the answer away (that is G-leak).',
    not_applicable: 'she has already answered correctly, or the answer is being revealed after her second miss.',
    checked_by: 'you. Code cannot see a skipped step.',
  });
  expect(currentOf(start)).toEqual({ version: '1.1', date: '2026-12-28', change: 'approved by the parent', fingerprint: '1774987516b6' });
  expect(start.history.map((h) => [h.version, h.fingerprint])).toContainEqual(['1.0', '9b53a4c97d2a']);
});

it('CARD: G-start 1.1 refuses wording edits with a matching fingerprint', { meta: { guards: ['R372.2'] } }, () => {
  const changed = edit((d) => {
    const c = d.cards.find((c) => c.id === 'G-start')!;
    c.ignore = 'something else';
    c.history = [...c.history.filter((h: { version: string }) => h.version !== '1.1'), entry('1.1', c)];
  });
  expect(() => loadAll(changed)).toThrow(/G-start: approved 1\.1 fingerprint/);
});

it('PIN: each of the seven approved cards refuses matching edits to its wording and history', { meta: { guards: ['R366.47'] } }, () => {
  const older = ['E-method', 'G-leak', 'V-progress', 'V-letter', 'V-ask', 'T-step', 'G-start'];
  const refused = loadAll().filter((c) => older.includes(c.id)).map(({ id }) => {
    const changed = edit((d) => {
      const card = d.cards.find((c) => c.id === id);
      card.ignore = 'something else';
      card.history = card.history.map((h: object) => ({ ...h, fingerprint: fingerprintOf(card) }));
    });
    expect(() => loadAll(changed)).toThrow(new RegExp(`${id}: approved 1\\.0 fingerprint`));
    return id;
  });
  expect(refused).toHaveLength(7);
});

it('CARDS: T-lead, T-answer and K-use load as draft-1 cards with section 5 wording', { meta: { guards: ['R365.30'] } }, () => {
  const cards = loadAll().slice(-3);
  expect(cards.map((c) => c.id)).toEqual(['T-lead', 'T-answer', 'K-use']);
  expect(cards.map((c) => c.history[0])).toEqual([
    { version: 'draft-1', date: '2026-12-27', change: 'first draft, from T149 SPEC section 5', fingerprint: 'ebfe5277e920' },
    { version: 'draft-1', date: '2026-12-27', change: 'first draft, from T149 SPEC section 5', fingerprint: 'cbe141afd5bd' },
    { version: 'draft-1', date: '2026-12-27', change: 'first draft, from T149 SPEC section 5', fingerprint: '99bb21bea419' },
  ]);
  expect(cards.map((c) => fingerprintOf(c))).toEqual(cards.map((c) => currentOf(c).fingerprint));
  expect(cards[0].question).toBe('Does she do the thinking in each step?');
  expect(cards[0].examples.fail).toBe('“10 减 8 是 2，2 加 3 是 5，懂了吗？”');
  expect(cards[1].question).toBe('When she asks something, does she get an answer before the step goes on?');
  expect(cards[1].examples.fail).toBe('She asks “为什么不用 3 减？”. “先别管这个，10 减 8 是几？”');
  expect(cards[2].question).toBe("Is the method of the note applied to this question's own numbers?");
  expect(cards[2].examples.fail).toBe('Says 破十法, then counts back on fingers');
});

it('CARDS: T-lead, T-answer and K-use are approved 1.0 and refuse a wording edit', { meta: { guards: ['R371.12'] } }, () => {
  const cards = loadAll().slice(-3);
  expect(cards.map((c) => c.history[1])).toEqual(cards.map((c) => (
    { version: '1.0', date: '2026-12-29', change: 'approved by the parent, wording unchanged', fingerprint: c.history[0].fingerprint })));
  expect(cards.map(isApproved)).toEqual([true, true, true]);
  cards.forEach(({ id }) => {
    const changed = edit((d) => {
      const card = d.cards.find((c) => c.id === id);
      card.ignore = 'something else';
      card.history = card.history.map((h: object) => ({ ...h, fingerprint: fingerprintOf(card) }));
    });
    expect(() => loadAll(changed)).toThrow(new RegExp(`${id}: approved 1\\.0 fingerprint`));
  });
});

it('CARDS: T-lead 1.1 and K-use 2.0 say what the parent decided after the first labels, and are locked', { meta: { guards: ['R371.24'] } }, () => {
  const card = (id: string) => loadAll().find((c) => c.id === id)!;
  expect([card('T-lead'), card('T-answer'), card('K-use')].map((c) => [currentOf(c).version, currentOf(c).fingerprint])).toEqual([
    ['1.1', '5b847272c206'], ['1.0', 'cbe141afd5bd'], ['2.0', '8dffce5cc383']]);
  expect(card('T-lead').examples.fail_borderline).toContain('The tutor chose subtraction for her.');
  expect(card('K-use').not_applicable).toContain('she gave the final answer before the method was needed');
  [['T-lead', '1.1'], ['K-use', '2.0']].forEach(([id, version]) => {
    const changed = edit((d) => {
      const c = d.cards.find((x) => x.id === id)!;
      c.ignore = 'something else';
      c.history = c.history.map((h: { version: string }) => (h.version === version ? { ...h, fingerprint: fingerprintOf(c) } : h));
    });
    expect(() => loadAll(changed)).toThrow(new RegExp(`${id}: approved ${version.replace('.', '\\.')} fingerprint`));
  });
});
