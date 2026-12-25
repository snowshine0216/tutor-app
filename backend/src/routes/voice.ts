// Voice routes: POST /api/speak (Doubao read-aloud → WAV) and GET /ws/voice (Talk page relay, voice/relay.ts).
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ServerDeps } from '../figures/feature';
import type { Config } from '../config';
import { KEY_VARS } from '../config';
import { loadSettings } from '../settings/repo';
import { recordUsage } from '../usage/ledger';
import { seeduplexProvider } from '../voice/seeduplex/provider';
import { speakCache } from '../voice/speak-cache';
import { createSpeakHub, type SpeakHub } from '../voice/speak-stream';
import { voiceRow } from '../voice/usage';
import { wavStreamHeader } from '../voice/wav';
import { OUTPUT_RATE } from '../voice/seeduplex/events';
import type { VoiceProvider } from '../voice/types';
import { startRelay } from '../voice/relay';
import { personaFor } from '../voice/persona';
import type { ToolDeps } from '../voice/tools/runner';
import { makePractice } from '../brain/practice';
import { textLesson, type Conversation } from '../brain/reading';
import { figuresOf, recordTurn, type ReadingMistakeEvent } from '../memory/reading';
import { readingKit } from '../voice/tools/reading';
import { noteLookup } from './note-lookup';
import type { NoteLookup } from '../voice/tools/get-method';
import { explainNotes } from '../memory/explain-notes';
import { explainItems } from '../brain/explain';
import { notePicker } from '../brain/pick';
import { listAttempts } from '../memory/attempts';
import { summarize } from '../memory/summary';
import { tryLinkPhotos } from '../photos/link';
import { brainDeps } from './grade';
import type { VideoService } from '../video/service';
import type { Settings } from '../settings/schema';
import { spokenDeep } from '@tutor/shared';

const speakBody = z.object({ text: z.string().trim().min(1).max(800) });

export const configVoice = (config: Config) => (): VoiceProvider | { missing: string } =>
  config.keys.doubao ? seeduplexProvider({ apiKey: config.keys.doubao }) : { missing: KEY_VARS.doubao };

export const voiceOf = (deps: ServerDeps) => (deps.voice ?? configVoice(deps.config))();

// A clip costs money: the toggle is read again on every request, so turning it off mid-conversation stops it (review #1).
const videoTool = (deps: ServerDeps, video: VideoService) => (topic: string) =>
  (loadSettings(deps.db).videoDemos ? video.start(topic) : Promise.reject(new Error('video_off')));

type Warn = (fields: object, msg: string) => void;
const saveAndLink = (deps: ServerDeps, warn?: Warn) => {
  const save = deps.figures.save(deps.db);
  return (list: Parameters<typeof save>[0], items?: Parameters<typeof save>[1]) => {
    save(list, items);
    tryLinkPhotos(deps.db, deps.config.dataDir, warn, deps.figures);
  };
};

// Server side of the voice tools. One save = one moment, so a checked sheet stays one check in 学习情况.
export const voiceTools = (deps: ServerDeps, s: Settings, video?: VideoService, warn?: Warn, notes?: NoteLookup): Omit<ToolDeps, 'askBrowser' | 'show'> => ({
  ...(s.videoDemos && video && !video.missing ? { video: videoTool(deps, video) } : {}),
  ...(notes ? { notes } : {}),
  practice: (src) => makePractice(brainDeps(deps, 'practice'), src),
  explain: async (subject, items, worksheetId) => {
    const d = brainDeps(deps, 'practice');
    const context = await explainNotes(deps.db, subject, items, notePicker(d, worksheetId));
    return explainItems(d, { subject, items, worksheetId, context });
  },
  learner: () => summarize(listAttempts(deps.db, deps.figures), new Date()),
  save: saveAndLink(deps, warn),
});

// H2 (R70): the 拍照读题 page for the voice model, numbers in its English text spelled ("8 cards" → "eight cards").
// D66: no answer key. D70: at = the question on screen when the chat opened.
// figure.attach: an explicit allowlist, never a spread of the conversation, so no image data, file path, staged figure
// ref or other private reference on the server-side page can reach the voice provider.
export const readingFor = (page: Conversation, at?: number): string =>
  JSON.stringify(spokenDeep({ lesson: textLesson(page.lesson), turns: page.turns, ...(at ? { at } : {}) }));

const recordSpeak = (deps: ServerDeps, model: string, reply: string, usage: Parameters<typeof voiceRow>[0], t0: number) =>
  recordUsage(deps.db, voiceRow(usage, { model, purpose: 'speak', now: new Date(), latencyMs: Date.now() - t0, reply: reply.slice(0, 20_000) }));

const closeSpeak = (sub: ReturnType<SpeakHub['subscribe']>, stream: PassThrough | null, reply: FastifyReply, settle: (r: FastifyReply) => void) => {
  if (reply.raw.writableEnded) return;
  sub.unsubscribe();
  if (stream) stream.destroy();
  else { reply.hijack(); settle(reply); }
};

const writeSpeakChunk = (chunk: Buffer, out: PassThrough) => { if (!out.destroyed && !out.writableEnded) out.write(chunk); };

const pipeSpeak = (sub: ReturnType<SpeakHub['subscribe']>, req: FastifyRequest, reply: FastifyReply) =>
  new Promise<FastifyReply>((resolve) => {
    let stream: PassThrough | null = null;
    let settled = false;
    const settle = (r: FastifyReply) => { if (!settled) { settled = true; resolve(r); } };
    const open = () => {
      stream = new PassThrough();
      stream.write(wavStreamHeader(OUTPUT_RATE));
      settle(reply.type('audio/wav').header('x-cache', 'miss').send(stream));
      return stream;
    };
    reply.raw.on('close', () => closeSpeak(sub, stream, reply, settle));
    sub.onChunk((chunk) => { if (!settled || stream) writeSpeakChunk(chunk, stream ?? open()); })
      .onEnd(() => { stream?.end(); })
      .onError((e) => {
        req.log.warn({ err: e.message }, 'read-aloud failed');
        if (stream) stream.destroy(e);
        else settle(reply.code(502).send({ code: 'provider_error', message: e.message }));
      });
  });

const streamFromHub = (hub: SpeakHub, deps: ServerDeps, req: FastifyRequest, reply: FastifyReply, text: string) => {
  const provider = voiceOf(deps);
  if ('missing' in provider) return reply.code(503).send({ code: 'provider_unavailable', missing: provider.missing });
  const s = loadSettings(deps.db);
  const input = { text, voice: s.voice, speed: s.speed };
  const cache = speakCache(deps.config.dataDir);
  const hit = cache.get(input);
  if (hit) return reply.type('audio/wav').header('x-cache', 'hit').send(hit);
  const t0 = Date.now();
  const sub = hub.subscribe(input, provider, { onCache: (i, wav) => cache.put(i, wav), onUsage: (u) => recordSpeak(deps, provider.model, text, u, t0) });
  return pipeSpeak(sub, req, reply);
};

export const voiceRoutes = (app: FastifyInstance, deps: ServerDeps, lookup: (id: string) => Conversation | undefined, video?: VideoService) => {
  const speakHub = createSpeakHub();
  app.addHook('preClose', async () => speakHub.shutdown());
  app.get('/ws/voice', { websocket: true }, (socket, req) => {
    const provider = voiceOf(deps);
    if ('missing' in provider) {
      socket.send(JSON.stringify({ type: 'error', code: 'provider_unavailable', missing: provider.missing }));
      return socket.close();
    }
    const { reading, q, auto, order: orderParam } = req.query as { reading?: string; q?: string; auto?: string; order?: string };
    const at = Number(q) > 0 ? Math.floor(Number(q)) : undefined;
    const autoNext = auto === '1' || auto === 'true';
    const order = orderParam
      ? orderParam.split(',').map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0)
      : undefined;
    const page = reading ? lookup(reading) : undefined;
    if (reading && !page) {
      socket.send(JSON.stringify({ type: 'error', message: '请点“重新识别”再提问。' }));
      return socket.close();
    }
    const s = loadSettings(deps.db); // read when the conversation starts: hot
    let current = at;
    const sendJson = (m: object) => { if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(m)); };
    const notifyMistake = (m: ReadingMistakeEvent | null) => { if (m) { tryLinkPhotos(deps.db, deps.config.dataDir, (f, msg) => req.log.warn(f, msg), deps.figures); sendJson({ type: 'mistakeSaved', ...m }); } };
    const notes = noteLookup(deps, page ? (page.notes ?? new Map()) : new Map(), page?.lesson.id ?? 'talk');
    const relay = startRelay({
      incidentDir: join(deps.config.dataDir, 'voice-incidents'),
      initialFocus: at,
      focus: n => { if (page?.lesson.questions.some(x => x.n === n)) current = n; },
      updateInstructions: page ? (n) => personaFor({ ...s, reading: readingFor(page, n) }) : undefined,
      socket: {
        sendJson,
        sendBinary: (b) => { if (socket.readyState === socket.OPEN) socket.send(b); },
        close: () => socket.close(),
      },
      provider,
      settings: { ...s, reading: page ? readingFor(page, at) : undefined },
      record: (r) => recordUsage(deps.db, r),
      now: () => new Date(),
      tools: page ? undefined : voiceTools(deps, s, video, (f, m) => req.log.warn(f, m), notes),
      kit: page ? readingKit(page.lesson, {
        onAnswer: (n, _answer, verdict) => notifyMistake(recordTurn(deps.db, figuresOf(deps), page, n, { kind: 'answer', ...verdict }, new Date(), undefined)),
        onHelp: n => notifyMistake(recordTurn(deps.db, figuresOf(deps), page, n, { kind: 'help' }, new Date(), undefined)),
        onAdvance: (n) => { current = n; },
        ...(s.videoDemos && video && !video.missing ? { video: videoTool(deps, video) } : {}),
        show: sendJson,
        autoNext,
        order,
        focus: () => current, notes,
      }) : undefined,
      log: (event, fields) => req.log.info(fields ?? {}, event), // R71 (D63): the family server's terminal
    });
    // Messages that arrive while the session is opening wait for it, in order.
    socket.on('message', (data, isBinary) => {
      void relay.then((r) => (isBinary ? r.onBinary(Buffer.from(data as Buffer)) : r.onText(data.toString())));
    });
    socket.on('close', () => { void relay.then((r) => r.onClose()).catch((e) => req.log.warn({ err: (e as Error).message }, 'voice close failed')); });
  });
  app.get('/api/speak/cache', async () => speakCache(deps.config.dataDir).stats());
  app.delete('/api/speak/cache', async () => ({ removed: speakCache(deps.config.dataDir).clear() }));
  app.post('/api/speak', async (req, reply) => {
    const body = speakBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ code: 'bad_request', issues: body.error.issues });
    return streamFromHub(speakHub, deps, req, reply, body.data.text);
  });
};
