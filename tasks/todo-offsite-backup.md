# T130 encrypted off-server backups: todo

Spec: `docs/SPEC-offsite-backup.md`. Plan: `tasks/plan-offsite-backup.md`. Criteria: `tasks/acceptance.yaml` T130.

- [ ] **T130 The learning history and the photos are copied off the server, encrypted, and a failure is seen**
  - Accept: COPY a run stores a checked database copy or all photo files under a new name and records it only after R2 confirms the size (unit); SEAL only encrypted files leave the server, unencrypted files are removed, and a private key on the server is refused (unit); FAIL a failure at any step exits with an error, keeps the last good record and leaves no staging files (unit); SECRET a planted key appears in no argument, output, log or record (unit); INSTALL the installer is repeatable, never touches the settings file and starts only the new timers (unit); RESTORE a stored copy opens again with the same rows and files, and the SOP commands match (unit); STATE the status route and `status` report missing, fresh, old and damaged records correctly (unit); PAGE 设置 shows the last copies and the warning, and 调用记录 gives the new limits (ui); H1 the parent approved the plan, with setup and the restore drill as the open tasks below (human).
- [x] Step 1 server: copy command, lock, record, `status` lines, check command
- [x] Step 2 install: pinned `age`, services, timers, settings template, SOP
- [x] Step 3 page: route, 设置, 调用记录 text, journey, feature map
- [ ] Review, full verify, independent grade, PR
- [ ] After the merge: the parent sets up R2 and the key pair, then the install
- [ ] First database copy and first photo copy in R2, and the restore drill with matching counts
