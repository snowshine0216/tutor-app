# Worksheet tutor scope and acceptance plan

Family web app, Grade 1. Preserve calculator authority, confirmation before a wrong mark, Chinese maths, English with Chinese help when stuck, and privacy. The user's examples set the test boundaries. Keep personal images local and out of Git. Live calls require a separate spending decision. No family database writes, server restart or deployment.

| Order | Capability | Acceptance and proof | Depends on |
|---|---|---|---|
| 1 | expression-grading | Read example and requested form. Reproduce the 7+7 failure, cover 15−1, 9+10, 20−1, predecessor wording and invalid controls. Test calculator, parse and correction. | — |
| 2 | matching | Extract ordered labels and descriptions and one child endpoint per row, preserving other sections. Confirm uncertain lines. Test mixed-page coverage and contradictory readings. | — |
| 3 | varied-practice | Reject repeated stems including number swaps, preserve verified keys and safe hints. Distinguish 移多补少 subtypes, vary the unknown and representation across six items. Test generation and eval. | — |
| 4 | selected-practice | Parent can inspect variants and select individual mistakes. Pass exact context to interactive and print flows. Check filters, request and mobile display. | 3 |
| 5 | learning-record | Store subject, concept, state and teaching notes in local SQLite. Add, update, review and practise from parent page. Test round trips and validation. | — |
| 6 | grounded-teaching | Retrieve knowledge before explanations and voice. Retain exact options for later questions and reset on replacement. One step, then wait. Test tool output and prompt inputs. | 2,5 |
| 7 | read-photo | Dedicated tab, no chat prerequisite. Keep image for retry and selection. Read keywords, then meaning, then respond to follow-ups with context. Save unfamiliar words and difficult questions by choice without false attempts. Test offline with UI and API. | 5,6 |
| 8 | video | Optional explicit short demonstration using HappyWan at lowest documented resolution, under ten seconds. Test parameters, failures and missing configuration without spending. | 7 |
| 9 | regression | Private dataset of three originals with expected outcomes. Screenshot is evidence of old errors. Exercise scoring on failures and passing examples. Test chat option retrieval, turn taking and varied practice. | 1–8 |

Checkpoints after grading and practice, then integrated learning flows. Use focused failing tests before fixes, npm run typecheck, npm run build, npm test and npm run verify on a clean commit. Inspect desktop and mobile using the isolated QA app. Distinguish replay, live perception and real microphone evidence. Keep prior plans and release branch intact.
