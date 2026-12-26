# Run Tutor and Phoenix on the VPS

Tasks **T116** (public host), **T117** (automatic deploy), **T118** (Phoenix and SOP).
Plan: [plan-vps-deploy.md](../tasks/plan-vps-deploy.md). Tasks: [todo-vps-deploy.md](../tasks/todo-vps-deploy.md). Base: `main` at `c5f4e75`.

## 1. Goal

The family opens `https://tutor.example.com` on the iPad without the Mac running. A merge to `main` reaches the server by
itself. Keys, history and photos survive every upgrade. Phoenix runs beside it at `https://phoenix.example.com`, ready for tracing.

Not in scope: tracing code in the app, a login inside the app, changes to Daybook, Xray, the shared `cloudflared` service or sshd.

## 2. Decisions (parent, 2026-12-24)

| # | Decision |
|---|---|
| V1 | Hostnames `tutor.example.com` and `phoenix.example.com`, through the existing Cloudflare Tunnel. No inbound port is opened |
| V2 | Cloudflare Access (chosen family emails) is the login. Each tunnel route also validates the Access token ("Protect with Access") |
| V3 | Every commit on `main` deploys if the server's own checks pass, even when hosted CI is red |
| V4 | Only the parent merges, because a merge now goes live. Agents run `merge:safe` with `--dry-run` only |
| V5 | The Mac's history and photos move to the server. The Mac stays as a fallback until voice is accepted on the iPad |
| V6 | Trace data may live on the VPS. This replaces "this Mac only" in `tasks/plan-tutor-tracing-evals.md` |
| V7 | Phoenix starts empty. The Mac's Phoenix data stays where it is |

## 3. Layout on the server

| Path | Owner, mode | Content |
|---|---|---|
| `/opt/tutor/node` | root | Pinned Node 24, SHA-256 checked at install |
| `/opt/tutor/deployer` | root | Installed copy of the deployer. A merge never changes it |
| `/opt/tutor/repo.git` | root | Bare mirror, fetched with the deploy key |
| `/opt/tutor/releases/<sha>` | root, read-only to the app | One built release per commit; the newest 5 are kept, always including current and previous |
| `/opt/tutor/current` | root | Symlink to the live release, replaced atomically |
| `/etc/tutor/tutor.env` | root 0600 | Provider keys, `TUTOR_PUBLIC_HOST` |
| `/etc/tutor/deploy_key` | root 0600 | Read-only GitHub deploy key for this repository |
| `/var/lib/tutor/data` | tutor 0700 | `TUTOR_DATA_DIR`: database, photos, voice cache |
| `/var/lib/tutor-deploy` | root 0700 | Deploy state: live, previous and failed commits, pause flag |
| `/var/backups/tutor` | root 0700 | Nightly and pre-deploy database backups, 14 days |
| `/opt/phoenix`, `/etc/phoenix/phoenix.env`, `/var/lib/phoenix`, `/var/backups/phoenix` | as above, user `phoenix` | Phoenix |

Users: `tutor` runs the app, `tutor-build` runs `npm ci` and the web build, `phoenix` runs Phoenix. None can log in.

## 4. Public host (T116)

`TUTOR_PUBLIC_HOST` names exactly one extra host that `backend/src/guard.ts` accepts for Host and Origin.

- Unset or blank: today's behaviour, unchanged.
- The match is exact and ignores case. No suffix, subdomain or wildcard match.
- A value with a scheme, port, path, space, wildcard or no dot stops the start with a message naming `TUTOR_PUBLIC_HOST`.
- When Host is the public host, a supplied Origin must be exactly `https://` plus that host, ignoring case. Requests to loopback and `.ts.net` hosts retain their existing Origin rules.
- The server keeps listening on `127.0.0.1`.

## 5. Deployer (T117)

A systemd timer runs it every minute. It is TypeScript run directly by Node 24, uses Node built-ins only, and keeps decisions pure
with commands and files injected, so tests run on macOS without root, systemd or a network.

1. Take a lock. A second run exits quietly. A pause flag also exits quietly.
2. Fetch `main`. While holding the lock, drop stale `*.lock` files and the top-level index in `repo.git`. Clone to a temporary sibling, then rename. A leftover temporary folder is removed. A `repo.git` that is not a valid bare repository is cloned again. If fetch or rev-parse fails, clone to the temporary sibling; if that clone works, replace `repo.git`; if it fails too, keep the old one. Report Git's stderr when the operation fails. Nothing to do if the tip is live, or if it has failed 3 times. A tip that does not descend from the live commit is refused (rewritten history).
3. Export the commit to a new release folder. As `tutor-build`, with an empty environment that holds no keys: `npm ci --ignore-scripts`, then `npm run build`.
4. **Preflight:** remove any leftover folder for the release. Copy the live database with SQLite's online backup into a fresh temporary data folder under a root-owned parent, then hand the folder to Tutor. As `tutor`, start the new release on `127.0.0.1:8788` with no provider keys. `/api/health` must answer `ok: true` and `/` must return the page. Stop it and delete the temporary folder. The per-request health timeout includes reading the body.
5. **Switch:** record phase `before-start`, stop the app, make a verified backup (`PRAGMA integrity_check`), and move `current`. Record phase `switching` just before starting the candidate and waiting for health on 8787. Recovery in `before-start` restarts the previous release and can retry the tip without restoring its database. Once starting has been attempted, roll back a failed switch. After health is ok, a prune error is logged only, and a failed state write leaves phase `switching` for the next run to finish.
6. **If health fails:** record the failed switch and phase `rolling-back` before restoring. Count each switch once, including when recovery finds the unhealthy candidate after an interruption. Stop, create the replacement exclusively without following links, copy through its descriptor, set mode and owner, fsync and check it, then move the live files to a fresh aside directory, rename, and fsync the folder. A symlink in place of the live database is refused. A copy failure leaves the live files untouched. A failure after the move puts the live files back.

   A successful restore writes phase `restored` immediately. Point `current` back, start the old release, and check health. Finish in phase `idle` even if the old release fails to start or is unhealthy. Report the failure and return exit 1. A later run can deploy a fixed tip. On a first install with no previous release, remove `current` and leave the failed candidate stopped.

   If the restore itself fails, report it and start the old release on the database as it is, if the file exists. Accept a healthy old release and return to `idle`. Otherwise keep `rolling-back` so the next run retries the restore. In `rolling-back`, if `current` already names the live release and it is now serving from the database, accept it and keep its newer answers. If the live database file is missing, retry the restore before starting a release that had a database. There are at most 3 switches to one tip.
7. A failure in steps 2–4 leaves the running app untouched.
8. An interruption at any point is recovered at the next run: state is written before and after the switch, atomically (`writeAtomic` fsyncs the file and the folder). Every recovery path that may move `current` stops the app first. Recovery restarts the previous release when it can safely use the database. An empty or unreadable `state.json` is kept as `state.json.broken*`, rebuilt from `current` with phase idle, deploys are paused, and the log says so. A missing `state.json` is a new install only when `current` is also missing; if `current` exists, rebuild and pause. `resume` rebuilds a broken state first, then clears the pause.

Commands are `status`, `run`, `pause`, `resume`, and `rollback`.

Use `restore-cli.ts <backup.sqlite> <database.sqlite> <service>` with exactly `tutor.service` or `phoenix.service` and that service's configured database path. Tutor uses `tutor.sqlite` under the deployer's data directory. Phoenix uses `/var/lib/phoenix/phoenix.sqlite`, the path in its backup unit. A backup must exist, contain data, pass `integrity_check`, and hold the service's required table (`attempts` for Tutor, `projects` for Phoenix). Checking opens the file in place without creating it or leaving `-wal` or `-shm` beside it. A non-empty backup WAL is refused before stopping the service.

Tutor restore takes the deploy lock before reading pause or phase and requires paused deploys and phase `idle` or `rolling-back`. In `rolling-back`, a successful database restore points `current` to the recorded live release, writes `idle`, and clears the candidate while preserving failure counts. A failed database restore leaves the phase as it was. If the restore fails after the stop and a database file exists, start the service again and exit 1. Release the lock on refusal and completion.

`rollback` requires phase `idle` and an existing database. Otherwise it exits 1, leaves state, `current`, pause and the service as they were, and directs the operator to wait for the next automatic run and check status. For an eligible rollback it first takes a backup, with the same exit status and preserved state if the backup fails. It then writes `manual-rollback`, stops, points, starts, and writes idle plus pause. Rollback keeps the live database. It refuses a second rollback onto the blocked release. `pause` during an unfinished phase reports pending recovery. Logs go to the journal and omit environment values.

Backups run nightly at 03:30 Singapore time, use SQLite's online backup, and verify a copy in a private staging directory before renaming it into place and pruning. An empty or symlinked source is refused. A failed backup removes its own staging directory and keeps older backups.
Photos, traces and other files in the data folder are backed up weekly by the encrypted off-server job (`docs/SPEC-offsite-backup.md`); the manual copy-to-Mac command also remains in the SOP.
SOP SSH login blocks contain only the login. Subsequent server blocks run inside that session. Remote commands without input use `ssh -n`. The deployer update, Mac database migration, and restore commands stop on the first failed step. Restore commands still attempt to remove the temporary upload. Tutor resumes after a successful restore and any required cleanup. The shell stays open on failure.

## 6. Services

`tutor.service`: user `tutor`, `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT=8787`, `TZ=Asia/Singapore` (the app groups days by local time),
`TUTOR_DATA_DIR`, `RestartSec=3`, restart on failure, and the hardening Daybook uses (`NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `UMask=0077`).
`EnvironmentFile` can override `Environment=`, so `ExecStart` forces `HOST`, `PORT`, `TUTOR_DATA_DIR`, `NODE_ENV` and `TZ` with `/usr/bin/env` after the env file.
A first start can initialize the database. The service records initialization in the root-owned deploy state directory before launching Tutor. Once initialized, or when state already records a live release, an idle deploy and a service start refuse a missing database and direct the operator to restore in SOP section 12. Restore can repopulate the file while the service is stopped.
Phoenix does the same for `PHOENIX_HOST`, `PHOENIX_PORT` and `PHOENIX_GRPC_PORT`.

## 7. Phoenix (T118)

- `arize-phoenix` 23.2.0 in its own Python environment, installed from a requirements file with hashes. No Docker.
- `PHOENIX_HOST=127.0.0.1`, `PHOENIX_PORT=6006`, `PHOENIX_GRPC_PORT=4319` (Daybook uses 4317 and 4318).
- `PHOENIX_SQL_DATABASE_URL` set explicitly to a file in `/var/lib/phoenix`, and `PHOENIX_WORKING_DIR` there too.
- `PHOENIX_ENABLE_AUTH=true`, a generated `PHOENIX_SECRET` and first admin password, secure cookies, and only its public origin trusted.
- `PHOENIX_TELEMETRY_ENABLED=false`, `PHOENIX_ALLOW_EXTERNAL_RESOURCES=false`, no model keys in its environment.
- `PHOENIX_DEFAULT_RETENTION_POLICY_DAYS=90`, set before the first start because Phoenix reads it only then. The 20,000-trace cap and daily check are set in its settings page.
- `MemoryMax=2G`. No dependency between the two services in either direction. The deployer never touches Phoenix.
- Its own nightly backup, 14 days. Expired traces can stay in backups for up to 14 more days.

Real family traces wait for the tracing PR, which must make the app's clear button delete Phoenix data and prove that keys never arrive.

## 8. Setup script

`deploy/install.sh` runs as root, can be repeated safely, and never overwrites an existing env file, key, secret or data. The first install takes a plain base domain
(`install.sh '<base-domain>'`, with the placeholder replaced) and writes the Phoenix origin and root URL from it. Later runs can omit the domain. An invalid domain is refused before installation, and a changed domain is reported while preserving the Phoenix configuration. The installer publishes the generated Phoenix settings and deploy key by renaming private temporary files. Incomplete Phoenix settings or an invalid existing deploy key require repair before installation continues. It creates users, folders, units and
the pinned Node and Python environments, prints the deploy **public** key only, and does not start the app until `tutor.env` exists.
It never touches Daybook, Xray, cloudflared or sshd files.

## 9. Known limits

- Cloudflare ends a request after 125 s without a reply. The slowest calls measured on the Mac were 40 s (grading) and 83 s (Lab).
- A switch restarts the app and ends a live voice chat. Pause first when she is using it.
- Voice passes through Cloudflare. Its delay is accepted or refused by the parent on the iPad (H1).
- Backups on the VPS alone do not survive losing the VPS; Tutor's database and photos now also have encrypted off-server copies in Cloudflare R2 (`docs/SPEC-offsite-backup.md`), and the SOP keeps the manual copy-to-Mac command.
