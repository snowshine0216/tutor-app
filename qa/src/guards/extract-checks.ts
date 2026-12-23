// Guards on a static check (D4): `guards: [...]` on an object with `run`, in qa/src/checks/.
import { isTest } from '../checks/types';
import { descend, literal, prop, shape, type N, type Source } from './ast';
import { runFaults, runOf } from './check-run';
import { helpersOf } from './depends';
import { resolver, type Resolve } from './scope';
import { literals, strings } from './declarations';
import { declare, found, merge, type Found } from './found';

const isCheckFile = (path: string) => path.startsWith('qa/src/checks/') && !isTest(path);

const bodyOf = (run: N | undefined, resolve: Resolve) => {
  const helpers = run ? helpersOf(run, resolve) : '';
  return { ...(run ? { body: shape(run) } : {}), ...(helpers ? { helpers } : {}) };
};

const checkAt = (object: N, guards: N, path: string, resolve: Resolve): Found => {
  const id = literal(prop(object, 'id')?.value);
  const keys = strings(guards.value);
  const faults = [
    ...(id === undefined ? ['a guarded check needs a literal id'] : []),
    ...(keys?.length === 0 ? [`guards of "${id}" is empty`] : []),
    ...(keys ? [] : [`guards of "${id}" must be a literal array of strings`]),
  ];
  const run = runOf(object, prop(object, 'run')!, resolve);
  const guard = {
    kind: 'check' as const, file: path, line: guards.loc.start.line, describe: [], title: id ?? '', assertions: [], ...bodyOf(run, resolve),
  };
  const about = { named: literals(guards.value), messages: faults };
  // A declaration that is already wrong is reported for that alone.
  const perKey = faults.length ? [] : runFaults(run);
  return { ...declare(id === undefined ? [] : keys ?? [], guard, about, perKey), consumed: [guards] };
};

export const checkGuards = (source: Source): Found => {
  if (!isCheckFile(source.path)) return found();
  const resolve = resolver(source.program);
  return merge(descend(source.program).filter((n) => n.type === 'ObjectExpression').flatMap((object) => {
    const guards = prop(object, 'guards');
    return guards && prop(object, 'run') ? [checkAt(object, guards, source.path, resolve)] : [];
  }));
};
