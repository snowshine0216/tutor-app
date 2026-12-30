// Pure: the rubric cards (docs/SPEC-rubrics.md §1). Wording is locked to a fingerprint, so it cannot change
// without a new version.
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { z } from 'zod';

// Approved entries remain fixed when later versions are added.
const APPROVED_FINGERPRINTS = new Map<string, Readonly<Record<string, string>>>([
  ['E-method', { '1.0': '9870331a269d' }], ['G-leak', { '1.0': 'b5f4dc813dea' }],
  ['V-progress', { '1.0': '44356cb9fdc4' }], ['V-letter', { '1.0': '52cd574aeaf5' }],
  ['V-ask', { '1.0': '1155140e70f7' }], ['T-step', { '1.0': '5fea552344bf' }],
  ['G-start', { '1.0': '9b53a4c97d2a', '1.1': '1774987516b6' }],
  ['T-lead', { '1.0': 'ebfe5277e920', '1.1': '5b847272c206' }], ['T-answer', { '1.0': 'cbe141afd5bd' }],
  ['K-use', { '1.0': '99bb21bea419', '2.0': '8dffce5cc383' }],
  ['K-note', { '1.0': 'ff4ddbd7a0ac' }], ['E-mistake', { '1.0': '69d7578f26e0' }],
  ['R-words', { '1.0': 'b78fdb3f4e6c' }], ['R-self', { '1.0': '864ec0452ab7' }], ['R-meaning', { '1.0': '9ccb01cd158d' }],
]);
const IDS = [...APPROVED_FINGERPRINTS.keys()];

const text = z.string().trim().min(1);
const version = z.string({ error: 'write the version as text, in quotes if it is a number' }).regex(/^(draft-[1-9]\d*|[1-9]\d*\.\d+)$/, 'use draft-N or N.N');
const entry = z.strictObject({ version, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD'), change: text, fingerprint: text });
const card = z.strictObject({
  id: text, question: text, scope: z.enum(['single', 'multi']), span: text.optional(),
  examples: z.strictObject({ pass: text, pass_borderline: text, fail: text, fail_borderline: text }),
  ignore: text, not_applicable: text, checked_by: text,
  history: z.array(entry).min(1),
});

export type Card = z.infer<typeof card>;

const canonical = (v: unknown): unknown => {
  if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim();
  if (Array.isArray(v)) return v.map(canonical);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canonical(x)]));
};

export const hashOf = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);

/** Everything in the card except its history; key order and line wrapping do not count. */
export const fingerprintOf = (c: object): string => {
  const { history: _h, ...wording } = c as { history?: unknown };
  return hashOf(canonical(wording));
};

export const currentOf = (c: Card) => c.history[c.history.length - 1];
export const isApproved = (c: Card): boolean => !currentOf(c).version.startsWith('draft-');
export const nameOf = (id: string, v: string): string => `${id.toLowerCase()}-${v.startsWith('draft-') ? v : `v${v}`}`;
export const labelName = (c: Card): string => nameOf(c.id, currentOf(c).version);

// draft-1, draft-2 ... then 1.0, then one step up: x.(y+1) is clearer wording, (x+1).0 a different line.
const nextVersions = (v: string | undefined): string[] => {
  if (v === undefined) return ['draft-1'];
  if (v.startsWith('draft-')) return [`draft-${Number(v.slice('draft-'.length)) + 1}`, '1.0'];
  const [major, minor] = v.split('.').map(Number);
  return [`${major}.${minor + 1}`, `${major + 1}.0`];
};

const historyProblem = (c: Card): string | undefined => {
  const versions = c.history.map((h) => h.version);
  const bad = versions.findIndex((v, k) => !nextVersions(versions[k - 1]).includes(v));
  if (bad >= 0) return `history: ${versions[bad]} cannot follow ${versions[bad - 1] ?? 'nothing'}; use ${nextVersions(versions[bad - 1]).join(' or ')}`;
  const now = fingerprintOf(c);
  if (currentOf(c).fingerprint !== now) return `the wording does not match the last history entry. Undo the change, or add a new history entry with fingerprint ${now}`;
  const pins = APPROVED_FINGERPRINTS.get(c.id);
  for (const { version, fingerprint } of c.history) {
    const pinned = pins?.[version];
    if (pinned && fingerprint !== pinned) return `approved ${version} fingerprint must stay ${pinned}. Restore that history entry and add a new version for wording changes.`;
  }
  return undefined;
};

const spanProblem = (c: Card): string | undefined => {
  if (c.scope === 'multi') return c.span ? undefined : 'span: a multi card needs one; say which turns count';
  return c.span ? 'span: a single card has none; remove it' : undefined;
};

const readCard = (raw: unknown, file: string): Card => {
  const r = card.safeParse(raw);
  const id = (raw as { id?: string } | null)?.id ?? 'a card without an id';
  const fail = (why: string): never => { throw new Error(`${file}: ${id}: ${why}`); };
  if (!r.success) return fail(`${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}. Fix that field.`);
  const problem = spanProblem(r.data) ?? historyProblem(r.data);
  return problem ? fail(problem) : r.data;
};

const parsed = (source: string, file: string): { cards?: unknown[] } => {
  try { return parse(source) ?? {}; } catch (e) { throw new Error(`${file}: cannot read the YAML, fix it: ${(e as Error).message}`); }
};

export const readCards = (source: string, file: string): Card[] => {
  const raw = parsed(source, file).cards ?? [];
  const ids = raw.map((c) => (c as { id?: string } | null)?.id);
  if (ids.join() !== IDS.join()) throw new Error(`${file}: list exactly these cards, in this order: ${IDS.join(', ')} (got ${ids.join(', ') || 'none'})`);
  return raw.map((c) => readCard(c, file));
};
