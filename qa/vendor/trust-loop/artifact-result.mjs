// Offline result formats. These checks establish content and binding, never producer authenticity.
const KINDS = new Set(['unit', 'journey', 'browser', 'static', 'mutation', 'property', 'fuzz', 'model', 'replay', 'live', 'hosted', 'release', 'integration', 'typecheck', 'lint']);
const passingAssertions = rows => Array.isArray(rows) && rows.length > 0 &&
  rows.every(row => row && typeof row.name === 'string' && row.name.trim() && row.ok === true) &&
  new Set(rows.map(row => row.name)).size === rows.length;

const passingPythonUnit = text => {
  const summary = /\nRan ([1-9]\d*) tests? in [\d.]+s\n\nOK\s*$/.exec(text);
  if (!summary) return false;
  const rows = text.split('\n').filter(line => / \.\.\. /.test(line));
  return rows.length === Number(summary[1]) && rows.every(line => /^\S.* \.\.\. ok$/.test(line));
};

export const validateArtifactResult = (bytes, check, identity) => {
  const text = bytes.toString('utf8').trim();
  if (!text) throw Error('empty result artifact');
  if (!KINDS.has(check.type)) throw Error(`unsupported evidence kind: ${check.type}`);
  let result;
  try { result = JSON.parse(text); } catch { /* Native unit logs are intentionally not JSON. */ }
  if (result?.schema === 'trust-loop/check-v1') {
    const expected = { ...identity, id: check.id, type: check.type, status: check.status };
    if (Object.entries(expected).some(([key, value]) => result[key] !== value)) throw Error('result identity, kind or outcome mismatch');
    if (!passingAssertions(result.assertions)) throw Error('result needs nonempty unique named passing assertions');
    return;
  }
  if (check.type === 'unit' && passingPythonUnit(text)) return;
  if (check.type === 'journey' && passingAssertions(result)) return;
  throw Error(`artifact is not a passing parseable ${check.type} result`);
};
