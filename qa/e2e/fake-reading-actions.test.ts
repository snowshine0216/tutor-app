import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIXTURES } from './server';
import { scriptedVoice, wavPcm } from './fake-voice-script';

const FRAME = 640;
const tools = [{ name: 'check_answer', description: '', parameters: {} }];
const wav = (name: string) => wavPcm(readFileSync(`${FIXTURES}/audio/${name}`));
const sendClip = (send: (frame: Buffer) => void, name: string) => {
  const pcm = Buffer.concat([wav(name), Buffer.alloc(1000 * 32)]);
  for (let i = 0; i < pcm.length; i += FRAME) send(pcm.subarray(i, i + FRAME));
};

const runClips = async (clips: string[]) => {
  const got: string[] = [];
  const session = await scriptedVoice().open(
    { instructions: 'Amy likes oranges very much {"at":3}', voice: 'v', speed: 0, tools },
    { userText: (text) => got.push(text) },
  );
  clips.forEach((name) => sendClip(session.sendAudio, name));
  await session.close();
  return got;
};

describe('T112 letter-blank fake reading scripts', () => {
  it('picks the refusal script (o, no, p) when opened with thirteen.wav', async () => {
    expect(await runClips(['thirteen.wav', 'thirteen.wav', 'thirteen.wav'])).toEqual(['o', 'no', 'p']);
  });

  it('picks the confirm control script (o, yes) when opened with check.wav', async () => {
    expect(await runClips(['check.wav', 'thirteen.wav'])).toEqual(['o', 'yes']);
  });

  it('picks the three-unclear offer script (good, dog, bad, yes) when opened with read.wav', async () => {
    expect(await runClips(['read.wav', 'thirteen.wav', 'thirteen.wav', 'thirteen.wav'])).toEqual(['good', 'dog', 'bad', 'yes']);
  });
});
