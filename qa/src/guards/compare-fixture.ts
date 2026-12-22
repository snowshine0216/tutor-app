// Base and candidate trees for the compare tests.
import { CHANGES_PATH } from './change-list';
import type { Change } from './changes';
import { compare } from './compare';
import { FILE, meta } from './fixture';

export const BOTH = "'d a', 'd b'";
export const BODY = 'expect(f()).toBe(1); expect(g()).toBe(2);';
export const source = (title: string, key: string, cases = BOTH, body = BODY) =>
  `describe('d', () => { it('${title}', ${meta(`'${key}'`, `, cases: [${cases}]`)}, () => { ${body} }); });`;

export const entry = (from: string, to: string | null, reason = 'why', decision = 'parent: yes'): Change => ({ from, to, reason, decision });
const changes = (list: readonly Change[]) => ({ path: CHANGES_PATH, text: `export const CHANGES: readonly Change[] = ${JSON.stringify(list)};` });

type Side = { text: string; changes?: readonly Change[]; path?: string };
const tree = ({ text, changes: list = [], path = FILE }: Side) => [{ path, text }, changes(list)];

export const between = (base: Side, candidate: Side) => {
  const { problems, notes } = compare(tree(base), tree(candidate));
  return { problems, notes };
};
