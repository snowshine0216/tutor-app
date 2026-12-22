// Read one command line the way the shell would run it: pipelines, segments, nested commands and heredocs, carrying the
// working directory and the variables (T109 G2). The rules come in as `judge`.
import { isAbsolute } from 'node:path';
import { closed, opened, readVars, startVars, type Vars } from './bash-env';
import { once, spend } from './bash-memo';
import { decode, operands } from './bash-paths';
import { extractHeredocs, HEREDOC_MARK, nestedCommands, parseSegment, splitCommand, type Segment } from './shell';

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
// `cwds` holds every folder the next command may run in; the first is the one read from the text as written.
type State = { vars: Vars; cwds: readonly Cwd[]; saved: readonly (readonly Cwd[])[] };
type Step<T> = { state: State; out: T[] };
type Context<T> = { judge: Judge<T>; bodies: readonly string[]; depth: number };
type Read = { raw: string; views: Segment[]; over: boolean; before: Vars; next: Vars };
const MAX_CWDS = 16;

const nextCwd = (s: Segment, cwd: Cwd) => {
  if (s.program !== 'cd' && s.program !== 'pushd') return cwd;
  const to = operands(s.raw).args.find((a) => !a.startsWith('-'));
  if (!to) return undefined;
  return isAbsolute(to) || to.startsWith('~') || !cwd ? to : `${cwd}/${to}`;
};
const some = (cwds: readonly Cwd[]) => [...new Set(cwds)].slice(0, MAX_CWDS);
const moved = (cwds: readonly Cwd[], views: readonly Segment[]) => {
  const filled = views.length > 1 ? views : [views[0]];
  return some(cwds.flatMap(cwd => filled.map(view => nextCwd(view, cwd))));
};

// A folder is known when it is absolute and holds nothing still to be substituted.
const knownDirs = (cwds: readonly Cwd[]) =>
  cwds.flatMap(cwd => (cwd && isAbsolute(cwd) && !/[$`]/.test(cwd) ? [decode(cwd)] : []));

// What one view costs to judge: every word may be resolved on disk, and the text is read again by many rules.
const weight = (views: readonly Segment[]) => views.reduce((sum, v) => sum + 10 + v.tokens.length + Math.ceil(v.raw.length / 100), 0);

const readSegments = (pipeline: readonly string[], vars: Vars, pwd: readonly string[]) =>
  pipeline.reduce<Read[]>((done, raw) => {
    const before = done.at(-1)?.next ?? vars;
    const { texts, over, next } = readVars(before, raw, pipeline.length === 1, pwd);
    const views = texts.map(parseSegment);
    spend(weight(views));
    return [...done, { raw, views, over, before, next }];
  }, []);

const nested = <T>(read: Read, state: State, ctx: Context<T>, bodyKind: string): T[] => {
  const inner = (cmd: string) => state.cwds.flatMap(cwd => walk(cmd, cwd, ctx.judge, ctx.depth + 1, read.before));
  const marks = [...read.views[0].raw.matchAll(HEREDOC_MARK)].map((m) => ctx.bodies[Number(m[1])]);
  return [
    ...[...new Set(read.views.flatMap(nestedCommands))].flatMap(inner),
    ...(bodyKind === 'shell' ? marks.flatMap(inner) : []),
    ...(bodyKind === 'code' ? marks.flatMap(body => state.cwds.flatMap(cwd => ctx.judge.code(body, cwd))) : []),
  ];
};

const runSegment = <T>(ctx: Context<T>, bodyKind: string) => ({ state, out }: Step<T>, read: Read): Step<T> => {
  spend(weight(read.views) * state.cwds.length);
  const saved = [...state.saved, ...Array<readonly Cwd[]>(opened(read.raw)).fill(state.cwds)];
  const here = read.views.flatMap(view => state.cwds.flatMap(cwd => ctx.judge.segment(view, cwd)));
  const found = [...out, ...here, ...(read.over ? read.views.flatMap(ctx.judge.overflow) : []), ...nested(read, state, ctx, bodyKind)];
  const cwds = moved(state.cwds, read.views);
  const left = Math.min(closed(read.raw), saved.length);
  const after = left ? some([...saved[saved.length - left], ...cwds]) : cwds;
  return { state: { vars: read.next, cwds: after, saved: saved.slice(0, saved.length - left) }, out: found };
};

const runPipeline = <T>(ctx: Context<T>) => ({ state, out }: Step<T>, pipeline: string[]): Step<T> => {
  const reads = readSegments(pipeline, state.vars, knownDirs(state.cwds));
  const views = reads.map(r => r.views);
  const all = views.flat();
  const bodyKind = all.some(ctx.judge.runsShell) ? 'shell' : all.some(ctx.judge.runsCode) ? 'code' : 'text';
  const done = reads.reduce(runSegment(ctx, bodyKind), { state, out });
  spend(weight(all) * state.cwds.length);
  return { state: done.state, out: [...done.out, ...state.cwds.flatMap(cwd => ctx.judge.pipeline(views, cwd))] };
};

const readCommand = <T>(cmd: string, cwd: Cwd, judge: Judge<T>, depth: number, vars: Vars): T[] => {
  // Reading takes time in proportion to the length (bash-linear.growth.test.ts), and this is its measured rate.
  spend(Math.ceil(cmd.length / 5));
  const { text, bodies } = extractHeredocs(cmd);
  const start: Step<T> = { state: { vars, cwds: [cwd], saved: [] }, out: [] };
  return splitCommand(text).reduce(runPipeline({ judge, bodies, depth }), start).out;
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
