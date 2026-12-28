import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { agreeReport } from './agree';
import { readCards } from './cards';
import { draftCards } from './fixture';
import type { Label, Row, Sheet } from './sheet';
import { statusReport } from './status';

const committed = readFileSync(new URL('../../../evals/rubrics/cards.yaml', import.meta.url), 'utf8');
const cards = readCards(committed, 'cards.yaml');
const [card] = cards;
const { fingerprint } = card.history[card.history.length - 1];
const show = (k: number) => `题目：8 + 5 =\n讲解：第 ${k} 个${k % 2 ? '，8 + 2 = 10' : ''}`;

type Mark = Label | [Label, string];
const sheet = (marks: Mark[], over: Partial<Sheet> = {}): Sheet => ({
  file: 'x.parent.yaml', rubric: 'E-method', version: '1.0', fingerprint, batch: 1, count: marks.length, reader: '', ...over,
  rows: marks.map((m, k): Row => {
    const [label, why] = Array.isArray(m) ? m : [m, ''];
    return { id: `x0${k + 1}`, from: 'a.json', source: `s#${k}`, show: show(k), label, why };
  }),
});
const agent = (marks: Mark[], over: Partial<Sheet> = {}) => sheet(marks, { reader: 'agent', file: 'y.second.yaml', ...over });
const report = (parent: Mark[], second: Mark[]) => agreeReport(card, sheet(parent), agent(second));

describe('agreement', () => {
  it('AGREE: agreement and failures caught are separate counts', () => {
    const out = report(['PASS', 'FAIL', 'FAIL', 'PASS'], ['PASS', 'FAIL', 'PASS', 'FAIL']);
    expect(out).toContain('E-method, batch 1, label e-method-v1.0');
    expect(out).toContain('2 of 4 agreed');
    expect(out).toContain('1 of 2 failures caught');
    expect(out).not.toContain('%');
  });

  it('AGREE: a parent FAIL the second reader skipped or marked NA is not caught', { meta: { guards: ['R340.1'] } }, () => {
    const out = report(['FAIL', 'FAIL', 'FAIL'], ['FAIL', ['', 'picture missing'], 'NA']);
    expect(out).toContain('1 of 3 failures caught');
    expect(out).toContain('1 of 2 agreed');
    expect(report(['FAIL'], [['', 'unsure']])).toContain('0 of 1 failures caught');
  });

  it('AGREE: every disagreement is listed with the shown text and both reasons', () => {
    const out = report([['PASS', 'goes to ten'], 'PASS'], [['FAIL', 'counts'], 'PASS']);
    expect(out).toContain('x01: parent PASS, second FAIL');
    expect(out).toContain('第 0 个');
    expect(out).toContain('parent: goes to ten');
    expect(out).toContain('second: counts');
    expect(out).not.toContain('第 1 个');
  });

  it('AGREE: an empty label does not count and is listed with its why', () => {
    const out = report(['PASS', ['', 'picture missing']], ['PASS', 'FAIL']);
    expect(out).toContain('1 of 1 agreed');
    expect(out).toContain('x02: parent left it empty: picture missing');
    expect(() => report([''], ['PASS'])).toThrow(/x\.parent\.yaml: x01: .*empty label needs a why/);
    expect(() => report(['PASS'], [''])).toThrow(/y\.second\.yaml: x01: .*empty label needs a why/);
  });

  it('AGREE: NA by both is listed and is not agreement; NA by one reader is a disagreement', () => {
    const out = report(['NA', 'NA', 'PASS'], ['NA', 'PASS', 'PASS']);
    expect(out).toContain('NA by both (not counted): x01');
    expect(out).toContain('1 of 2 agreed');
    expect(out).toContain('x02: parent NA, second PASS');
  });

  it('AGREE: with no parent FAIL nothing is known about catching failures', () => {
    expect(report(['PASS'], ['FAIL'])).toContain('nothing is known about catching failures');
    expect(report(['PASS'], ['FAIL'])).not.toContain('failures caught');
  });

  it('AGREE: the code check is counted on the parent\'s FAILs and PASSes', () => {
    const out = report(['FAIL', 'FAIL', 'PASS', 'PASS'], ['PASS', 'PASS', 'PASS', 'PASS']);
    expect(out).toContain('Code check: flagged 1 of 2 parent FAILs and 1 of 2 parent PASSes');
  });

  it('AGREE: an agent reader is named in words, and a missing or unknown kind is refused', () => {
    expect(report(['PASS'], ['PASS'])).toContain('Second reader: agent (an AI agent, not a second person)');
    expect(agreeReport(card, sheet(['PASS']), agent(['PASS'], { reader: 'person' }))).toContain('Second reader: person');
    ['', 'claude'].forEach((reader) =>
      expect(() => agreeReport(card, sheet(['PASS']), agent(['PASS'], { reader }))).toThrow(/y\.second\.yaml: reader: write person or agent/));
  });

  it('AGREE: two sheets that do not hold the same examples are refused', () => {
    const [parent, second] = [sheet(['PASS', 'PASS']), agent(['PASS', 'PASS'])];
    const [a, b] = second.rows;
    [[a], [b, a], [a, { ...b, show: '别的' }], [a, { ...b, source: 'other' }]].forEach((rows) =>
      expect(() => agreeReport(card, parent, { ...second, rows })).toThrow(/y\.second\.yaml: .*not the same examples/));
    expect(() => agreeReport(card, parent, { ...second, batch: 2 })).toThrow(/y\.second\.yaml: batch/);
  });

  it('VERSION: labels of another rubric, version or wording are refused', () => {
    [{ version: '1.1' }, { fingerprint: 'abc' }, { rubric: 'G-leak' }].forEach((over) => {
      expect(() => agreeReport(card, sheet(['PASS'], over), agent(['PASS']))).toThrow(/x\.parent\.yaml: .*do not count.*confirm or redo/);
      expect(() => agreeReport(card, sheet(['PASS']), agent(['PASS'], over))).toThrow(/y\.second\.yaml: .*do not count.*confirm or redo/);
    });
  });
});

describe('status', () => {
  it('VERSION: each card shows its version, batches and labels, and two versions are never added', () => {
    const old = { version: 'draft-1', fingerprint: 'old' };
    const out = statusReport(cards, [
      sheet(['PASS', 'FAIL', '']), agent(['PASS', '', '']),
      sheet(['PASS', 'PASS'], { batch: 2 }), sheet(['NA'], { ...old, batch: 3 }),
    ]);
    expect(out).toContain('E-method: 1.0, approved');
    expect(out).toContain('batch 1 e-method-v1.0: parent 2 of 3 labelled, second 1 of 3');
    expect(out).toContain('batch 3 e-method-draft-1: parent 1 of 1 labelled, no second sheet (another version: does not count)');
    expect(out).toContain('labels that count: 5');
    expect(out).toContain('labels that do not count: 1 (e-method-draft-1)');
    expect(out).toContain('G-leak: 1.0, approved\n  no batches');
  });

  it('VERSION: a draft card says draft, and old wording under the same version does not count', () => {
    const draft = readCards(draftCards(committed), 'cards.yaml');
    const out = statusReport(draft, [sheet(['PASS'], { version: 'draft-1', fingerprint: 'other' })]);
    expect(out).toContain('E-method: draft-1, draft');
    expect(out).toContain('labels that count: 0');
    expect(out).toContain('labels that do not count: 1 (e-method-draft-1, other wording)');
  });
});
