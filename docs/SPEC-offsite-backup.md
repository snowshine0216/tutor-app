# SPEC: encrypted off-server backups in Cloudflare R2 (T130)

Plan and reasons: `tasks/plan-offsite-backup.md`. The parent approved it on 2026-12-25. This file is the contract.

## 1. Two copies

| Kind | Contents | Timer (Asia/Singapore, `Persistent=true`) | Object key |
|---|---|---|---|
| `database` | SQLite online copy of `tutor.sqlite`, integrity checked, gzip | every day 03:45 | `db/tutor-<stamp>.sqlite.gz.age` |
| `photos` | tar of `trace/`, `photos/` (the pictures of 答题记录, T127), `lab/`, `figures/`, `voice-incidents/`, `video-tasks.json` | Sunday 04:15 | `photos/tutor-photos-<stamp>.tar.age` |

`<stamp>` is `backupStamp(now)`, so a key is never reused. R2 rules set by the parent delete `db/` after 90 days and `photos/` after 35, and lock every object for 30 days. The server never deletes an object.
Not copied: `speak/`, `spike/`, `backup-*.sqlite`, Phoenix, everything under `/etc`.

## 2. Settings
`/etc/tutor/offsite.env`, root 0600, five names: `OFFSITE_ENDPOINT` (`https://<account>.r2.cloudflarestorage.com`), `OFFSITE_BUCKET`, `OFFSITE_KEY_ID`, `OFFSITE_KEY_SECRET`, `OFFSITE_RECIPIENT` (either a classic 62-character `age1…` public key or an `age` 1.4.0 1,959-character `age1pq1…` post-quantum public key). `deploy/env/offsite.env.example` holds the empty names.
- File missing: the run logs `offsite: not set up`, writes nothing and exits 0.
- File present but a name missing, empty or malformed: exit 1 and name the setting, never its value. The endpoint must be `https`. A recipient starting with `AGE-SECRET-KEY-` is refused: the private key must never be on the server.
- The CLI reads the file itself and refuses a symlink, a non-root owner, or group or world permissions. The units do not load it as an environment file.

## 3. One run
`deploy/src/offsite-cli.ts database|photos`, as root:
1. Take its own lock (not the deploy lock), with the same stale-lock rule as `lock.ts`. If a live run holds it: log and exit 1. The two timers are 30 minutes apart.
2. Make a private staging folder, 0700, under `/var/lib/tutor-offsite/stage`. Remove leftovers of dead runs first.
3. `database`: `backupDatabase` into staging, then gzip. A missing, empty, linked or damaged database is an error.
   `photos`: copy regular files into staging, never following links. A file that vanishes between listing and copying is skipped. A missing or empty `trace/` folder is an error unless `photos/` has files (清除调用记录 empties only `trace/`); the other five may be absent. Then tar.
4. Encrypt with `/opt/tutor/age/age -r <recipient>`. Delete the unencrypted files as soon as the encrypted file exists.
5. Upload with one `curl` PUT, `--aws-sigv4 "aws:amz:auto:s3"`, HTTPS only, no redirects, with a time limit and bounded retries. Key ID and secret go to curl on standard input (`--config -`): never in arguments, environment, logs or errors. Send `Content-MD5` so that R2 refuses a damaged upload. Refuse a file over 4.5 GB with a clear message.
6. Ask for the object again (HEAD) and compare its length. Only then record success.
7. Always remove staging, also after an error or SIGTERM.

Error messages name the step and a short code, never a response body, a key, a file name from the data folder or the endpoint.

## 4. Record
`/var/lib/tutor-offsite/status.json`, root-owned, 0644 in a 0755 folder, written with `writeAtomic`:
```json
{ "schema": 1, "since": "<ISO, first run with settings>", "database": { "at": "<ISO>", "bytes": 1 }, "photos": null, "lastError": { "kind": "photos", "code": "upload", "at": "<ISO>" } }
```
A failed run keeps the last good entry and sets `lastError`. A good run of the same kind clears it. Codes: `settings`, `source`, `pack`, `encrypt`, `upload`, `check`. A damaged record is replaced, not fatal.
`cli.ts status` prints `offsite database <ISO|never>` and `offsite photos <ISO|never>`, or `offsite not set up`.

## 5. Restore
`deploy/src/offsite-check.ts <file.sqlite>` prints `integrity ok` and the row counts of `attempts`, `reading_sessions`, `usage`; it opens the file read-only and works on the Mac. The SOP gives the whole path: download in the dashboard, `age -d`, `gunzip`, check, then the existing `restore-cli`. For photos: `age -d`, `tar -x` into an empty folder, then copy back and fix the owner. The SOP also says to delete the opened files.

## 6. What the parent sees
- `GET /api/offsite/status`, guarded like the other parent routes: `{ setUp, database: { at } | null, photos: { at } | null, warning: null | "database" | "photos" | "both" }`. It never returns sizes, codes, paths or settings. The backend reads the path in `TUTOR_OFFSITE_STATUS` (set in `tutor.service`). Unset or missing file: `setUp: false`. An unreadable or damaged file is `setUp: true` with warning `both`, never a crash.
- Warning: `database` when the newest copy is older than 48 hours, `photos` when older than 8 days. With no copy yet, the age counts from `since`.
- 设置 gets a section 异地备份: 未设置, or the two dates in Singapore time. A warning is shown in the page's error style: 备份超过 48 小时没有成功，请检查服务器。 / 照片备份超过 8 天没有成功，请检查服务器。
- 调用记录 says (T127): 每晚服务器备份最多保留 14 天；加密的异地备份中，文字最多保留 90 天，照片最多保留 35 天。学习情况里的配图另外保存，不会到期，也会进入每周的异地备份。异地备份要先在服务器上设置好才会运行。

## 7. Install
`install.sh` installs `age` from the pinned official release (checksum in `deploy/pins`, like Node and uv), creates the folders, copies the units, and enables and starts the two timers. It never creates, prints or overwrites `offsite.env`. Repeating it is safe. No Ubuntu package is added and no other service is restarted. Because `tutor.service` reads `TUTOR_OFFSITE_STATUS` only at start, the parent restarts Tutor once after setup (not while the app is in use, since it ends a live voice chat).
The two services are `Type=oneshot` with a start limit, `UMask=0077`, `PrivateTmp`, `ProtectHome`, `NoNewPrivileges`, `ProtectSystem=strict` and write access only to `/var/lib/tutor-offsite` and what the SQLite online copy needs in the data folder.

## 8. Tests
Offline only: a local fake R2 server, made-up data, a stand-in `age` in unit tests and the real one when it is installed. No test reads `/etc/tutor` or `backend/data`, or reaches the network. The secret is planted and searched for in arguments, output, logs, the record and the staging folder.
