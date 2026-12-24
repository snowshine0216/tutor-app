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
- With the public host set, the Origin must be the public host over `https:`; `http://` on it is refused. Loopback and `.ts.net` rules stay as they are.
- The server keeps listening on `127.0.0.1`.

## 5. Deployer (T117)

A systemd timer runs it every minute. It is TypeScript run directly by Node 24, uses Node built-ins only, and keeps decisions pure
with commands and files injected, so tests run on macOS without root, systemd or a network.

1. Take a lock. A second run exits quietly. A pause flag also exits quietly.
2. Fetch `main`. Nothing to do if the tip is live, or if it has failed 3 times. A tip that does not descend from the live commit is refused (rewritten history).
3. Export the commit to a new release folder. As `tutor-build`, with an empty environment that holds no keys: `npm ci --ignore-scripts`, then `npm run build`.
4. **Preflight:** copy the live database with SQLite's online backup into a temporary data folder. As `tutor`, start the new release on `127.0.0.1:8788` with no provider keys. `/api/health` must answer `ok: true` and `/` must return the page. Stop it and delete the temporary folder.
5. **Switch:** stop the app, make a verified backup (`PRAGMA integrity_check`), move `current`, start, and wait for health on 8787.
6. **If health fails:** stop, move the failed database aside (never delete it), restore the step 5 backup, point `current` back, start, and check health again. Record the commit as failed. If the old release is also unhealthy, exit non-zero with a clear message.
7. A failure in steps 2–4 leaves the running app untouched.
8. An interruption at any point is recovered at the next run: state is written before and after the switch, atomically. The app is never left stopped.

Commands: `status`, `run`, `pause`, `resume`, `rollback`. Restore a checked backup with
`restore-cli.ts <backup.sqlite> <database.sqlite> <service>` (`deploy/src/restore-cli.ts`). `rollback` returns to the previous release, pauses automatic deploys, takes
a backup and **never restores a database** by itself, because newer answers would be lost. Logs go to the journal and never contain environment values.

Backups run nightly at 03:30 Singapore time, use SQLite's online backup and check the copy before pruning older ones. A failed backup never prunes.
Photos, traces and other files in the data folder are copied by the off-server command in the SOP.

## 6. Services

`tutor.service`: user `tutor`, `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT=8787`, `TZ=Asia/Singapore` (the app groups days by local time),
`TUTOR_DATA_DIR`, `RestartSec=3`, restart on failure, and the hardening Daybook uses (`NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `UMask=0077`).
`EnvironmentFile` can override `Environment=`, so `ExecStart` forces `HOST`, `PORT`, `TUTOR_DATA_DIR`, `NODE_ENV` and `TZ` with `/usr/bin/env` after the env file.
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

`deploy/install.sh` runs as root, can be repeated safely, and never overwrites an existing env file, key, secret or data. The first install takes the base domain
(`install.sh example.com`) and writes the Phoenix origin and root URL from it. Later runs do not need the domain. It creates users, folders, units and
the pinned Node and Python environments, prints the deploy **public** key only, and does not start the app until `tutor.env` exists.
It never touches Daybook, Xray, cloudflared or sshd files.

## 9. Known limits

- Cloudflare ends a request after 125 s without a reply. The slowest calls measured on the Mac were 40 s (grading) and 83 s (Lab).
- A switch restarts the app and ends a live voice chat. Pause first when she is using it.
- Voice passes through Cloudflare. Its delay is accepted or refused by the parent on the iPad (H1).
- Backups on the VPS do not survive losing the VPS. The SOP has the copy-to-Mac command.
