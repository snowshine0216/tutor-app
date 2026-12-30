// The two cards for written explanations (T148).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { currentOf, fingerprintOf, isApproved, readCards } from './cards';

const TEXT = readFileSync(new URL('../../../evals/rubrics/cards.yaml', import.meta.url), 'utf8');
const loadAll = (text = TEXT) => readCards(text, 'cards.yaml');
const edit = (change: (d: { cards: any[] }) => void) => { const d = parse(TEXT); change(d); return stringify(d); };

const K_NOTE = {
  id: 'K-note', scope: 'single',
  question: "Does the explanation use the method of the note on this question's own numbers or words?",
  examples: {
    pass: '13 − 8, note 平十法: “13 先减 3 是 10，10 再减 5 是 5。”',
    pass_borderline: 'uses the method without its name',
    fail: 'says 平十法, then uses 破十法',
    fail_borderline: 'shows the method on other numbers, not on 13 − 8',
  },
  not_applicable: 'no note fits the question',
};
const E_MISTAKE = {
  id: 'E-mistake', scope: 'single',
  question: 'Does the explanation deal with the mistake in her answer?',
  examples: {
    pass: '13 − 8 = 6: “6 多了 1 个。3 加 2 是 5，再数一次。”',
    pass_borderline: 'names the mistake only in its last sentence',
    fail: 'explains 13 − 8 well and never mentions her 6',
    fail_borderline: '“6 不对哦。” It does not say why',
  },
  not_applicable: 'she left it blank',
};

it('CARDS: K-note and E-mistake load as approved 1.0 cards with section 5 wording', { meta: { guards: ['R374.2'] } }, () => {
  const byId = new Map(loadAll().map((c) => [c.id, c]));
  const kNote = byId.get('K-note')!;
  const eMistake = byId.get('E-mistake')!;
  expect(kNote).toMatchObject(K_NOTE);
  expect(eMistake).toMatchObject(E_MISTAKE);
  for (const card of [kNote, eMistake]) {
    expect(isApproved(card)).toBe(true);
    expect(currentOf(card)).toMatchObject({ version: '1.0', date: '2026-12-28', change: 'approved by the parent, wording unchanged' });
    expect(card.history.map((h) => h.version)).toEqual(['draft-1', '1.0']);
  }
});

it('PIN: K-note and E-mistake refuse wording edits with a matching fingerprint', { meta: { guards: ['R374.3'] } }, () => {
  for (const id of ['K-note', 'E-mistake']) {
    const changed = edit((d) => {
      const card = d.cards.find((c) => c.id === id);
      card.ignore = 'something else';
      card.history = card.history.map((h: object) => ({ ...h, fingerprint: fingerprintOf(card) }));
    });
    expect(() => loadAll(changed)).toThrow(new RegExp(`${id}: approved 1\\.0 fingerprint`));
  }
});
