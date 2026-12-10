// T18 live smoke (costs ≈ ¥0.10): npm run voice:relay -- [file.wav]   (16 kHz mono int16; needs npm run dev)
import { readFileSync } from 'node:fs';
import WebSocket from 'ws';
const [wavPath = 'data/spike/q1.wav'] = process.argv.slice(2);
const wav = readFileSync(wavPath); const pcm = wav.subarray(44);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ws = new WebSocket('ws://localhost:8787/ws/voice');
let audioBytes = 0; let botText = ''; let done = false; const t0 = Date.now(); let firstAudio = 0;
ws.on('message', (d, bin) => {
  if (bin) { audioBytes += (d as Buffer).length; if (!firstAudio) firstAudio = Date.now(); return; }
  const m = JSON.parse(d.toString());
  if (m.type === 'userText' && m.final) console.log('child said :', m.text);
  if (m.type === 'botText' && m.done) botText = m.text;
  if (m.type === 'audioDone') done = true;
  if (!['userText', 'botText'].includes(m.type)) console.log('←', JSON.stringify(m));
});
await new Promise((r) => ws.once('open', r));
await sleep(1000); // let the session open
for (let o = 0; o < pcm.length; o += 3200) { ws.send(pcm.subarray(o, o + 3200)); await sleep(100); }
const sent = Date.now();
for (let i = 0; i < 300 && !done; i++) await sleep(100);
console.log('tutor said :', botText);
console.log(`audio back : ${(audioBytes / 48000).toFixed(1)} s; first audio ${firstAudio ? ((firstAudio - sent) / 1000).toFixed(1) : '-'} s after the question ended; total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await sleep(3000); // response.done (usage) follows the last audio
ws.close(); await sleep(1500);
