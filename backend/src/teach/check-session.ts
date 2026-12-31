import { randomUUID } from 'node:crypto';
import { currentTalkQuestion, immediateTalkAction, isReadEcho, leaksFinalAnswer, type CheckTalkEvent, type CheckTalkReply, type CheckTurn } from '@tutor/shared';
import { listKnowledge } from '../memory/knowledge';
import type { ServerDeps } from '../figures/feature';
import { createTalkSession } from './runner';
import type { MarkedCheck } from './check-store';
import type { Prepared } from './check-prep';
import { needsTalk } from './check-view';

const IDLE_MS = 30 * 60_000;

export const EXPIRED = { kind: 'expired', message: '这次讲题结束啦。再点「讲给我听」，我们接着学。' } as const;
const NO_TALK = { kind: 'unavailable', message: '这题请和大人一起看看。' } as const;
type Runner = ReturnType<typeof createTalkSession>;
type Record = Awaited<Runner['opening']>;
type Session = { id: string; item: number; worksheetId: string; lastLine: string; closeMic?: () => void; touched: number; timer?: ReturnType<typeof setTimeout>; runner: Runner; latest: Promise<CheckTurn> };

const publicTurn = (turn: Record, session: string): CheckTurn => {
  const { state } = turn;
  const end = turn.effects.find(e => e.kind === 'end');
  const ended = state.status !== 'active';
  const prompt = ended ? '' : currentTalkQuestion(state);
  const question = leaksFinalAnswer(prompt, state.item) ? (state.language === 'en' ? 'How did you work it out?' : '你是怎么想的？') : prompt;
  const reveal = end?.revealAnswer === true;
  return {
    kind: 'turn', session, step: state.stepIndex, steps: state.plan.steps.length, question, ended,
    lines: turn.lines.map(({ text, language, reason }) => ({
      language, text: !reveal && reason !== 'closing' && leaksFinalAnswer(text, state.item) ? question : text,
    })).filter(line => line.text),
    wait: turn.effects.some(e => e.kind === 'wait') || state.silenceCount > 0,
    ...(reveal ? { answer: state.item.correctAnswer, knowledgePoint: end.knowledgePoint } : {}),
  };
};

const noteLine = (session: Session, turn: CheckTurn) => {
  const line = turn.lines.at(-1)?.text;
  if (line) session.lastLine = line;
  return turn;
};

const sessionFor = (deps: ServerDeps, item: number, prepared: Extract<Prepared, { kind: 'ready' }>): Session => {
  const id = randomUUID();
  const { brain } = prepared;
  const runner = createTalkSession(prepared.item, prepared.plan, { brain, lookup: { entries: () => listKnowledge(deps.db) }, sessionRef: id });
  const session: Session = { id, item, worksheetId: prepared.item.id, lastLine: '', touched: Date.now(), runner, latest: Promise.resolve(undefined as never) };
  session.latest = runner.opening.then(t => noteLine(session, publicTurn(t, id)));
  return session;
};

const removeSession = (active: Map<string, Session>) => (id: string) => {
  const session = active.get(id);
  clearTimeout(session?.timer);
  active.delete(id);
  session?.closeMic?.();
};

const reapSessions = () => {
  const active = new Map<string, Session>();
  const remove = removeSession(active);
  const drop = (id: string, s: Session) => { remove(id); void s.runner.send({ type: 'stop' }); };
  const keep = (id: string, session: Session) => {
    clearTimeout(session.timer);
    session.touched = Date.now();
    session.timer = setTimeout(() => drop(id, session), IDLE_MS).unref();
    active.set(id, session);
  };
  const get = (id: string) => {
    const current = active.get(id);
    if (!current || Date.now() - current.touched < IDLE_MS) return current;
    drop(id, current);
    return undefined;
  };
  return { keep, get, remove, drop, close: () => active.forEach((s, id) => drop(id, s)) };
};

type Active = ReturnType<typeof reapSessions>;

const openSession = (deps: ServerDeps, active: Active) =>
  async (checkId: string, check: MarkedCheck, item: number): Promise<CheckTalkReply> => {
    if (!check.sheet.items[item] || !needsTalk(check.sheet.items[item])) return NO_TALK;
    const current = active.get(checkId);
    if (current?.item === item) { active.keep(checkId, current); return current.latest; }
    if (current) active.drop(checkId, current);
    const prep = check.prepared.get(item);
    if (!prep) return { kind: 'preparing' };
    if (prep.kind === 'written') return prep;
    const next = sessionFor(deps, item, prep);
    active.keep(checkId, next);
    return next.latest;
  };

const sendToSession = (active: Active) =>
  async (checkId: string, check: MarkedCheck, item: number, id: string | undefined, event: CheckTalkEvent): Promise<CheckTalkReply> => {
    const current = active.get(checkId);
    if (!id && event.type === 'reveal_answer') return revealWithoutSession(check, item, () => { if (current?.item === item) active.drop(checkId, current); });
    if (!current || current.id !== id || current.item !== item) return EXPIRED;
    if (immediateTalkAction(event, current.runner.state())) {
      active.remove(checkId);
      return current.runner.send(event).then(t => publicTurn(t, current.id));
    }
    active.keep(checkId, current);
    const result = await current.runner.send(event).then(t => noteLine(current, publicTurn(t, current.id)));
    if (active.get(checkId) !== current) return EXPIRED;
    if (result.ended) active.remove(checkId);
    else current.latest = Promise.resolve(result);
    return result;
  };

const claimMic = (active: Active) => (checkId: string, item: number, id: string, close: () => void): { worksheetId: string; isEcho: (text: string) => boolean } | null => {
  const session = active.get(checkId);
  if (!session || session.id !== id || session.item !== item || session.closeMic) return null;
  session.closeMic = close;
  return { worksheetId: session.worksheetId, isEcho: (text: string) => isReadEcho(text, session.lastLine) };
};

export const checkSessions = (deps: ServerDeps) => {
  const active = reapSessions();
  return { start: openSession(deps, active), send: sendToSession(active), claimMic: claimMic(active), close: active.close };
};

const revealWithoutSession = (check: MarkedCheck, item: number, stop: () => void): CheckTalkReply => {
  const it = check.sheet.items[item];
  if (!it || !needsTalk(it)) return NO_TALK;
  stop();
  return { kind: 'revealed', answer: it.correct_answer };
};
