// The `cases` arrays written in a test's `meta` options object, found by AST.
import { prop, type N, type Source } from './ast';
import { testCalls } from './extract-tests';

const objectIn = (object: N | undefined, name: string): N | undefined =>
  object?.type === 'ObjectExpression' ? prop(object, name)?.value : undefined;

export const caseLists = (source: Source): N[] => testCalls(source.program, source).flatMap(({ call }) => {
  const list = objectIn(objectIn(call.arguments[1], 'meta'), 'cases');
  return list?.type === 'ArrayExpression' ? [list] : [];
});
