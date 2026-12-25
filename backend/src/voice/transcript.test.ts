import { describe, it, expect, vi } from 'vitest';
import { startRelay, type RelayDeps } from './relay';
import { fakeVoice } from './fake-provider';
import type { UsageRow } from '../usage/ledger';
import { makeTurnBuffer } from './transcript';

const settings = { tutorName: '喵老师', childName: '小雨', voice: 'v1', speed: 0 };
const socket = { sendJson: () => undefined, sendBinary: () => undefined, close: () => undefined };

const openRelay = async (opts: { silent?: boolean; kit?: RelayDeps['kit']; ts?: number } = {}) => {
  const f = fakeVoice({ silent: opts.silent });
  const rows: UsageRow[] = [];
  const relay = await startRelay({
    socket, provider: f.provider, settings, record: (x) => rows.push(x), now: () => new Date(opts.ts ?? 100), kit: opts.kit,
  });
  return { f, rows, relay };
};

describe('voice transcript buffer', () => {
  it('VOICE: keeps final child/tutor texts in order, deduplicates immediate say echoes, clips at 20,000 chars', () => {
    const buf = makeTurnBuffer();
    buf.childFinal('  第一句  ');
    buf.tutorSay('好的，我们来看');
    buf.tutorFinal('好的，我们来看');
    buf.tutorFinal('好的，我们来看');
    buf.childFinal('x'.repeat(25_000));
    expect(buf.take().map((t) => [t.who, t.text.length])).toEqual([['child', 3], ['tutor', 7], ['tutor', 7], ['child', 20_000]]);
    expect(buf.take()).toEqual([]);
  });
});

describe('relay transcript recording', () => {
  it('VOICE: stores final texts once without partials or audio, including interrupted turns', async () => {
    const kit = { specs: [], run: async () => [], resolveTurn: (t: string) => (t === 'P 对吗' ? { kind: 'reply' as const, speak: 'Great job!' } : { kind: 'continue' as const }) };
    const { f, rows, relay } = await openRelay({ silent: true, kit });
    f.emit().userText?.('P 对', false);
    f.emit().botText?.('Look at', false);
    f.emit().userText?.('P 对吗', true);
    f.emit().botText?.('stale late reply', true);
    f.emit().audio?.(Buffer.alloc(960, 7));
    await relay.onClose();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'voice', purpose: 'voice', cost: 0, inputTokens: 0, outputTokens: 0, meta: { turns: [{ who: 'child', text: 'P 对吗' }, { who: 'tutor', text: 'Great job!' }] } });
    expect(rows[0].meta).not.toHaveProperty('prompt');
    expect(JSON.stringify(rows[0])).not.toMatch(/Look at|stale late reply/);
  });

  it('VOICE: attaches waiting turns to the next usage row and skips an empty close row', async () => {
    const { f, rows, relay } = await openRelay({ silent: true, ts: 200 });
    f.emit().userText?.('你好', true);
    f.emit().botText?.('你', false);
    f.emit().botText?.('你好呀！', true);
    f.emit().usage?.({ inputText: 10, inputAudio: 2, cachedText: 0, cachedAudio: 0, outputText: 5, outputAudio: 8 });
    await relay.onClose();
    expect(rows).toHaveLength(1);
    expect(rows[0].meta).toEqual({ turns: [{ who: 'child', text: '你好' }, { who: 'tutor', text: '你好呀！' }] });
  });

  it('VOICE: records client say lines once even when provider emits botText echo', async () => {
    const { rows, relay } = await openRelay({ ts: 300 });
    relay.onText(JSON.stringify({ type: 'say', text: 'Question 2.' }));
    await new Promise((res) => setTimeout(res, 10));
    await relay.onClose();
    expect(rows).toHaveLength(1);
    expect(rows[0].meta).toEqual({ turns: [{ who: 'tutor', text: 'Question two.' }] });
  });

  it('VOICE: stores a direct-speech line retried after 3 s without audio only once', async () => {
    vi.useFakeTimers();
    const kit = { specs: [], run: async () => [], resolveTurn: (t: string) => (t === 'P 对吗' ? { kind: 'reply' as const, speak: 'Great job!' } : { kind: 'continue' as const }) };
    const { f, rows, relay } = await openRelay({ silent: true, kit });
    try {
      f.emit().userText?.('P 对吗', true);
      await vi.advanceTimersByTimeAsync(3_100);
      expect(f.said).toEqual(['Great job!', 'Great job!']);
      await relay.onClose();
    } finally { vi.useRealTimers(); }
    expect(rows).toHaveLength(1);
    expect(rows[0].meta).toEqual({ turns: [{ who: 'child', text: 'P 对吗' }, { who: 'tutor', text: 'Great job!' }] });
  });

  it('VOICE: stores the same tutor sentence again when genuinely spoken in a later turn', async () => {
    const kit = { specs: [], run: async () => [], resolveTurn: () => ({ kind: 'reply' as const, speak: 'Great job!' }) };
    const { f, rows, relay } = await openRelay({ silent: true, kit });
    f.emit().userText?.('第一题', true);
    f.emit().audioStarted?.();
    f.emit().userText?.('第二题', true);
    f.emit().audioStarted?.();
    await relay.onClose();
    expect(rows).toHaveLength(1);
    expect(rows[0].meta).toEqual({
      turns: [{ who: 'child', text: '第一题' }, { who: 'tutor', text: 'Great job!' }, { who: 'child', text: '第二题' }, { who: 'tutor', text: 'Great job!' }],
    });
  });

  it('VOICE: stores the same client say line again after audio arrived on the previous reply', async () => {
    const kit = { specs: [], run: async () => [], resolveTurn: () => ({ kind: 'reply' as const, speak: 'Great job!' }) };
    const { f, rows, relay } = await openRelay({ silent: true, kit });
    f.emit().userText?.('P 对吗', true);
    f.emit().audioStarted?.();
    relay.onText(JSON.stringify({ type: 'say', text: 'Great job!' }));
    await relay.onClose();
    expect(rows).toHaveLength(1);
    expect(rows[0].meta).toEqual({ turns: [{ who: 'child', text: 'P 对吗' }, { who: 'tutor', text: 'Great job!' }, { who: 'tutor', text: 'Great job!' }] });
  });

  it('VOICE: a usage event before the 3 s retry does not store the line twice', async () => {
    vi.useFakeTimers();
    const kit = { specs: [], run: async () => [], resolveTurn: (t: string) => (t === 'P 对吗' ? { kind: 'reply' as const, speak: 'Great job!' } : { kind: 'continue' as const }) };
    const { f, rows, relay } = await openRelay({ silent: true, kit });
    try {
      f.emit().userText?.('P 对吗', true);
      f.emit().usage?.({ inputText: 5, inputAudio: 0, cachedText: 0, cachedAudio: 0, outputText: 2, outputAudio: 4 });
      await vi.advanceTimersByTimeAsync(3_100);
      expect(f.said).toEqual(['Great job!', 'Great job!']);
      await relay.onClose();
    } finally { vi.useRealTimers(); }
    const allTurns = rows.flatMap((r) => (r.meta as { turns?: Array<{ who: string; text: string }> } | undefined)?.turns ?? []);
    expect(allTurns).toEqual([{ who: 'child', text: 'P 对吗' }, { who: 'tutor', text: 'Great job!' }]);
  });

  it('VOICE: leftover audio before the 3 s retry does not store the line twice', async () => {
    vi.useFakeTimers();
    const kit = { specs: [], run: async () => [], resolveTurn: (t: string) => (t === 'P 对吗' ? { kind: 'reply' as const, speak: 'Great job!' } : { kind: 'continue' as const }) };
    const { f, rows, relay } = await openRelay({ silent: true, kit });
    try {
      f.emit().userText?.('P 对吗', true);
      f.emit().audio?.(Buffer.alloc(480, 9)); // stale audio from cancelled reply, dropped by relay
      await vi.advanceTimersByTimeAsync(3_100);
      expect(f.said).toEqual(['Great job!', 'Great job!']);
      await relay.onClose();
    } finally { vi.useRealTimers(); }
    const allTurns = rows.flatMap((r) => (r.meta as { turns?: Array<{ who: string; text: string }> } | undefined)?.turns ?? []);
    expect(allTurns).toEqual([{ who: 'child', text: 'P 对吗' }, { who: 'tutor', text: 'Great job!' }]);
  });
});
