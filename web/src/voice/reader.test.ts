import { describe, it, expect } from 'vitest';
import { makeReader, type ReaderDeps } from './reader';

const tick = () => new Promise((r) => setTimeout(r, 0));
const deps = (o: { fail?: boolean; slow?: Record<string, number> } = {}) => {
  const log: string[] = [];
  const d: ReaderDeps = {
    fetchAudio: (text) => new Promise((res, rej) => setTimeout(() => (o.fail ? rej(new Error('503')) : res(new Blob([text]))), o.slow?.[text] ?? 0)),
    play: (_b, onEnd) => { log.push('play'); return { stop: () => { log.push('stop'); onEnd(); } }; },
    browser: (text, _lang, onStart) => { log.push(`browser:${text}`); onStart(); return { stop: () => log.push('browser-stop') }; },
  };
  return { d, log };
};

describe('makeReader (who speaks a line)', () => {
  it('doubao mode plays the fetched audio and marks talking', async () => {
    const { d, log } = deps(); const moods: string[] = [];
    makeReader(d)('你好', 'zh', 'doubao', () => moods.push('talk'), () => moods.push('idle'));
    await tick(); await tick();
    expect(log).toEqual(['play']);
    expect(moods).toEqual(['talk']);
  });
  it('falls back to the browser voice when the server fails', async () => {
    const { d, log } = deps({ fail: true });
    makeReader(d)('你好', 'zh', 'doubao', () => undefined, () => undefined);
    await tick(); await tick();
    expect(log).toEqual(['browser:你好']);
  });
  it('browser mode never calls the server', async () => {
    const { d, log } = deps();
    makeReader({ ...d, fetchAudio: () => { throw new Error('should not fetch'); } })('hi', 'en', 'browser', () => undefined, () => undefined);
    expect(log).toEqual(['browser:hi']);
  });
  it('the latest line wins: a slow earlier line is dropped and the playing one stops', async () => {
    const { d, log } = deps({ slow: { first: 20 } });
    const read = makeReader(d);
    read('first', 'zh', 'doubao', () => undefined, () => undefined);
    read('second', 'zh', 'doubao', () => undefined, () => undefined);
    await new Promise((r) => setTimeout(r, 40));
    expect(log).toEqual(['play']);
    read('third', 'zh', 'doubao', () => undefined, () => undefined);
    expect(log).toEqual(['play', 'stop']);
  });
  it('an empty line just stops whatever is speaking', async () => {
    const { d, log } = deps();
    const read = makeReader(d);
    read('a', 'zh', 'doubao', () => undefined, () => undefined);
    await tick(); await tick();
    read('', 'zh', 'doubao', () => undefined, () => undefined);
    expect(log).toEqual(['play', 'stop']);
  });
});

describe('makeReader states (D33: loading → playing → idle, for the listen buttons)', () => {
  const track = () => { const states: string[] = []; return { states, on: (s: string) => states.push(s) }; };
  it('doubao: loading while the audio is fetched, playing while it plays, idle at the end', async () => {
    const { d } = deps(); const t = track();
    let end = () => {};
    const read = makeReader({ ...d, play: (_b, onEnd) => { end = onEnd; return { stop: onEnd }; } });
    read('你好', 'zh', 'doubao', () => undefined, () => undefined, t.on);
    expect(t.states).toEqual(['loading']);
    await tick(); await tick();
    expect(t.states).toEqual(['loading', 'playing']);
    end();
    expect(t.states).toEqual(['loading', 'playing', 'idle']);
  });
  it('a server failure still ends in playing (browser voice) and then idle', async () => {
    const { d } = deps({ fail: true }); const t = track();
    makeReader(d)('你好', 'zh', 'doubao', () => undefined, () => undefined, t.on);
    await tick(); await tick();
    expect(t.states).toEqual(['loading', 'playing']);
  });
  it('a newer line sets a still-loading line to idle exactly once', async () => {
    const { d } = deps({ slow: { first: 20 } }); const a = track(); const b = track();
    const read = makeReader(d);
    read('first', 'zh', 'doubao', () => undefined, () => undefined, a.on);
    read('second', 'zh', 'doubao', () => undefined, () => undefined, b.on);
    await new Promise((r) => setTimeout(r, 40));
    expect(a.states).toEqual(['loading', 'idle']);
    expect(b.states).toEqual(['loading', 'playing']);
  });
  it('stopping a playing line (empty text) sets it idle once', async () => {
    const { d } = deps(); const a = track();
    const read = makeReader(d);
    read('a', 'zh', 'doubao', () => undefined, () => undefined, a.on);
    await tick(); await tick();
    read('', 'zh', 'doubao', () => undefined, () => undefined);
    expect(a.states).toEqual(['loading', 'playing', 'idle']);
  });
});
