# Tutor and Phoenix on the VPS: todo

Criteria: `tasks/acceptance.yaml` T116–T118. Rules: [SPEC-vps-deploy.md](../docs/SPEC-vps-deploy.md).

- [ ] **T116 Public host** · `backend/src/config.ts`, `guard.ts`, `server.ts`, `.env.example`.
  - Accept: HOST spec section 4 for config and guard (unit); SERVE a request and a WebSocket through the real server with the public host pass, a foreign Host or Origin gets 403 (api); H1 parent decisions V1 and V2 (human).
- [ ] **T117 Automatic deploy** · `deploy/` and tests in `qa/src/deploy/`.
  - Accept: FLOW steps 1–5 deploy a new commit once, and a live, paused, locked, rewritten or thrice-failed tip does nothing (unit); FAIL a failure at every step ends with the old release running and no data lost (unit); RESUME an interruption at every step recovers at the next run (unit); BACKUP a real SQLite file in WAL mode is copied with its newest row, checked, and pruned only after success (unit); SECRET no key reaches the build, the preflight or a log line (unit); H1 parent decisions V3 to V5 (human).
- [ ] **T118 Phoenix and SOP** · `deploy/phoenix/`, `deploy/systemd/`, `deploy/install.sh`, `docs/SOP-deploy.md`, rule updates.
  - Accept: UNITS the unit and env files hold the addresses, users, hardening and settings of spec sections 6 and 7 (unit); INSTALL the script refuses to overwrite env, key, secret and data, and names no other service (unit); SOP every command and path in the SOP exists in `deploy/` (unit); H1 parent decisions V6 and V7 (human).
  - Docs: `CLAUDE.md` merge rule (V4), the "this Mac only" lines in `tasks/plan-tutor-tracing-evals.md` and `tasks/plan-tutor-phoenix.md` (V6), README, CHANGELOG.
