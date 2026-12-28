// Pure: how far the second reader agreed with the parent on one batch (docs/SPEC-rubrics.md §3). The parent is the
// reference. Counts only, never a percentage.
import { currentOf, labelName, type Card } from './cards';
import { codeFlags } from './examples';
import type { Row, Sheet } from './sheet';

type Pair = { parent: Row; second: Row };
const READERS: Record<string, string> = { person: 'person', agent: 'agent (an AI agent, not a second person)' };

const refuse = (file: string, why: string): never => { throw new Error(`${file}: ${why}`); };

const checkVersion = (card: Card, s: Sheet) => {
  const { version, fingerprint } = currentOf(card);
  if (s.rubric !== card.id || s.version !== version || s.fingerprint !== fingerprint) {
    refuse(s.file, `these labels are for ${s.rubric} ${s.version} (${s.fingerprint}), the card is ${card.id} ${version} (${fingerprint}). They do not count: confirm or redo them (docs/qa/rubrics.md)`);
  }
};

const shownOf = (s: Sheet) => JSON.stringify(s.rows.map((r) => [r.id, r.from, r.source, r.show]));

const checkRows = (s: Sheet) => s.rows.filter((r) => !r.label && !r.why)
  .forEach((r) => refuse(s.file, `${r.id}: an empty label needs a why; write the reason or a label`));

const checkCount = (s: Sheet) => {
  const expected = s.count ?? 20;
  if (s.rows.length !== expected) refuse(s.file, `expected ${expected} examples, found ${s.rows.length}; restore the original rows`);
};

const check = (card: Card, parent: Sheet, second: Sheet) => {
  [parent, second].forEach((s) => checkVersion(card, s));
  if (parent.batch !== second.batch) refuse(second.file, `batch ${second.batch} is not batch ${parent.batch}; use the pair made together`);
  if (shownOf(parent) !== shownOf(second)) refuse(second.file, 'not the same examples in the same order as the parent sheet; copy the labels into a fresh copy of it');
  [parent, second].forEach(checkCount);
  if (!Object.hasOwn(READERS, second.reader)) refuse(second.file, 'reader: write person or agent');
  [parent, second].forEach(checkRows);
};

const list = (title: string, items: readonly string[]) => (items.length ? ['', title, ...items] : []);

const emptyLines = (pairs: readonly Pair[]) => pairs.flatMap(({ parent, second }) =>
  ([['parent', parent], ['second', second]] as const).filter(([, r]) => !r.label).map(([who, r]) => `${r.id}: ${who} left it empty: ${r.why}`));

const disagreement = ({ parent, second }: Pair) => [
  '', `${parent.id}: parent ${parent.label}, second ${second.label}`, parent.show,
  `parent: ${parent.why || '(no reason)'}`, `second: ${second.why || '(no reason)'}`,
].join('\n');

// Every parent FAIL counts, so a second reader who skips the hard ones cannot look perfect.
const counts = (pairs: readonly Pair[], both: readonly Pair[]) => {
  const scored = both.filter((p) => p.parent.label !== 'NA' || p.second.label !== 'NA');
  const fails = pairs.filter((p) => p.parent.label === 'FAIL');
  return [
    `${scored.filter((p) => p.parent.label === p.second.label).length} of ${scored.length} agreed`,
    fails.length ? `${fails.filter((p) => p.second.label === 'FAIL').length} of ${fails.length} failures caught`
      : 'The parent marked no FAIL in this batch: nothing is known about catching failures.',
  ];
};

const codeLine = (rubric: string, rows: readonly Row[]) => {
  if (rubric !== 'E-method' && rubric !== 'G-leak') return `Code check: none for ${rubric}.`;
  const of = (label: string) => rows.filter((r) => r.label === label);
  const flagged = (label: string, plural: string) => `${of(label).filter((r) => codeFlags(rubric, r.show)).length} of ${of(label).length} parent ${plural}`;
  return `Code check: flagged ${flagged('FAIL', 'FAILs')} and ${flagged('PASS', 'PASSes')}. It only says "fail" or "needs a reader".`;
};

export const agreeReport = (card: Card, parent: Sheet, second: Sheet): string => {
  check(card, parent, second);
  const pairs = parent.rows.map((r, k) => ({ parent: r, second: second.rows[k] }));
  const both = pairs.filter((p) => p.parent.label && p.second.label);
  const na = both.filter((p) => p.parent.label === 'NA' && p.second.label === 'NA').map((p) => p.parent.id);
  const differ = both.filter((p) => p.parent.label !== p.second.label);
  return [
    `${card.id}, batch ${parent.batch}, label ${labelName(card)}`, `Second reader: ${READERS[second.reader]}`, '',
    ...counts(pairs, both), ...(na.length ? [`NA by both (not counted): ${na.join(', ')}`] : []),
    codeLine(card.id, parent.rows),
    ...list('Empty labels (not counted):', emptyLines(pairs)),
    ...list(`Disagreements (${differ.length}):`, differ.map(disagreement)),
  ].join('\n');
};
