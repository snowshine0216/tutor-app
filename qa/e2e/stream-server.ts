// Private fake server for the J1 streaming read-aloud journey: sends >0.5 s of 24 kHz PCM at once,
// holds the clip open until POST /__qa/stream/release, then sends the tail and finishes.
import { fakeVoice, FAKE_USAGE, type FakeTurn } from '../../backend/src/voice/fake-provider';
import { bootFakeServer, PLACEHOLDER_KEYS } from './server';

const FIRST_PCM_BYTES = 28_800; // 0.6 s at 24 kHz mono 16-bit (> 24_000 pre-buffer)
const TAIL_PCM_BYTES = 4_800; // 0.1 s

const tonePcm = (bytes: number): Buffer => {
  const samples = new Int16Array(bytes / 2);
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.round(4000 * Math.sin((2 * Math.PI * 440 * i) / 24_000));
  return Buffer.from(samples.buffer);
};

const port = Number(process.argv[2] ?? 0);
let active: FakeTurn | null = null;
let held = false;
let finished = false;

const voice = fakeVoice({
  pace: (turn) => {
    active = turn;
    held = true;
    finished = false;
    turn.started();
    turn.audio(tonePcm(FIRST_PCM_BYTES));
  },
});

const server = await bootFakeServer({ env: PLACEHOLDER_KEYS, voice: () => voice.provider });
server.app.get('/__qa/stream/status', async () => ({ held, finished }));
server.app.post('/__qa/stream/release', async () => {
  if (active && held) {
    const turn = active;
    active = null;
    held = false;
    finished = true;
    turn.audio(tonePcm(TAIL_PCM_BYTES));
    turn.done();
    turn.usage(FAKE_USAGE);
  }
  return { released: true, finished };
});

await server.app.listen({ port, host: '127.0.0.1' });
const stop = async () => { await server.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
