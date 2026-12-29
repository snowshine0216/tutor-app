import { describe, expect, it } from 'vitest';
import { createDiaryStore } from '../diary/store';
import { insertIntoDiary } from './insert';
import { createDictationStore } from './store';

const DAY = '2026-12-28';
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };

const makeDiary = (initial: string) => {
  const puts: string[] = [];
  const store = createDiaryStore({
    get: async () => ({ days: [{ day: DAY, text: initial, version: 1 }] }),
    put: async (d, b) => { puts.push(b.text); return { day: d, text: b.text, version: 2, merged: false }; },
  }, DAY);
  return { store, puts };
};

const makeDictation = async () => {
  let pushFrame: (f: Int16Array) => void = () => undefined;
  const dict = createDictationStore({
    openMic: async (onFrame) => { pushFrame = onFrame; return { stop: () => undefined }; },
    post: async () => ({ text: '你好', heard: '你好', corrected: false }),
    stopSpeech: () => undefined,
  });
  dict.start({ kind: 'diary', day: DAY }); await flush();
  pushFrame(new Int16Array(16_000));
  dict.stop(); await flush();
  expect(dict.snapshot()).toMatchObject({ phase: 'result', text: '你好' });
  return dict;
};

const checkRefused = async (dict: ReturnType<typeof createDictationStore>, initial: string) => {
  const { store, puts } = makeDiary(initial);
  store.show(DAY); await flush();
  dict.applyInsert((t, text) => insertIntoDiary(store, t.day, text));
  expect(store.snapshot().entries[DAY]?.text).toBe(initial);
  expect(puts).toEqual([]);
  expect(dict.snapshot()).toMatchObject({ phase: 'result', text: '你好' });
};

describe('T164 follow-up: speaking uses the same diary length limits as typing', () => {
  it('allows appending to a merged diary above 5000 up to 20000 and refuses above 20000 keeping text in the box', { meta: { guards: ['R397.40'] } }, async () => {
    const merged = '字'.repeat(5001);
    const { store: dStore, puts } = makeDiary(merged);
    dStore.show(DAY); await flush();
    expect(insertIntoDiary(dStore, DAY, '你好')).toBe('ok');
    expect(dStore.snapshot().entries[DAY]?.text).toBe(`${merged}\n你好`);
    expect(puts).toEqual([`${merged}\n你好`]);
    const dict = await makeDictation();
    await checkRefused(dict, '满'.repeat(19_999));
    await checkRefused(dict, '短'.repeat(4999));
  });

  it('accepts speech reaching exactly 20000 chars on a merged diary above 5000 and refuses 20001', { meta: { guards: ['R397.47'] } }, async () => {
    const exactBase = '字'.repeat(19_997);
    const { store: okStore, puts } = makeDiary(exactBase);
    okStore.show(DAY); await flush();
    const okDict = await makeDictation();
    okDict.applyInsert((t, text) => insertIntoDiary(okStore, t.day, text));
    expect(okStore.snapshot().entries[DAY]?.text).toBe(`${exactBase}\n你好`);
    expect(okStore.snapshot().entries[DAY]?.text).toHaveLength(20_000);
    expect(puts).toEqual([`${exactBase}\n你好`]);
    const refuseDict = await makeDictation();
    await checkRefused(refuseDict, '字'.repeat(19_998));
  });
});
