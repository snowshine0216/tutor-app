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

describe('T164 follow-up: speaking uses the same diary length limits as typing', () => {
  it('allows appending to a merged diary above 5000 up to 20000 and refuses above 20000 keeping text in the box', { meta: { guards: ['R397.40'] } }, async () => {
    const merged = '字'.repeat(5001);
    const { store: dStore, puts } = makeDiary(merged);
    dStore.show(DAY); await flush();
    expect(insertIntoDiary(dStore, DAY, '你好')).toBe('ok');
    expect(dStore.snapshot().entries[DAY]?.text).toBe(`${merged}\n你好`);
    expect(puts).toEqual([`${merged}\n你好`]);

    // Refuses past 20,000 while keeping spoken text in the dictation box
    const nearFull = '满'.repeat(19_999);
    const { store: fullDiary, puts: fullPuts } = makeDiary(nearFull);
    fullDiary.show(DAY); await flush();
    let pushFrame: (f: Float32Array) => void = () => undefined;
    const dict = createDictationStore({
      openMic: async (onFrame) => { pushFrame = onFrame; return { stop: () => undefined }; },
      post: async () => ({ text: '你好', heard: '你好', corrected: false }),
      stopSpeech: () => undefined,
    });
    dict.start({ kind: 'diary', day: DAY }); await flush();
    pushFrame(new Float32Array(16_000));
    dict.stop(); await flush();
    expect(dict.snapshot()).toMatchObject({ phase: 'result', text: '你好' });
    dict.applyInsert((t, text) => insertIntoDiary(fullDiary, t.day, text));
    expect(fullDiary.snapshot().entries[DAY]?.text).toBe(nearFull);
    expect(fullPuts).toEqual([]);
    expect(dict.snapshot()).toMatchObject({ phase: 'result', text: '你好' });

    // Refuses crossing 5,000 when diary is still within the soft limit, keeping text in the box
    const under = '短'.repeat(4999);
    const { store: softDiary, puts: softPuts } = makeDiary(under);
    softDiary.show(DAY); await flush();
    dict.applyInsert((t, text) => insertIntoDiary(softDiary, t.day, text));
    expect(softDiary.snapshot().entries[DAY]?.text).toBe(under);
    expect(softPuts).toEqual([]);
    expect(dict.snapshot()).toMatchObject({ phase: 'result', text: '你好' });
  });
});
