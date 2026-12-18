# 拍照读题 · Open issues

**Changes required before merge** on `fix/photo-reading-turns`. Reviewed application revision `f26840d`.

Start with **F3**. A child can answer correctly, hear praise and still get a wrong entry in 学习情况.

| Priority | ID | Problem |
|---|---|---|
| P1 | F3 | Saying “Yes” after a correct “Orange” advances but records “Yes” as a mistake. Skip commands can also create false misses. |
| P1 | F4 | A previous prompt can make “Yes” skip a new Yes/No exercise or a retry. |
| P1 | F1 | Spaced spelling blanks such as `s o u ____` and some dialogue fills still get no verdict. |
| P1 | F2 | The checker can accept negated answers, repeated questions and unsupported alternatives. |
| P1 | F5 | Leaving during photo recognition and returning can disable uploads and retries until reload. |
| P1 | F6 | Audio from a cancelled reply can play and suppress recovery when the next reply is silent. |
| P2 | F7 | Failed read-aloud playback can open the microphone in auto mode. |
| P2 | F8 | A valid final text reply can fail validation. Single-question math can still invite another question. |
| P2 | F9 | Pronunciation requests can get definitions, and the answer tool can grade a help request as wrong. |

## Verification gaps

- The reading eval can pass incorrect verdicts, reversed definitions and missing moves. J11 still needs to verify spoken Yes, saved attempts and playback of the actual replacement photo.
- Talk volume and photo picker behavior remain unverified on the affected iPad in Safari.

See the [verification report and offline reproduction](docs/qa/photo-reading-verification-f26840d.md) and [repair order and test commands](tasks/handoff-photo-reading-turns.md).
