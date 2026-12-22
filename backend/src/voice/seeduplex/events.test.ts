import { describe, it, expect } from 'vitest';
import { sessionCreate, sessionUpdate, audioAppend, toolResult, toolResults, sessionClose, responseCancel, mute, unmute, parseServerEvent } from './events';

describe('client event builders (docs/vendor/doubao-seeduplex-api.md)', () => {
  it('session.create carries model 1.2.6.1, audio formats, voice, speed, instructions and tools', () => {
    const ev = sessionCreate({
      instructions: '你是喵老师', voice: 'zh_female_vv_uranus_bigtts', speed: -10,
      tools: [{ name: 'check_homework', description: '检查作业', parameters: { type: 'object', properties: {} } }],
    });
    expect(ev).toMatchObject({
      type: 'session.create',
      session: {
        model: '1.2.6.1',
        instructions: '你是喵老师',
        audio: {
          input: { format: { type: 'pcm', rate: 16000 } },
          output: { format: { type: 'pcm_s16le', rate: 24000 }, voice: 'zh_female_vv_uranus_bigtts', speed: -10 },
        },
        tools: [{ type: 'function', name: 'check_homework' }],
      },
    });
  });
  it('input_audio_buffer.append base64-encodes PCM', () => {
    expect(audioAppend(Buffer.from([1, 2, 3]))).toEqual({ type: 'input_audio_buffer.append', audio: 'AQID' });
  });
  it('tool results go back with the same call_id as role tool', () => {
    expect(toolResult('call_1', { ok: true })).toEqual({
      type: 'conversation.item.create',
      items: [{ call_id: 'call_1', role: 'tool', content: [{ type: 'input_text', text: '{"ok":true}' }] }],
    });
  });
  it('parallel calls are answered together in one event (the model waits for all of them)', () => {
    expect(toolResults([{ callId: 'a', output: { x: 1 } }, { callId: 'b', output: 'ok' }]).items.map((i) => [i.call_id, i.content[0].text]))
      .toEqual([['a', '{"x":1}'], ['b', '"ok"']]);
  });
  it('builds the small control events', () => {
    expect([sessionClose(), responseCancel(), mute(), unmute()].map((e) => e.type)).toEqual([
      'session.close', 'response.cancel', 'input_audio_mute.commit', 'input_audio_unmute.commit',
    ]);
  });
});

describe('parseServerEvent', () => {
  it('session.created exposes the session id', () => {
    expect(parseServerEvent('{"type":"session.created","session":{"id":"d1"}}')).toMatchObject({ kind: 'session', sessionId: 'd1' });
  });
  it('response.output_audio.delta decodes base64 audio', () => {
    const ev = parseServerEvent('{"type":"response.output_audio.delta","delta":"AQID"}');
    expect(ev).toMatchObject({ kind: 'audio' });
    expect(ev.kind === 'audio' && [...ev.pcm]).toEqual([1, 2, 3]);
  });
  it('transcription started is the barge-in signal', () => {
    expect(parseServerEvent('{"type":"conversation.item.input_audio_transcription.started"}').kind).toBe('userSpeechStarted');
  });
  it('function call items come out with parsed arguments', () => {
    const raw = '{"type":"response.function_call_arguments.done","items":[{"call_id":"c1","name":"make_practice","arguments":"{\\"skill\\":\\"加法\\"}"}]}';
    expect(parseServerEvent(raw)).toEqual({ kind: 'toolCalls', calls: [{ callId: 'c1', name: 'make_practice', args: { skill: '加法' } }], raw: expect.anything() });
  });
  it('malformed tool arguments become an empty object rather than a crash', () => {
    const raw = '{"type":"response.function_call_arguments.done","items":[{"call_id":"c1","name":"x","arguments":"{oops"}]}';
    expect(parseServerEvent(raw)).toMatchObject({ kind: 'toolCalls', calls: [{ callId: 'c1', name: 'x', args: {} }] });
  });
  it('null or non-object entries in items are skipped, not a crash inside the socket listener', () => {
    const raw = '{"type":"response.function_call_arguments.done","items":[null,7,{"call_id":"c1","name":"x","arguments":"{}"}]}';
    expect(parseServerEvent(raw)).toMatchObject({ kind: 'toolCalls', calls: [{ callId: 'c1', name: 'x', args: {} }] });
  });
  it('unknown events are kept, not dropped', () => {
    expect(parseServerEvent('{"type":"something.new","x":1}')).toMatchObject({ kind: 'other', type: 'something.new' });
  });
  it('errors carry the message and ASR failures parse as asrFailed', { meta: { guards: ['R92.1'] } }, () => {
    expect(parseServerEvent('{"type":"error","error":{"code":"55000001","message":"ContextCanceled"}}')).toMatchObject({ kind: 'error' });
    expect(parseServerEvent('{"type":"conversation.item.input_audio_transcription.failed"}')).toMatchObject({ kind: 'asrFailed' });
    expect(sessionUpdate({ instructions: 'hi', voice: 'v' })).toMatchObject({ type: 'session.update', session: { instructions: 'hi' } });
  });
});
