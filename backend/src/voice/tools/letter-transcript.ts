// Test helper: drive readingKit on one missing-letter question (optional Q2 for "next"), recording saved answers and tutor lines.
import { parseLesson, type KeyedLesson } from '../../brain/reading';
import { readingKit } from './reading';

export type SavedAnswer = { n: number; answer: string; right: boolean };
type BlankInput = { sentence: string; answer: string; accepted?: readonly string[]; evidence?: string; hasNext?: boolean };
type TurnResult = { kind: 'reply' | 'advance' | 'continue' | 'ignore' | 'tool'; text: string; saved: readonly SavedAnswer[] };

type Kit = ReturnType<typeof readingKit>;
type State = { saved: SavedAnswer[]; lines: string[]; current: number };

const makeLesson = ({ sentence, answer, accepted = [], evidence = '', hasNext }: BlankInput): KeyedLesson => {
  const first = { kind: 'fill', sentence, answer, accepted, evidence, options: [], meaning: '补全单词', prompt: '缺哪个字母？' };
  const second = { kind: 'fill', sentence: 'It is a d _ g.', answer: 'o', accepted: ['dog'], evidence: '', options: [], meaning: '补全单词', prompt: '缺哪个字母？' };
  return { id: 'letter-test', ...parseLesson(JSON.stringify({ subject: 'english', questions: hasNext ? [first, second] : [first] })) };
};

const nextOf = (output: unknown): string =>
  (typeof output === 'object' && output !== null && 'next' in output && typeof output.next === 'string' ? output.next : JSON.stringify(output));

const recordLine = (state: State, text: string, before: number) => {
  state.lines = [...state.lines, text];
  return state.saved.slice(before);
};

const sayWith = (kit: Kit, state: State) => (text: string, lastBotText?: string): TurnResult => {
  const before = state.saved.length;
  const turn = lastBotText === undefined ? kit.resolveTurn(text, state.current) : kit.resolveTurn(text, state.current, lastBotText);
  kit.noteAudioDone();
  if (turn.kind === 'advance') state.current = turn.nextN;
  const spoke = turn.kind === 'reply' || turn.kind === 'advance' ? turn.speak : turn.kind;
  return { kind: turn.kind, text: spoke, saved: recordLine(state, spoke, before) };
};

const checkWith = (kit: Kit, state: State) => async (answer: string): Promise<TurnResult> => {
  const before = state.saved.length;
  const out = await kit.run([{ callId: `${state.lines.length}-${answer}`, name: 'check_answer', args: { n: state.current, answer } }]);
  return { kind: 'tool', text: nextOf(out[0]?.output), saved: recordLine(state, nextOf(out[0]?.output), before) };
};

const TOOL_ASK_RE = /The blanks? (?:is|are) the letters? "[A-Z, ]+"\. Right\?/;

/** Test helper mirroring relay.ts: feeds the model's confirm question line from a check_answer output into noteBotTurn. */
export const relayToolAsk = (kit: Pick<Kit, 'noteBotTurn'>, output: unknown, focus: number): void => {
  const text = typeof output === 'string' ? output : JSON.stringify(output).replace(/\\"/g, '"');
  const match = TOOL_ASK_RE.exec(text);
  if (match) kit.noteBotTurn(match[0], focus);
};

export const transcript = (input: BlankInput) => {
  const state: State = { saved: [], lines: [], current: 1 };
  const onAnswer = (n: number, answer: string, v: { right: boolean }) => { state.saved = [...state.saved, { n, answer, right: v.right }]; };
  const kit = readingKit(makeLesson(input), { judgeAnswers: true, focus: () => state.current, onAnswer });
  const noteBotTurn = (text: string) => { kit.noteBotTurn(text, state.current); state.lines = [...state.lines, text]; };
  return { say: sayWith(kit, state), check: checkWith(kit, state), noteBotTurn, saved: () => state.saved, lines: () => state.lines, focus: () => state.current };
};
