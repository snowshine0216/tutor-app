// JPEG proof of structure without a decoder: an iterative walk of the marker segments (no recursion, bounded fill and
// marker counts). A frame header with dimensions, at least one scan with entropy data and a closing EOI are required.
import type { ImageCode, Size } from './image-size';

const MAX_FILL = 16;
const MAX_MARKERS = 4096;
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const isRestart = (m: number) => m >= 0xd0 && m <= 0xd7;
const BAD = 'figure_corrupt';

type State = { i: number; size: Size | null; scans: number };
type Step = State | { done: Size } | null;
type Marker = { code: number; next: number };

// The marker at i is 0xFF, up to MAX_FILL more 0xFF fill bytes, then the marker code (never 0x00).
const marker = (b: Buffer, i: number): Marker | null => {
  const at = Array.from({ length: MAX_FILL + 1 }, (_, k) => i + 1 + k).find((j) => b[j] !== 0xff);
  const code = at === undefined ? undefined : b[at];
  return at === undefined || code === undefined || code === 0 ? null : { code, next: at + 1 };
};

const frame = (b: Buffer, at: number, len: number): Size | null => {
  const parts = b[at + 9];
  const ok = len === 8 + 3 * parts && parts >= 1 && parts <= 4 && (b[at + 4] === 8 || b[at + 4] === 12);
  return ok ? { height: b.readUInt16BE(at + 5), width: b.readUInt16BE(at + 7) } : null;
};

// Entropy bytes run to the next marker that is neither stuffing (FF00) nor a restart; -1 when none follows.
const entropyEnd = (b: Buffer, from: number): number => {
  let at = b.indexOf(0xff, from);
  while (at !== -1 && at + 1 < b.length && (b[at + 1] === 0 || isRestart(b[at + 1]))) at = b.indexOf(0xff, at + 2);
  return at;
};

const segmentStep = (b: Buffer, s: State, m: Marker, end: number, len: number): Step => {
  if (SOF.has(m.code)) {
    const size = s.size ? null : frame(b, m.next - 2, len);
    return size ? { ...s, i: end, size } : null;
  }
  if (m.code !== 0xda) return { ...s, i: end };
  const stop = entropyEnd(b, end);
  return s.size && stop > end ? { ...s, i: stop, scans: s.scans + 1 } : null;
};

const step = (b: Buffer, s: State): Step => {
  const m = b[s.i] === 0xff ? marker(b, s.i) : null;
  if (!m) return null;
  if (m.code === 0xd9) return s.size && s.scans && m.next === b.length ? { done: s.size } : null;
  if (m.code === 0x01 || isRestart(m.code)) return { ...s, i: m.next };
  const len = m.next + 2 <= b.length ? b.readUInt16BE(m.next) : 0;
  return len < 2 || m.next + len > b.length || m.code === 0xd8 ? null : segmentStep(b, s, m, m.next + len, len);
};

export const inspectJpeg = (b: Buffer): Size | ImageCode => {
  if (b.length < 4 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return BAD;
  let state: Step = { i: 2, size: null, scans: 0 };
  for (let n = 0; n < MAX_MARKERS && state && !('done' in state); n++) state = step(b, state);
  return state && 'done' in state ? state.done : BAD;
};
