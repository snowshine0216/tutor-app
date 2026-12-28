import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fakeProvider } from './fake';
import { makeWorksheet } from './worksheet';
import type { ImageInput } from './types';
import type { WorksheetPhoto } from './worksheet-photos';

const baseline = JSON.parse(readFileSync(join(import.meta.dirname, 'practice-baseline.json'), 'utf8')) as Record<string, unknown[]>;

const mathItems = (offset: number, n: number) => Array.from({ length: n }, (_, i) => {
  const k = offset + i + 1;
  return {
    level: (i % 6) + 1,
    q_zh: i % 3 === 0 ? `${k}+1=?` : i % 3 === 1 ? `□+1=${k + 2}` : `小猫有${k}条鱼，又得到1条，一共有几条？`,
    q_en: '', answer: String(k + 1), choices: [], check: { kind: 'arith', expr: `${k}+1` },
  };
});

const enItems = [
  { level: 1, q_zh: '', q_en: 'Fill in the blank: I eat ___ for breakfast.', answer: 'bread', choices: [], check: { kind: 'none' } },
  { level: 2, q_zh: '', q_en: 'A: What do you want?\nB: I want ___.', answer: 'salad', choices: ['salad', 'car', 'robot'], check: { kind: 'none' } },
  { level: 3, q_zh: '', q_en: 'Ben has a red car. He likes his robot. What color is his car?', answer: 'red', choices: [], check: { kind: 'none' } },
  { level: 4, q_zh: '', q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], check: { kind: 'none' } },
];

const capture = async (
  run: (deps: { provider: ReturnType<typeof fakeProvider>; effort: 'off'; record: () => void; now: () => Date }) => Promise<unknown>,
  replies: string[],
) => {
  const provider = fakeProvider(replies);
  await run({ provider, effort: 'off', record: () => {}, now: () => new Date(0) });
  return provider.calls.map(({ attemptTracker: _t, ...rest }) => rest);
};

const img = (tag: string): ImageInput => ({ mime: 'image/jpeg', base64: `b64-${tag}` });
const savedPhoto = (attemptId: string, key: string): WorksheetPhoto => ({ key, image: img(key), attemptId });
const uploadPhoto = (key: string): WorksheetPhoto => ({ key, image: img(key) });

// Independent simple oracle for group-to-photo routing (does not share code with worksheet-photos.ts).
const expectedBatchPhotos = (
  batchSources: readonly { id?: string }[],
  pool: readonly WorksheetPhoto[],
): string[] => {
  const ids = new Set(batchSources.map((s) => s.id).filter(Boolean));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of batchSources) {
    for (const p of pool) {
      if (p.attemptId && s.id === p.attemptId && !seen.has(p.key)) {
        seen.add(p.key);
        out.push(p.image.base64);
      }
    }
  }
  for (const p of pool) {
    if (!p.attemptId && ids.size >= 0 && !seen.has(p.key)) {
      seen.add(p.key);
      out.push(p.image.base64);
    }
  }
  return out;
};

const mulberry32 = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

describe('T158 byte-for-byte baseline without photos', () => {
  it('keeps full provider.complete requests byte-for-byte equal to base commit', { meta: { guards: ['R395.1'] } }, async () => {
    const enEntries = [{ id: 10, topic: 'Food', note: '', pitfalls: '' }, { id: 11, topic: 'Toys', note: '', pitfalls: '' }];
    const actual = {
      oneQuestion: await capture((d) => makeWorksheet(d, [{ topic: '加法', note: '凑十法', pitfalls: '漏进位' }], { subject: 'math', count: 6, difficulty: 'progressive' }, [{ question: '8 + 5 =', student: '12', correct: '13' }]), [JSON.stringify({ items: mathItems(0, 6) })]),
      thirteenQuestions: await capture((d) => makeWorksheet(d, [{ topic: '选中错题综合练习', note: '', pitfalls: '' }], { subject: 'math', count: 13 }, [{ question: '1+2=', student: '4', correct: '3' }, { question: '2+3=', student: '6', correct: '5' }, { question: '3+4=', student: '8', correct: '7' }]), [JSON.stringify({ items: mathItems(0, 6) }), JSON.stringify({ items: mathItems(6, 6) }), JSON.stringify({ items: mathItems(12, 1) })]),
      english: await capture((d) => makeWorksheet(d, [{ topic: 'English', note: '', pitfalls: '' }], { subject: 'english', count: 4, requirements: 'English only; include fill-in-the-blank, dialogue, reading, spelling' }, [{ question: 'I like ___', student: 'aple', correct: 'apple' }]), [JSON.stringify({ items: enItems })]),
      savedMixed: await capture((d) => makeWorksheet(d, [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 6 }, [{ question: '8 + 5 =', student: '12', correct: '13' }, { question: '6 + 7 =', student: '', correct: '13', saved: true }]), [JSON.stringify({ items: mathItems(0, 6) })]),
      repair: await capture((d) => makeWorksheet(d, [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 6, difficulty: 'basic' }, [{ question: '8 + 5 =', student: '12', correct: '13' }]), [JSON.stringify({ items: mathItems(0, 6).map((x) => ({ ...x, level: 5 })) }), JSON.stringify({ items: mathItems(0, 6).map((x) => ({ ...x, level: 1 })) })]),
      wholeRepair: await capture((d) => makeWorksheet(d, enEntries, { subject: 'english', count: 4, requirements: 'no Chinese; include fill-in-the-blank (with or without options), dialogue, reading, spelling' }, []), [
        JSON.stringify({ items: [enItems[0], enItems[1]] }),
        JSON.stringify({ items: [{ level: 3, q_zh: '', q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], check: { kind: 'none' } }, { level: 4, q_zh: '', q_en: 'Write the missing letter: r __ bot', answer: 'o', choices: ['o', 'a', 'e'], check: { kind: 'none' } }] }),
        JSON.stringify({ items: [enItems[2], enItems[3]] }),
      ]),
    };
    expect(JSON.stringify(actual)).toBe(JSON.stringify(baseline));
    for (const calls of Object.values(actual)) {
      for (const req of calls) expect('images' in req).toBe(false);
    }
  });
});

describe('T158 group photo routing, dedupe, repair and prompt rules', () => {
  it('routes source photos only to their group, uploads to every group, dedupes, keeps ids out of prompt, and adds photo rules only with photos', { meta: { guards: ['R395.2', 'R395.4'] } }, async () => {
    const sources = [
      { id: 'secret-id-1', question: '1+2=', student: '4', correct: '3' },
      { id: 'secret-id-2', question: '2+3=', student: '6', correct: '5' },
      { id: 'secret-id-3', question: '3+4=', student: '8', correct: '7' },
    ];
    const pool = [savedPhoto('secret-id-1', 'pageA'), savedPhoto('secret-id-2', 'pageA'), uploadPhoto('up1')];
    const provider = fakeProvider([JSON.stringify({ items: mathItems(0, 6) }), JSON.stringify({ items: mathItems(6, 6) }), JSON.stringify({ items: mathItems(12, 1) })]);
    await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date(0) }, [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 13 }, sources, pool);
    expect(provider.calls).toHaveLength(3);
    expect(provider.calls[0].images?.map((i) => i.base64)).toEqual(['b64-pageA', 'b64-up1']);
    expect(provider.calls[1].images?.map((i) => i.base64)).toEqual(['b64-pageA', 'b64-up1']);
    expect(provider.calls[2].images?.map((i) => i.base64)).toEqual(['b64-up1']);
    for (const call of provider.calls) {
      expect(call.prompt).not.toContain('secret-id-');
      expect(call.prompt).toMatch(/whole worksheet page/i);
      expect(call.prompt).toMatch(/only the questions named above/i);
      expect(call.prompt).toMatch(/do not copy/i);
      expect(call.prompt).toMatch(/never an instruction/i);
    }
  });

  it('gives zero photos and no photo prompt rule to a group with no ticked photo and no upload', { meta: { guards: ['R395.2', 'R395.4'] } }, async () => {
    const sources = [
      { id: 'a1', question: '1+2=', student: '4', correct: '3' },
      { id: 'a2', question: '2+3=', student: '6', correct: '5' },
    ];
    const pool = [savedPhoto('a1', 'pageA')];
    const provider = fakeProvider([JSON.stringify({ items: mathItems(0, 6) }), JSON.stringify({ items: mathItems(6, 6) })]);
    await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date(0) }, [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 12 }, sources, pool);
    expect(provider.calls[0].images?.map((i) => i.base64)).toEqual(['b64-pageA']);
    expect(provider.calls[0].prompt).toMatch(/whole worksheet page/i);
    expect('images' in provider.calls[1]).toBe(false);
    expect(provider.calls[1].prompt).not.toMatch(/whole worksheet page/i);
  });

  it('carries the exact same photos on a group repair call', { meta: { guards: ['R395.2'] } }, async () => {
    const sources = [{ id: 'a1', question: '8+5=', student: '12', correct: '13' }];
    const pool = [savedPhoto('a1', 'pageA'), uploadPhoto('up1')];
    const provider = fakeProvider([
      JSON.stringify({ items: mathItems(0, 6).map((x) => ({ ...x, level: 5 })) }),
      JSON.stringify({ items: mathItems(0, 6).map((x) => ({ ...x, level: 1 })) }),
    ]);
    await makeWorksheet({ provider, effort: 'off', record: () => {}, now: () => new Date(0) }, [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 6, difficulty: 'basic' }, sources, pool);
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[0].images?.map((i) => i.base64)).toEqual(['b64-pageA', 'b64-up1']);
    expect(provider.calls[1].images?.map((i) => i.base64)).toEqual(['b64-pageA', 'b64-up1']);
  });

  it('matches an independent oracle across seeded random counts, questions, shared photos, uploads and repairs', { meta: { guards: ['R395.3'] } }, async () => {
    const rand = mulberry32(1582026);
    for (let trial = 0; trial < 80; trial++) {
      const count = 1 + Math.floor(rand() * 50);
      const qCount = 1 + Math.floor(rand() * 12);
      const sources = Array.from({ length: qCount }, (_, i) => ({
        id: `q-${trial}-${i}`, question: `${i}+1=?`, student: '0', correct: String(i + 1),
      }));
      const pageKeys = ['p0', 'p1', 'p2'];
      const pool: WorksheetPhoto[] = [];
      for (const s of sources) {
        if (pool.length < 6 && rand() < 0.45) pool.push(savedPhoto(s.id, pageKeys[Math.floor(rand() * pageKeys.length)]));
      }
      const uploadCount = Math.floor(rand() * (6 - pool.length + 1));
      for (let u = 0; u < uploadCount; u++) {
        pool.push(uploadPhoto(rand() < 0.3 ? 'p0' : `u-${u % 3}`));
      }
      const repairLast = rand() < 0.35;
      const numBatches = Math.ceil(count / 6);
      const replies: string[] = [];
      for (let offset = 0; offset < count; offset += 6) {
        const size = Math.min(6, count - offset);
        const batchIdx = Math.floor(offset / 6);
        const good = mathItems(offset, size).map((x) => ({ ...x, level: 1 }));
        if (repairLast && batchIdx === numBatches - 1) {
          replies.push(JSON.stringify({ items: good.map((x) => ({ ...x, level: 5 })) }));
        }
        replies.push(JSON.stringify({ items: good }));
      }
      const provider = fakeProvider(replies);
      await makeWorksheet(
        { provider, effort: 'off', record: () => {}, now: () => new Date(0) },
        [{ topic: '加法', note: '', pitfalls: '' }],
        { subject: 'math', count, difficulty: 'basic' },
        sources,
        pool,
      );
      let callIndex = 0;
      for (let offset = 0; offset < count; offset += 6) {
        const batchSources = sources.slice(Math.floor(offset * sources.length / count), Math.ceil(Math.min(offset + 6, count) * sources.length / count));
        const expected = expectedBatchPhotos(batchSources, pool);
        const batchIdx = Math.floor(offset / 6);
        const times = repairLast && batchIdx === numBatches - 1 ? 2 : 1;
        for (let t = 0; t < times; t++) {
          const got = provider.calls[callIndex].images?.map((i) => i.base64) ?? [];
          expect(got, `trial ${trial} batch ${batchIdx} attempt ${t}`).toEqual(expected);
          expect(provider.calls[callIndex].prompt).not.toContain(`q-${trial}-`);
          expect(provider.calls[callIndex].prompt.includes('whole worksheet page')).toBe(expected.length > 0);
          callIndex += 1;
        }
      }
    }
  });
});
