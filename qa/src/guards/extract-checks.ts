// Guards on a static check (D4): `guards: [...]` on an object with `run`, in qa/src/checks/.
import { isTest } from '../checks/types';
import { descend, literal, prop, type N, type Source } from './ast';
import { literals, strings } from './declarations';
import { declare, found, merge, type Found } from './found';

const isCheckFile = (path: string) => path.startsWith('qa/src/checks/') && !isTest(path);

const checkAt = (object: N, guards: N, path: string): Found => {
  const id = literal(prop(object, 'id')?.value);
  const keys = strings(guards.value);
  const faults = [
    ...(id === undefined ? ['a guarded check needs a literal id'] : []),
    ...(keys?.length === 0 ? [`guards of "${id}" is empty`] : []),
    ...(keys ? [] : [`guards of "${id}" must be a literal array of strings`]),
  ];
  const guard = { kind: 'check' as const, file: path, line: guards.loc.start.line, describe: [], title: id ?? '', assertions: [] };
  const about = { named: literals(guards.value), messages: faults };
  return { ...declare(id === undefined ? [] : keys ?? [], guard, about), consumed: [guards] };
};

export const checkGuards = (source: Source): Found => {
  if (!isCheckFile(source.path)) return found();
  return merge(descend(source.program).filter((n) => n.type === 'ObjectExpression').flatMap((object) => {
    const guards = prop(object, 'guards');
    return guards && prop(object, 'run') ? [checkAt(object, guards, source.path)] : [];
  }));
};
