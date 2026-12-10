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
