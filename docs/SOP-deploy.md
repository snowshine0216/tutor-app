# SOP: Tutor and Phoenix on the VPS

This is for the parent. Commands use `<server-ip>`, `<family-email>`, and `<base-domain>`. Replace all three before pasting. Do not paste keys into chat or git.

The server is Ubuntu 26.04. Tutor listens on `127.0.0.1` only. The iPad reaches it through Cloudflare.

Repo files named below: `deploy/install.sh`, `deploy/src/cli.ts`, `deploy/src/backup-cli.ts`, `deploy/src/restore-cli.ts`.

## 1. First install

Order: clone, install, deploy key, stop the Mac app, copy data and fix owners, copy `tutor.env` last, then watch the first deploy.

1. Log in to the server:
   ```bash
   ssh root@<server-ip>
   ```
   Once logged in, run this block on the server:
   ```bash
   git clone https://github.com/snowshine0216/tutor-app.git &&
   cd tutor-app
   ```
2. Save the running services, then install. First install takes the base domain:
   ```bash
   systemctl list-units --type=service --state=running --no-pager --plain --no-legend > /root/tutor-services-before.txt
   sudo bash deploy/install.sh '<base-domain>'
   ```
   Later runs can use `sudo bash deploy/install.sh`. If you supply a different domain, the installer reports the mismatch and keeps the existing Phoenix settings.
3. The script prints the deploy public key from `/etc/tutor/deploy_key.pub`. It does not print private keys or Phoenix passwords.
4. The timers start at install. Until `/etc/tutor/tutor.env` exists the deployer logs `waiting for /etc/tutor/tutor.env` and counts no failed attempt. A missing database is a valid first install.
5. `systemctl start tutor` cannot work before a release exists. Watch the first deploy instead (step 3.6).

The script may be run again. It never overwrites `/etc/tutor/tutor.env`, `/etc/tutor/deploy_key`, `/etc/phoenix/phoenix.env`, `/var/lib/tutor/data` or `/var/lib/phoenix`.

## 2. Deploy key in GitHub

1. On the server:
   ```bash
   sudo cat /etc/tutor/deploy_key.pub
   ```
2. In the GitHub repository: Settings → Deploy keys → Add deploy key.
3. Paste the public key. Leave write access off. The server only needs to read `main`.

## 3. Copy keys and data from the Mac

Stop the Mac app first. A live copy of a running SQLite database can be torn. Run the Mac commands from the Mac's main checkout of the repository, in one shell.

1. On the Mac, stop `npm start` or `npm run dev`. Newest answers can still sit only in `tutor.sqlite-wal` until a checked backup is made.
2. Copy photos and other files, not the live database. Copy `backup-*.sqlite` files too: they are history.
   ```bash
   rsync -a --exclude /tutor.sqlite --exclude '/tutor.sqlite-wal' --exclude '/tutor.sqlite-shm' \
     backend/data/ root@<server-ip>:/var/lib/tutor/data/
   ```
3. On the Mac, make one checked file with `backup-cli`, then copy that as tutor.sqlite and fix owners. Join the commands so a failure stops. The last line prints the size of the copied database on the server:
   ```bash
   backup_dir=$(mktemp -d) &&
   node deploy/src/backup-cli.ts backend/data/tutor.sqlite "$backup_dir" 14 &&
   scp "$backup_dir"/tutor-*.sqlite root@<server-ip>:/var/lib/tutor/data/tutor.sqlite &&
   ssh -n root@<server-ip> 'chown -Rh tutor:tutor /var/lib/tutor/data && chmod 700 /var/lib/tutor/data && stat -c %s /var/lib/tutor/data/tutor.sqlite'
   ```
4. Go on only if that line shows the size. Copy `tutor.env` last. Edit the host line on a mode-600 temporary copy so the Mac `.env` stays unchanged. The timer can start the app within a minute, so the file must never be readable by others on the server, not even briefly. Join the commands so a failure stops:
   ```bash
   tutor_host='tutor.<base-domain>' &&
   case "$tutor_host" in
     *[!A-Za-z0-9.-]*) echo 'Replace <base-domain> with your real base domain before pasting.' >&2; false ;;
     *) true ;;
   esac &&
   env_copy=$(mktemp) &&
   chmod 600 "$env_copy" &&
   cp .env "$env_copy" &&
   chmod 600 "$env_copy" &&
   if grep -q '^TUTOR_PUBLIC_HOST=' "$env_copy"; then
     sed -i.bak "s/^TUTOR_PUBLIC_HOST=.*/TUTOR_PUBLIC_HOST=$tutor_host/" "$env_copy" && rm -f "$env_copy.bak"
   else
     if [ -n "$(tail -c 1 "$env_copy")" ]; then printf '\n' >> "$env_copy"; fi
     printf '%s\n' "TUTOR_PUBLIC_HOST=$tutor_host" >> "$env_copy"
   fi &&
   ssh root@<server-ip> 'umask 077; cat > /etc/tutor/tutor.env.new && chmod 600 /etc/tutor/tutor.env.new && mv /etc/tutor/tutor.env.new /etc/tutor/tutor.env' < "$env_copy" &&
   rm -f "$env_copy"
   ```
5. After moving, the Mac app must not be used, or the two histories diverge.
6. Watch the first deploy:
   ```bash
   ssh -n root@<server-ip> 'journalctl -u tutor-deploy -u tutor -n 100 --no-pager'
   ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts status'
   ```
7. Once the server shows the data, delete the Mac backup folder. It holds her history.
   ```bash
   rm -rf "$backup_dir"
   ```

Phoenix starts empty. Leave the Mac Phoenix data where it is.

## 4. Cloudflare

Do these in order. No inbound port is opened.

1. Create a Cloudflare Access application for `tutor.<base-domain>`. Allow `<family-email>`.
2. Create a second Access application for `phoenix.<base-domain>`. Allow `<family-email>`.
3. Add the tunnel route for `tutor.<base-domain>` to `http://127.0.0.1:8787`.
4. Add the tunnel route for `phoenix.<base-domain>` to `http://127.0.0.1:6006`.
5. On each route, turn on **Protect with Access**.
6. Open both hostnames. Each one must ask for login.

## 5. Daily status and logs

```bash
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts status'
ssh -n root@<server-ip> 'systemctl status tutor phoenix tutor-deploy.timer tutor-backup.timer phoenix-backup.timer'
ssh -n root@<server-ip> 'journalctl -u tutor -u phoenix -u tutor-deploy -u tutor-backup -u phoenix-backup -n 100 --no-pager'
```

## 6. Pause and resume

Pause before a live voice chat if you do not want a restart. If a command says a deploy is running, try again in a few minutes.

```bash
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts pause'
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts resume'
```

## 7. Rollback

Rollback returns to the previous release, keeps the live database, and pauses automatic deploys. It requires an idle deploy phase and a live database. If it refuses because recovery is pending, wait for the next automatic run and check status. After a rollback, resume only when a fix is merged.

```bash
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts rollback'
```

The release you rolled back from stays blocked, so it cannot install itself again. `resume` turns automatic deploys back on but does not lift the block: the server stays on the previous release until a newer commit reaches `main`. That commit also contains the blocked release's changes, so it must fix or revert the bad one. `status` does not show the block. Do not edit `state.json` to force it.

## 8. Update the deployer itself

A merge to `main` never changes `/opt/tutor/deployer`. Log in to the server:

```bash
ssh root@<server-ip>
```

Once logged in, run this block on the server:

```bash
/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts pause &&
cd ~/tutor-app &&
git pull --ff-only &&
bash deploy/install.sh &&
/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts status &&
/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts resume
```

## 9. Change a key

1. Edit `/etc/tutor/tutor.env` on the server. Do not copy it into git.
2. Restart Tutor:
   ```bash
   ssh -n root@<server-ip> 'systemctl restart tutor'
   ```

## 10. Backup

Nightly backups run at 03:30 Singapore time and keep 14 days.

- Tutor: `/var/backups/tutor` from `/var/lib/tutor/data/tutor.sqlite`
- Phoenix: `/var/backups/phoenix` from `/var/lib/phoenix/phoenix.sqlite`

Manual copy:

```bash
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts /var/lib/tutor/data/tutor.sqlite /var/backups/tutor 14'
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts /var/lib/phoenix/phoenix.sqlite /var/backups/phoenix 14'
```

A failed backup does not delete older files. Photos and other files in `/var/lib/tutor/data` are not in the nightly database copy.

## 11. Off-server copy to the Mac

Backups on the VPS do not survive losing the VPS. A live copy of a running SQLite database can be torn. Copy the checked backups for the databases and only the other files from the data folder.

```bash
mkdir -p ~/tutor-offserver
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts /var/lib/tutor/data/tutor.sqlite /var/backups/tutor 14'
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts /var/lib/phoenix/phoenix.sqlite /var/backups/phoenix 14'
scp -r root@<server-ip>:/var/backups/tutor ~/tutor-offserver/
scp -r root@<server-ip>:/var/backups/phoenix ~/tutor-offserver/
rsync -a --exclude /tutor.sqlite --exclude '/tutor.sqlite-wal' --exclude '/tutor.sqlite-shm' \
  root@<server-ip>:/var/lib/tutor/data/ ~/tutor-offserver/data/
rsync -a --exclude /phoenix.sqlite --exclude '/phoenix.sqlite-wal' --exclude '/phoenix.sqlite-shm' \
  root@<server-ip>:/var/lib/phoenix/ ~/tutor-offserver/phoenix/
```

## 12. Restore

Copying over `tutor.sqlite` while old `-wal` or `-shm` files remain corrupts it. Use `restore-cli`. Pause first for Tutor. Pick one real file and keep the commands joined so the first failure stops the rest. If a restore or temporary-file cleanup fails, Tutor deploys stay paused. The replaced database is kept as `tutor.sqlite.aside*` (Phoenix: `phoenix.sqlite.aside*`). The Mac restore commands stage a temporary copy in `/root` and try to remove it even when the restore fails.

Tutor, from a backup already on the server:

```bash
ssh -n root@<server-ip> 'ls -1 /var/backups/tutor'
```

```bash
chosen=tutor-2026-12-24T033000000Z.sqlite
```

```bash
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts pause' &&
ssh -n root@<server-ip> /opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts /var/backups/tutor/"$chosen" /var/lib/tutor/data/tutor.sqlite tutor.service &&
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts resume'
```

Tutor, from the Mac copy:

```bash
ls -1 ~/tutor-offserver/tutor
```

```bash
chosen=tutor-2026-12-24T033000000Z.sqlite
```

```bash
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts pause' &&
scp ~/tutor-offserver/tutor/"$chosen" root@<server-ip>:/root/tutor-restore.sqlite &&
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts /root/tutor-restore.sqlite /var/lib/tutor/data/tutor.sqlite tutor.service'
rc=$?
ssh -n root@<server-ip> 'rm -f /root/tutor-restore.sqlite' || rc=$?
if [ "$rc" -eq 0 ]; then
  ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts resume'
else
  echo 'restore or cleanup failed. Check deploy pause status.'
  false
fi
```

Phoenix, from a backup already on the server:

```bash
ssh -n root@<server-ip> 'ls -1 /var/backups/phoenix'
```

```bash
chosen=phoenix-2026-12-24T033000000Z.sqlite
```

```bash
ssh -n root@<server-ip> /opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts /var/backups/phoenix/"$chosen" /var/lib/phoenix/phoenix.sqlite phoenix.service
```

Phoenix, from the Mac copy:

```bash
ls -1 ~/tutor-offserver/phoenix
```

```bash
chosen=phoenix-2026-12-24T033000000Z.sqlite
```

```bash
scp ~/tutor-offserver/phoenix/"$chosen" root@<server-ip>:/root/phoenix-restore.sqlite &&
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/restore-cli.ts /root/phoenix-restore.sqlite /var/lib/phoenix/phoenix.sqlite phoenix.service'
rc=$?
ssh -n root@<server-ip> 'rm -f /root/phoenix-restore.sqlite' || rc=$?
if [ "$rc" -ne 0 ]; then
  echo 'restore or cleanup failed'
  false
fi
```

## 13. Phoenix login

1. Open `https://phoenix.<base-domain>`. Cloudflare Access asks for `<family-email>`.
2. Phoenix then asks for its own login. The email is `admin@localhost`.
3. Read the first password on the server:
   ```bash
   ssh -n root@<server-ip> 'grep PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD /etc/phoenix/phoenix.env'
   ```
4. Change that password after the first login.

## 14. Phoenix API key and tracing

Tracing is off until all three `PHOENIX_*` settings are present in `/etc/tutor/tutor.env`. Tutor refuses to start if only some of the three are set. Never pass the API key as a command argument or paste it into chat or git.

Turn tracing on:

1. In Phoenix (`https://phoenix.<base-domain>`), open Settings and create a system API key.
2. Log in to the server as in section 1, open `/etc/tutor/tutor.env` with an editor (for example `nano /etc/tutor/tutor.env`), and add these three lines (paste the key inside the editor):
   ```text
   PHOENIX_URL=http://127.0.0.1:6006
   PHOENIX_PROJECT=tutor-prod
   PHOENIX_API_KEY=<paste-key-here>
   ```
   Save and close the editor. Keep file mode `600`.
3. Restart Tutor (restarting ends a live voice chat):
   ```bash
   ssh -n root@<server-ip> 'systemctl restart tutor'
   ```
4. Check the export status:
   ```bash
   ssh -n root@<server-ip> 'curl -fsS --retry 15 --retry-delay 1 --retry-connrefused http://127.0.0.1:8787/api/trace/status'
   ```
   Expect `"enabled":true`. Rows wait in SQLite if Phoenix is down and arrive when it recovers. Calls made while tracing was switched off, after it had been on once, are sent when it is switched on again.

Turn tracing off again:

1. Open `/etc/tutor/tutor.env` in the editor and remove or comment out all three `PHOENIX_*` lines (never leave only one or two, or Tutor refuses to start).
2. Restart Tutor and confirm `"enabled":false`:
   ```bash
   ssh -n root@<server-ip> 'systemctl restart tutor && curl -fsS --retry 15 --retry-delay 1 --retry-connrefused http://127.0.0.1:8787/api/trace/status'
   ```

## 15. Retention

Phoenix's initial default policy was 90 days (read only on the first start with a new database), with a 20,000-trace cap. Tutor's tracing policy is now **30 days** with no trace cap.

After login, open Phoenix settings and set:

1. Retention to 30 days (remove the 20,000-trace cap if set).
2. Clean-up schedule: Phoenix runs on Sundays at 00:00 UTC by default. Change it to daily (`0 0 * * *`) if you want daily clean-up.

Cleared and expired data can stay in both nightly backups (`/var/backups/tutor` and `/var/backups/phoenix`) for up to 14 days.

Encrypted off-server copies keep cleared text for up to 90 days and cleared photos for up to 35 days. Clearing the call records does not touch the pictures of 学习情况 (`photos/`): they stay on the server and in every weekly copy. A picture leaves new copies only when no file of it is left in `photos/` (no row uses it) or in `trace/` (the call records were cleared); older copies keep it up to 35 days more.

## 16. Phoenix upgrade and restore

Upgrade:

1. Back up Phoenix first:
   ```bash
   ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts /var/lib/phoenix/phoenix.sqlite /var/backups/phoenix 14'
   ```
2. Put the new hashed file at `deploy/phoenix/requirements.txt`.
3. Copy the repository to the server.
4. Stop Phoenix, remove `/opt/phoenix/installed-ok` and `/opt/phoenix/venv`, then run `sudo bash deploy/install.sh`. A half-finished Phoenix install is not treated as installed.
5. Start Phoenix and log in.

Restore: use section 12.

## 17. When something is wrong

1. Read status and logs (section 5).
2. If a bad Tutor release is live, roll back (section 7). Resume only when a fix is merged.
3. To retry a failed deploy after the cause is fixed:
   ```bash
   ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts resume'
   ```
   Resume clears the failed counts so the same tip can be tried again. It does not unblock a release you rolled back from (section 7).
4. If Tutor will not start, check that `/etc/tutor/tutor.env` exists and that `/var/lib/tutor/data/tutor.sqlite` is present.
5. If Phoenix is down, Tutor still runs. The two services do not depend on each other.
6. If login fails, confirm Access, then **Protect with Access**, then the Phoenix password.
7. If the disk is full, copy data to the Mac (section 11) before deleting anything.
8. Check that no other service was changed: Daybook, Xray, the shared tunnel and ssh stay as they are. This install does not change them. Diff the saved before-install list against a new list. New lines should be only tutor and phoenix. Checking only ssh proves nothing.
   ```bash
   ssh -n root@<server-ip> 'systemctl list-units --type=service --state=running --no-pager --plain --no-legend > /root/tutor-services-after.txt'
   ssh -n root@<server-ip> 'diff /root/tutor-services-before.txt /root/tutor-services-after.txt'
   ```
9. Deleting `/opt/tutor/repo.git` is safe. It is only a cache. The next deploy clones it again.
10. If the log says `state.json was unreadable`, check status (section 5), then resume.
11. If status shows `rolling-back` for more than a few minutes, restore an older checked Tutor backup using section 12.
12. If Tutor reports a missing database after it has already served a release, restore a checked Tutor backup using section 12. The timer and service start check refuse to recreate an empty history.

## 18. Encrypted off-server backup (Cloudflare R2)

Encrypted copies run from `deploy/src/offsite-cli.ts` (`tutor-offsite-db.timer` daily at 03:45 Singapore and `tutor-offsite-photos.timer` Sunday at 04:15 Singapore). Section 11 stays as the manual way to copy directly to the Mac.

### Setup

1. On the Mac, install `age` and create the key pair:
   ```bash
   brew install age
   age-keygen -o '<key-file>'
   ```
   The public key is one long line (`age` 1.4.0 creates a 1,959-character post-quantum key by default; classic 62-character keys are also accepted). Print only the public key with `age-keygen -y '<key-file>'` (or copy it directly with `age-keygen -y '<key-file>' | pbcopy`). Save the private key (`AGE-SECRET-KEY-...` / `AGE-SECRET-KEY-PQ-1...`) in **two places**: your password manager and a second offline place. **Without it no copy can ever be opened.** Never put the private key on the server, in git, or in chat.
2. In Cloudflare R2, create the private bucket, set the 30-day bucket lock, set lifecycle rules (`db/` 90 days, `photos/` 35 days), and create a bucket-scoped **Object Read & Write** token.
3. Log in to the server as in section 1 and fill `/etc/tutor/offsite.env` without putting the secret in shell history, chat, or command arguments. Reference template: `deploy/env/offsite.env.example`. Values after `=` are read verbatim (do not wrap the secret in quotes). Run this block on the server:
   ```bash
   umask 077 &&
   read -rp 'Endpoint (https://<account-id>.r2.cloudflarestorage.com): ' OFFSITE_ENDPOINT &&
   read -rp 'Bucket name: ' OFFSITE_BUCKET &&
   read -rp 'R2 Access Key ID: ' OFFSITE_KEY_ID &&
   read -rsp 'R2 Secret Access Key: ' OFFSITE_KEY_SECRET && echo &&
   read -rp 'age public key (age1...): ' OFFSITE_RECIPIENT &&
   stage=$(mktemp /etc/tutor/offsite.env.XXXXXX) &&
   printf 'OFFSITE_ENDPOINT=%s\nOFFSITE_BUCKET=%s\nOFFSITE_KEY_ID=%s\nOFFSITE_KEY_SECRET=%s\nOFFSITE_RECIPIENT=%s\n' \
     "$OFFSITE_ENDPOINT" "$OFFSITE_BUCKET" "$OFFSITE_KEY_ID" "$OFFSITE_KEY_SECRET" "$OFFSITE_RECIPIENT" > "$stage" &&
   chown root:root "$stage" && chmod 600 "$stage" &&
   mv "$stage" /etc/tutor/offsite.env &&
   unset OFFSITE_KEY_SECRET OFFSITE_KEY_ID
   ```
   The installer never creates, prints, or overwrites `/etc/tutor/offsite.env`. The server encrypts with `/opt/tutor/age/age` using only the public key.
4. If the offsite timers are not installed yet, rerun the installer as in section 8 (do not duplicate those commands here). Then restart Tutor so it reads `TUTOR_OFFSITE_STATUS` (do not run while she is using the app — restarting ends a live voice chat):
   ```bash
   ssh -n root@<server-ip> 'systemctl restart tutor'
   ```
   After running the first copy below, check on the server that the route reports `"setUp":true`:
   ```bash
   ssh -n root@<server-ip> 'curl -fsS --retry 15 --retry-delay 1 --retry-connrefused http://127.0.0.1:8787/api/offsite/status'
   ```

### Manual run and checking

```bash
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/offsite-cli.ts database'
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/offsite-cli.ts photos'
```

Check the latest copies and logs:

```bash
ssh -n root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts status'
ssh -n root@<server-ip> 'systemctl status tutor-offsite-db.timer tutor-offsite-photos.timer'
ssh -n root@<server-ip> 'journalctl -u tutor-offsite-db -u tutor-offsite-photos -n 50 --no-pager'
```

`status` prints `offsite database <ISO|never>` and `offsite photos <ISO|never>`, or `offsite not set up` before `/etc/tutor/offsite.env` exists.

### Restore a database copy

1. Download `db/tutor-<chosen-timestamp>.sqlite.gz.age` from the Cloudflare R2 dashboard into a temporary folder on the Mac.
2. Decrypt, decompress, and check integrity and row counts read-only using `deploy/src/offsite-check.ts`:
   ```bash
   restore_dir=$(mktemp -d) &&
   age -d -i '<key-file>' -o "$restore_dir/tutor.sqlite.gz" '<downloaded-db.age>' &&
   gunzip "$restore_dir/tutor.sqlite.gz" &&
   node deploy/src/offsite-check.ts "$restore_dir/tutor.sqlite"
   ```
   Expect `integrity ok` and counts for `attempts`, `reading_sessions`, and `usage`.
3. Restore with `restore-cli.ts` following section 12 (pause deploys, copy to `/root/tutor-restore.sqlite`, run `restore-cli.ts`, remove `/root/tutor-restore.sqlite`, resume only on success). If you also need the photos, put them back (next part) before anyone opens the app.
4. Delete the opened files on the Mac when finished:
   ```bash
   rm -rf "$restore_dir"
   ```

### Restore a photo copy

1. Download `photos/tutor-photos-<chosen-timestamp>.tar.age` from the Cloudflare R2 dashboard into a temporary folder on the Mac.
2. Decrypt and unpack into an empty folder:
   ```bash
   photos_dir=$(mktemp -d) &&
   age -d -i '<key-file>' -o "$photos_dir/photos.tar" '<downloaded-photos.age>' &&
   mkdir -p "$photos_dir/out" &&
   tar -xf "$photos_dir/photos.tar" -C "$photos_dir/out"
   ```
3. Copy back the folders you need (`trace/`, `photos/`, `lab/`, `figures/`, `voice-incidents/`, `video-tasks.json`) without changing ownership or directory permissions on `/var/lib/tutor/data`. Repair ownership even if `rsync` stops partway, while still failing the block:
   ```bash
   rsync -rt --omit-dir-times "$photos_dir/out/" root@<server-ip>:/var/lib/tutor/data/
   rc=$?
   ssh -n root@<server-ip> 'chown -Rh tutor:tutor /var/lib/tutor/data && chmod 700 /var/lib/tutor/data' || rc=$?
   if [ "$rc" -ne 0 ]; then
     echo 'photo restore or ownership repair failed'
     false
   fi
   ```
4. When you restore the database too, put the photos back before anyone opens the app: a sheet checked in between gets its page again, not the picture you had uploaded.
5. Delete the opened files on the Mac when finished:
   ```bash
   rm -rf "$photos_dir"
   ```

## 14. Diary photos & videos bucket (Cloudflare R2, T174)

Diary media uses a **separate private R2 bucket** from the T130 offsite backup bucket (`OFFSITE_*`). Do **not** enable 30-day Object Lock on the diary media bucket — diary items must be immediately deletable.

1. In Cloudflare Dashboard → R2, create a private bucket (for example `tutor-diary-media`). Keep public access **off**.
2. Create an R2 API token scoped **only** to this bucket with **Object Read & Write** permission.
3. Add this CORS policy to the bucket (replace `https://<TUTOR_PUBLIC_HOST>` with your real origin; add `http://127.0.0.1:5173` only if testing locally):
   ```json
   [
     {
       "AllowedOrigins": ["https://<TUTOR_PUBLIC_HOST>"],
       "AllowedMethods": ["GET", "PUT", "HEAD", "DELETE", "OPTIONS"],
       "AllowedHeaders": ["content-type", "range"],
       "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
4. Set all four variables in `/etc/tutor/tutor.env` (leaving all four unset keeps diary media disabled cleanly):
   ```dotenv
   DIARY_MEDIA_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
   DIARY_MEDIA_BUCKET=tutor-diary-media
   DIARY_MEDIA_KEY_ID=<key-id>
   DIARY_MEDIA_KEY_SECRET=<key-secret>
   ```
5. Restart Tutor when she is not in a live voice chat:
   ```bash
   ssh -n root@<server-ip> 'systemctl restart tutor'
   ```
   Verify `features.diaryMedia` is `true` in `GET /api/settings` on the loopback port.
6. Per-day limits (default: 10 photos, 5 videos, 150 MB per video) can be adjusted anytime in `设置 → 日记照片与视频`. Setting photos or videos to `0` disables new uploads while keeping existing items viewable and deletable.
