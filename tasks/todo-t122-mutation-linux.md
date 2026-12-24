# T122 hosted mutation jobs on Linux: todo

Criteria: `tasks/acceptance.yaml` T122.

- [ ] **T122 Hosted mutation jobs run on Linux** · See `qa/evidence/T122.yaml` for evidence bindings.
  - Accept: LINUX `verify.yml` keeps `verify-tutor` on `macos-15` and moves the five `mutate-part` jobs to `ubuntu-24.04` with `TMPDIR: ${{ runner.temp }}` and only `npm ci --ignore-scripts` in the install step; `bash-reach.test.ts` expects `rm -rf P` to be refused only on case-insensitive folders and allowed otherwise (unit); OUTPUT `qa/src/checks/run.ts` sets `process.exitCode` instead of calling `process.exit` so long reports (> 200 KB) keep their final `verify:checks` line and exit code when read late and slowly (unit); H1 the parent asked to try the mutation jobs on Linux; merge, deploy and restart not included (human).
