// The "小提示" box on the printed practice sheet. Worked examples are checked by the calculator;
// a false example is dropped (the AI never puts wrong maths on paper). The ✗ "common mistake" line is
// wrong on purpose and is not checked.
import { equationTrue } from './verify';
import { toAscii } from './width';

export type Tip = { zh: string; examples: string[]; mistake: string };

const NUM = String.raw`\d+(?:\.\d+)?`;
const EQUATION = new RegExp(String.raw`(?:${NUM}\s*[+\-−×÷*/]\s*)+${NUM}\s*[=＝]\s*${NUM}`, 'g');
const MAX_EXAMPLES = 2;
const MAX_LEN = 80;

export const exampleTrue = (line: string): boolean =>
  (toAscii(line).match(EQUATION) ?? []).every((eq) => equationTrue(eq) !== false);

const clip = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, MAX_LEN) : '');

export const cleanTip = (raw: unknown): Tip | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const zh = clip(r.zh);
  if (!zh) return null;
  const examples = (Array.isArray(r.examples) ? r.examples : []).map(clip).filter((x) => x && exampleTrue(x));
  return { zh, examples: examples.slice(0, MAX_EXAMPLES), mistake: clip(r.mistake) };
};
