# Plan: remove the follow-up question and 聊一聊 (T177)

Spec: [SPEC-remove-followup](../docs/SPEC-remove-followup.md). Tasks: [todo-remove-followup](todo-remove-followup.md). One PR. Helium high implements, Codex gpt-6.3-astra medium reviews and grades, Claude owns the judgement. No paid calls.

## Order

| Step | What | Proof before the next step |
|---|---|---|
| 1 | **List of guards.** Every guard in the touched tests: goes, or stays with its new place. Claude checks each "goes" | The list covers every guard; none of a staying behaviour is marked "goes" |
| 2 | **Tests of the end state**: GONE and HISTORY, red for the right reason | They fail on today's code |
| 3 | **Pages**: tab, 读题追问, 自动模式, `useReadAlong` without a chat | typecheck, web tests, J11, J19, J20, J23, J30 |
| 4 | **Server**: routes, relay, tools, persona, switch, dead parts of `brain/reading` | typecheck, backend tests, J11, J17, J28, J30, replays |
| 5 | **QA and docs**: journeys, scripted voice, evals, mutants, code-limit list, feature map, README | `verify:checks` (C9 reports any leftover unused export) |
| 6 | **Approval of the parent**: one command commits the removal entries | `verify:checks` clean |
| 7 | One scoped review, repairs, one full check, one grade, PR | All green |

Steps 3 to 5 are one Helium brief each and end in a working app.

## Risks

| Risk | Guard |
|---|---|
| 上一步 and 下一题 lose the voice stop repaired in T159, because it sits in the hook that also runs the chat | R407.10 to .12 and .14 stay, and so does the audio step of J23 |
| 帮我读懂 or 讲给我听 breaks through a shared module | Rule 1 of the spec; J28 and J30 in steps 3 and 4 |
| A test of a staying behaviour is deleted with the voice tools that carried it | Step 1, and the reviewer gets the list |
| Old records no longer open | HISTORY uses rows as they are stored today |
| A prompt changes by accident | SAME: the recordings are bound to the prompt |

## The approval in step 6

- The merge gate wants one entry for each removed guard: 591, and 45 for guards that stay with a changed title, place or body. A script writes them from the reviewed list; the parent reads the groups and runs one command.
- The size limit takes no exception for new growth, so `qa/src/guards/changes.ts` gets one line for each area, with one entry and reason for each guard.
- The frozen ledger still names the removed tests. `qa/src/guards/retired-memberships.json` holds exactly those lines, and the parity test requires exactly them.

## Other branches

- `feat/t176-talk-push-to-talk`: its 拍照读题 half changes `FollowUp`, which goes. It keeps 检查作业 and 帮我读懂 and merges main after T177.
- `feat/t173-knowledge-term-tags`: edits four voice test files that go; take the deletion.
- `feat/t175-teach-phoenix-trace`: touches `voice/recognition` and `voice/usage`, which stay. No conflict expected.

## What it does to the time of a full check

Measured on `cf9509f7`, 41 minutes in all: mutation 29 min, browser 9 min, unit tests 1.5 min. The removal shortens the browser part most (J4, J5 and J18 take 56 s of test time, J11 165 s) and drops 22 of 61 hand-made mutants. It hardly touches the Stryker part of mutation: none of its files go, and 42 of its 47 files are the QA tools themselves. The larger gain is less code to review and to keep working. To make the check much shorter, T169 (mutation at night) is the lever; it changes a gate, so it is a decision of its own.
