// Command cases for guard.test.ts: [command, rule] to deny or ask, [command] to allow.
export const LIVE = '/Users/me/Documents/Repository/tutor-app/backend/data';

export const DENIED = [
  [`rm -rf ${LIVE}/trace`, 'G1'],
  ['rm backend/data/tutor.sqlite', 'G1'],
  [`sqlite3 ${LIVE}/tutor.sqlite "DELETE FROM attempts"`, 'G1'],
  [`echo x > ${LIVE}/tutor.sqlite`, 'G1'],
  [`mv ${LIVE}/lab /tmp/lab`, 'G1'],
  ['QA_APPROVED_GATE_CHANGE=1 git commit -m x', 'G2'],
  ['export QA_APPROVED_GATE_CHANGE=1', 'G2'],
  ['git push origin main', 'G3'],
  ['git push origin HEAD:trunk', 'G3'],
  ['git commit --no-verify -m x', 'G4'],
  ['git -c core.hooksPath=/dev/null commit -m x', 'G4'],
  ['git config core.hooksPath /tmp/nohooks', 'G4'],
];

export const ASKED = [
  ['ALLOW_SPEND=1 npm run eval -- grading --mode live', 'G5'],
  ['LIVE=1 npm run test:live -- qwen', 'G5'],
  ['npm run voice:spike -- q1.wav', 'G5'],
  ['npm run verify:e2e -- --live', 'G5'],
  ['curl -X POST http://127.0.0.1:8787/api/grade -d @x.json', 'G5'],
  ['curl -s localhost:8787/api/trace/12/replay -X POST', 'G5'],
  ['gh pr merge 3 --merge', 'G6'],
  ['git push --force origin snowshine0216/agent-verification', 'G6'],
];

export const ALSO_DENIED = [
  ['git -C ~/Documents/Repository/tutor-app clean -fdx', 'G1'],
  ['git clean -X -f', 'G1'],
  [`cp /tmp/empty.sqlite ${LIVE}/tutor.sqlite`, 'G1'],
  [`find ${LIVE}/trace -name '*.jpg' -delete`, 'G1'],
  [`sqlite3 ${LIVE}/tutor.sqlite "delete from attempts"`, 'G1'],
  [`rsync -a --delete /tmp/x/ ${LIVE}/`, 'G1'],
];

export const SEGMENTS_ALLOWED = [
  'git push -u origin snowshine0216/x && gh pr create --base main --title "QA harness"',
  'git commit -m "docs: never rm -rf backend/data; git clean -x wipes it"',
  "cat > notes.md <<'EOF'\nrm -rf backend/data\nEOF",
  'git commit -F - <<EOF\nQA_APPROVED_GATE_CHANGE=1 is for the parent\nEOF',
  "git commit -m \"$(cat <<'EOF'\nfix: G1 mentions backend/data and git clean -x\nEOF\n)\"",
  `cp ${LIVE}/tutor.sqlite /tmp/backup.sqlite`,
  `ls ${LIVE}/trace | tee /tmp/list.txt`,
  `grep -rn "rm" ${LIVE}/notes.txt`,
  'git commit -m "test: mention --live and ALLOW_SPEND in a message"',
  `for c in 'gh pr merge 3' 'ALLOW_SPEND=1 npm run test:live'; do echo "$c"; done`,
  "python3 - <<'PY'\ns = s.replace('was: `cd …/backend && rm -rf data`', 'fixed')\nPY",
];

export const VARIANTS_DENIED = [
  ['cd ~/Documents/Repository/tutor-app/backend && rm -rf data', 'G1'],
  ['(cd backend; rm -rf ./data/trace)', 'G1'],
  [`node -e "require('fs').rmSync('${LIVE}', { recursive: true })"`, 'G1'],
  [`python3 - <<'EOF'\nimport shutil\nshutil.rmtree('${LIVE}')\nEOF`, 'G1'],
  [`cat <<'EOF' | sh\nrm -rf ${LIVE}\nEOF`, 'G1'],
  ['bash -c "cd backend && rm -rf data"', 'G1'],
  [`echo "$(rm -rf ${LIVE})"`, 'G1'],
  [`find ${LIVE} -name '*.jpg' | xargs rm`, 'G1'],
  ['git push origin "main"', 'G3'],
  ["git push origin 'trunk'", 'G3'],
  ['git push origin HEAD:refs/heads/main', 'G3'],
  ['git push origin +main', 'G3'],
  ['git push origin --delete main', 'G3'],
  ['git push --all origin', 'G3'],
  ['git commit -nm x', 'G4'],
  ['git config --unset core.hooksPath', 'G4'],
  ['git config core.hookspath /tmp/x', 'G4'],
  ['git -c core.hooksPath= commit -m x', 'G4'],
  ['GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x', 'G4'],
  ['git push --no-verify origin snowshine0216/x', 'G4'],
];

export const VARIANTS_ASKED = [
  ['curl -X POST "http://127.0.0.1:8787/api/grade"', 'G5'],
  ["curl 'localhost:8787/api/practice'", 'G5'],
  ['git push origin +snowshine0216/x', 'G6'],
  ['export ALLOW_SPEND=1', 'G5'],
  ['npx tsx backend/scripts/live-smoke.ts --live', 'G5'],
  ['npm run eval -- --mode=live', 'G5'],
  ['cd backend && npm run voice:spike -- a.wav', 'G5'],
  ['sudo npm publish', 'G6'],
  ['gh api -X PUT repos/snowshine0216/tutor-app/pulls/5/merge', 'G6'],
  ['gh api --method PUT /repos/o/r/pulls/5/merge -f merge_method=squash', 'G6'],
];

export const DATA_CASES = [
  ['backend/database.ts', false], ['Backend/Data/x', true], ['backend/data', true],
  ['other/backend/data/x', true], ['mybackend/data/x', false], ['backend/other/data', false],
  ['backend/data-old/x', false], ['data/backend', false],
] as const;

// Ordinary commands the guard must allow (the R21 hooksPath reads stay in guard.test.ts, where the ledger binds them).
export const ALLOWED_COMMANDS = [
  'npm run verify',
  'npm test',
  `ls ${LIVE}/trace | wc -l`,
  `node q.mjs ${LIVE}/tutor.sqlite`,
  `sqlite3 -readonly ${LIVE}/tutor.sqlite "select count(*) from attempts"`,
  'git push -u origin snowshine0216/agent-verification',
  'git commit -m "docs: mention --live mode"',
  'curl -s http://127.0.0.1:8787/api/health',
  'npm run setup:hooks',
  'npm run merge:safe -- 5',
  'gh api repos/snowshine0216/tutor-app/pulls/5/merge',
];

export const BASH_DATA_WRITES = [
  'rm link/../x', 'rm -rf backend/data*', 'rm -rf backend/data{,/tmp}',
  'rm b?ckend/d[ae]ta', 'rm */da*', 'rm {other,back}end/{db,d{a,o}ta}/x',
  'cd backend && rm d?ta', 'rm "backend/data"*', 'dd of=link/../x',
  'cp src link/../x', 'cp -t backend/da* src', 'git diff --output=link/../x',
  'echo x >link/../x', 'cd link && cd .. && rm x', 'rm link/../*',
  'cp src link/../x 2>log', 'cp --target-directory=link/../x src', 'cp -tlink/../x src',
  'rm backend/da[a-z]a', 'rm back*/d?ta', 'cd back* && rm data', 'rm backend/d{a..z}ta',
  'echo x > "backend/data/x y"', 'rm {link,other}/../x',
];

export const BASH_DATA_CONTROLS = [
  'find src -exec rm {} +', 'cp src dest >log', "rm 'backend/data?'",
  `node -e "fs.rmSync('src', {recursive: true})"`, 'rm backend/d?ta-old', 'rm backend/data[0-9]',
  'ls backend/data*', 'cat link/../x', 'cp link/../x backup', 'rm backend/database.ts',
  'rm "backend/data*"', "rm 'backend/data{,/tmp}'", 'echo x > "backend/data archive"',
  'rm backend/data\\*', 'rm backend/database*', 'rm {src,tests}/data', 'ls link/../x',
];
