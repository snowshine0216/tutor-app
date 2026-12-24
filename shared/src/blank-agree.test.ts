import { describe, expect, it } from 'vitest';
import { readBlankReply } from './blank-reply';
import { fittingGap } from './blank-fills';
import { EN_AGREE_WORDS, EN_LEAD_PHRASES, EN_TAIL_PHRASES, ZH_YES_RE } from './blank-words';
import { buildEnglishFillSpec } from './reading-check';

const catBlank = (() => {
  const spec = buildEnglishFillSpec({
    subject: 'english', kind: 'fill', sentence: 'It is a c _ t.', options: [], answer: 'a', accepted: ['cat'],
  });
  if (spec.kind !== 'english-fill') throw new Error('expected english-fill');
  return { sentence: 'It is a c _ t.', answer: spec.answer, accepted: spec.accepted, readings: spec.readings };
})();

describe('Part 1: clear yes vs question/doubt framing', () => {
  it.each([
    'is that right', 'is it right', 'is it correct', 'should it be right',
    'I think yes', '可能，对', '可能 对', '应该对', '对 吧', '对吧', '对吗', '对不对', '对 不 对',
  ])('"%s" returns asking, never yes', (reply) => {
    expect(readBlankReply(catBlank, reply)).toEqual({ kind: 'asking' });
  });

  it.each(['yes⁇', 'yes⁈', 'yes⁉', 'yes‽'])('treats "%s" as asking, never yes', { meta: { guards: ['R272.5'], cases: [
    'Part 1: clear yes vs question/doubt framing treats "yes⁇" as asking, never yes',
    'Part 1: clear yes vs question/doubt framing treats "yes⁈" as asking, never yes',
    'Part 1: clear yes vs question/doubt framing treats "yes⁉" as asking, never yes',
    'Part 1: clear yes vs question/doubt framing treats "yes‽" as asking, never yes',
  ] } }, (reply) => {
    expect(readBlankReply(catBlank, reply)).toEqual({ kind: 'asking' });
  });

  it.each([
    'yes', 'right', 'correct', "that's right", 'that is right', "it's right", 'it is right',
    'yes I do', 'oh yes', 'Oh, yes!', 'okay right', 'yes please', 'right, thank you',
    'yes thanks', 'yes teacher', '老师，对', '喵老师，是的', '对的', '对啊', '对呀', '没错', '是的', '好的',
  ])('"%s" stays yes', (reply) => {
    expect(readBlankReply(catBlank, reply)).toEqual({ kind: 'yes' });
  });

  it('keeps hesitation returning asking and "maybe yes" returning unclear', () => {
    expect(readBlankReply(catBlank, 'um, yes')).toEqual({ kind: 'asking' });
    expect(readBlankReply(catBlank, 'maybe yes')).toEqual({ kind: 'unclear' });
  });
});

const perfNow = (): number => Date.now();
const PERF_VOCAB = ['对了', '对的', '是的', '应该是', '可能是', '我说的是', '空格里填', '喵老师', '我觉得', '填的是', '对不对', '可以吗', '那个', '这里'];
const buildPerfInput = (limit: number): string => {
  let s = '';
  for (let i = 0; s.length < limit; i++) {
    const a = PERF_VOCAB[i % PERF_VOCAB.length]!;
    const b = PERF_VOCAB[(i * 3 + 1) % PERF_VOCAB.length]!;
    s += i % 2 === 0 ? a : a + b;
  }
  return s.slice(0, limit - 1) + '猫';
};
const avgMs = (text: string): number => {
  const t0 = perfNow();
  for (let i = 0; i < 5; i++) readBlankReply(catBlank, text);
  return (perfNow() - t0) / 5;
};

describe('Part 4: linear time and bounded input length', () => {
  it('handles "对了" repeated 23 times + "猫" quickly', () => {
    const t0 = perfNow();
    expect(readBlankReply(catBlank, '对了'.repeat(23) + '猫')).toEqual({ kind: 'unclear' });
    expect(perfNow() - t0).toBeLessThan(50);
  });

  it('returns unclear immediately for replies longer than 800 characters', () => {
    const long = 'a '.repeat(401).trim();
    expect(long.length).toBeGreaterThan(800);
    expect(readBlankReply(catBlank, long)).toEqual({ kind: 'unclear' });
  });

  it('scales nearly linearly from 100 to 800 chars across repeated framing words and pairs', () => {
    const t100 = avgMs(buildPerfInput(100));
    const t800 = avgMs(buildPerfInput(800));
    expect(t100).toBeLessThan(50);
    expect(t800).toBeLessThan(50);
    expect(t800).toBeLessThan(Math.max(t100 * 20, 10));
  });
});

describe('Part 5: new Chinese framing words and mhm hesitation', () => {
  it('keeps bare "mhm" as asking, never yes', () => {
    expect(readBlankReply(catBlank, 'mhm')).toEqual({ kind: 'asking' });
    expect(readBlankReply(catBlank, 'mhm, yes')).toEqual({ kind: 'asking' });
  });

  it.each([
    '缺 A', '少了 A', '这里缺 A', '缺字母 A', '缺一个 A', '里面是 A', '第一个是 A', 'a mhm',
  ])('"%s" is right on c _ t (a)', (reply) => {
    expect(readBlankReply(catBlank, reply).kind).toBe('right');
  });

  it.each([
    '缺 B', '少了 B', '这里缺 B', '缺字母 B', '缺一个 B', '里面是 B', '第一个是 B', 'b mhm',
    '缺了 B', '少 B', '个 B', '里 B', '空格 B', '空 B',
  ])('"%s" asks about B instead of saving', (reply) => {
    expect(readBlankReply(catBlank, reply)).toEqual({ kind: 'letters', letters: 'b', plain: true });
  });
});

const AGREE_FRAME_PHRASES = new Set([
  'that is', "that's", 'it is', "it's", 'i do', 'thank you', 'thanks', 'please', 'teacher',
  'the letter is', 'the letter', 'a letter', 'letter', 'i mean', 'i meant', 'i said',
  'the answer is', 'my answer is',
  '老师', '喵老师', '啊', '呀', '字母', '我说', '我说的是', '答案是',
]);
const YES_LIST = [...EN_AGREE_WORDS, '对', '是的', '对的', '没错', '好', '好的', '是', '嗯'];
const FRAME_LIST = [
  ...EN_LEAD_PHRASES.map((p) => p.join(' ')),
  ...EN_TAIL_PHRASES.map((p) => p.join(' ')),
  '可能', '可能是', '应该', '应该是', '我觉得', '吗', '吧', '对吧', '是吧', '好吧', '对不对', '是不是',
];
const isAllAgree = (parts: readonly string[]) =>
  parts.every((p) => EN_AGREE_WORDS.has(p) || ZH_YES_RE.test(p) || AGREE_FRAME_PHRASES.has(p)
    || /^(?:that is|that's|it is|it's) (?:right|correct)$/.test(p));

const badYesFor = (yes: string, frame: string): string[] => {
  if (isAllAgree([yes, frame])) return [];
  const shapes = [`${yes} ${frame}`, `B ${yes} ${frame}`, `${yes} B ${frame}`, `${yes} ${frame} B`];
  return shapes.filter((s) => readBlankReply(catBlank, s).kind === 'yes');
};

describe('T112 p10 part 2: one definition of clear yes', () => {
  it.each(['B is that right', 'B, is it right', '可能是 B 对', '对，是 B 吧'])('"%s" asks again, never yes', (reply) => {
    expect(readBlankReply(catBlank, reply)).toEqual({ kind: 'letters', letters: 'b', plain: true, asking: true });
  });

  it('allows kind yes only when remaining words are yes words or agree frames', () => {
    const bad = YES_LIST.flatMap((yes) => FRAME_LIST.flatMap((frame) => badYesFor(yes, frame)));
    expect(bad).toEqual([]);
  });
});

describe('T112 p10 part 3: right answer inside other Chinese', () => {
  it.each(['填上 A', '中间是 A', '大写 A', '小写 a', '我知道是 A', '加 A', '填入 A', 'A 啦'])('"%s" is right', (reply) => {
    expect(readBlankReply(catBlank, reply)).toEqual({ kind: 'right', answer: 'a' });
  });

  it('keeps negation and question forms unchanged', () => {
    expect(readBlankReply(catBlank, '不是 A')).toEqual({ kind: 'no' });
    expect(readBlankReply(catBlank, '别填 A')).toEqual({ kind: 'unclear' });
    expect(readBlankReply(catBlank, '什么是 A')).toEqual({ kind: 'unclear' });
    expect(readBlankReply(catBlank, 'A 是什么')).toEqual({ kind: 'unclear' });
    expect(readBlankReply(catBlank, '是不是 A')).toEqual({ kind: 'unclear' });
  });
});

describe('T112 p11: naming agree frames and negated unknown Chinese', () => {
  it.each([
    'Yes, I mean B', 'yeah I said bee', 'OK, the letter B', '好的，字母 B',
    'yes, a letter B', 'yes, letter B', 'yes, the letter is B', 'yes, I meant B',
    'yes, the answer is B', 'yes, my answer is B', '对，我说 B', '对，我说的是 B', '对，答案是 B',
  ])('"%s" returns yes with letter b', (reply) => {
    expect(readBlankReply(catBlank, reply)).toEqual({ kind: 'yes', letters: 'b' });
  });

  it.each(['I mean B', 'the letter B', '字母 B', '答案是 B'])('"%s" without yes word stays asking letter b', (reply) => {
    expect(readBlankReply(catBlank, reply)).toEqual({ kind: 'letters', letters: 'b', plain: true });
  });

  it.each(['不能填 A', '不可以是 A', '我不想填 A', 'A 不行', '无 A', '没有 A', '别写 A'])('"%s" is never right', (reply) => {
    expect(readBlankReply(catBlank, reply).kind).not.toBe('right');
    expect(readBlankReply(catBlank, reply)).toEqual({ kind: 'unclear' });
  });

  it('allows 没错 inside unknown Chinese while keeping 对不对/是不是 unclear', () => {
    expect(readBlankReply(catBlank, '没错，cat 的 A')).toEqual({ kind: 'right', answer: 'cat' });
    expect(readBlankReply(catBlank, '没错，猫 A')).toEqual({ kind: 'right', answer: 'a' });
    expect(readBlankReply(catBlank, '对不对，cat 的 A')).toEqual({ kind: 'unclear' });
    expect(readBlankReply(catBlank, '是不是，cat 的 A')).toEqual({ kind: 'unclear' });
  });
});

describe('T112 p10 part 5: bounded gap match and single-pass readNoRest', () => {
  it('rejects an 800-letter word on b_n_n_s quickly', { timeout: 5_000 }, () => {
    const readings = [{ pattern: 'b_n_n_s', word: 'bananas', missing: 'aaa', lead: '', trail: '' }];
    const long = `b${'n'.repeat(798)}a`;
    const t0 = perfNow();
    expect(fittingGap(readings, long)).toBeUndefined();
    expect(perfNow() - t0).toBeLessThan(15);
  });

  it('strips repeated leading 不， and no in one pass', () => {
    expect(readBlankReply(catBlank, `${'不，'.repeat(80)}b`)).toEqual({ kind: 'no', letters: 'b' });
    expect(readBlankReply(catBlank, `${'no, '.repeat(80)}b`)).toEqual({ kind: 'no', letters: 'b' });
    expect(readBlankReply(catBlank, `${'不，'.repeat(80)}a`)).toEqual({ kind: 'right', answer: 'a' });
  });
});
