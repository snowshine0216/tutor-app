# SOP: Tutor and Phoenix on the VPS

This is for the parent. Commands use `<server-ip>` and `<family-email>`. Do not paste keys into chat or git.

The server is Ubuntu 26.04. Tutor listens on `127.0.0.1` only. The iPad reaches it through Cloudflare.

## 1. First install

1. Copy this repository to the server, or clone it there.
2. Log in:
   ```bash
   ssh root@<server-ip>
   ```
3. From the repository folder on the server:
   ```bash
   sudo bash deploy/install.sh
   ```
4. The script prints the deploy public key from `/etc/tutor/deploy_key.pub`. It does not print private keys or Phoenix passwords.
5. Tutor stays stopped until `/etc/tutor/tutor.env` exists.

The script may be run again. It never overwrites `/etc/tutor/tutor.env`, `/etc/tutor/deploy_key`, `/etc/phoenix/phoenix.env`, `/var/lib/tutor/data` or `/var/lib/phoenix`.

## 2. Deploy key in GitHub

1. On the server:
   ```bash
   sudo cat /etc/tutor/deploy_key.pub
   ```
2. In the GitHub repository: Settings → Deploy keys → Add deploy key.
3. Paste the public key. Leave write access off. The server only needs to read `main`.

## 3. Copy keys and data from the Mac

Stop the Mac app first. A live copy can miss the newest answers.

1. On the Mac, stop `npm start` or `npm run dev`.
2. Copy the env file, then edit it on the server so `TUTOR_PUBLIC_HOST=tutor.example.com`:
   ```bash
   scp .env root@<server-ip>:/etc/tutor/tutor.env
   ssh root@<server-ip> 'chmod 600 /etc/tutor/tutor.env'
   ```
3. Copy the data folder:
   ```bash
   scp -r backend/data/. root@<server-ip>:/var/lib/tutor/data/
   ssh root@<server-ip> 'chown -R tutor:tutor /var/lib/tutor/data && chmod 700 /var/lib/tutor/data'
   ```
4. Start Tutor:
   ```bash
   ssh root@<server-ip> 'systemctl start tutor'
   ```

Phoenix starts empty. Leave the Mac Phoenix data where it is.

## 4. Cloudflare

Do these in order. No inbound port is opened.

1. Create a Cloudflare Access application for `tutor.example.com`. Allow `<family-email>`.
2. Create a second Access application for `phoenix.example.com`. Allow `<family-email>`.
3. Add the tunnel route for `tutor.example.com` to `http://127.0.0.1:8787`.
4. Add the tunnel route for `phoenix.example.com` to `http://127.0.0.1:6006`.
5. On each route, turn on **Protect with Access**.
6. Open both hostnames. Each one must ask for login.

## 5. Daily status and logs

```bash
ssh root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts status'
ssh root@<server-ip> 'systemctl status tutor phoenix tutor-deploy.timer tutor-backup.timer phoenix-backup.timer'
ssh root@<server-ip> 'journalctl -u tutor -u phoenix -u tutor-deploy -u tutor-backup -u phoenix-backup -n 100 --no-pager'
```

## 6. Pause and resume

Pause before a live voice chat if you do not want a restart.

```bash
ssh root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts pause'
ssh root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts resume'
```

## 7. Rollback

Rollback returns to the previous release and pauses automatic deploys. It does not restore a database.

```bash
ssh root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts rollback'
```

## 8. Update the deployer itself

A merge to `main` never changes `/opt/tutor/deployer`. To update it:

1. Copy the new repository onto the server.
2. Run `sudo bash deploy/install.sh` again.
3. Check `status`.

## 9. Change a key

1. Edit `/etc/tutor/tutor.env` on the server. Do not copy it into git.
2. Restart Tutor:
   ```bash
   ssh root@<server-ip> 'systemctl restart tutor'
   ```

## 10. Backup

Nightly backups run at 03:30 Singapore time and keep 14 days.

- Tutor: `/var/backups/tutor` from `/var/lib/tutor/data/tutor.sqlite`
- Phoenix: `/var/backups/phoenix` from `/var/lib/phoenix/phoenix.sqlite`

Manual copy:

```bash
ssh root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts /var/lib/tutor/data/tutor.sqlite /var/backups/tutor 14'
ssh root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/backup-cli.ts /var/lib/phoenix/phoenix.sqlite /var/backups/phoenix 14'
```

A failed backup does not delete older files. Photos and other files in `/var/lib/tutor/data` are not in the nightly database copy.

## 11. Off-server copy to the Mac

Backups on the VPS do not survive losing the VPS.

```bash
mkdir -p ~/tutor-offserver
scp -r root@<server-ip>:/var/lib/tutor/data ~/tutor-offserver/
scp -r root@<server-ip>:/var/backups/tutor ~/tutor-offserver/
scp -r root@<server-ip>:/var/lib/phoenix ~/tutor-offserver/
scp -r root@<server-ip>:/var/backups/phoenix ~/tutor-offserver/
```

## 12. Restore

1. Pause deploys.
2. Stop the service.
3. Copy the chosen database back.
4. Start the service and check health.

Tutor:

```bash
ssh root@<server-ip> '/opt/tutor/node/bin/node /opt/tutor/deployer/src/cli.ts pause'
ssh root@<server-ip> 'systemctl stop tutor'
scp ~/tutor-offserver/data/tutor.sqlite root@<server-ip>:/var/lib/tutor/data/tutor.sqlite
ssh root@<server-ip> 'chown tutor:tutor /var/lib/tutor/data/tutor.sqlite && systemctl start tutor'
```

Phoenix:

```bash
ssh root@<server-ip> 'systemctl stop phoenix'
scp ~/tutor-offserver/phoenix/phoenix.sqlite root@<server-ip>:/var/lib/phoenix/phoenix.sqlite
ssh root@<server-ip> 'chown phoenix:phoenix /var/lib/phoenix/phoenix.sqlite && systemctl start phoenix'
```

## 13. Phoenix login

1. Open `https://phoenix.example.com`. Cloudflare Access asks for `<family-email>`.
2. Phoenix then asks for its own login. The email is `admin@localhost`.
3. Read the first password on the server:
   ```bash
   ssh root@<server-ip> 'grep PHOENIX_DEFAULT_ADMIN_INITIAL_PASSWORD /etc/phoenix/phoenix.env'
   ```
4. Change that password after the first login.

## 14. Phoenix API key

Tracing is not on yet. When it is:

1. In Phoenix, open Settings and create a system API key.
2. Store the key only in the ignored env file. Never commit it.

Until the tracing change lands, leave Phoenix running with made-up data only.

## 15. Retention

Phoenix keeps traces for 90 days. That value is read only on the first start with a new database.

After login, open Phoenix settings and set:

1. The 20,000-trace cap.
2. The daily check.

Expired traces can stay in `/var/backups/phoenix` for up to 14 more days.

## 16. Phoenix upgrade and restore

Upgrade:

1. Put the new hashed file at `deploy/phoenix/requirements.txt`.
2. Copy the repository to the server.
3. Run `sudo bash deploy/install.sh`. The script leaves `/opt/phoenix/venv` in place if Phoenix is already installed. To force a rebuild, stop Phoenix, move `/opt/phoenix/venv` aside, then run the script again.
4. Start Phoenix and log in.

Restore: use section 12.

## 17. When something is wrong

1. Read status and logs (section 5).
2. If a bad Tutor release is live, roll back (section 7).
3. If Tutor will not start, check that `/etc/tutor/tutor.env` exists and that `/var/lib/tutor/data/tutor.sqlite` is present.
4. If Phoenix is down, Tutor still runs. The two services do not depend on each other.
5. If login fails, confirm Access, then **Protect with Access**, then the Phoenix password.
6. If the disk is full, copy data to the Mac (section 11) before deleting anything.
7. Daybook, Xray, the shared tunnel and ssh stay as they are. This install does not change them.
