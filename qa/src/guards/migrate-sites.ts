// Finds the declaration behind each wanted entry: the test call the run's row came from, or the check object.
import { isTest, type SourceFile } from '../checks/types';
import { descend, parseSource, prop, type N } from './ast';
import { checkEdits, checkId, checkKeys, keysOn, testEdits, type Edited } from './migrate-edit';
import { declarationsIn, type Declaration, type LocatedRow } from './migrate-locate';
import type { Wanted } from './migrate-plan';

/** One declaration that can be given keys. */
export type Site = { id: string; path: string; line: number; existing: string[]; edit: (keys: readonly string[]) => Edited };
export type Sited = { wanted: Wanted; site?: Site; problem?: string };
export type Sites = { entries: Sited[]; declarations: Declaration[] };

const checkSites = (files: readonly SourceFile[]): Map<string, Site> => new Map(files
  .filter((f) => f.path.startsWith('qa/src/checks/') && !isTest(f.path))
  .flatMap((f) => descend(parseSource(f).program)
    .filter((n: N) => n.type === 'ObjectExpression' && prop(n, 'run') && /^C\d+$/.test(checkId(n) ?? ''))
    .map((n): [string, Site] => [checkId(n)!, {
      id: `${f.path}:${n.start}`, path: f.path, line: n.loc.start.line, existing: checkKeys(n),
      edit: (keys) => ({ edits: checkEdits(n, keys) }),
    }])));

const testSite = (d: Declaration): Site => ({
  id: d.id, path: d.path, line: d.call.loc.start.line, existing: keysOn(d.call),
  edit: (keys) => testEdits(d.call, d.source, keys, d.needsCases ? [...new Set(d.names)] : undefined),
});

export const sitesFor = (wanted: readonly Wanted[], files: readonly SourceFile[], run: readonly LocatedRow[]): Sites => {
  const paths = new Set(wanted.flatMap((w) => (w.kind === 'test' ? [w.file] : [])));
  const declarations = declarationsIn(files, run, paths);
  const byName = Map.groupBy(declarations.flatMap((d) => d.names.map((name) => ({ name, d }))), (x) => `${x.d.path}\0${x.name}`);
  const checks = checkSites(files);
  const sited = (w: Wanted): Sited => {
    if (w.kind === 'check') {
      const site = checks.get(w.check);
      return site ? { wanted: w, site } : { wanted: w, problem: `${w.correction}: no check object with id ${w.check}` };
    }
    const hits = byName.get(`${w.file}\0${w.name}`) ?? [];
    if (hits.length === 1) return { wanted: w, site: testSite(hits[0].d) };
    const why = hits.length ? `${hits.length} run rows or declarations` : 'no run row';
    return { wanted: w, problem: `${w.correction}: ${why} for ${w.file} :: ${w.name}` };
  };
  return { entries: wanted.map(sited), declarations };
};
