// Pure lifecycle decisions. Provider I/O and timers stay in the relay adapter.
export type RelayState = Readonly<{ generation: number; closed: boolean; waiting: boolean; awaitingStart?: boolean; toolExtended?: boolean }>;
export type RelayEvent =
  | { type: 'open' | 'close' | 'interrupt' | 'turn' | 'cancel' }
  | { type: 'output' | 'timeout' | 'audioStarted' | 'toolResult'; generation: number };
type RelayEffect = 'armDeadline' | 'cancelDeadline' | 'warnTimeout';
export const initialRelayState: RelayState = { generation: 0, closed: false, waiting: false };
export const isLiveGeneration = (s: RelayState, generation: number) => !s.closed && s.generation === generation;
const extendForTool = (state: RelayState): { state: RelayState; effects: readonly RelayEffect[] } =>
  (state.waiting && !state.toolExtended
    ? { state: { ...state, toolExtended: true }, effects: ['armDeadline'] }
    : { state, effects: [] });

export const transitionRelay = (state: RelayState, event: RelayEvent): { state: RelayState; effects: readonly RelayEffect[] } => {
  if (state.closed) return { state, effects: [] };
  if ('generation' in event && !isLiveGeneration(state, event.generation)) return { state, effects: [] };
  switch (event.type) {
    case 'open': return { state: { generation: state.generation + 1, closed: false, waiting: false }, effects: ['cancelDeadline'] };
    case 'close': return { state: { ...state, closed: true, waiting: false }, effects: ['cancelDeadline'] };
    case 'turn': return { state: { ...state, waiting: true, toolExtended: false }, effects: ['armDeadline'] };
    case 'toolResult': return extendForTool(state);
    case 'cancel': return { state: { ...state, waiting: false, awaitingStart: true }, effects: ['cancelDeadline'] };
    case 'audioStarted': return { state: { ...state, awaitingStart: false }, effects: [] };
    case 'interrupt':
    case 'output': return event.type === 'output' && state.awaitingStart
      ? { state, effects: [] }
      : { state: { ...state, waiting: false }, effects: ['cancelDeadline'] };
    case 'timeout': return state.waiting
      ? { state: { ...state, waiting: false }, effects: ['cancelDeadline', 'warnTimeout'] }
      : { state, effects: [] };
  }
};

// Pure turn counter for staleness of slow note tools (T128 parts 5 & 6).
type TurnChange = 'stop' | 'new' | 'speech';
type ToolCallLike = { name: string; args?: Record<string, unknown> };
type ToolOutputLike = { callId: string; output: unknown; plainOutput?: unknown };
type TurnState = Readonly<{ seq: number; hardSeq: number; focusSeq: number; reason?: TurnChange; batch: number; focus?: number; verdicts: Readonly<Record<string, number>> }>;
export const initialTurnState: TurnState = { seq: 0, hardSeq: 0, focusSeq: 0, batch: 0, verdicts: {} };
export type TurnEvent =
  | { type: 'userText'; text: string; final: boolean; ignored?: boolean; direct?: boolean }
  | { type: 'interrupt' | 'say' | 'toolResult' }
  | { type: 'batch'; focus?: number } // tool calls start; focus is the question on screen then
  | { type: 'focus'; n: number; current: number | undefined }
  | ({ type: 'delivered' } & Delivered);

const VERDICT_TOOLS = new Set(['check_answer', 'record_attempt']);
const NOTE_TOOLS = new Set(['get_method', ...VERDICT_TOOLS]);
const STALE_STOP_NEXT = '她按了停一下：先什么都别说，安静等她再开口。';
// Code already spoke (or the page did): a second reply from the model would talk over it.
const STALE_HANDLED_NEXT = '她已经说了新的话或换了新题，已经有人回应她了：先什么都别说，安静等她再开口。';
const STALE_NEW_NEXT = '她已经说了新的话或换了新题：只回应最新的那个，不要再回头讲这一条。';

// What the model should do now depends on the latest thing that happened.
const STALE_NEXT: Readonly<Record<TurnChange, string>> = { stop: STALE_STOP_NEXT, new: STALE_HANDLED_NEXT, speech: STALE_NEW_NEXT };

const posInt = (v: unknown): number | undefined => {
  if (typeof v === 'number' && Number.isInteger(v) && v > 0) return v;
  return typeof v === 'string' && /^[1-9]\d*$/.test(v.trim()) ? Number(v.trim()) : undefined;
};

const verdictKey = (call: ToolCallLike, focus?: number): string | undefined => {
  if (call.name === 'check_answer') return `check:${posInt(call.args?.n) ?? focus ?? 'default'}`;
  if (call.name !== 'record_attempt') return undefined;
  const src = call.args?.source;
  const id = posInt(call.args?.id);
  return (src === 'homework' || src === 'practice') && id !== undefined ? `record:${src}:${id}` : undefined;
};

type Delivered = { calls: readonly ToolCallLike[]; out: readonly ToolOutputLike[]; started: TurnState };
const isVerdict = (output: unknown): boolean =>
  Boolean(output) && typeof (output as { right?: unknown }).right === 'boolean';

// Remember the newest batch that really brought a verdict for each question ("why?" sent as an answer brings none).
const rememberVerdicts = (state: TurnState, { calls, out, started }: Delivered): TurnState => {
  const keys = calls.filter((_, i) => isVerdict(out[i]?.output)).map((c) => verdictKey(c, started.focus)).filter((k): k is string => k !== undefined);
  return keys.length ? { ...state, verdicts: { ...state.verdicts, ...Object.fromEntries(keys.map((k) => [k, Math.max(started.batch, state.verdicts[k] ?? 0)])) } } : state;
};

export const nextTurn = (state: TurnState, event: TurnEvent): TurnState => {
  switch (event.type) {
    case 'userText':
      if (!event.final || event.ignored || !event.text.trim()) return state;
      return event.direct === false
        ? { ...state, seq: state.seq + 1, reason: 'speech' }
        : { ...state, seq: state.seq + 1, hardSeq: state.hardSeq + 1, reason: 'new' };
    case 'interrupt': return { ...state, seq: state.seq + 1, hardSeq: state.hardSeq + 1, reason: 'stop' };
    case 'say': return { ...state, seq: state.seq + 1, hardSeq: state.hardSeq + 1, reason: 'new' };
    case 'focus': return event.n !== event.current
      ? { ...state, seq: state.seq + 1, hardSeq: state.hardSeq + 1, focusSeq: state.focusSeq + 1, reason: 'new' } : state;
    case 'batch': return { ...state, batch: state.batch + 1, focus: event.focus };
    case 'delivered': return rememberVerdicts(state, event);
    case 'toolResult': return state;
  }
};

const isVerdictSuperseded = (call: ToolCallLike, started: TurnState, current: TurnState): boolean => {
  const key = verdictKey(call, started.focus);
  return key !== undefined && (current.verdicts[key] ?? 0) > started.batch;
};

const replaceOne = <T extends ToolOutputLike>(call: ToolCallLike, o: T, started: TurnState, current: TurnState): T => {
  if (!NOTE_TOOLS.has(call.name)) return o;
  const next = STALE_NEXT[current.reason ?? 'speech'];
  if (current.hardSeq !== started.hardSeq) return { ...o, output: { stale: true, next } };
  if (VERDICT_TOOLS.has(call.name) && isVerdictSuperseded(call, started, current)) return { ...o, output: { stale: true, next: STALE_NEW_NEXT } };
  if (current.seq === started.seq) return o;
  if (call.name === 'get_method') return { ...o, output: { stale: true, next: STALE_NEW_NEXT } };
  return o.plainOutput !== undefined ? { ...o, output: o.plainOutput } : o;
};

/** She tapped 老师停一下 while a note tool ran: the reply that its result starts must not be heard (T128). */
export const stoppedDuring = (calls: readonly ToolCallLike[], started: TurnState, current: TurnState): boolean =>
  current.reason === 'stop' && current.hardSeq !== started.hardSeq && calls.some((c) => NOTE_TOOLS.has(c.name));

/** Replace late note-tool outputs when a newer turn, stop or verdict arrived while tools ran. */
export const replaceStaleNoteTools = <T extends ToolOutputLike>(
  calls: readonly ToolCallLike[], out: readonly T[], started: TurnState, current: TurnState,
): T[] => {
  if (current.seq === started.seq && current.verdicts === started.verdicts) return [...out];
  return out.map((o, i) => (calls[i] ? replaceOne(calls[i], o, started, current) : o));
};
