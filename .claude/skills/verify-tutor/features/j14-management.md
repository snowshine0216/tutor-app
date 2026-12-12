# J14 Manage answer history

Run `npm run verify:e2e -- --grep 'J14 '` on a fresh fake server. Seed three synthetic practice answers, select all results for their skill, and verify the visible rows and API after changes.

- `j14-edit` corrects an arithmetic answer and date, checks the new result, then reloads.
- `j14-single` cancels a deletion before confirming it.
- `j14-bulk` selects the remaining page at 390 px, checks the confirmation count and verifies the filtered list is empty.
