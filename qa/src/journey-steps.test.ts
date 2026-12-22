import { describe, expect, it } from 'vitest';
import { executedSteps, type Reader } from './journey-steps';

const SPEC = 'qa/e2e/journeys/j1-a.spec.ts';
const J = 'qa/e2e/journeys/';
const files = (m: Record<string, string>): Reader => (p) => m[p];
const stepLine = (n: number, name: string) => `  await step(page, info, ${n}, '${name}', async () => {});`;
const helper = (fn: string, n: number, name: string) => `import { step } from './steps';\nexport const ${fn} = async (page, info) => {\n${stepLine(n, name)}\n};\n`;
const spec = (imports: string, body: string) => `${imports}\ntest('J1 a', async ({ page }, info) => {\n${body}\n});\n`;

describe('executedSteps: a helper step counts only when a call to it is reachable from a test callback (N16)', () => {
  const helperFile = { [`${J}helper.ts`]: helper('doIt', 3, 'from-helper') };
  const imp = "import { doIt } from './helper';";

  it('a spec that imports a helper but never calls it gets none of its steps', () => {
    const read = files({ [SPEC]: spec(imp, stepLine(1, 'own')), ...helperFile });
    expect(executedSteps(SPEC, read)).toEqual(['1 own']);
  });
  it('a spec that calls the helper from a test gets its steps, after its own', () => {
    const read = files({ [SPEC]: spec(imp, `${stepLine(1, 'own')}\n  await doIt(page, info);`), ...helperFile });
    expect(executedSteps(SPEC, read)).toEqual(['1 own', '3 from-helper']);
  });
  it('a call that sits outside every test callback does not count', () => {
    const read = files({ [SPEC]: `${imp}\nconst unused = async (page, info) => { await doIt(page, info); };\n${spec('', stepLine(1, 'own'))}`, ...helperFile });
    expect(executedSteps(SPEC, read)).toEqual(['1 own']);
  });
  it('follows a same-module helper that a test calls, and ignores one it does not', () => {
    const local = `const used = async (page, info) => {\n${stepLine(2, 'local-used')}\n};\nconst idle = async (page, info) => {\n${stepLine(9, 'local-idle')}\n};\n`;
    expect(executedSteps(SPEC, files({ [SPEC]: `${local}${spec('', '  await used(page, info);')}` }))).toEqual(['2 local-used']);
  });
  it('follows helper modules transitively and through a namespace import, and expands viewport steps', () => {
    const deep = `import { viewportStep } from './steps';\nexport const deepStep = async (page, info) => {\n  await viewportStep(page, info, 4, 'deep', async () => {});\n};\nexport const deepIdle = async (page, info) => {\n  await viewportStep(page, info, 5, 'deep-idle', async () => {});\n};\n`;
    const mid = "import { deepStep } from './deep';\nexport const midStep = async (page, info) => { await deepStep(page, info); };\n";
    const read = files({ [SPEC]: spec("import * as mid from './mid';", '  await mid.midStep(page, info);'), [`${J}mid.ts`]: mid, [`${J}deep.ts`]: deep });
    expect(executedSteps(SPEC, read)).toEqual(['4 deep-1280', '4 deep-390']);
  });
  it('follows a function passed as the step callback', () => {
    const read = files({ [SPEC]: spec(imp, "  await step(page, info, 1, 'wrap', doIt);"), ...helperFile });
    expect(executedSteps(SPEC, read)).toEqual(['1 wrap', '3 from-helper']);
  });
  it('removing the call while keeping the import changes the result (the N16 negative control)', () => {
    const calling = executedSteps(SPEC, files({ [SPEC]: spec(imp, '  await doIt(page, info);'), ...helperFile }));
    const dropped = executedSteps(SPEC, files({ [SPEC]: spec(imp, stepLine(1, 'own')), ...helperFile }));
    expect([calling, dropped]).toEqual([['3 from-helper'], ['1 own']]);
  });
  it('refuses a step call whose number or name is not a literal, and an unreadable spec', () => {
    const refused = (call: string) => () => executedSteps(SPEC, files({ [SPEC]: spec('', `  await ${call};`) }));
    expect(refused("step(page, info, n, 'x', async () => {})")).toThrow(/must be literals/);
    expect(refused('step(page, info, 1, name, async () => {})')).toThrow(/must be literals/);
    expect(refused('step(page, info)')).toThrow(/must be literals/);
    expect(() => executedSteps(SPEC, files({}))).toThrow(`Cannot read ${SPEC}`);
  });
  it('reads function declarations, function expressions and optional calls, and skips export lists', () => {
    const mod = `import { step } from './steps';\nexport function declared(page, info) {\n${stepLine(1, 'declared')}\n}\nexport const expr = async function (page, info) {\n${stepLine(2, 'expr')}\n};\nconst hidden = 1;\nexport { hidden };\n`;
    const read = files({ [SPEC]: spec("import { declared, expr } from './m';", '  await declared(page, info);\n  await expr?.(page, info);'), [`${J}m.ts`]: mod });
    expect(executedSteps(SPEC, read)).toEqual(['1 declared', '2 expr']);
  });
  it('resolves only relative imports, and a default import is not a namespace', () => {
    const read = files({ [SPEC]: spec("import { doIt } from 'helper';\nimport mid from './mid';", '  await doIt(page, info);\n  await mid.midStep(page, info);'), [`${J}helper.ts`]: helper('doIt', 3, 'bare'), [`${J}mid.ts`]: helper('midStep', 4, 'default') });
    expect(executedSteps(SPEC, read)).toEqual([]);
  });
  it('treats only test(...) callbacks as entry points, not other calls, hooks or members', () => {
    const body = `${stepLine(1, 'in-test')}`;
    const outside = `other(async () => {\n${stepLine(2, 'in-other')}\n});\ntest.beforeEach(async () => {\n${stepLine(3, 'in-hook')}\n});\n`;
    expect(executedSteps(SPEC, files({ [SPEC]: `${outside}${spec('', body)}` }))).toEqual(['1 in-test']);
  });
  it('tolerates a cyclic import and an import of a module that does not exist', () => {
    const a = "import { b } from './b';\nexport const a = async (page, info) => { await b(page, info); };\n";
    const b = `import { a } from './a';\nimport { gone } from './gone';\nexport const b = async (page, info) => {\n${stepLine(6, 'cycle')}\n  await a(page, info);\n  await gone();\n};\n`;
    const read = files({ [SPEC]: spec("import { a } from './a';", '  await a(page, info);'), [`${J}a.ts`]: a, [`${J}b.ts`]: b });
    expect(executedSteps(SPEC, read)).toEqual(['6 cycle']);
  });
});
