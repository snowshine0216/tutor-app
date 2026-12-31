import { randomUUID } from 'node:crypto';
import {
  asksWholeMeaning, buildOpening, childControl, childText, isDontUnderstand, languageOf, lineLanguage,
  MAX_HER_TURNS, REST_LINE, safeOpeningWords, STOP_LINE,
  type UnderstandEvent, type UnderstandItem, type UnderstandReply, type UnderstandState, type UnderstandTurn,
} from '@tutor/shared';
import type { BrainDeps } from '../brain/call';
import type { KeyedLesson, KeyedQuestion } from '../brain/reading';
import { answerUnderstandChat, CHAT_FAIL_LINE } from './chat';
import { understandStore, type UnderstandStore } from './session-store';
import { buildUnderstandTurn, safeWholeMeaning } from './turn';

export const EXPIRED = { kind: 'expired', message: '这次读题结束啦。再点「帮我读懂」，我们接着看。' } as const;
export const GONE = { kind: 'expired', message: '这张照片已经过期，请再拍一次。' } as const;

type Page = { lesson: KeyedLesson };
type Store = UnderstandStore;
type RunResult = { state: UnderstandState; turn: UnderstandTurn };

export const itemOf = (lesson: KeyedLesson, q: KeyedQuestion): UnderstandItem => {
  const raw: UnderstandItem = {
    id: lesson.id, n: q.n, subject: lesson.subject, sentence: q.sentence, options: q.options,
    keywords: q.keywords, parts: q.parts ?? [{ id: 'all', text: q.meaning }], meaning: q.meaning, answer: q.answer || (q.unsureAnswer ?? ''),
  };
  return { ...raw, keywords: safeOpeningWords(raw) };
};

const initialResult = (item: UnderstandItem, session: string): RunResult => {
  const opening = buildOpening(item);
  const state: UnderstandState = {
    item, language: opening.language,
    messages: [{ role: 'tutor', text: opening.text, language: opening.language }],
    dontUnderstandCount: 0, turns: 0, lastChildMessage: null, lastNeed: null,
    lastReply: opening.text, lastReplyLanguage: opening.language, lastFailed: false, ended: false,
  };
  return { state, turn: buildUnderstandTurn({ session, item, text: opening.text, language: opening.language }) };
};

const finishResult = (state: UnderstandState, session: string, text: string): RunResult => {
  const language = lineLanguage(text, state.language);
  const next: UnderstandState = { ...state, ended: true, lastReply: text, lastReplyLanguage: language, lastFailed: false };
  return { state: next, turn: buildUnderstandTurn({ session, item: state.item, text, language, ended: true }) };
};

const waitResult = (state: UnderstandState, session: string): RunResult => ({
  state,
  turn: buildUnderstandTurn({ session, item: state.item, text: '', language: state.language, wait: true, failed: state.lastFailed }),
});

const repeatResult = (state: UnderstandState, session: string): RunResult => ({
  state,
  turn: buildUnderstandTurn({
    session, item: state.item, text: state.lastReply, language: state.lastReplyLanguage,
    ended: state.ended, failed: state.lastFailed,
  }),
});

const replyFailure = (state: UnderstandState, session: string, mustGiveWholeMeaning: boolean): RunResult => {
  const meaning = mustGiveWholeMeaning ? safeWholeMeaning(state.item) : undefined;
  if (meaning) {
    const messages = [...state.messages, { role: 'tutor' as const, text: meaning, language: 'zh' as const }];
    const next: UnderstandState = { ...state, messages, lastReply: meaning, lastReplyLanguage: 'zh', lastFailed: false };
    return { state: next, turn: buildUnderstandTurn({ session, item: state.item, text: meaning, language: 'zh', showMeaning: true }) };
  }
  const next: UnderstandState = { ...state, lastReply: CHAT_FAIL_LINE, lastReplyLanguage: 'zh', lastFailed: true };
  return { state: next, turn: buildUnderstandTurn({ session, item: state.item, text: CHAT_FAIL_LINE, language: 'zh', failed: true }) };
};

const askModel = async (
  brain: BrainDeps, state: UnderstandState, session: string, text: string, history: UnderstandState['messages'],
  mustGiveWholeMeaning: boolean, simplerExplanation: boolean,
): Promise<RunResult> => {
  const result = await answerUnderstandChat(brain, {
    item: state.item, ref: session, history, newMessage: text, mustGiveWholeMeaning, simplerExplanation,
  });
  if (result.kind === 'failed') return replyFailure(state, session, mustGiveWholeMeaning);
  const language = lineLanguage(result.text, languageOf(state.item));
  const messages = [...state.messages, { role: 'tutor' as const, text: result.text, language }];
  const next: UnderstandState = { ...state, messages, lastReply: result.text, lastReplyLanguage: language, lastFailed: false };
  return { state: next, turn: buildUnderstandTurn({ session, item: state.item, text: result.text, language, showMeaning: mustGiveWholeMeaning }) };
};

const childTextOf = (event: UnderstandEvent): string | null => {
  if (event.type === 'child') return event.text;
  if (event.type === 'dont_understand') return '我不懂';
  if (event.type === 'tap') return event.part;
  return null;
};

const handleMessage = async (brainOf: () => BrainDeps, state: UnderstandState, session: string, text: string, eventType: UnderstandEvent['type']): Promise<RunResult> => {
  if (state.turns >= MAX_HER_TURNS) return finishResult(state, session, REST_LINE[state.language]);
  const isLost = eventType === 'dont_understand' || isDontUnderstand(text);
  const nextDontCount = isLost ? state.dontUnderstandCount + 1 : state.dontUnderstandCount;
  const mustGiveWholeMeaning = asksWholeMeaning(text) || (isLost && nextDontCount >= 2);
  const simplerExplanation = isLost && nextDontCount === 1;
  const history = state.messages;
  const nextState: UnderstandState = {
    ...state,
    messages: [...history, { role: 'child', text }],
    dontUnderstandCount: nextDontCount,
    turns: state.turns + 1,
    lastChildMessage: text,
    lastNeed: { mustGiveWholeMeaning, simplerExplanation },
  };
  return askModel(brainOf(), nextState, session, text, history, mustGiveWholeMeaning, simplerExplanation);
};

const handleRetry = async (brainOf: () => BrainDeps, state: UnderstandState, session: string): Promise<RunResult> => {
  if (!state.lastFailed || !state.lastChildMessage) return repeatResult(state, session);
  const history = state.messages.slice(0, -1);
  const need = state.lastNeed ?? { mustGiveWholeMeaning: false, simplerExplanation: false };
  return askModel(brainOf(), state, session, state.lastChildMessage, history, need.mustGiveWholeMeaning, need.simplerExplanation);
};

const processEvent = async (brainOf: () => BrainDeps, state: UnderstandState, session: string, event: UnderstandEvent): Promise<RunResult> => {
  if (state.ended) return repeatResult(state, session);
  if (event.type === 'stop') return finishResult(state, session, STOP_LINE[state.language]);
  if (event.type === 'silence') return waitResult(state, session);
  if (event.type === 'repeat') return repeatResult(state, session);
  if (event.type === 'retry') return handleRetry(brainOf, state, session);
  const text = childTextOf(event);
  if (event.type === 'child' && text) {
    const control = childControl(childText(text));
    if (control === 'stop') return finishResult(state, session, STOP_LINE[state.language]);
    if (control === 'repeat') return repeatResult(state, session);
  }
  return text ? handleMessage(brainOf, state, session, text, event.type) : waitResult(state, session);
};

const stillHere = (store: Store, key: string, id: string, gen: number) => {
  const current = store.get(key);
  return Boolean(current && current.id === id && current.gen === gen);
};

const openSession = (store: Store) =>
  async (page: Page | undefined, n: number): Promise<UnderstandReply> => {
    if (!page) return GONE;
    const question = page.lesson.questions.find((q) => q.n === n);
    if (!question) return GONE;
    const key = `${page.lesson.id}:${n}`;
    const current = store.get(key);
    if (current) { store.keep(key, current); return current.latest; }
    const id = randomUUID();
    const ran = initialResult(itemOf(page.lesson, question), id);
    store.keep(key, { id, n, gen: 0, state: ran.state, latest: ran.turn, touched: Date.now() });
    return ran.turn;
  };

const msgIdOf = (e: UnderstandEvent): string | undefined =>
  e.type === 'child' || e.type === 'dont_understand' ? e.id : undefined;

const finishRun = (store: Store, key: string, id: string, gen: number, ran: RunResult, msgId?: string): UnderstandReply => {
  if (!stillHere(store, key, id, gen)) return store.get(key)?.latest ?? EXPIRED;
  const live = store.get(key)!;
  live.state = ran.state;
  live.latest = ran.turn;
  if (msgId) live.lastMsg = { id: msgId, turn: ran.turn, failed: Boolean(ran.turn.failed) };
  if (ran.turn.ended) store.drop(key);
  return ran.turn;
};

const runWithId = (brainOf: () => BrainDeps, store: Store, key: string, current: NonNullable<ReturnType<Store['get']>>, event: UnderstandEvent, msgId: string) => {
  const prev = current.lastMsg?.id === msgId ? current.lastMsg : undefined;
  if (prev?.promise) return prev.promise;
  if (prev?.turn && !prev.failed) return Promise.resolve(prev.turn);
  const gen = current.gen + 1;
  const work = prev?.failed ? handleRetry(brainOf, current.state, current.id) : processEvent(brainOf, current.state, current.id, event);
  const promise = work.then((ran) => finishRun(store, key, current.id, gen, ran, msgId), store.forgetMsg(key, msgId, prev));
  store.keep(key, { ...current, gen, lastMsg: { id: msgId, promise } });
  return promise;
};

const sendToSession = (brainOf: () => BrainDeps, store: Store) =>
  async (page: Page | undefined, n: number, id: string | undefined, event: UnderstandEvent): Promise<UnderstandReply> => {
    if (!page) return GONE;
    const key = `${page.lesson.id}:${n}`;
    const current = store.get(key);
    if (!current || current.id !== id || current.n !== n) return EXPIRED;
    const msgId = msgIdOf(event);
    if (msgId) return runWithId(brainOf, store, key, current, event, msgId);
    const gen = current.gen + 1;
    store.keep(key, { ...current, gen });
    return finishRun(store, key, current.id, gen, await processEvent(brainOf, current.state, current.id, event));
  };

const claimMic = (store: Store) => (lessonId: string, n: number, id: string, close: () => void) => {
  const session = store.get(`${lessonId}:${n}`);
  if (!session || session.id !== id || session.closeMic) return false;
  session.closeMic = close;
  return true;
};

export const understandSessions = (brainOf: () => BrainDeps) => {
  const store = understandStore();
  return { start: openSession(store), send: sendToSession(brainOf, store), claimMic: claimMic(store), close: store.close };
};
