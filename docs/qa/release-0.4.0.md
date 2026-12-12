# Family server upgrade to 0.4.0

Target the PR at `main`. The repository default is `trunk`. The release contains an additive SQLite migration from version 2 to 3, creating the knowledge notebook. No key changes are required. The optional video action stays unavailable without a Beijing workspace.

## Preflight

1. Check the release diff for private data and credentials. Verify the two added synthetic worksheets against the fixture manifest. Run the production dependency audit, `npm run verify` on the committed head and the local worksheet replay. Confirm the PR head and base before merging.
2. Prepare a separate checkout of the merge and compare its tree with the tested head. Install locked dependencies and build with Node 24. Keep the previous checkout available.
3. Identify the active listener, data directory and private HTTPS proxy. Back up SQLite with its online backup API, verify integrity, and verify the companion files. Exercise the migration and rollback on a disposable copy. Keep all personal data and local paths outside Git.

## Switch and verify

Wait for the current session to finish. Stop only the identified server. Start a single listener on 127.0.0.1 port 8787 using the same data directory and private environment. Compare the served assets to the new build over loopback and private HTTPS. Check health, provider availability, the knowledge endpoint, SQLite integrity and retained row counts. Record the running revision and restart instructions in the private release log. Avoid billable calls during the switch.

## Rollback

If startup fails, the wrong build is served or private records change unexpectedly, stop the new instance and confirm the port is free. For an application failure, restart the previous build with the original configuration and data directory. The older server ignores the notebook table and resets the schema marker. Upgrading again keeps existing notebook rows. For a data integrity failure, preserve both copies and involve the parent before any database restore. Check health and retained counts after rollback.
