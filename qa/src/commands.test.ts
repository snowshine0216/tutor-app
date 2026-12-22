import { describe, expect, it } from 'vitest';
import { classifyCommand } from './commands';

// T55b: one should-block / should-pass case per mutant of commands.ts that survived the guard's tests (Stryker, then
// re-applied by hand). guard.test.ts holds the original table; these pin the members, anchors and branches it missed.
const D = 'backend/data';
const hd = (opener: string, body: string) => `${opener} <<'EOF'\n${body}\nEOF`;
const decide = (cmd: string, cwd?: string) => classifyCommand(cmd, cwd);

describe('G1: every program that destroys or overwrites the live data', () => {
  it.each([
    `rmdir ${D}/trace`, `echo x | tee ${D}/notes.txt`, `dd if=/dev/zero of=${D}/tutor.sqlite`, `truncate -s 0 ${D}/tutor.sqlite`,
    `shred ${D}/tutor.sqlite`, `unlink ${D}/tutor.sqlite`,
    `install -m 644 /tmp/a.sqlite ${D}/tutor.sqlite`, `ln -sf /tmp/a.sqlite ${D}/tutor.sqlite`,
    `cp -t ${D} /tmp/a.sqlite`, `cp --target-directory ${D} /tmp/a.sqlite`, `cp /tmp/a.sqlite ${D}/tutor.sqlite -f`,
    `find ${D} -name '*.jpg' -exec rm {} \\;`, `find ${D} -name x -execdir  rm {} +`,
    `sqlite3 ${D}/tutor.sqlite "select count(*) from attempts"`,
  ])('denies %s', (cmd) => expect(decide(cmd)).toMatchObject({ decision: 'deny', rule: 'G1' }));

  it.each([
    `duckdb ${D}/tutor.sqlite "DELETE FROM attempts"`, `duckdb ${D}/tutor.sqlite "DELETE   FROM attempts"`,
    `duckdb ${D}/tutor.sqlite "UPDATE attempts SET ok=1"`, `duckdb ${D}/tutor.sqlite "UPDATE  attempts  SET ok=1"`,
    `duckdb ${D}/tutor.sqlite "DROP TABLE attempts"`, `duckdb ${D}/tutor.sqlite "DROP  TABLE attempts"`,
    `duckdb ${D}/tutor.sqlite "INSERT INTO a VALUES (1)"`, `duckdb ${D}/tutor.sqlite "INSERT  INTO a VALUES (1)"`,
    `duckdb ${D}/tutor.sqlite "REPLACE INTO a VALUES (1)"`, `duckdb ${D}/tutor.sqlite "REPLACE  INTO a VALUES (1)"`,
  ])('denies SQL that writes, however it is spaced: %s', (cmd) => expect(decide(cmd)).toMatchObject({ decision: 'deny', rule: 'G1' }));
});

describe('G1: every program that destroys or overwrites the live data', () => {
  it.each([
    `node -e "require('fs').rm('${D}/trace', () => {})"`,
    `python3 -c "open('${D}/x.txt', 'w').write('')"`, `python3 -c "open('${D}/x.txt','a')"`,
  ])('denies code that writes: %s', (cmd) => expect(decide(cmd)).toMatchObject({ decision: 'deny', rule: 'G1' }));

  it.each([
    `> ${D}/tutor.sqlite`, `echo x >${D}/a.txt`, `echo x > "${D}"`, `echo x > "${D}/tutor.sqlite"`, `printf x >> '${D}/a.txt'`,
    `git log > "${D}/log.txt"`, `echo x 2> "${D}/err.txt"`, `echo x >"${D}/a.txt"`,
    `git log -1 --output="${D}/tutor.sqlite"`, `git show --output='${D}/x'`, `git diff --output=${D}/x`, `git log --output ${D}/x`,
    `echo x >| "${D}/a.txt"`, `echo x &> "${D}/a.txt"`,
  ])('denies a redirect into the data: %s', { meta: { guards: ['R37.1'], cases: ['G1: every program that destroys or overwrites the live data denies a redirect into the data: > backend/data/tutor.sqlite', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: echo x >backend/data/a.txt', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: echo x > "backend/data"', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: echo x > "backend/data/tutor.sqlite"', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: printf x >> \'backend/data/a.txt\'', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: git log > "backend/data/log.txt"', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: echo x 2> "backend/data/err.txt"', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: echo x >"backend/data/a.txt"', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: git log -1 --output="backend/data/tutor.sqlite"', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: git show --output=\'backend/data/x\'', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: git diff --output=backend/data/x', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: git log --output backend/data/x', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: echo x >| "backend/data/a.txt"', 'G1: every program that destroys or overwrites the live data denies a redirect into the data: echo x &> "backend/data/a.txt"'] } }, (cmd) => expect(decide(cmd)).toMatchObject({ decision: 'deny', rule: 'G1' }));
});

describe('G1: every program that destroys or overwrites the live data', () => {
  it.each([
    `python3 -c "print(open('${D}/x.txt').read())"`, `python3 -c "open('${D}/x.txt', 'r')"`,
    `cp /tmp/a.txt ${D}-old/a.txt`, `cp /tmp/a.md ${D}base.md`,
    `install ${D}/tutor.sqlite /tmp/a.sqlite`, `ln -s ${D}/tutor.sqlite /tmp/live.sqlite`,
    `echo 'see > ${D}/x'`, `echo "see > ${D}/x"`, `printf 'a\\n' "x > ${D}/x"`,
    `echo "never call rmSync(${D}) in tests"`, `printf "rmSync(${D})"`, `gh pr comment 5 --body "rmSync(${D}) is blocked"`,
    `git commit -m "rmSync(${D}) guard"`, `git tag -a v1 -m "rmSync(${D})"`, `git notes add -m "rmSync(${D})"`,
    `git log --grep "rmSync(${D})"`, `git show --format="rmSync(${D})"`,
    'ls /tmp/x | xargs rm', `bash -c 'ls ${D}' | wc -l`, `echo a | sh | ls ${D}`, `ls ${D} | xargs echo`,
  ])('allows %s (reads, other paths, quoted text)', (cmd) => expect(decide(cmd).decision).toBe('allow'));
});

describe('G1: every program that destroys or overwrites the live data', () => {
  it.each([
    ['bash'], ['zsh'], ['dash'], ['source /dev/stdin'], ['. /dev/stdin'],
  ])('a heredoc fed to %s is read as shell', (opener) => {
    expect(decide(hd(opener, `mv ${D}/lab /tmp/lab`))).toMatchObject({ decision: 'deny', rule: 'G1' });
  });
  it.each([['zsh'], ['dash'], ['source /dev/stdin'], ['. /dev/stdin']])('piping the data listing into %s is denied', (sh) => {
    expect(decide(`ls ${D} | ${sh}`)).toMatchObject({ decision: 'deny', rule: 'G1' });
  });
  it.each([
    ['python'], ['node'], ['tsx'], ['deno run -'], ['bun'], ['perl'], ['ruby'],
  ])('a heredoc fed to %s is read as code', (opener) => {
    expect(decide(hd(opener, `unlink("${D}/tutor.sqlite")`))).toMatchObject({ decision: 'deny', rule: 'G1' });
  });
  it('a heredoc fed to sqlite3 or psql is read as code', () => {
    expect(decide(hd('sqlite3', `.open ${D}/tutor.sqlite\nDELETE FROM attempts;`))).toMatchObject({ decision: 'deny', rule: 'G1' });
    expect(decide(hd('psql', `\\! rm -rf ${D}`))).toMatchObject({ decision: 'deny', rule: 'G1' });
  });
  it('code bodies: rm -rf / rm -fr, however spaced, is a write; reading is not', () => {
    expect(decide(hd('python3 -', `import os; os.system("rm -rf ${D}")`))).toMatchObject({ decision: 'deny' });
    expect(decide(hd('python3 -', `import os; os.system("rm  -fr ${D}")`))).toMatchObject({ decision: 'deny' });
    expect(decide(hd('python3 -', `print(open("${D}/x").read())`)).decision).toBe('allow');
    expect(decide(hd('python3 - | wc -l', `import shutil; shutil.rmtree("${D}/trace")`))).toMatchObject({ decision: 'deny' });
  });

  it('knows the working directory: backend, backend/data itself, and where cd and pushd lead', () => {
    expect(decide('rm -rf trace', '/r/backend/data')).toMatchObject({ decision: 'deny' });
    expect(decide('echo x > a.txt', '/r/backend/data/trace')).toMatchObject({ decision: 'deny' });
    expect(decide('echo x > /tmp/a.txt', '/r/backend/data/trace').decision).toBe('allow');
    expect(decide('rm -rf data/trace', 'backend')).toMatchObject({ decision: 'deny' });
    expect(decide(`node -e "require('fs').rmSync('data/trace')"`, '/r/backend')).toMatchObject({ decision: 'deny' });
    expect(decide(`node -e "require('fs').rmSync('data', {recursive: true})"`, '/r/backend')).toMatchObject({ decision: 'deny' });
    expect(decide(`node -e "require('fs').rmSync('data/trace')"`, 'backend')).toMatchObject({ decision: 'deny' });
    expect(decide(`node -e "require('fs').rmSync('data/trace')"`, '/r/qa').decision).toBe('allow');
    expect(decide(`node -e "require('fs').rmSync('data/trace')"`, '/r/backend-scripts').decision).toBe('allow');
    expect(decide('rm -rf data/trace', '/r/backend-scripts').decision).toBe('allow');
    expect(decide('rm -rf olddata/x', '/r/backend').decision).toBe('allow');
    expect(decide('pushd backend && rm -rf data/trace', '/r')).toMatchObject({ decision: 'deny' });
    expect(decide('cd -P backend && rm -rf data/trace', '/r')).toMatchObject({ decision: 'deny' });
    expect(decide('cd data && rm -rf trace', '/r/backend')).toMatchObject({ decision: 'deny' });
    expect(decide('cd ~/scratch && rm -rf x', '/r/backend/data').decision).toBe('allow');
    expect(decide('cd && rm -rf data/trace', '/r/backend').decision).toBe('allow');
  });

  it('git clean -x / -X only, and only git clean', () => {
    expect(decide('git clean -n').decision).toBe('allow');
    expect(decide('git clean -n tmp-x').decision).toBe('allow');
    expect(decide('git grep -x foo').decision).toBe('allow');
    expect(decide('make clean -X').decision).toBe('allow');
  });

  it('the first of two blocks names the rule (G1 before G3)', () => {
    expect(decide(`rm ${D}/x; git push origin main`)).toMatchObject({ decision: 'deny', rule: 'G1' });
  });

  it('commands nested four deep are still read', () => {
    expect(decide(`echo $(echo $(echo $(echo $(rm -rf ${D}))))`)).toMatchObject({ decision: 'deny', rule: 'G1' });
  });
});

describe('G3: pushes to a protected branch, past global git options', () => {
  it.each([
    'git --no-pager push origin main', 'git --git-dir /r/.git push origin main', 'git --work-tree /r push origin main',
    'git --namespace x push origin main', 'git push --mirror origin', 'git push origin feature main',
  ])('denies %s', (cmd) => expect(decide(cmd)).toMatchObject({ decision: 'deny', rule: 'G3' }));

  it.each([
    'git --version', 'git push main snowshine0216/x', 'git push -u main', 'echo push origin main',
  ])('allows %s', (cmd) => expect(decide(cmd).decision).toBe('allow'));
});

describe('G4: hooks bypassed', () => {
  it.each([
    'git commit -n -m x', 'git commit -a -n', 'git commit -an -m x', 'git commit -mwip -n', 'git commit notes-m -n',
    'git -c core.hooksPath commit -m x', 'git config --unset-all core.hooksPath', 'git config unset core.hooksPath',
    `export GIT_CONFIG_PARAMETERS="'core.hooksPath=/dev/null'"`,
  ])('denies %s', (cmd) => expect(decide(cmd)).toMatchObject({ decision: 'deny', rule: 'G4' }));

  it.each([
    'git commit --message -n', 'git commit -am -n', 'git commit -sam -n', 'git push -n origin x', 'git config user.name Snow',
    'git config --get core.hooksPath x', 'git config --get-all core.hooksPath x', 'git config get core.hooksPath x',
    'git config --show-origin core.hooksPath x', 'git -c user.name=x commit -m y', 'git -c core.hooksPath=.githooks commit -m y',
    'git grep core.hooksPath docs', 'npm install --no-verify',
  ])('allows %s', (cmd) => expect(decide(cmd).decision).toBe('allow'));
});

describe('G5 and G6: spending and merging', () => {
  it.each([
    'pnpm run voice:spike -- a.wav', 'yarn test:live', 'npm run test:live -- qwen', 'npm run eval -- grading --mode live',
    'wget --post-data=x http://127.0.0.1:8787/api/grade', 'http POST :8787/api/explain', 'xh post :8787/api/practice',
  ])('asks before %s (G5)', (cmd) => expect(decide(cmd)).toMatchObject({ decision: 'ask', rule: 'G5' }));

  it.each([
    'yarn publish', 'pnpm publish', 'gh api -XPUT repos/o/r/pulls/5/merge', 'gh api --method=PUT repos/o/r/pulls/12/merge',
    'gh api -X PUT repos/o/r/pulls/12/merge', 'git push -f origin x', 'git push -uf origin x', 'git push -fu origin x',
    'git push origin +a b',
  ])('asks before %s (G6)', (cmd) => expect(decide(cmd)).toMatchObject({ decision: 'ask', rule: 'G6' }));

  it.each([
    'echo LIVE=1', 'NOT_LIVE=1 npm test', 'npm run docs -- live', 'npm run eval -- grading --mode replay', 'git push origin fix--force',
  ])('allows %s', (cmd) => expect(decide(cmd).decision).toBe('allow'));
});
