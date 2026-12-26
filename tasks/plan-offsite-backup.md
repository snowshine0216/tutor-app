# Off-server backups in Cloudflare R2: plan

Status: approved. The parent replied "agree, start building the backup with agy" on 2026-12-25, accepting all three choices below. Contract: [SPEC-offsite-backup.md](../docs/SPEC-offsite-backup.md).

## Why
The live data and its nightly backups are on the same VPS. Losing the VPS loses both. The nightly backup also holds only the database: worksheet photos (`trace/`), lab photos and voice incident files exist once.

## What is copied

| Copy | Contents | When | Kept in R2 |
|---|---|---|---|
| Database | A checked SQLite copy of the learning history (about 4 MB today) | Every night at 03:45 Singapore, after the local backup | 90 days |
| Photos | `trace/`, `lab/`, `voice-incidents/`, `video-tasks.json` (about 77 MB today) | Every Sunday at 04:15 Singapore, always complete | 35 days |

Not copied:
- Read-aloud clips (`speak/`, 81 MB): the app can make them again, for a small voice cost.
- Phoenix: it keeps 30 days on purpose, and its loss does not touch the learning history.
- API keys and passwords (`/etc/tutor`, `/etc/phoenix`): they never leave the server. After a loss, new keys are created.

Worst case after losing the server: about one day of answers and one week of photos.

## How it stays safe
1. **Encrypted before it leaves the server.** The server holds only the public half of an `age` key. It can lock a copy but not open one. The parent makes the private half on the Mac; it never goes to the server, the repo or a chat.
2. **Hard to delete.** A bucket lock keeps every copy for 30 days, also against overwriting. The docs do not say whether the server's R2 key could delete files, so the lock assumes that it can.
3. **Smallest key.** The server's key is "Object Read & Write" for this one bucket. It cannot change the lock. No admin key is put on the server.
4. **A failed copy is seen.** The deployer's `status` shows the last good copy, and the parent's 设置 page warns when the newest database copy is older than 48 hours or the newest photo copy is older than 8 days.
5. **Proven by a restore.** The job is done only after a copy from R2 has been opened on the Mac and its row counts match.

## Cost
R2 gives 10 GB of storage, 1 million writes and 10 million reads a month free, and downloads are free. We would use under 1 GB. Above 10 GB, storage is $0.015 per GB a month, rising to $0.0185 in 2027. Turning R2 on goes through a checkout page; the docs do not say whether it needs a card. (Cloudflare pricing page, read 2026-12-25.)

## What changes for privacy
The 清除记录 page says that backups keep cleared data for up to 14 days. With this plan, encrypted copies keep cleared text for up to 90 days and cleared photos for up to 35 days. The text on the page and the SOP must say so in the same PR.

## Tasks

| Task | What | Who |
|---|---|---|
| T130 server | The copy command, two services and timers, `install.sh`, `status` lines, SOP for setup and restore | agy writes, Claude reviews |
| T130 page | 设置 shows the last off-server copies and the warning; the 调用记录 text gives the new limits; browser journey step and feature map | agy writes, Claude reviews |
| R2 setup | The steps in the next section | Parent |
| Install | Run `install.sh` again: it adds the pinned `age` release, the services and the timers. The parent fills the settings file. No restart of other services on the shared server | Sonnet agent, after the merge |
| Restore drill | Download one database copy and one photo copy, decrypt, `integrity_check`, compare counts, delete the opened files | Parent runs the decrypt command, Claude checks the counts |

One task and one PR, with one full verify and one independent grade.

Details that the tests must prove:
- The upload uses `curl` with the key on standard input, never in the command line or the logs.
- A failed pack, encryption, upload or size check exits with an error, keeps the last good record, and leaves no unencrypted file behind.
- An empty, damaged or missing database is refused. A missing photo folder is an error, not an empty copy.
- Two runs cannot overlap, and a deploy at the same time does not break either one.
- Files changing during the photo copy do not make the copy unusable.
- Tests use a local fake R2 server and made-up data. No test touches Cloudflare or real data.

## Parent's R2 setup (after approval)
1. Cloudflare dashboard > R2 object storage > Overview: turn R2 on, then **Create bucket**. Name `tutor-backup`, location Asia-Pacific. Leave public access off.
2. Bucket > Settings > **Bucket lock rules** > Add rule: all files, 30 days.
3. Bucket > Settings > **Object Lifecycle Rules** > Add rule twice: prefix `db/` delete after 90 days; prefix `photos/` delete after 35 days.
4. R2 Overview > API Tokens > **Manage** > Create Account API token: **Object Read & Write**, only the bucket `tutor-backup`. The secret is shown once.
5. On the Mac: `brew install age`, then make the key pair. Save the private key in the password manager **and** in a second place. **Without it no copy can ever be opened.**
6. Put the R2 key into the server's root-only settings file with the command from the SOP. Never paste it into a chat.

## Limits
- The website, the login and the backups would all be in one Cloudflare account. Losing that account and the server together loses everything. A yearly copy to the Mac would cover that.
- The lock also means a wrong or unwanted copy cannot be removed for 30 days.
- The copies protect data. Rebuilding a lost server still follows the SOP and takes a manual install.

## Stage policy

| Stage | Policy | Evidence |
|---|---|---|
| quick | required | `npm run check:fast` during work |
| full | required | `npm run verify` on the clean commit |
| deep | required | A failure at every step of the copy; independent grade |
| replay | required | Offline reports inside `npm run verify` |
| live | pending-authority | First real copies and the restore drill |
| hosted | required | GitHub checks on the PR |
| release | pending-authority | The parent merges; install after that |

## Decisions, accepted by the parent on 2026-12-25
1. Copy the photos too, once a week? Recommended: yes.
2. Keep database copies for 90 days? Recommended: yes. Shorter removes cleared data sooner; longer gives more time to notice damage.
3. Leave Phoenix out? Recommended: yes.
