import { expect, type Page, type TestInfo } from '@playwright/test';
import { injectMic, sayLine } from './mic';
import { step } from './steps';

const captions = (page: Page) => page.getByRole('region', { name: '和喵老师讲题' }).getByRole('status');

const PLAYBACK_WITNESS = `(() => {
  const stats = { starts: 0, stopsBeforeFinal: 0, startsAtStop: 0, startsAtFinal: 0 };
  let final = false;
  const NativeSocket = WebSocket;
  window.WebSocket = class extends NativeSocket {
    constructor(...args) {
      super(...args);
      if (new URL(this.url).pathname !== '/ws/check-talk') return;
      this.addEventListener('message', ({ data }) => {
        if (typeof data === 'string' && JSON.parse(data).type === 'transcript' && !final) {
          stats.startsAtFinal = stats.starts;
          final = true;
        }
      });
    }
  };
  const start = AudioBufferSourceNode.prototype.start;
  const stop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.buffer) stats.starts++;
    start.apply(this, args);
  };
  AudioBufferSourceNode.prototype.stop = function (...args) {
    if (this.buffer && !final) { stats.stopsBeforeFinal++; stats.startsAtStop = stats.starts; }
    stop.apply(this, args);
  };
  Object.assign(window, { checkVoicePlayback: stats });
})();`;

const watchRecognition = (page: Page) => {
  const state = { connections: 0, closed: false, frames: [] as unknown[] };
  page.on('websocket', socket => {
    if (!new URL(socket.url()).pathname.endsWith('/ws/check-talk')) return;
    state.connections++;
    socket.on('framereceived', ({ payload }) => state.frames.push(typeof payload === 'string' ? JSON.parse(payload) : 'audio'));
    socket.on('close', () => { state.closed = true; });
  });
  return state;
};

const interrupt = async (page: Page, info: TestInfo) => step(page, info, 7, 'voice-interrupts-reading', async () => {
  await page.getByRole('button', { name: '讲给我听', exact: true }).click();
  await expect(page.getByText('正在听你说…')).toBeVisible();
  await expect.poll(() => page.evaluate('window.checkVoicePlayback.starts')).toBeGreaterThan(0);
  const question = sayLine(page, 'teach-question.wav');
  await expect.poll(() => page.evaluate('window.checkVoicePlayback.stopsBeforeFinal')).toBeGreaterThan(0);
  await expect(captions(page)).toContainText('3 够减 8 吗？');
  await question;
  await expect(captions(page)).toContainText('3 比 8 小');
  const witness = await page.evaluate('window.checkVoicePlayback') as { startsAtStop: number; startsAtFinal: number };
  expect(witness.startsAtFinal).toBe(witness.startsAtStop);
});

const finish = async (page: Page, info: TestInfo) => step(page, info, 8, 'voice-finishes-and-disconnects', async () => {
  await sayLine(page, 'teach-not-enough.wav');
  await expect(captions(page)).toContainText('13 减 8 等于几');
  const recapRead = page.waitForRequest(r => r.url().endsWith('/api/speak') && r.postDataJSON().text.includes('是你自己算出来的'));
  await sayLine(page, 'teach-five.wav');
  await expect(captions(page)).toContainText('是你自己算出来的');
  await recapRead;
  await expect(page.locator('.it.bad')).not.toContainText('应该是');
  await sayLine(page, 'teach-recap.wav');
  await expect(page.locator('.it.bad')).toContainText('应该是 5');
});

// The fake provider starts a new sound and repeats each reply, as in the family trial: the page is told it ended.
const expectRecognized = (received: ReturnType<typeof watchRecognition>) => {
  const typeOf = (f: unknown) => (f as { type?: string }).type;
  expect(received.frames.filter(f => typeOf(f) === 'speechEnded').length).toBeGreaterThanOrEqual(3);
  expect(received.frames.filter(f => !/^speech/.test(typeOf(f) ?? ''))).toEqual([
    { type: 'ready' }, ...['为什么不用 3 减？', '不够', '5', '从 10 里减'].map(text => ({ type: 'transcript', text })), { type: 'closed' },
  ]);
};

export const checkVoiceJourney = async (page: Page, info: TestInfo, check: () => Promise<void>) => {
  const received = watchRecognition(page);
  await injectMic(page);
  await page.addInitScript(PLAYBACK_WITNESS);
  await check();
  expect(received.connections).toBe(0);
  await interrupt(page, info);
  await finish(page, info);
  expect(received.connections).toBe(1);
  await expect.poll(() => received.closed).toBe(true);
  expectRecognized(received);
};
