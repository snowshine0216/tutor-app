// Reads the guard metadata of a test's options object: vitest `meta` (D1, D3) or a Playwright `annotation` (D5).
import { literal, prop, type N } from './ast';

export type Declared = {
  keys: string[];
  cases?: string[];
  /** Cases were written, readable or not. */
  casesWritten: boolean;
  faults: string[];
  /** Nodes recognized as guard metadata; whatever is not consumed is reported as stray. */
  consumed: N[];
};

export const strings = (n: N | undefined): string[] | undefined => {
  if (n?.type !== 'ArrayExpression') return undefined;
  const values = n.elements.map((e: N) => literal(e));
  return values.every((v: string | undefined) => v !== undefined) ? values : undefined;
};

const declared = (over: Partial<Declared>): Declared => ({ keys: [], casesWritten: false, faults: [], consumed: [], ...over });

const casesOf = (node: N | undefined): Partial<Declared> => {
  if (!node) return {};
  const cases = strings(node.value);
  if (!cases) return { casesWritten: true, faults: ['cases must be a literal array of strings'] };
  if (!cases.length) return { casesWritten: true, faults: ['cases is empty'] };
  const repeated = [...new Set(cases.filter((c, i) => cases.indexOf(c) !== i))];
  return { casesWritten: true, cases, faults: repeated.map((c) => `repeated case "${c}"`) };
};

const keysOf = (keys: string[] | undefined, label: string): Partial<Declared> => {
  if (!keys) return { faults: [`guards of "${label}" must be a literal array of strings`] };
  return keys.length ? { keys } : { faults: [`guards of "${label}" is empty`] };
};

const fromMeta = (value: N, label: string): Declared | undefined => {
  if (value.type !== 'ObjectExpression' || value.properties.some((p: N) => p.type === 'SpreadElement')) {
    const inner = value.type === 'ObjectExpression' ? prop(value, 'guards') : undefined;
    return declared({ faults: [`meta of "${label}" must be a literal object without spreads`], consumed: inner ? [inner] : [] });
  }
  const [guards, cases] = [prop(value, 'guards'), prop(value, 'cases')];
  if (!guards) return cases ? declared({ faults: [`cases of "${label}" without guards`] }) : undefined;
  const keys = keysOf(strings(guards.value), label);
  const read = casesOf(cases);
  return declared({ ...read, ...keys, faults: [...keys.faults ?? [], ...read.faults ?? []], consumed: [guards] });
};

export const isGuardEntry = (n: N | undefined): boolean =>
  n?.type === 'ObjectExpression' && literal(prop(n, 'type')?.value) === 'guard';

const fromAnnotation = (value: N, label: string): Declared | undefined => {
  const entries = (value.type === 'ArrayExpression' ? value.elements : [value]).filter(isGuardEntry);
  if (!entries.length) return undefined;
  const keys = entries.map((e: N) => literal(prop(e, 'description')?.value));
  return declared({ ...keysOf(keys.includes(undefined) ? undefined : keys, label), consumed: entries });
};

const misplaced = (found: Declared, message: string): Declared => declared({ faults: [message], consumed: found.consumed });

/** Undefined when the options carry no guard metadata. */
export const readOptions = (options: N, label: string, journey: boolean): Declared | undefined => {
  const [meta, annotation] = [prop(options, 'meta'), prop(options, 'annotation')];
  const fromVitest = meta && fromMeta(meta.value ?? meta, label);
  const fromPlaywright = annotation && fromAnnotation(annotation.value ?? annotation, label);
  if (fromVitest && journey) return misplaced(fromVitest, 'meta guards belong to vitest tests, journeys use annotation');
  if (fromPlaywright && !journey) return misplaced(fromPlaywright, 'annotation guards belong to journeys in qa/e2e/journeys/');
  return fromVitest ?? fromPlaywright;
};
