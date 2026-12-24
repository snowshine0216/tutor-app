# D · Phoenix: recording and retention

[Overview](plan-tutor-tracing-evals.md)

Phoenix 23.2.0 runs on this Mac at `http://localhost:6006` and, after the VPS install, at `https://phoenix.example.com`. Trace data may live on the VPS (V6). Phoenix on the server starts empty; the Mac Phoenix data stays where it is (V7). It shows whole conversations, and lets you write notes and mark PASS or FAIL. It has no review queue and no alerts, so filters and a small local script cover those.

## Before any family data

1. **Run it as a service** with version 23.2.0 fixed. Today it runs in a terminal tab without a fixed version and stops with the tab.
2. **Start it without model keys.** It currently inherits the DeepSeek, OpenRouter and SiliconFlow keys. Its model features could then send her data to those services.
3. **Turn on login:** `PHOENIX_ENABLE_AUTH=true`, `PHOENIX_SECRET`, a new admin password, and an API key in Tutor's ignored `.env`. Keep it on `127.0.0.1` with `PHOENIX_TELEMETRY_ENABLED=false`.
4. **Set the address explicitly** to `http://localhost:6006`. The usual default port, 4317, belongs to Daybook Planner on this Mac.
5. **Use two projects:** `tutor-dev` for made-up data and `tutor-prod` for the family. Anything in `default` means a wrong setting.
6. **Test with made-up data.** Plant a fake key and check that it never arrives. Label one conversation by hand, then export and import it. Stop Phoenix during a session and check that tutoring continues.
7. **Amend [D17](../docs/SPEC.md)** to allow a local tracing service.

## What is recorded

| Content | Recorded |
|---|---|
| Prompts, replies, questions, hints, answer keys, settings | Full text, up to 20,000 characters each |
| Voice transcripts, hers and the tutor's | Final text of each turn. New recording |
| Knowledge point used, and whether it came from a link, a search or nothing | Yes, for [part A](plan-tutor-explanations.md) |
| Past mistakes and knowledge notes | As they appear in the prompt |
| Versions of everything that shaped the answer | Yes, see [Versions](#versions) |
| Photos | A link to the one copy in Tutor |
| Raw audio, keys, tokens, request headers, hidden reasoning | Never |

**Photos.** Copying them into Phoenix would repeat each photo on every retry. Whether Phoenix shows the link as a picture is untested. If it does not, one click opens it. If you want them inline, send a reduced copy and recalculate the storage below.

**How it is recorded**

- One conversation is one session. One action by her or by you is one trace.
- Record a reply that arrives but cannot be read as a failure.
- Write each event to a local file as well, in `backend/data/`, in case Phoenix is down. Delete these files after 14 days.
- Tutoring never waits for recording. If recording fails, count the gap and carry on.
- Compare the number of traces with the usage table every day, because the sender cannot prove that data arrived.
- “The model replied” does not prove that she saw or heard it. That needs a confirmation from the page.

## Versions

When an explanation is bad, or gets better, we must know which version produced it. Every recorded action carries one `versions` stamp.

| What can change | How it is versioned | Today |
|---|---|---|
| App code | Release number and Git commit, read once when the server starts. Marked if there were uncommitted changes | Only voice timeout records carry the release number |
| Prompt | An automatic fingerprint for each prompt and subject, made by filling the prompt with the same fixed sample question. Nobody has to remember to raise a number | The full prompt text is kept, but it differs for every question, so prompts cannot be compared |
| Model | Model name and effort. Also the exact name the provider returns, when it gives one | Name and effort are kept |
| Knowledge note | Note ID and a fingerprint of its text. The text itself is in the recorded prompt | Editing a note overwrites it. No older copy is kept |
| Search | A fingerprint of the search settings, such as the minimum score | Search does not exist yet |

**Where the stamp is written**

- **In Tutor:** in the `meta` field of the usage row, so no database change is needed. Clearing and the 90-day expiry empty that field today. Change them to keep the stamp, which holds no family content.
- **In Phoenix:** on the root of each trace, using the shared skill's four names: `code`, `prompt`, `model` and `settings`. Note and search fingerprints go under `settings`.
- **In eval recordings and reports:** the same stamp, so an eval result can be compared with real use.

Rubric versions belong to labels, not to answers. They are in [part B](plan-tutor-error-analysis.md#rubric-versions). Eval cases are versioned by Git.

**Done when:** changing one word of a prompt changes only that prompt's fingerprint, changing the question changes none, and the stamp is still there after clearing.

## Retention

**Keep everything for 90 days, with 20,000 traces as a safety cap.** Confirmed on 2026-12-22.

| Data | Measured over 12 days | Expected in 90 days |
|---|---|---|
| Photos | 67 MB, 137 files | About 0.5 GB |
| Tutor's database, all text included | 4 MB | About 30 MB, and similar in Phoenix |

Only file sizes and dates were read. The Mac has about 420 GB free. Recalculate after two weeks of recording.

1. **Phoenix** deletes after 90 days or 20,000 traces, whichever comes first, checked daily. Its default is to keep everything, so confirm that the policy is assigned to `tutor-prod`.
2. **Tutor** deletes prompts, replies and photos after the same 90 days and keeps the costs and version stamps. A photo still used by a newer record stays.
3. **Labelled conversations are kept.** Export them weekly, with their photos, to `qa/evals/private/phoenix/`, which Git ignores. Expiry also deletes notes and labels, so this must run first. They stay until you delete them.
4. **The clear button clears everything:** Tutor, Phoenix, the local files and the private exports. If Phoenix is down, show “Phoenix 待清除” and retry. Never show “已清除” early.
5. **Family data never goes into committed folders.** The skill's importer writes to folders meant for Git, so point it at the private folder.
6. **The Phoenix file does not shrink,** but it reuses freed space. If it passes 2 GB, stop Phoenix, back it up and run `VACUUM`.
7. **Time Machine keeps older copies.** Exclude `~/.phoenix`, or accept that expired data stays in old backups.

**Must pass before the first family trace:** a trace of 89 days stays and one of 91 days goes, in both places. A labelled one survives in the private folder. Clearing while Phoenix is down finishes once it returns.

## Watching it

A small local script reports each day:

- **Safety, act at once:** a mark that disagrees with the calculator, a wrong mark shown before confirmation, or family data outside the allowed places.
- **Conversation:** correct answers asked again, silent turns, explanations with no knowledge point.
- **Health:** missing traces, the oldest trace, the size of `phoenix.db` and the photo folder, and whether the 90-day policy is still assigned.
- **Cost and time** for each worksheet and conversation, retries included.

Show counts next to every rate. These numbers point to conversations worth reading. They do not measure teaching quality. If recording causes trouble, turn it off: costs, history and labels stay.
