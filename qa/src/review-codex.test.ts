import { describe, expect, it } from 'vitest';
import { buildPrompt, checked, isSentToReviewer, parseReviewArgs, promptRefusals, refusals, reviewDocument, reviewFileName, section, splitSent, taskBlock, EMPTY_BLOB } from './review-codex';

const fileDiff = (path: string, added: string[] = ['const x = 1;']) =>
  [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, '@@ -0,0 +1 @@', ...added.map((l) => `+${l}`)].join('\n');

describe('refusals: the Codex review never sends child data, the DB or keys (spec Rule 3, Q7)', () => {
  it('passes a diff of code and synthetic fixtures', () => {
    expect(refusals(['web/src/check/view.ts', 'qa/fixtures/images/sheet-a.png', 'qa/evals/grading/synthetic/s01-add.png'], fileDiff('web/src/check/view.ts'))).toEqual([]);
  });

  it.each([
    ['backend/data/lab/photo-1.jpg'],
    ['docs/her-worksheet.png'],
    ['web/public/recording.m4a'],
    ['scan.pdf'],
  ])('refuses an image, audio or PDF outside the synthetic folders (%s)', (path) => {
    expect(refusals([path], '')).toEqual([expect.stringContaining(path)]);
  });

  it.each([['backend/data/tutor.sqlite'], ['qa/tmp/copy.db-wal'], ['backend/data/notes.txt']])('refuses the DB or anything in backend/data (%s)', (path) => {
    expect(refusals([path], '')).toEqual([expect.stringContaining(path)]);
  });

  it('refuses .env but not .env.example', () => {
    expect(refusals(['.env'], '')).toEqual([expect.stringContaining('.env')]);
    expect(refusals(['backend/.env.local'], '')).toHaveLength(1);
    expect(refusals(['.env.example'], '')).toEqual([]);
  });

  it('refuses binary bytes and a pasted image in the diff text', () => {
    expect(refusals(['a.bin'], 'diff --git a/a.bin b/a.bin\nGIT binary patch\nliteral 12')).toEqual([expect.stringContaining('binary')]);
    expect(refusals(['web/src/x.ts'], fileDiff('web/src/x.ts', [`const img = "data:image/png;base64,${'A'.repeat(120)}";`]))).toEqual([expect.stringContaining('web/src/x.ts')]);
  });

  it('refuses a line that looks like a real key, added or removed', () => {
    expect(refusals(['web/src/x.ts'], fileDiff('web/src/x.ts', [`const k = "sk-${'a1'.repeat(15)}";`]))).toEqual([expect.stringContaining('key')]);
    const removed = ['diff --git a/b.ts b/b.ts', '--- a/b.ts', '+++ b/b.ts', '@@ -1 +0,0 @@', `-DEEPSEEK_API_${'KEY'}=${'abcdefgh'.repeat(2)}1234`].join('\n');
    expect(refusals(['b.ts'], removed)).toEqual([expect.stringContaining('b.ts')]);
  });

  it('names every problem, not only the first', () => {
    expect(refusals(['.env', 'backend/data/tutor.sqlite', 'her.jpg'], '')).toHaveLength(3);
  });
});

describe('isSentToReviewer: recorded data and lockfiles stay out of the diff it reads', () => {
  it.each([
    ['qa/evals/practice/live-20261212-63737ad-deepseek-low.replies.json', false],
    ['qa/evals/baselines/grading-real-qwen3.8-flash-low.json', false],
    ['qa/evals/practice/labels.yaml', false],
    ['qa/evidence/logs/T52-baselines.txt', false],
    ['package-lock.json', false],
    ['qa/evals/grading/make-set.py', true],
    ['qa/evals/practice/rubric.md', true],
    ['qa/evidence/T53e.yaml', true],
    ['qa/src/evals/metrics.ts', true],
  ])('%s → %s', (path, sent) => {
    expect(isSentToReviewer(path)).toBe(sent);
  });
});

const TODO = `## P4 — Independent grading
- [ ] **T54 Reviewer brief + \`review:codex\`** (S)
  - brief and script.
  - Accept: redaction refusal unit-tested (unit).
- [ ] **T55 Mutation testing** (S)
  - Stryker.
- **Checkpoint P4.**
`;

describe('taskBlock and section: the ACs and project rules come from the repo, not from the builder', () => {
  it('cuts one task out of a todo list', () => {
    expect(taskBlock(TODO, 'T54')).toBe('- [ ] **T54 Reviewer brief + `review:codex`** (S)\n  - brief and script.\n  - Accept: redaction refusal unit-tested (unit).');
  });

  it('does not take T5 for T54, and returns undefined for a task not there', () => {
    expect(taskBlock(TODO, 'T5')).toBeUndefined();
    expect(taskBlock(`- [x] **T5a Other** (S)\n  - x\n${TODO}`, 'T5a')).toBe('- [x] **T5a Other** (S)\n  - x');
  });

  it('cuts one ## section of a markdown file', () => {
    expect(section('# T\n\n## Non-negotiables\n- one\n- two\n\n## Architecture\nx', 'Non-negotiables')).toBe('## Non-negotiables\n- one\n- two');
    expect(section('# T', 'Non-negotiables')).toBeUndefined();
  });
});

describe('buildPrompt: the brief plus the inputs, never the builder\'s summary', () => {
  const input = {
    brief: 'BRIEF TEXT', range: 'origin/main...HEAD (abc1234)', rules: '## Non-negotiables\n- rule',
    acs: ['- [ ] **T54 x**'], evidence: [{ task: 'T54', text: 'task: T54' }], report: 'verify PASS at abc1234',
    diff: fileDiff('qa/src/x.ts'), withheld: ['package-lock.json'],
  };

  it('puts the brief first and every input under its own heading', () => {
    const p = buildPrompt(input);
    expect(p.startsWith('BRIEF TEXT')).toBe(true);
    const order = ['# Inputs', '## Range', '## Project rules', '## Acceptance criteria', '## Evidence', 'qa/evidence/T54.yaml', '## Verify report', '## Withheld from this diff', '## Diff'].map((h) => p.indexOf(h));
    expect(order.every((at, k) => at > (order[k - 1] ?? 0))).toBe(true);
    expect(p).toContain('package-lock.json');
    expect(p).toContain('+++ b/qa/src/x.ts');
    expect(p).toContain('```yaml\ntask: T54\n```');
  });

  it('says so when no task is named, instead of leaving the section empty', () => {
    expect(buildPrompt({ ...input, acs: [], evidence: [] })).toContain('No task is named by the commits in this range');
  });
});

describe('parseReviewArgs and reviewFileName', () => {
  it('defaults to origin/main and a file named after the branch', () => {
    expect(parseReviewArgs([])).toEqual({ ok: true, base: 'origin/main', head: 'HEAD', promptOnly: false, maxKb: 1024 });
    expect(reviewFileName('snowshine0216/agent-verification')).toBe('qa/reviews/snowshine0216-agent-verification-codex.md');
  });

  it('reads a base, --head, --out, --prompt-only and --max-kb', () => {
    expect(parseReviewArgs(['abc123', '--head', 'def456', '--out', 'qa/reviews/T54-codex.md', '--prompt-only', '--max-kb', '300']))
      .toEqual({ ok: true, base: 'abc123', head: 'def456', out: 'qa/reviews/T54-codex.md', promptOnly: true, maxKb: 300 });
  });

  it('refuses an unknown flag, a flag without its value and a size that is not a positive number', () => {
    expect(parseReviewArgs(['--prompt'])).toMatchObject({ ok: false });
    expect(parseReviewArgs(['--out'])).toMatchObject({ ok: false });
    expect(parseReviewArgs(['--max-kb', '0'])).toMatchObject({ ok: false });
    expect(parseReviewArgs(['a', 'b'])).toMatchObject({ ok: false });
  });

  it('keeps the review inside qa/reviews/', () => {
    expect(parseReviewArgs(['--out', '../../etc/x.md'])).toMatchObject({ ok: false });
    expect(parseReviewArgs(['--out', 'qa/reviews/../x.md'])).toMatchObject({ ok: false });
  });
});

describe('reviewDocument: the saved review says what was reviewed and by what', () => {
  it('heads the reply with the range, the commits, the tool and what was withheld', () => {
    const doc = reviewDocument({
      range: 'abc1234...def5678', branch: 'b', tool: 'codex-cli 0.177.3', at: '2026-12-12T11:00:00Z', briefSha: '0123456789ab',
      tasks: ['T54'], promptKb: 42, withheld: 3, reply: '## Findings\n\nNone.\n\nVerdict: OK — fine.\n',
    });
    expect(doc).toMatch(/^# Codex review: abc1234\.\.\.def5678\n/);
    ['branch: b', 'tool: codex-cli 0.177.3', 'brief: qa/prompts/review.md (sha256 0123456789ab)', 'tasks: T54', 'prompt: 42 KB', 'withheld: 3 paths'].forEach((s) => expect(doc).toContain(s));
    expect(doc.endsWith('Verdict: OK — fine.\n')).toBe(true);
  });

  it('refuses to save an empty reply as a review', () => {
    expect(() => reviewDocument({ range: 'a...b', branch: 'b', tool: 't', at: 'x', briefSha: 'y', tasks: [], promptKb: 1, withheld: 0, reply: '  \n' })).toThrow(/empty/);
  });
});

describe('T54 Codex review: what the first refusals missed', () => {
  const key = `sk-proj-${'Ab3_'.repeat(8)}`;
  const context = ['diff --git a/c.ts b/c.ts', '--- a/c.ts', '+++ b/c.ts', '@@ -1,2 +1,2 @@', ` const k = "${key}";`, '-const a = 1;', '+const a = 2;'].join('\n');

  it('#2: a key in an unchanged context line is refused too, since the context is sent', () => {
    expect(refusals(['c.ts'], context)).toEqual([expect.stringContaining('c.ts')]);
  });

  it('#4: a project-format key in JSON and a data URI whose subtype has a digit are refused', () => {
    expect(refusals(['a.json'], fileDiff('a.json', [`  "OPENAI_API_${'KEY'}": "${key}",`]))).toHaveLength(1);
    expect(refusals(['a.json'], fileDiff('a.json', [`  "DEEPSEEK_API_${'KEY'}": "${'x9'.repeat(10)}",`]))).toHaveLength(1);
    expect(refusals(['x.ts'], fileDiff('x.ts', [`"data:image/jp2;base64,${'A'.repeat(120)}"`]))).toHaveLength(1);
  });

  it('#6: a binary file outside the synthetic folders is refused; a synthetic one is not', () => {
    expect(refusals(['blob.bin'], 'diff --git a/blob.bin b/blob.bin\nBinary files a/blob.bin and b/blob.bin differ')).toEqual([expect.stringContaining('blob.bin')]);
    expect(refusals(['blob.bin'], 'diff --git a/blob.bin b/blob.bin\nBinary files /dev/null and b/blob.bin differ')).toHaveLength(1);
    expect(refusals(['qa/fixtures/images/a.png'], 'diff --git a/qa/fixtures/images/a.png b/qa/fixtures/images/a.png\nBinary files /dev/null and b/qa/fixtures/images/a.png differ')).toEqual([]);
  });

  it('#6: a NUL byte anywhere in the text is refused', () => {
    expect(refusals(['t.txt'], fileDiff('t.txt', ['a\u0000b']))).toEqual([expect.stringContaining('NUL')]);
  });

  it('#3: promptRefusals scans every line of what is sent (brief, rules, evidence, diff)', () => {
    expect(promptRefusals('# brief\nok\n')).toEqual([]);
    expect(promptRefusals(`# brief\n## Evidence\nnote: ${key}\n`)).toEqual([expect.stringContaining('line 3')]);
    expect(promptRefusals(`x data:image/png;base64,${'Q'.repeat(150)}`)).toHaveLength(1);
    expect(promptRefusals('a\u0000')).toHaveLength(1);
  });
});

describe('checked: a git output is screened only when git finished (T54 Codex review #7)', () => {
  it('returns stdout of a clean exit and throws on an error, a non-zero exit or a signal', () => {
    expect(checked({ status: 0, stdout: 'ok' }, 'git diff')).toBe('ok');
    expect(() => checked({ status: null, stdout: 'partial', error: Object.assign(new Error('spawnSync git ENOBUFS'), { code: 'ENOBUFS' }) }, 'git diff')).toThrow(/ENOBUFS/);
    expect(() => checked({ status: 128, stdout: '', stderr: 'bad revision' }, 'git diff')).toThrow(/exit 128\): bad revision/);
    expect(() => checked({ status: null, stdout: 'partial' }, 'git diff')).toThrow(/exit null/);
  });
});

describe('T54 Codex review round 2', () => {
  it('r2 #1: a data URI with a parameter before ;base64 is refused', () => {
    expect(refusals(['x.ts'], fileDiff('x.ts', [`"data:image/png;name=worksheet.png;base64,${'A'.repeat(120)}"`]))).toHaveLength(1);
  });

  it('r2 #2: a lowercase api_key with a quoted opaque value is refused; ordinary code is not', () => {
    expect(refusals(['a.json'], fileDiff('a.json', [`  "api_${'key'}": "${'q7'.repeat(16)}",`]))).toHaveLength(1);
    expect(refusals(['a.ts'], fileDiff('a.ts', ['const token = randomTokenGenerator(seed);', 'const secretSauce = buildTheSecretSauceNow();']))).toEqual([]);
  });

  it('r2 #3: media under a synthetic folder counts as synthetic only when the caller says so (its MANIFEST at head)', () => {
    const notListed = () => false;
    const png = 'qa/fixtures/images/her-sheet.jpg';
    expect(refusals([png], `diff --git a/${png} b/${png}\nBinary files /dev/null and b/${png} differ`, notListed)).toHaveLength(2);
    expect(refusals([png], `diff --git a/${png} b/${png}\nBinary files /dev/null and b/${png} differ`, (p) => p === png)).toEqual([]);
  });

  it('r2 #5: recorded replies anywhere and every lockfile are withheld', () => {
    ['docs/run.replies.json', 'npm-shrinkwrap.json', 'web/yarn.lock', 'pnpm-lock.yaml'].forEach((p) => expect(isSentToReviewer(p)).toBe(false));
  });

  it('r2 #6: a blank line inside a task entry does not cut off its Accept line', () => {
    const todo = '- [ ] **T7 X** (S)\n  - intro.\n\n  - Accept: KEEP ME (unit).\n- [ ] **T8 Y** (S)\n  - other\n';
    expect(taskBlock(todo, 'T7')).toBe('- [ ] **T7 X** (S)\n  - intro.\n\n  - Accept: KEEP ME (unit).');
    expect(taskBlock('- [ ] **T7 X** (S)\n  - a\n\n## Next\n', 'T7')).toBe('- [ ] **T7 X** (S)\n  - a');
  });

  it('r2 #7: a refusal never prints the key it found, even in a file name', () => {
    const key = `sk-proj-${'Rr4_'.repeat(8)}`;
    const name = `notes-${key}.txt`;
    const msgs = refusals([name], fileDiff(name, ['hello']));
    expect(msgs.length).toBeGreaterThan(0);
    msgs.forEach((m) => expect(m).not.toContain(key));
    expect(promptRefusals(`a\n${key}`).join('')).not.toContain(key);
  });

  it('r2 #4: a binary notice without a/ b/ prefixes is still a binary file', () => {
    expect(refusals(['blob.bin'], 'diff --git blob.bin blob.bin\nBinary files blob.bin and blob.bin differ')).toHaveLength(1);
  });
});

describe('T54 Codex review round 3', () => {
  it('r3 #1: a lowercase name with an unquoted opaque value (letters and digits) is a key; identifiers are not', () => {
    expect(refusals(['c.yaml'], fileDiff('c.yaml', [`api_${'key'}: ${'k9'.repeat(16)}`]))).toHaveLength(1);
    expect(refusals(['c.ts'], fileDiff('c.ts', ['const headers = { token: accessTokenFromHeader };', 'secret = loadTheSecretFromVault(path);']))).toEqual([]);
  });

  it('T57 (X4-1): an opaque Authorization: Bearer credential is a key; a template or a placeholder is not', () => {
    expect(refusals(['d.md'], fileDiff('d.md', [`curl -H "Authorization: Bearer ${'Zx8q'.repeat(6)}" https://x`]))).toHaveLength(1);
    expect(refusals(['a.ts'], fileDiff('a.ts', ['headers: { Authorization: `Bearer ${key}` },', 'Authorization: Bearer <your key>', 'a Bearer token from .env']))).toEqual([]);
  });

  it('T57 (X4-2): a data-URL image split over concatenated lines is refused; a template that builds one is not', () => {
    const prefix = ['data', ':image/png;base64,'].join('');
    expect(refusals(['a.ts'], fileDiff('a.ts', [`const img = '${prefix}' +`, `  '${'iVBO'.repeat(20)}' +`]))).toHaveLength(1);
    expect(refusals(['a.ts'], fileDiff('a.ts', [`const img = '${prefix}iVBORw0K' +`]))).toHaveLength(1);
    expect(refusals(['a.ts'], fileDiff('a.ts', [`const img = \`${prefix}`]))).toHaveLength(1);
    expect(refusals(['a.ts'], fileDiff('a.ts', ['const url = `data:image/${mime};base64,${b64}`;', `{ url: '${prefix}AAA' }`]))).toEqual([]);
  });

  it('T57 (C4-4): identifiers with digits are not keys either: a code statement ending in ; and a SCREAMING_SNAKE constant', () => {
    expect(refusals(['c.ts'], fileDiff('c.ts', ['const secret = hmacSha256OfPayloadBody;', 'const t = { token: TOKEN_REFRESH_INTERVAL_MS_30 };']))).toEqual([]);
    expect(refusals(['c.env'], fileDiff('c.env', [`TOKEN=${'Ab3x'.repeat(6)}`]))).toHaveLength(1);
    expect(refusals(['c.yaml'], fileDiff('c.yaml', [`secret: ${'k9Q'.repeat(8)}`]))).toHaveLength(1);
    expect(refusals(['c.yaml'], fileDiff('c.yaml', [`token: ghp_${'A1b2'.repeat(8)}`]))).toHaveLength(1);
  });

  it('r3 #4: invalid UTF-8 shown as text (decoded to U+FFFD) is refused', () => {
    expect(refusals(['blob.bin'], fileDiff('blob.bin', ['ab\uFFFDcd']))).toEqual([expect.stringContaining('UTF-8')]);
  });

  it('r3 #5: a file renamed from a withheld path stays withheld under its new name', () => {
    expect(splitSent(['qa/evidence/logs/run.txt', 'docs/run.txt', 'src/a.ts'], { 'docs/run.txt': 'qa/evidence/logs/run.txt' }))
      .toEqual({ sent: ['src/a.ts'], withheld: ['qa/evidence/logs/run.txt', 'docs/run.txt'] });
  });

  it('T57 (X4-4): a copy of a withheld file stays withheld, even when the original did not change in the range', () => {
    const blobs = { 'qa/evidence/logs/run.txt': 'b1', 'docs/run.txt': 'b1', 'src/a.ts': 'b2', 'qa/evidence/logs/empty.txt': EMPTY_BLOB, 'src/empty.ts': EMPTY_BLOB };
    expect(splitSent(['docs/run.txt', 'src/a.ts', 'src/empty.ts'], {}, blobs))
      .toEqual({ sent: ['src/a.ts', 'src/empty.ts'], withheld: ['docs/run.txt'] });
  });

  it('r3 #6: a task named by a commit but with no entry is named as missing, not as "no task named"', () => {
    const p = buildPrompt({ brief: 'B', range: 'r', rules: 'x', acs: [], missing: ['T9'], evidence: [], report: 'r', diff: '', withheld: [] });
    expect(p).toContain('T9: named by a commit, but no entry in tasks/ at the reviewed head');
    expect(p).not.toContain('No task is named');
  });
});
