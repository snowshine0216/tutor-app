type Fields = Record<string, unknown>;
type Repair = () => void;

export const fieldsOf = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {};

const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const clamped = (value: unknown, max: number, repair: Repair, fallback = '') => {
  const line = text(value);
  if (!line || line.length > max) repair();
  return line.slice(0, max).trimEnd() || fallback;
};

const collection = <T>(value: unknown, max: number, repair: Repair, item: (value: unknown) => T | null): T[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value)) { repair(); return []; }
  const valid = value.flatMap(value => {
    const parsed = item(value);
    if (parsed === null) { repair(); return []; }
    return [parsed];
  });
  if (valid.length > max) repair();
  return valid.slice(0, max);
};

const pair = <K extends string, L extends string>(first: K, second: L, a: number, b: number, repair: Repair) => (value: unknown) => {
  const row = fieldsOf(value);
  if (!text(row[first]) || !text(row[second])) return null;
  return { [first]: clamped(row[first], a, repair), [second]: clamped(row[second], b, repair) } as Record<K | L, string>;
};

const neutralPrompt = '你想先试一试吗？';
const teachingPrompt = (value: unknown, repair: Repair) => {
  const line = text(value);
  const stripped = line.replace(/(?:\s*(?:（[^（）]*）|\([^()]*\)|【[^【】]*】|\[[^[\]]*\])\s*[。.]?)+$/u, '').trimEnd();
  const prompt = stripped.length <= 100 && /[?？]$/.test(stripped) ? stripped : neutralPrompt;
  if (prompt !== line) repair();
  return prompt;
};

const POINT_LIMIT = 8;
const POINT_TEXT_MAX = 1500;
const POINT_EXPLAIN_MAX = 500;

export const repairPoints = (value: unknown, repair: Repair) =>
  collection(value, POINT_LIMIT, repair, pair('text', 'explain', POINT_TEXT_MAX, POINT_EXPLAIN_MAX, repair));

const readingOptions = (value: unknown, repair: Repair) => {
  if (!Array.isArray(value)) return value;
  if (value.length > 30) repair();
  return value.slice(0, 30).map(option => {
    if (typeof option !== 'number' || !Number.isFinite(option)) return option;
    repair();
    return String(option);
  });
};

// A null list means no choices, except where she must choose: there the choices are missing.
const noOptions = (repair: Repair) => { repair(); return []; };

export const repairTeaching = (q: Fields, repair: Repair) => ({
  ...q,
  meaning: clamped(q.meaning, 400, repair, '我们一起看看这题在问什么。'),
  prompt: teachingPrompt(q.prompt, repair),
  keywords: collection(q.keywords, 5, repair, pair('word', 'meaning', 60, 100, repair)),
  options: q.options === null && q.kind !== 'choose' ? noOptions(repair) : readingOptions(q.options, repair),
});

// A notes-only reply sometimes leaves its empty question list out: with usable notes, a missing list means none.
export const withQuestionList = (value: unknown, list: 'items' | 'questions'): unknown => {
  const reply = fieldsOf(value);
  return list in reply || !repairPoints(reply.points, () => {}).length ? value : { ...reply, [list]: [] };
};
