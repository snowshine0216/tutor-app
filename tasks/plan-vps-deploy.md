# Tutor and Phoenix on the VPS: plan

Spec: [SPEC-vps-deploy.md](../docs/SPEC-vps-deploy.md). Tasks: [todo-vps-deploy.md](todo-vps-deploy.md). One PR.

| Stage | Policy | Evidence |
|---|---|---|
| quick | required | `npm run check:fast` during work |
| full | required | `npm run verify` on the clean commit |
| deep | required | Mutation of `backend/src/guard.ts`; deployer tests with a failure at every step |
| replay | required | The offline reports inside `npm run verify` |
| live | pending-authority | Photo and voice on the iPad, by the parent |
| hosted | optional | Reported, not blocking (V3) |
| release | pending-authority | Parent merges; server install by the reviewing agent |

Roles: Grok 4.7 implements (no server access, no keys, no push). Claude writes the spec, reviews, and runs the server steps. The parent merges.

Order: T116 → T117 → T118 → review → PR → install → copy keys and data → "Protect with Access" confirmed → go-live checks.

## Go-live checks

1. Both hostnames ask for login, and the tunnel's live configuration shows `access.required: true` for both.
2. Row counts and `integrity_check` match between the Mac's final database copy and the server.
3. On the iPad: login, one photo check, one voice chat. The parent compares voice delay with the Mac.
4. A small merge deploys by itself. A rollback works. Daybook still answers.
5. Phoenix with made-up data: a trace arrives and survives a restart; no API key is refused; an 89-day-old trace stays and a 91-day-old one goes; Tutor works with Phoenix stopped.
