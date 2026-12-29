import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { loadExplainCases } from '../explain/cases';
import type { ExplainRecording } from '../explain/types';
import { main, type Places } from './cli';
import { readSheet } from './sheet';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'rubrics-t148-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const explainCasesPath = at('../../../evals/explain/cases.json');
const loaded = loadExplainCases(explainCasesPath);

const makeRecording = (): ExplainRecording => ({
  suite: 'explain',
  model: 'deepseek-flash',
  effort: 'low',
  sheets: loaded.sheets.map((sheet) => ({
    id: sheet.id,
    subject: sheet.subject,
    model: 'deepseek-flash',
    effort: 'low',
    pickCalls: sheet.cases.map((c, itemIndex) => ({
      itemIndex,
      caseId: c.id,
      promptDigest: `pick-${c.id}`,
      calls: [{
        text: JSON.stringify({ items: [{ i: 0, notes: c.expectedNoteId === null ? [] : [c.expectedNoteId] }] }),
        latencyMs: 5,
        usage: { inputTokens: 10, outputTokens: 10, cachedInputTokens: 0 },
      }],
    })),
    explainPromptDigest: `exp-${sheet.id}`,
    explainCalls: [{
      text: JSON.stringify({
        items: sheet.cases.map((c, i) => ({
          i,
          explain_zh: `看看你写的 ${c.student || '空白'}。${c.noteSign ? `用${c.noteSign}方法。` : ''}答案是 ${c.correct}。加油！`,
          hint_zh: `想想 ${c.question} 的第一步是什么？`,
          ...(sheet.subject === 'english' ? { hint_en: `Look at the first word in ${c.question}?` } : {}),
        })),
      }),
      latencyMs: 10,
      usage: { inputTokens: 20, outputTokens: 20, cachedInputTokens: 0 },
    }],
  })),
});

const setupPlaces = (name: string): { places: Places; recPath: string } => {
  const cards = join(root, `${name}.cards.yaml`);
  const explainDir = join(root, `${name}-explain`);
  mkdirSync(explainDir, { recursive: true });
  copyFileSync(at('../../../evals/rubrics/cards.yaml'), cards);
  copyFileSync(explainCasesPath, join(explainDir, 'cases.json'));
  const recPath = join(explainDir, 'replies.json');
  writeFileSync(recPath, JSON.stringify(makeRecording(), null, 2));
  return {
    places: { cards, batches: join(root, `${name}-batches`), practice: at('../../../evals/practice'), labels: at('../../../evals/practice/labels.yaml'), explain: explainDir },
    recPath,
  };
};

describe('eval:rubric with T148 explain recordings', () => {
  it('makes 20-row K-note and E-mistake sheets with all required fields and no code verdict', { meta: { guards: ['R374.18'] } }, () => {
    const { places, recPath } = setupPlaces('k-note-e-mistake');
    for (const [rubric, prefix] of [['K-note', 'k-note-v1.0-b1'], ['E-mistake', 'e-mistake-v1.0-b1']] as const) {
      const made = main(['sheet', '--rubric', rubric, '--batch', '1', '--count', '20', '--from', recPath], places);
      expect(made.code, made.out).toBe(0);
      const raw = readFileSync(join(places.batches, `${prefix}.parent.yaml`), 'utf8');
      const sheet = readSheet(raw, `${prefix}.parent.yaml`);
      expect(sheet.rows).toHaveLength(20);
      for (const row of sheet.rows) {
        expect(row.show).toContain('题目：');
        expect(row.show).toContain('她写的：');
        expect(row.show).toContain('正确答案：');
        expect(row.show).toContain('学习记录：');
        expect(row.show).toContain('讲解：');
      }
      expect(raw).not.toMatch(/note-pick|calc-or-empty|learned-claim|hint-leak|noteSignFound|styleFindings|removedHints/);
    }
  });

  it('makes E-method and G-start sheets from the same T148 recording', { meta: { guards: ['R374.19'] } }, () => {
    const { places, recPath } = setupPlaces('reuse-recording');
    const method = main(['sheet', '--rubric', 'E-method', '--batch', '1', '--count', '2', '--from', recPath], places);
    expect(method.code, method.out).toBe(0);
    const start = main(['sheet', '--rubric', 'G-start', '--batch', '1', '--count', '5', '--from', recPath], places);
    expect(start.code, start.out).toBe(0);
    const startRows = readSheet(readFileSync(join(places.batches, 'g-start-v1.1-b1.parent.yaml'), 'utf8'), 'g-start').rows;
    expect(startRows).toHaveLength(5);
    expect(startRows.every((r) => r.show.includes('提示：'))).toBe(true);
  });

  it('reports no code check when agreeing on K-note or E-mistake sheets', { meta: { guards: ['R374.20'] } }, () => {
    const { places, recPath } = setupPlaces('agree-k-note');
    expect(main(['sheet', '--rubric', 'K-note', '--batch', '1', '--count', '20', '--from', recPath], places).code).toBe(0);
    for (const role of ['parent', 'second']) {
      const f = join(places.batches, `k-note-v1.0-b1.${role}.yaml`);
      writeFileSync(f, readFileSync(f, 'utf8').replace(/^( +label:)$/gm, '$1 PASS').replace(/^reader:$/m, 'reader: person'));
    }
    const res = main(['agree', '--rubric', 'K-note', '--batch', '1'], places);
    expect(res.code, res.out).toBe(0);
    expect(res.out).toContain('20 of 20 agreed');
    expect(res.out).toContain('Code check: none for K-note.');
  });
});
