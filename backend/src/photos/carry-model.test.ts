import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sameQuestion } from '../memory/question';
import { carryOver, type Candidate } from './carry';

const QUESTIONS = [
  'What is 1 + 2？',
  'What is 1 + 2',
  'What is 1+2？',
  '小明每天读5页新书，一共读了3天，共几页？',
  '小红每天读5页新书，一共读了3天，共几页？',
  '小明每天读5页新书，一共读了3天，几页呀？',
  '8 + 5 =',
] as const;

const REAL_FILE = 'a'.repeat(64) + '.jpg';
const MISSING_FILE = 'b'.repeat(64) + '.jpg';

type Row = { id: string; ts: number; orig_question: string; file: string | null; origin: string | null };
type Check = { ts: number; rows: Row[] };
type Rng = () => number;

const makeRng = (seed: number): Rng => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    const t = Math.imul(s ^ (s >>> 15), 1 | s);
    return ((t ^ (t + Math.imul(t ^ (t >>> 7), 61 | t))) >>> 0) / 4294967296;
  };
};
const pick = <T,>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];

const randomOrigin = (rng: Rng): { file: string | null; origin: string | null } => {
  const r = rng();
  if (r < 0.30) return { file: REAL_FILE, origin: 'parent' };
  if (r < 0.55) return { file: '', origin: 'none' };
  if (r < 0.72) return { file: REAL_FILE, origin: 'sheet' };
  if (r < 0.80) return { file: MISSING_FILE, origin: 'parent' };
  return { file: null, origin: null };
};

// Small independent oracle for non-refreshed data (matching 3c24fd7a semantics).
const oracleCarry = (row: Candidate, checks: readonly Check[], visible: ReadonlySet<string>) => {
  const ownVisible = checks.filter((c) => c.ts === row.ts).flatMap((c) => c.rows).filter((r) => r.id !== row.id && visible.has(r.id));
  const others = checks.filter((c) => c.ts !== row.ts).sort((a, b) => b.ts - a.ts);
  const hit = others.reduce<Row | undefined>((found, c) => {
    if (found) return found;
    const told = c.rows.filter((r) => r.origin !== null);
    const exact = told.find((r) => r.orig_question === row.orig_question);
    if (exact) return exact;
    const fuzzy = told.filter((r) => sameQuestion(r.orig_question, row.orig_question));
    return fuzzy.length === 1 ? fuzzy[0] : undefined;
  }, undefined);
  if (!hit) return null;
  const claimed = row.orig_question !== hit.orig_question
    && ownVisible.some((s) => s.orig_question === hit.orig_question || sameQuestion(hit.orig_question, s.orig_question));
  if (claimed) return null;
  if (hit.origin === 'none') return { file: '', origin: 'none' as const };
  return hit.origin === 'parent' && hit.file === REAL_FILE ? { file: REAL_FILE, origin: 'parent' as const } : null;
};

let dir = '';
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'carry-model-'));
  mkdirSync(join(dir, 'photos'), { recursive: true });
  writeFileSync(join(dir, 'photos', REAL_FILE), Buffer.from('ok'));
});
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

const buildChecks = (rng: Rng): Check[] => {
  const count = 2 + Math.floor(rng() * 3);
  return Array.from({ length: count }, (_, idx) => {
    const ts = (count - idx) * 100;
    const nRows = 1 + Math.floor(rng() * 3);
    const rows = Array.from({ length: nRows }, (_, j) => ({
      id: `c${ts}-r${j}`, ts, orig_question: pick(rng, QUESTIONS), ...randomOrigin(rng),
    }));
    return { ts, rows };
  });
};

it('SAME: seeded comparison without refresh matches the independent carry oracle across 220 sequences', { meta: { guards: ['R398.13'] } }, () => {
  Array.from({ length: 220 }, (_, i) => 20263000 + i).forEach((seed) => {
    const rng = makeRng(seed);
    const checks = buildChecks(rng);
    const allRows = checks.flatMap((c) => c.rows);
    const visible = new Set(allRows.filter(() => rng() < 0.65).map((r) => r.id));
    allRows.forEach((r) => {
      const candidate: Candidate = { id: r.id, ts: r.ts, worksheet_id: 'ws', orig_question: r.orig_question };
      expect(carryOver(dir, candidate, checks, visible), `seed=${seed} id=${r.id}`).toEqual(oracleCarry(candidate, checks, visible));
    });
  });
});
