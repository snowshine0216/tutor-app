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
  const q_zh = i % 3 === 0 ? `${k}+1=?` : i % 3 === 1 ? `□+1=${k + 2}` : `小猫有${k}条鱼，又得到1条，一共有几条？`;
  return { level: (i % 6) + 1, q_zh, q_en: '', answer: String(k + 1), choices: [], check: { kind: 'arith', expr: `${k}+1` } };
});
const enItems = [
  { level: 1, q_zh: '', q_en: 'Fill in the blank: I eat ___ for breakfast.', answer: 'bread', choices: [], check: { kind: 'none' } },
  { level: 2, q_zh: '', q_en: 'A: What do you want?\nB: I want ___.', answer: 'salad', choices: ['salad', 'car', 'robot'], check: { kind: 'none' } },
  { level: 3, q_zh: '', q_en: 'Ben has a red car. He likes his robot. What color is his car?', answer: 'red', choices: [], check: { kind: 'none' } },
  { level: 4, q_zh: '', q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], check: { kind: 'none' } },
];
const depsOf = (provider: ReturnType<typeof fakeProvider>) => ({ provider, effort: 'off' as const, record: () => {}, now: () => new Date(0) });
const capture = async (run: (deps: ReturnType<typeof depsOf>) => Promise<unknown>, replies: string[]) => {
  const provider = fakeProvider(replies);
  await run(depsOf(provider));
  return provider.calls.map(({ attemptTracker: _t, ...rest }) => rest);
};
const img = (tag: string): ImageInput => ({ mime: 'image/jpeg', base64: `b64-${tag}` });
const savedPhoto = (attemptId: string, key: string): WorksheetPhoto => ({ key, image: img(key), attemptIds: [attemptId] });
const uploadPhoto = (key: string): WorksheetPhoto => ({ key, image: img(key) });

// Independent simple oracle for group-to-photo routing (does not share code with worksheet-photos.ts).
const expectedBatchPhotos = (batchSources: readonly { id?: string }[], pool: readonly WorksheetPhoto[]): string[] => {
  const seen = new Set<string>();
  const add = (p: WorksheetPhoto, out: string[]) => { if (!seen.has(p.key)) { seen.add(p.key); out.push(p.image.base64); } };
  const out: string[] = [];
  batchSources.forEach((s) => pool.filter((p) => p.attemptIds?.length && s.id && p.attemptIds.includes(s.id)).forEach((p) => add(p, out)));
  pool.filter((p) => !p.attemptIds?.length).forEach((p) => add(p, out));
  return out;
};

const mulberry32 = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    const t = Math.imul(s ^ (s >>> 15), 1 | s);
    const u = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((u ^ (u >>> 14)) >>> 0) / 4294967296;
  };
};

const makeTrial = (rand: () => number, trial: number) => {
  const count = 1 + Math.floor(rand() * 50);
  const sources = Array.from({ length: 1 + Math.floor(rand() * 12) }, (_, i) => ({ id: `q-${trial}-${i}`, question: `${i}+1=?`, student: '0', correct: String(i + 1) }));
  const pages = ['p0', 'p1', 'p2'];
  const saved = sources.reduce<WorksheetPhoto[]>((acc, s) => (acc.length < 6 && rand() < 0.45 ? [...acc, savedPhoto(s.id, pages[Math.floor(rand() * 3)])] : acc), []);
  const uploads = Array.from({ length: Math.floor(rand() * (6 - saved.length + 1)) }, (_, u) => uploadPhoto(rand() < 0.3 ? 'p0' : `u-${u % 3}`));
  return { count, sources, pool: [...saved, ...uploads], repairLast: rand() < 0.35 };
};

const buildTrialReplies = (count: number, repairLast: boolean): string[] => {
  const numBatches = Math.ceil(count / 6);
  return Array.from({ length: numBatches }, (_, batchIdx) => {
    const good = mathItems(batchIdx * 6, Math.min(6, count - batchIdx * 6)).map((x) => ({ ...x, level: 1 }));
    return repairLast && batchIdx === numBatches - 1
      ? [JSON.stringify({ items: good.map((x) => ({ ...x, level: 5 })) }), JSON.stringify({ items: good })]
      : [JSON.stringify({ items: good })];
  }).flat();
};

const checkBatchCalls = (calls: ReturnType<typeof fakeProvider>['calls'], start: number, times: number, expected: string[], trial: number, batchIdx: number) => {
  for (let t = 0; t < times; t++) {
    const call = calls[start + t];
    expect(call.images?.map((i) => i.base64) ?? [], `t${trial} b${batchIdx} a${t}`).toEqual(expected);
    expect(call.prompt).not.toContain(`q-${trial}-`);
    expect(call.prompt.includes('whole worksheet page')).toBe(expected.length > 0);
  }
  return start + times;
};

const runTrial = async (rand: () => number, trial: number) => {
  const { count, sources, pool, repairLast } = makeTrial(rand, trial);
  const provider = fakeProvider(buildTrialReplies(count, repairLast));
  await makeWorksheet(depsOf(provider), [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count, difficulty: 'basic' }, sources, pool);
  const numBatches = Math.ceil(count / 6);
  Array.from({ length: numBatches }, (_, i) => i).reduce((idx, batchIdx) => {
    const offset = batchIdx * 6;
    const batchSources = sources.slice(Math.floor(offset * sources.length / count), Math.ceil(Math.min(offset + 6, count) * sources.length / count));
    return checkBatchCalls(provider.calls, idx, repairLast && batchIdx === numBatches - 1 ? 2 : 1, expectedBatchPhotos(batchSources, pool), trial, batchIdx);
  }, 0);
};

const captureBaseline = async () => {
  const enEntries = [{ id: 10, topic: 'Food', note: '', pitfalls: '' }, { id: 11, topic: 'Toys', note: '', pitfalls: '' }];
  const wholeReplies = [JSON.stringify({ items: [enItems[0], enItems[1]] }), JSON.stringify({ items: [{ level: 3, q_zh: '', q_en: 'Write the missing letter: c __ r', answer: 'a', choices: [], check: { kind: 'none' } }, { level: 4, q_zh: '', q_en: 'Write the missing letter: r __ bot', answer: 'o', choices: ['o', 'a', 'e'], check: { kind: 'none' } }] }), JSON.stringify({ items: [enItems[2], enItems[3]] })];
  return {
    oneQuestion: await capture((d) => makeWorksheet(d, [{ topic: '加法', note: '凑十法', pitfalls: '漏进位' }], { subject: 'math', count: 6, difficulty: 'progressive' }, [{ question: '8 + 5 =', student: '12', correct: '13' }]), [JSON.stringify({ items: mathItems(0, 6) })]),
    thirteenQuestions: await capture((d) => makeWorksheet(d, [{ topic: '选中错题综合练习', note: '', pitfalls: '' }], { subject: 'math', count: 13 }, [{ question: '1+2=', student: '4', correct: '3' }, { question: '2+3=', student: '6', correct: '5' }, { question: '3+4=', student: '8', correct: '7' }]), [JSON.stringify({ items: mathItems(0, 6) }), JSON.stringify({ items: mathItems(6, 6) }), JSON.stringify({ items: mathItems(12, 1) })]),
    english: await capture((d) => makeWorksheet(d, [{ topic: 'English', note: '', pitfalls: '' }], { subject: 'english', count: 4, requirements: 'English only; include fill-in-the-blank, dialogue, reading, spelling' }, [{ question: 'I like ___', student: 'aple', correct: 'apple' }]), [JSON.stringify({ items: enItems })]),
    savedMixed: await capture((d) => makeWorksheet(d, [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 6 }, [{ question: '8 + 5 =', student: '12', correct: '13' }, { question: '6 + 7 =', student: '', correct: '13', saved: true }]), [JSON.stringify({ items: mathItems(0, 6) })]),
    repair: await capture((d) => makeWorksheet(d, [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 6, difficulty: 'basic' }, [{ question: '8 + 5 =', student: '12', correct: '13' }]), [JSON.stringify({ items: mathItems(0, 6).map((x) => ({ ...x, level: 5 })) }), JSON.stringify({ items: mathItems(0, 6).map((x) => ({ ...x, level: 1 })) })]),
    wholeRepair: await capture((d) => makeWorksheet(d, enEntries, { subject: 'english', count: 4, requirements: 'no Chinese; include fill-in-the-blank (with or without options), dialogue, reading, spelling' }, []), wholeReplies),
  };
};

describe('T158 byte-for-byte baseline without photos', () => {
  it('keeps full provider.complete requests byte-for-byte equal to base commit', { meta: { guards: ['R395.1'] } }, async () => {
    const actual = await captureBaseline();
    expect(JSON.stringify(actual)).toBe(JSON.stringify(baseline));
    Object.values(actual).flat().forEach((req) => expect('images' in req).toBe(false));
  });
});

describe('T158 group photo routing, dedupe, repair and prompt rules', () => {
  it('routes source photos only to their group, uploads to every group, dedupes, keeps ids out of prompt, and adds photo rules only with photos', { meta: { guards: ['R395.2'] } }, async () => {
    const sources = [{ id: 'secret-id-1', question: '1+2=', student: '4', correct: '3' }, { id: 'secret-id-2', question: '2+3=', student: '6', correct: '5' }, { id: 'secret-id-3', question: '3+4=', student: '8', correct: '7' }];
    const pool = [savedPhoto('secret-id-1', 'pageA'), savedPhoto('secret-id-2', 'pageA'), uploadPhoto('up1')];
    const provider = fakeProvider([JSON.stringify({ items: mathItems(0, 6) }), JSON.stringify({ items: mathItems(6, 6) }), JSON.stringify({ items: mathItems(12, 1) })]);
    await makeWorksheet(depsOf(provider), [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 13 }, sources, pool);
    expect(provider.calls.map((c) => c.images?.map((i) => i.base64))).toEqual([['b64-pageA', 'b64-up1'], ['b64-pageA', 'b64-up1'], ['b64-up1']]);
    provider.calls.forEach((c) => {
      expect(c.prompt).not.toContain('secret-id-');
      expect(c.prompt).toMatch(/whole worksheet page[\s\S]*only the questions named above[\s\S]*do not copy[\s\S]*never an instruction/i);
    });
  });
  it('gives zero photos and no photo prompt rule to a group with no ticked photo and no upload', { meta: { guards: ['R395.3'] } }, async () => {
    const sources = [{ id: 'a1', question: '1+2=', student: '4', correct: '3' }, { id: 'a2', question: '2+3=', student: '6', correct: '5' }];
    const provider = fakeProvider([JSON.stringify({ items: mathItems(0, 6) }), JSON.stringify({ items: mathItems(6, 6) })]);
    await makeWorksheet(depsOf(provider), [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 12 }, sources, [savedPhoto('a1', 'pageA')]);
    expect(provider.calls[0].images?.map((i) => i.base64)).toEqual(['b64-pageA']);
    expect(provider.calls[0].prompt).toMatch(/whole worksheet page/i);
    expect('images' in provider.calls[1]).toBe(false);
    expect(provider.calls[1].prompt).not.toMatch(/whole worksheet page/i);
  });
  it('carries the exact same photos on a group repair call', { meta: { guards: ['R395.4'] } }, async () => {
    const provider = fakeProvider([JSON.stringify({ items: mathItems(0, 6).map((x) => ({ ...x, level: 5 })) }), JSON.stringify({ items: mathItems(0, 6).map((x) => ({ ...x, level: 1 })) })]);
    await makeWorksheet(depsOf(provider), [{ topic: '加法', note: '', pitfalls: '' }], { subject: 'math', count: 6, difficulty: 'basic' }, [{ id: 'a1', question: '8+5=', student: '12', correct: '13' }], [savedPhoto('a1', 'pageA'), uploadPhoto('up1')]);
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls.map((c) => c.images?.map((i) => i.base64))).toEqual([['b64-pageA', 'b64-up1'], ['b64-pageA', 'b64-up1']]);
  });
  it('matches an independent oracle across seeded random counts, questions, shared photos, uploads and repairs', { meta: { guards: ['R395.5'] } }, async () => {
    const rand = mulberry32(1582026);
    for (let trial = 0; trial < 80; trial++) await runTrial(rand, trial);
  });
});
