// Pure: each card's version, its batches and which labels count (docs/SPEC-rubrics.md §4).
import { currentOf, isApproved, nameOf, type Card } from './cards';
import type { Sheet } from './sheet';

const labelled = (s: Sheet) => s.rows.filter((r) => r.label).length;
const isSecond = (s: Sheet) => s.file.endsWith('.second.yaml');

const whyNot = (card: Card, s: Sheet): string => {
  const { version, fingerprint } = currentOf(card);
  if (s.version !== version) return 'another version';
  return s.fingerprint === fingerprint ? '' : 'other wording';
};

const batchLine = (card: Card, pair: readonly Sheet[]) => {
  const side = (second: boolean, name: string) => {
    const s = pair.find((x) => isSecond(x) === second);
    return s ? `${name} ${labelled(s)} of ${s.rows.length}${second ? '' : ' labelled'}` : `no ${name} sheet`;
  };
  const no = whyNot(card, pair[0]);
  return `  batch ${pair[0].batch} ${nameOf(card.id, pair[0].version)}: ${side(false, 'parent')}, ${side(true, 'second')}${no ? ` (${no}: does not count)` : ''}`;
};

const total = (sheets: readonly Sheet[]) => sheets.reduce((n, s) => n + labelled(s), 0);
const groupBy = (sheets: readonly Sheet[], key: (s: Sheet) => string) => [...new Set(sheets.map(key))].map((k) => sheets.filter((s) => key(s) === k));

// Counts of two versions, or two wordings, stay apart.
const otherLines = (card: Card, sheets: readonly Sheet[]) =>
  groupBy(sheets.filter((s) => whyNot(card, s)), (s) => `${s.version}|${s.fingerprint}`).map((group) => {
    const note = group[0].version === currentOf(card).version ? ', other wording' : '';
    return `  labels that do not count: ${total(group)} (${nameOf(card.id, group[0].version)}${note})`;
  });

const cardLines = (card: Card, sheets: readonly Sheet[]) => {
  const mine = sheets.filter((s) => s.rubric === card.id).sort((a, b) => a.batch - b.batch);
  const head = `${card.id}: ${currentOf(card).version}, ${isApproved(card) ? 'approved' : 'draft'}`;
  if (!mine.length) return [head, '  no batches'];
  return [
    head,
    ...groupBy(mine, (s) => `${s.batch}|${s.version}|${s.fingerprint}`).map((pair) => batchLine(card, pair)),
    `  labels that count: ${total(mine.filter((s) => !whyNot(card, s)))}`,
    ...otherLines(card, mine),
  ];
};

export const statusReport = (cards: readonly Card[], sheets: readonly Sheet[]): string =>
  cards.flatMap((c) => cardLines(c, sheets)).join('\n');
