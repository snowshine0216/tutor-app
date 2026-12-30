// I/O edge of the rubric cards (T129). No model is called.
//   npm run eval:rubric -- sheet --rubric E-method --batch 1 [--count 20] [--from <practice replies.json>]...
//   npm run eval:rubric -- agree --rubric E-method --batch 1
//   npm run eval:rubric -- status
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readSheet as readLabelSheet } from '../labels';
import { fromCaller, LABELS, LIVE_PRACTICE, PRACTICE_DIR } from '../paths';
import { agreeReport } from './agree';
import { chooseBatch, type Used } from './batch';
import { currentOf, isApproved, labelName, readCards, type Card } from './cards';
import { examplesOf, explainExamplesOf, isExplainRecording, withoutCardQuestions, type RecordedRubric, type Recording } from './examples';
import { readSheet, renderSheet, type Sheet } from './sheet';
import { statusReport } from './status';
import { isTalkRubric } from './talk-examples';
import { chooseTalks, talkWrote } from './talk-sheets';
import { isUnderstandRubric } from './understand-examples';
import { chooseUnderstand } from './understand-sheets';

export type Places = { cards: string; batches: string; practice: string; labels: string; teach?: string; explain?: string; understand?: string };

const rubrics = fileURLToPath(new URL('../../../evals/rubrics', import.meta.url));
const TEACH = fileURLToPath(new URL('../../../evals/teach', import.meta.url));
const PLACES: Places = { cards: join(rubrics, 'cards.yaml'), batches: join(rubrics, 'batches'), practice: PRACTICE_DIR, labels: LABELS, teach: TEACH, explain: join(rubrics, '../explain'), understand: join(rubrics, '../understand') };
const RECORDINGS = ['live-20261212-07c7159-deepseek-low.replies.json', basename(LIVE_PRACTICE)];
const USAGE = 'Usage: npm run eval:rubric -- sheet|agree --rubric E-method|G-leak|G-start|T-lead|T-answer|K-use|K-note|E-mistake|R-words|R-self|R-meaning --batch N [--count 20] [--from <replies.json>] | status';
const ROLES = ['parent', 'second'] as const;
const SINGLE = new Set<string>(['E-method', 'G-leak', 'G-start', 'K-note', 'E-mistake', 'R-words']);
const DRAFT_OK = new Set<string>(['R-words', 'R-self', 'R-meaning']);

const fail = (why: string): never => { throw new Error(why); };
const whole = (value: string | undefined, name: string) =>
  (/^[1-9]\d*$/.test(value ?? '') ? Number(value) : fail(`--${name} must be a whole number from 1 (got ${value ?? 'nothing'})\n${USAGE}`));

const parse = (argv: readonly string[]) => {
  const [cmd, ...rest] = argv;
  if (cmd !== 'sheet' && cmd !== 'agree' && cmd !== 'status') return fail(USAGE);
  const options = { rubric: { type: 'string' }, batch: { type: 'string' }, count: { type: 'string' }, from: { type: 'string', multiple: true } } as const;
  const { values } = parseArgs({ args: rest, options });
  return { ...values, cmd: cmd as 'sheet' | 'agree' | 'status' };
};
type Args = ReturnType<typeof parse>;

const loadCards = (p: Places) => readCards(readFileSync(p.cards, 'utf8'), p.cards);
const cardFor = (p: Places, id: string | undefined): Card => {
  const cards = loadCards(p);
  const card = cards.find((c) => c.id === id) ?? fail(`no card ${id ?? '(name one with --rubric)'}; the cards are ${cards.map((c) => c.id).join(', ')}`);
  if (!SINGLE.has(card.id) && !isTalkRubric(card.id) && !isUnderstandRubric(card.id)) {
    return fail(`${card.id} is judged on real conversations: label them in Phoenix, never in a committed folder`);
  }
  if (!isApproved(card) && !DRAFT_OK.has(card.id)) return fail(`${card.id} is ${currentOf(card).version}: the parent approves the wording before anyone labels (docs/qa/rubrics.md)`);
  return card;
};

// A link counts as where it points.
const recordingPath = (p: Places, typed: string): string => {
  const path = fromCaller(typed);
  if (!existsSync(path)) return fail(`${typed}: no such file`);
  const real = realpathSync(path);
  const inPractice = dirname(real) === realpathSync(p.practice);
  const inExplain = Boolean(p.explain && existsSync(p.explain) && dirname(real) === realpathSync(p.explain));
  const inUnderstand = Boolean(p.understand && existsSync(p.understand) && dirname(real) === realpathSync(p.understand));
  return inPractice || inExplain || inUnderstand ? real : fail(`${typed} is outside qa/evals/practice/; only the committed recordings are used`);
};

const readJson = (path: string): unknown => {
  const source = readFileSync(path, 'utf8');
  try { return JSON.parse(source); } catch { return fail(`${basename(path)}: not JSON; name a live-*.replies.json`); }
};

const load = (path: string): Recording => {
  const recorded = readJson(path);
  const ok = Array.isArray(recorded) && recorded.every((r) => (r?.kind === 'practice' || r?.kind === 'explain') && Array.isArray(r.calls));
  return ok ? { file: basename(path), recorded } : fail(`${basename(path)}: not a practice recording; name a live-*.replies.json`);
};

const sheetsIn = (p: Places): Sheet[] => (existsSync(p.batches) ? readdirSync(p.batches) : [])
  .filter((f) => f.endsWith('.yaml')).sort().map((f) => readSheet(readFileSync(join(p.batches, f), 'utf8'), join(p.batches, f)));

const samePool = (rubric: RecordedRubric, usedRubric: string) =>
  rubric === 'G-leak' || rubric === 'G-start' ? usedRubric === 'G-leak' || usedRubric === 'G-start' : usedRubric === rubric;

const usedBy = (p: Places, rubric: string): Used[] => {
  if (isTalkRubric(rubric)) return sheetsIn(p).filter((s) => s.rubric === rubric).flatMap((s) => s.rows);
  const labelled = readLabelSheet(readFileSync(p.labels, 'utf8'));
  return [
    ...labelled.items.map((x) => ({ from: basename(labelled.from), source: x.source })),
    ...sheetsIn(p).filter((s) => samePool(rubric as RecordedRubric, s.rubric)).flatMap((s) => s.rows),
  ];
};

const pathsFor = (p: Places, name: string, batch: number) => ROLES.map((role) => join(p.batches, `${name}-b${batch}.${role}.yaml`));

const explainExamples = (p: Places, card: Card, paths: readonly string[]) => {
  const casesFile = join(p.explain ?? join(rubrics, '../explain'), 'cases.json');
  const source = readJson(casesFile) as Parameters<typeof explainExamplesOf>[3];
  const all = paths.flatMap((path) => {
    const data = readJson(path);
    return isExplainRecording(data) ? explainExamplesOf(card.id as RecordedRubric, basename(path), data, source) : fail(`${basename(path)}: not an explain recording`);
  });
  return { candidates: withoutCardQuestions(card, all), all: withoutCardQuestions(card, all) };
};

const examplesFor = (p: Places, card: Card, from: readonly string[]) => {
  const defaults = RECORDINGS.map((f) => join(p.practice, f));
  const chosen = from.length ? from.map((f) => recordingPath(p, f)) : defaults;
  if (chosen.some((f) => isExplainRecording(readJson(f)))) return explainExamples(p, card, chosen);
  if (card.id === 'K-note' || card.id === 'E-mistake') return fail(`${card.id} needs --from <explain replies.json>`);
  const known = new Set([...defaults, ...chosen].map((f) => realpathSync(f)));
  const examples = (paths: Set<string>) => withoutCardQuestions(card, examplesOf(card.id as RecordedRubric, [...paths].map(load)));
  return { candidates: examples(new Set(chosen)), all: examples(known) };
};

const writeSheets = (p: Places, card: Card, batch: number, chosen: readonly { from: string; source: string; show: string }[]) => {
  const paths = pathsFor(p, labelName(card), batch);
  const taken = paths.find((f) => existsSync(f));
  if (taken) fail(`${taken} already exists and is never overwritten; use another --batch`);
  mkdirSync(p.batches, { recursive: true });
  paths.forEach((f, k) => writeFileSync(f, renderSheet(card, batch, chosen, ROLES[k]), { flag: 'wx' }));
  return paths;
};

const makeTalkSheets = (p: Places, card: Card, a: Args, batch: number, count: number): string => {
  if (a.from?.length) fail(`--from is not used for ${card.id}; sheets come from the teaching recording`);
  const { chosen, short } = chooseTalks(p.teach ?? TEACH, card.id as 'T-lead' | 'T-answer' | 'K-use', count, usedBy(p, card.id));
  return talkWrote(chosen.length, writeSheets(p, card, batch, chosen), short);
};

const makeUnderstandSheets = (p: Places, card: Card, a: Args, batch: number, count: number): string => {
  if (!a.from?.length) fail(`${card.id} needs --from <understand replies.json>`);
  const path = recordingPath(p, a.from![0]!);
  const { chosen, short } = chooseUnderstand(path, card.id as 'R-words' | 'R-self' | 'R-meaning', count, usedBy(p, card.id));
  return talkWrote(chosen.length, writeSheets(p, card, batch, chosen), short);
};

const makeSheets = (p: Places, a: Args): string => {
  const card = cardFor(p, a.rubric);
  const [batch, count] = [whole(a.batch, 'batch'), whole(a.count ?? '20', 'count')];
  if (isTalkRubric(card.id)) return makeTalkSheets(p, card, a, batch, count);
  if (isUnderstandRubric(card.id)) return makeUnderstandSheets(p, card, a, batch, count);
  const examples = examplesFor(p, card, a.from ?? []);
  const chosen = chooseBatch({ seed: `${card.id}|${currentOf(card).version}|${batch}`, count, ...examples, used: usedBy(p, card.id) });
  return talkWrote(chosen.length, writeSheets(p, card, batch, chosen), false);
};

// The sheets of the current version; else those of an older one, so that the report can say they do not count.
const agree = (p: Places, a: Args): string => {
  const card = cardFor(p, a.rubric);
  const batch = whole(a.batch, 'batch');
  const current = pathsFor(p, labelName(card), batch);
  const older = sheetsIn(p).filter((s) => s.rubric === card.id && s.batch === batch && s.file.endsWith('.parent.yaml')).map((s) => s.file);
  const paths = current.some((f) => existsSync(f)) || !older.length ? current : [older[0], older[0].replace(/parent\.yaml$/, 'second.yaml')];
  const missing = paths.find((f) => !existsSync(f));
  if (missing) fail(`no sheets for batch ${batch}: ${missing} is missing; make them with the sheet command`);
  const [parent, second] = paths.map((f) => readSheet(readFileSync(f, 'utf8'), f));
  return agreeReport(card, parent, second);
};

export const main = (argv: readonly string[], places: Places = PLACES): { code: number; out: string } => {
  try {
    const a = parse(argv);
    const run = { sheet: () => makeSheets(places, a), agree: () => agree(places, a), status: () => statusReport(loadCards(places), sheetsIn(places)) };
    return { code: 0, out: run[a.cmd]() };
  } catch (e) {
    return { code: 1, out: (e as Error).message };
  }
};

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, out } = main(process.argv.slice(2));
  (code ? console.error : console.log)(out);
  process.exitCode = code;
}
