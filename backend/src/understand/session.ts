import { randomUUID } from 'node:crypto';
import {
  startUnderstand, stepUnderstand,
  type UnderstandEvent, type UnderstandItem, type UnderstandOutput, type UnderstandReply, type UnderstandState,
} from '@tutor/shared';
import { compareSentence } from './compare';
import { explainWord } from './explain';
import { understandStore, type UnderstandStore } from './session-store';
import { publicUnderstandTurn } from './turn';
import type { BrainDeps } from '../brain/call';
import type { KeyedLesson, KeyedQuestion } from '../brain/reading';

export const EXPIRED = { kind: 'expired', message: '这次读题结束啦。再点「帮我读懂」，我们接着看。' } as const;
export const GONE = { kind: 'expired', message: '这张照片已经过期，请再拍一次。' } as const;

type Page = { lesson: KeyedLesson };
type Store = UnderstandStore;
const itemOf = (lesson: KeyedLesson, q: KeyedQuestion): UnderstandItem => ({
  id: lesson.id, n: q.n, subject: lesson.subject, sentence: q.sentence, options: q.options,
  keywords: q.keywords, parts: q.parts ?? [{ id: 'all', text: q.meaning }], meaning: q.meaning, answer: q.answer,
});

const needsBrain = (out: UnderstandOutput) => out.effects.some((e) => e.kind === 'compare' || e.kind === 'explain');

const applyCall = async (brain: BrainDeps, session: string, out: UnderstandOutput): Promise<UnderstandOutput> => {
  const compare = out.effects.find((e) => e.kind === 'compare');
  if (compare?.kind === 'compare') {
    const result = await compareSentence(brain, { said: compare.text, parts: out.state.item.parts, ref: session });
    return stepUnderstand(out.state, { type: 'compared', result });
  }
  const explain = out.effects.find((e) => e.kind === 'explain');
  if (explain?.kind !== 'explain') return out;
  const line = await explainWord(brain, { word: explain.word, item: out.state.item, ref: session });
  return stepUnderstand(out.state, { type: 'explained', line });
};

const runEffects = async (brainOf: () => BrainDeps, session: string, out: UnderstandOutput) => {
  const next = needsBrain(out) ? await applyCall(brainOf(), session, out) : out;
  return { state: next.state, turn: publicUnderstandTurn(next, session) };
};

const stillHere = (store: Store, key: string, id: string, gen: number) => {
  const current = store.get(key);
  return Boolean(current && current.id === id && current.gen === gen);
};

const openSession = (brainOf: () => BrainDeps, store: Store) =>
  async (page: Page | undefined, n: number): Promise<UnderstandReply> => {
    if (!page) return GONE;
    const question = page.lesson.questions.find((q) => q.n === n);
    if (!question) return GONE;
    const key = `${page.lesson.id}:${n}`;
    const current = store.get(key);
    if (current) { store.keep(key, current); return current.latest; }
    const id = randomUUID();
    const ran = await runEffects(brainOf, id, startUnderstand(itemOf(page.lesson, question)));
    store.keep(key, { id, n, gen: 0, state: ran.state, latest: ran.turn, touched: Date.now() });
    return ran.turn;
  };

const sendToSession = (brainOf: () => BrainDeps, store: Store) =>
  async (page: Page | undefined, n: number, id: string | undefined, event: UnderstandEvent): Promise<UnderstandReply> => {
    if (!page) return GONE;
    const key = `${page.lesson.id}:${n}`;
    const current = store.get(key);
    if (!current || current.id !== id || current.n !== n) return EXPIRED;
    const gen = current.gen + 1;
    store.keep(key, { ...current, gen });
    const ran = await runEffects(brainOf, current.id, stepUnderstand(current.state, event));
    if (!stillHere(store, key, current.id, gen)) return store.get(key)?.latest ?? EXPIRED;
    const live = store.get(key)!;
    live.state = ran.state;
    live.latest = ran.turn;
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
