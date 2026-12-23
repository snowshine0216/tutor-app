// Read one command line the way the shell would run it: pipelines, segments, nested commands and heredocs, carrying the
// working directory and the variables (T109 G2). The rules come in as `judge`.
import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { closed, either, opened, readVars, startVars, type Vars } from './bash-env';
import { once, spend } from './bash-memo';
import { decode, operands } from './bash-paths';
import { extractHeredocs, HEREDOC_MARK, nestedCommands, parseSegment, type Segment } from './shell';
import { splitPipelines, type Pipeline } from './shell-split';

type Cwd = string | undefined;
export type Judge<T> = {
  segment: (s: Segment, cwd: Cwd) => T[];
  code: (body: string, cwd: Cwd) => T[];
  pipeline: (views: readonly (readonly Segment[])[], cwd: Cwd) => T[];
  /** The values are too many to follow. */
  overflow: (s: Segment) => T[];
  runsShell: (s: Segment) => boolean;
  runsCode: (s: Segment) => boolean;
};
// `cwds` holds every folder the next command may run in; the first is the one read from the text as written. `level`
// counts the open groups and blocks. `skipped` holds, for each level with a chain still open, what was so before the
// first command of it that may not have run. `by` is the joiner that skips: after `&&` the chain has failed there,
// after `||` it has succeeded.
type Skipped = { env: Vars['env']; cwds: readonly Cwd[]; level: number; by: '&&' | '||'; outer?: Skipped };
type State = { vars: Vars; cwds: readonly Cwd[]; saved: readonly (readonly Cwd[])[]; level: number; skipped?: Skipped };
type Step<T> = { state: State; out: T[] };
type Context<T> = { judge: Judge<T>; bodies: readonly string[]; depth: number };
type Read = { raw: string; views: Segment[]; over: boolean; before: Vars; next: Vars };
const MAX_CWDS = 16;

// Only the first folder follows the text as written. In another one a `cd` up and to a folder that is not there fails,
// and the shell stays. A folder below may yet be made by the command, so that one is still followed.
const nextCwd = (s: Segment, cwd: Cwd, first: boolean) => {
  if (s.program !== 'cd' && s.program !== 'pushd') return cwd;
  const to = operands(s.raw).args.find((a) => !a.startsWith('-'));
  if (!to) return undefined;
  const next = isAbsolute(to) || to.startsWith('~') || !cwd ? to : `${cwd}/${to}`;
  const up = !first && !!cwd && !/^~|[$`*?[]/.test(to) && /(?:^|\/)\.\.(?:\/|$)/.test(to);
  return up && !existsSync(resolve(decode(cwd!), decode(to))) ? cwd : next;
};
const some = (cwds: readonly Cwd[]) => [...new Set(cwds)].slice(0, MAX_CWDS);
const moved = (cwds: readonly Cwd[], views: readonly Segment[]) => {
  const filled = views.length > 1 ? views : [views[0]];
  return some(cwds.flatMap((cwd, i) => filled.map(view => nextCwd(view, cwd, i === 0))));
};

// A folder is known when it is absolute and holds nothing still to be substituted.
const knownDirs = (cwds: readonly Cwd[]) =>
  cwds.flatMap(cwd => (cwd && isAbsolute(cwd) && !/[$`]/.test(cwd) ? [decode(cwd)] : []));

// What one view costs to judge: every word may be resolved on disk, and the text is read again by many rules.
const weight = (views: readonly Segment[]) => views.reduce((sum, v) => sum + 10 + v.tokens.length + Math.ceil(v.raw.length / 100), 0);

const readSegments = ({ segments, background }: Pipeline, vars: Vars, pwd: readonly string[]) =>
  segments.reduce<Read[]>((done, raw) => {
    const before = done.at(-1)?.next ?? vars;
    const { texts, over, next } = readVars(before, raw, segments.length === 1 && !background, pwd);
    const views = texts.map(parseSegment);
    spend(weight(views));
    return [...done, { raw, views, over, before, next }];
  }, []);

const GROUP_OPEN = /^[\s(]*(?:(?:then|do|else|elif|!|time)\s+)*(?:\{|if|for|while|until|case)(?=\s|$)/;
const GROUP_CLOSE = /^[\s)]*(?:\}|fi|done|esac)(?=[\s;)<>|&]|$)/;
const levelAfter = (level: number, raw: string) =>
  Math.max(0, level + opened(raw) + (GROUP_OPEN.test(raw) ? 1 : 0) - closed(raw) - (GROUP_CLOSE.test(raw) ? 1 : 0));

const restored = (state: State, { env, cwds, outer }: Skipped): State =>
  ({ ...state, vars: { ...state.vars, env: either(state.vars.env, env) }, cwds: some([...state.cwds, ...cwds]), skipped: outer });
// The chain may also stop here: what holds now joins what it has already skipped.
const stopped = (state: State, skipped: Skipped): State =>
  ({ ...state, skipped: { ...skipped, env: either(skipped.env, state.vars.env), cwds: some([...skipped.cwds, ...state.cwds]) } });
// The chains of groups that have closed are over.
const closedOver = (state: State): State => {
  let now = state;
  while (now.skipped && now.skipped.level > now.level) now = restored(now, now.skipped);
  return now;
};
// What this level's chain skipped stays apart only for an `&&` that follows the `&&` which skipped it: that one runs
// only if the step before it ran. Anywhere else it is possible again. After `&& … || exit` it is gone.
const settle = (before: State, { joined, segments, background }: Pipeline): State => {
  const state = closedOver(before);
  const { skipped } = state;
  if (!skipped || skipped.level < state.level) return state;
  if (joined === '&&' && skipped.by === '&&') return stopped(state, skipped);
  const leaves = !background && segments.length === 1 && joined === '||' && skipped.by === '&&' && /^(?:exit|return)\b/.test(segments[0]!);
  return leaves ? { ...state, skipped: skipped.outer } : restored(state, skipped);
};
const entering = (before: State, pipeline: Pipeline): State => {
  const state = settle(before, pipeline);
  const { vars, cwds, level, skipped } = state;
  if (!pipeline.joined || skipped?.level === level) return state;
  return { ...state, skipped: { env: vars.env, cwds, level, by: pipeline.joined, outer: skipped } };
};

// Each open subshell keeps the folders from before it. The list is copied only where it changes, and that is charged.
const reopened = (saved: State['saved'], cwds: readonly Cwd[], raw: string) => {
  const open = opened(raw);
  const shut = closed(raw);
  if (!open && !shut) return { saved, cwds };
  spend(Math.ceil(saved.length / 8));
  const all = [...saved, ...Array<readonly Cwd[]>(open).fill(cwds)];
  const left = Math.min(shut, all.length);
  return { saved: all.slice(0, all.length - left), back: left ? all[all.length - left] : undefined, cwds };
};

const nested = <T>(read: Read, state: State, ctx: Context<T>, bodyKind: string): T[] => {
  const inner = (cmd: string) => state.cwds.flatMap(cwd => walk(cmd, cwd, ctx.judge, ctx.depth + 1, { ...read.before, stack: [] }));
  const marks = [...read.views[0].raw.matchAll(HEREDOC_MARK)].map((m) => ctx.bodies[Number(m[1])]);
  return [
    ...[...new Set(read.views.flatMap(nestedCommands))].flatMap(inner),
    ...(bodyKind === 'shell' ? marks.flatMap(inner) : []),
    ...(bodyKind === 'code' ? marks.flatMap(body => state.cwds.flatMap(cwd => ctx.judge.code(body, cwd))) : []),
  ];
};

const runSegment = <T>(ctx: Context<T>, bodyKind: string, incoming: readonly Cwd[]) => ({ state, out }: Step<T>, read: Read): Step<T> => {
  const dirs = incoming.length ? some([...incoming, ...state.cwds]) : state.cwds;
  spend(weight(read.views) * dirs.length);
  const here = read.views.flatMap(view => dirs.flatMap(cwd => ctx.judge.segment(view, cwd)));
  const inner = nested(read, { ...state, cwds: dirs }, ctx, bodyKind);
  const found = [...out, ...here, ...(read.over ? read.views.flatMap(ctx.judge.overflow) : []), ...inner];
  const { saved, back } = reopened(state.saved, state.cwds, read.raw);
  const cwds = moved(state.cwds, read.views);
  const after = back ? some([...back, ...cwds]) : cwds;
  return { state: { ...state, vars: read.next, cwds: after, saved, level: levelAfter(state.level, read.raw) }, out: found };
};

const runPipeline = <T>(ctx: Context<T>) => ({ state: previous, out }: Step<T>, pipeline: Pipeline): Step<T> => {
  const state = entering(previous, pipeline);
  const reads = readSegments(pipeline, state.vars, knownDirs(state.cwds));
  const views = reads.map(r => r.views);
  const all = views.flat();
  const bodyKind = all.some(ctx.judge.runsShell) ? 'shell' : all.some(ctx.judge.runsCode) ? 'code' : 'text';
  const incoming = reads.length > 1 ? state.cwds : [];
  const done = reads.reduce(runSegment(ctx, bodyKind, incoming), { state, out });
  // Keep conservative directory views for pipelines, including the parent shell's directory.
  const cwds = pipeline.background ? state.cwds : some([...incoming, ...done.state.cwds]);
  spend(weight(all) * state.cwds.length);
  return { state: { ...done.state, cwds }, out: [...done.out, ...state.cwds.flatMap(cwd => ctx.judge.pipeline(views, cwd))] };
};

const readCommand = <T>(cmd: string, cwd: Cwd, judge: Judge<T>, depth: number, vars: Vars): T[] => {
  // Reading takes time in proportion to the length (bash-linear.growth.test.ts), and this is its measured rate.
  spend(Math.ceil(cmd.length / 5));
  const { text, bodies } = extractHeredocs(cmd);
  const start: Step<T> = { state: { vars, cwds: [cwd], saved: [], level: 0 }, out: [] };
  return splitPipelines(text).reduce(runPipeline({ judge, bodies, depth }), start).out;
};
// Nested commands are read from up to 16 folders at every level: read each case once and keep each finding once.
export const walk = <T>(cmd: string, cwd: Cwd, judge: Judge<T>, depth: number, vars: Vars): T[] => {
  // Past this depth nothing is read, so a command there is refused like a spent budget. An empty `$( )` holds none.
  if (depth > 4) {
    if (cmd.trim()) spend(Infinity);
    return [];
  }
  const key = `walk ${JSON.stringify([cmd, cwd, depth, vars])}`;
  spend(10 + Math.ceil(key.length / 100));
  return once(key, () => [...new Set(readCommand(cmd, cwd, judge, depth, vars))]);
};
export const walkCommand = <T>(cmd: string, cwd: Cwd, judge: Judge<T>, home: string) => walk(cmd, cwd, judge, 0, startVars(home));
