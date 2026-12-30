import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { loadUnderstandCases } from '../understand/cases';
import { noPicture } from '../understand/pages';
import { runAll } from '../understand/runner';
import { scriptedUnderstandProvider } from '../understand/scripted-replies';
import type { UnderstandRecording } from '../understand/types';
import { main, type Places } from './cli';
import { readSheet } from './sheet';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'rubrics-t151-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const loaded = loadUnderstandCases(at('../../../evals/understand/cases.json'));

const record = async (): Promise<UnderstandRecording> => {
  const out = await runAll(loaded.sheets, scriptedUnderstandProvider(loaded.sheets), noPicture);
  return { suite: 'understand', photoModel: 'qwen3.8-flash', talkModel: 'qwen3.8-flash', effort: 'low', sheets: out.sheets };
};

const setup = async (name: string) => {
  const cards = join(root, `${name}.cards.yaml`);
  const understand = join(root, `${name}-understand`);
  mkdirSync(understand, { recursive: true });
  copyFileSync(at('../../../evals/rubrics/cards.yaml'), cards);
  const recPath = join(understand, 'replies.json');
  writeFileSync(recPath, JSON.stringify(await record(), null, 2));
  const places: Places = {
    cards, batches: join(root, `${name}-batches`), practice: at('../../../evals/practice'),
    labels: at('../../../evals/practice/labels.yaml'), understand,
  };
  return { places, recPath };
};

describe('eval:rubric with T151 understand recordings', () => {
  it('makes R-words, R-self and R-meaning sheets from an understand recording without code results', { timeout: 60_000, meta: { guards: ['R404.2'] } }, async () => {
    const { places, recPath } = await setup('sheets');
    for (const [rubric, file] of [['R-words', 'r-words-draft-1-b1'], ['R-self', 'r-self-draft-1-b1'], ['R-meaning', 'r-meaning-draft-1-b1']] as const) {
      const made = main(['sheet', '--rubric', rubric, '--batch', '1', '--count', '3', '--from', recPath], places);
      expect(made.code, made.out).toBe(0);
      const raw = readFileSync(join(places.batches, `${file}.parent.yaml`), 'utf8');
      const sheet = readSheet(raw, `${file}.parent.yaml`);
      expect(sheet.rows).toHaveLength(3);
      expect(sheet.rows[0]!.show).toContain('题目：');
      expect(sheet.rows.map((r) => r.show).join('\n')).not.toMatch(/key-words|held-meaning|no-answer|hard-first|one-question|end-meaning|no-fallback|turn-limit/);
    }
    const words = readSheet(readFileSync(join(places.batches, 'r-words-draft-1-b1.parent.yaml'), 'utf8'), 'r-words');
    expect(words.rows.every((r) => r.show.includes('关键词：'))).toBe(true);
    expect(words.rows.every((r) => !r.show.includes('喵老师：'))).toBe(true);
    const self = readSheet(readFileSync(join(places.batches, 'r-self-draft-1-b1.parent.yaml'), 'utf8'), 'r-self');
    expect(self.rows.every((r) => r.show.includes('喵老师：'))).toBe(true);
    const meaning = readSheet(readFileSync(join(places.batches, 'r-meaning-draft-1-b1.parent.yaml'), 'utf8'), 'r-meaning');
    expect(meaning.rows.every((r) => r.show.includes('喵老师：') && r.show.includes('她：'))).toBe(true);
  });

  it('refuses an understand card without --from', { meta: { guards: ['R404.3'] } }, async () => {
    const { places } = await setup('nofrom');
    const made = main(['sheet', '--rubric', 'R-words', '--batch', '1', '--count', '3'], places);
    expect(made.code).toBe(1);
    expect(made.out).toMatch(/R-words needs --from/);
  });
});
