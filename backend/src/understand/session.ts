import { randomUUID } from 'node:crypto';
import {
  startUnderstand, stepUnderstand,
  type UnderstandEvent, type UnderstandItem, type UnderstandOutput, type UnderstandReply, type UnderstandState,
} from '@tutor/shared';
import { compareSentence } from './compare';
import { understandStore, type UnderstandStore } from './session-store';
import { publicUnderstandTurn } from './turn';
import type { BrainDeps } from '../brain/call';
import type { KeyedLesson, KeyedQuestion } from '../brain/reading';

export const EXPIRED = { kind: 'expired', message: '这次读题结束啦。再点「帮我读懂」，我们接着看。' } as const;
export const GONE = { kind: 'expired', message: '这张照片已经过期，请再拍一次。' } as const;

type Page = { lesson: KeyedLesson };

const itemOf = (lesson: KeyedLesson, q: KeyedQuestion): UnderstandItem => ({
  id: lesson.id, n: q.n, subject: lesson.subject, sentence: q.sentence, options: q.options,
  keywords: q.keywords, parts: q.parts ?? [{ id: 'all', text: q.meaning }], meaning: q.meaning, answer: q.answer,
});

const runEffects = async (brain: BrainDeps, session: string, out: UnderstandOutput): Promise<{ state: UnderstandState; turn: UnderstandReply }> => {
  const compare = out.effects.find((e) => e.kind === 'compare');
  if (!compare || compare.kind !== 'compare') return { state: out.state, turn: publicUnderstandTurn(out, session) };
  const result = await compareSentence(brain, { said: compare.text, parts: out.state.item.parts, ref: session });
  const next = stepUnderstand(out.state, { type: 'compared', result });
  return { state: next.state, turn: publicUnderstandTurn(next, session) };
};

type Store = UnderstandStore;

const openSession = (brainOf: () => BrainDeps, store: Store) =>
  async (page: Page | undefined, n: number): Promise<UnderstandReply> => {
    if (!page) return GONE;
    const question = page.lesson.questions.find((q) => q.n === n);
    if (!question) return GONE;
    const key = `${page.lesson.id}:${n}`;
    const current = store.get(key);
    if (current) { store.keep(key, current); return current.latest; }
    const id = randomUUID();
    const opening = startUnderstand(itemOf(page.lesson, question));
    const ran = await runEffects(brainOf(), id, opening);
    store.keep(key, { id, n, state: ran.state, latest: ran.turn, touched: Date.now() });
    return ran.turn;
  };

const sendToSession = (brainOf: () => BrainDeps, store: Store) =>
  async (page: Page | undefined, n: number, id: string | undefined, event: UnderstandEvent): Promise<UnderstandReply> => {
    if (!page) return GONE;
    const key = `${page.lesson.id}:${n}`;
    const current = store.get(key);
    if (!current || current.id !== id || current.n !== n) return EXPIRED;
    store.keep(key, current);
    const stepped = stepUnderstand(current.state, event);
    const ran = await runEffects(brainOf(), current.id, stepped);
    current.state = ran.state;
    current.latest = ran.turn;
    if (ran.turn.kind === 'turn' && ran.turn.ended) store.drop(key);
    return ran.turn;
  };

const claimMic = (store: Store) => (lessonId: string, n: number, id: string, close: () => void) => {
  const session = store.get(`${lessonId}:${n}`);
  if (!session || session.id !== id || session.closeMic) return false;
  session.closeMic = close;
  return true;
};

export const understandSessions = (brainOf: () => BrainDeps) => {
  const store = understandStore();
  return { start: openSession(brainOf, store), send: sendToSession(brainOf, store), claimMic: claimMic(store), close: store.close };
};
