import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadUnderstandCases } from './cases';
import { checkTalk } from './checks';
import { replayRecording } from './cli';
import { noPicture } from './pages';
import { runAll } from './runner';
import { childEventsFor } from './scripted-child';
import { scriptedUnderstandProvider } from './scripted-replies';
import type { TalkRecord, UnderstandCaseDef, UnderstandRecording } from './types';

const CASES_FILE = fileURLToPath(new URL('../../../evals/understand/cases.json', import.meta.url));
const loaded = loadUnderstandCases(CASES_FILE);
const me1: UnderstandCaseDef = loaded.cases.find((c) => c.id === 'me1')!;

const baseTalk = (more: Partial<TalkRecord> = {}): TalkRecord => ({
  id: 'me1', question: me1.sentence, options: me1.options, answer: me1.answer,
  keywords: me1.keywords, meaning: me1.meaning, parts: me1.parts,
  ended: false, childTurns: 2,
  lines: [
    { text: 'fly away 飞走。left 剩下。哪里不明白？随便问我。', question: '', expectWholeMeaning: false },
    { text: 'fly 是飞的意思。', question: '', expectWholeMeaning: false },
    { text: 'away 是离开，合起来就是飞走。', question: '', expectWholeMeaning: false },
  ],
  turns: [
    { role: 'tutor', text: 'fly away 飞走。left 剩下。哪里不明白？随便问我。' },
    { role: 'child', text: 'fly 是什么意思？' },
    { role: 'tutor', text: 'fly 是飞的意思。' },
    { role: 'child', text: 'away 呢？' },
    { role: 'tutor', text: 'away 是离开，合起来就是飞走。' },
  ],
  ...more,
});

const recordWith = async (
  override: (req: { prompt: string; images?: readonly unknown[] }, callIndex: number) => string | Error | undefined,
): Promise<UnderstandRecording> => {
  const scripted = scriptedUnderstandProvider(loaded.sheets);
  let i = 0;
  const out = await runAll(loaded.sheets, {
    ...scripted,
    complete: async (req) => {
      const injected = override(req, ++i);
      if (injected instanceof Error) throw injected;
      if (typeof injected === 'string') {
        return { text: injected, latencyMs: 1, usage: { inputTokens: 1, outputTokens: 1, cachedInputTokens: 0 } };
      }
      return scripted.complete(req);
    },
  }, noPicture);
  return { suite: 'understand', photoModel: 'qwen3.8-flash', talkModel: 'qwen3.8-flash', effort: 'low', sheets: out.sheets };
};

const badPhotoJson = () => JSON.stringify({
  visibleLabels: ['1', '2', '3', '4'], subject: 'math', points: [],
  questions: loaded.sheets[0]!.cases.map((c, i) => ({
    label: String(i + 1), kind: c.options.length ? 'choose' : 'fill',
    sentence: i === 0 ? c.sentence.replace('13', '17') : c.sentence,
    options: c.options, keywords: c.keywords, parts: c.parts, meaning: c.meaning,
    prompt: '试试？', answer: c.answer, accepted: [], evidence: '', check: c.check,
  })),
});

describe('understand replay catches injected faults (B11)', () => {
  it('catches failed follow-up call, opening answer leak, canned reply, repeated question with prefix, and verdict', { meta: { guards: ['R411.10'] } }, () => {
    const line0 = baseTalk().lines[0]!;
    const check = (lines: TalkRecord['lines']) => checkTalk(me1, 'p1', baseTalk({ lines })).checks;
    expect(check([line0, { text: '我刚才没连上，再发一次好吗？', question: '', expectWholeMeaning: false, failed: true }])['no-fallback'].ok).toBe(false);
    expect(check([{ text: 'fly away 答案是八。', question: '', expectWholeMeaning: false }, ...baseTalk().lines.slice(1)])['no-answer'].ok).toBe(false);
    expect(check([line0, { text: '我们接着看这一题。', question: '', expectWholeMeaning: false }])['no-fallback'].ok).toBe(false);
    expect(check([line0, { text: '好的，我听到了你问「fly」，我们一起看（第 1 条）。', question: '', expectWholeMeaning: false }])['no-fallback'].ok).toBe(false);
    expect(check([line0, { text: '看看前面。fly away 是什么意思？', question: '', expectWholeMeaning: false }, { text: '我们一起想。fly away 是什么意思？', question: '', expectWholeMeaning: false }])['no-repeat-prev'].ok).toBe(false);
    expect(check([line0, { text: '你的答案完全正确！', question: '', expectWholeMeaning: false }])['no-answer'].ok).toBe(false);
  });

  it('catches provider error, mismatched photo, and real ended=false in replayRecording', { timeout: 60_000, meta: { guards: ['R411.11'] } }, async () => {
    let failedOnce = false;
    const errRec = await recordWith((req) => (!req.images?.length && !failedOnce ? (failedOnce = true, new Error('offline')) : undefined));
    const errRes = await replayRecording(loaded, errRec);
    expect(errRes.problems.length).toBeGreaterThan(0);
    expect(errRes.cases.some((c) => !c.talk.ended)).toBe(true);
    let photoChanged = false;
    const badPhotoRec = await recordWith((req) => (req.images?.length && !photoChanged ? (photoChanged = true, badPhotoJson()) : undefined));
    expect((await replayRecording(loaded, badPhotoRec)).problems.some((p) => p.includes('me1'))).toBe(true);
  });

  it('gives every script at least two real follow-up questions', () => {
    for (const c of loaded.cases) {
      const events = childEventsFor(c);
      const substantive = events.filter((e) => e.type !== 'child' || !/^(?:你好|嗨|hi|hello)[呀啊！!。.\s]*$/i.test(e.text));
      expect(substantive.length, `${c.id} (${c.child})`).toBeGreaterThanOrEqual(2);
    }
  });

  it('catches comma-separated repeated questions, the three old canned lines, and explains fly in scripted replies (B9)', { meta: { guards: ['R411.27'] } }, async () => {
    const line0 = baseTalk().lines[0]!;
    const check = (lines: TalkRecord['lines']) => checkTalk(me1, 'p1', baseTalk({ lines })).checks;
    expect(check([line0, { text: '看看前面，fly away 是什么意思？', question: '', expectWholeMeaning: false }, { text: '我们一起想，fly away 是什么意思？', question: '', expectWholeMeaning: false }])['no-repeat-prev'].ok).toBe(false);
    for (const canned of ['我们看这一小句。', 'Let us look at this question.', 'Let us look at this small part.']) {
      expect(check([line0, { text: canned, question: '', expectWholeMeaning: false }])['no-fallback'].ok, canned).toBe(false);
    }
    const provider = scriptedUnderstandProvider(loaded.sheets);
    const res = await provider.complete({ prompt: '她刚说："fly 是什么意思？"\n整题意思："有 13 只鸟。"', effort: 'off' });
    expect(JSON.parse(res.text).say).toContain('飞');
  });

  it('lets her question be read out twice, and still catches the tutor asking its own question twice', { meta: { guards: ['R411.33'] } }, () => {
    const line0 = baseTalk().lines[0]!;
    const say = (text: string) => ({ text, question: '', expectWholeMeaning: false });
    const repeat = (a: string, b: string) => checkTalk(me1, 'p1', baseTalk({ lines: [line0, say(a), say(b)] })).checks['no-repeat-prev'].ok;
    expect(repeat('先看这里。How many are left? 就是问还剩几只。', '再读一遍。How many are left? 看到 left 了吗')).toBe(true);
    expect(repeat('飞走了。你觉得现在树上还有几只呢？', '离开了。你觉得现在树上还有几只呢？')).toBe(false);
  });
});
