# SPEC: error messages that say what to do (T184, T185)

Accepted by the parent on 2026-12-31, with the mockup. Background: [plan](../tasks/plan-checks-errors-worksheets.md), section 3B.

## 1. The reason of a failure

The server works out one reason for every failed call to a provider, in one pure function.

| Reason | When |
|---|---|
| `balance` | DeepSeek 402; Qwen code `Arrearage` (whatever the status), or `AllocationQuota.FreeTierOnly` |
| `key` | 401; 403 without one of the codes above |
| `busy` | 429 |
| `down` | 5xx |
| `network` | no answer: refused, reset, name not found |
| `timeout` | the call's own time limit, or 408 |
| `refused` | any other 4xx: our request was wrong |

Sources, read 2026-12-31: [DeepSeek error codes](https://api-docs.deepseek.com/quick_start/error_codes), [Qwen error codes](https://help.aliyun.com/zh/model-studio/error-code).
The Doubao documents in `docs/vendor/` name no code for an empty account, so a refused voice connection counts as `key` and its parent text says 密钥或余额.
A code decides before the status. The reason is never guessed from free text.

## 2. What leaves the server

- `{ code: 'provider_error', reason, provider }` with the same HTTP status as today, also when the answer arrives late over the keep-alive stream (`failedStatus`). `provider` is `deepseek`, `qwen` or `doubao`.
- Existing codes keep their names and meaning: `unreadable`, `bad_reply`, `no_items`, `timeout`, `provider_unavailable` with `missing`.
- No body for the pages carries the provider's text or an internal English message. Messages we wrote for a person in Chinese (for example 请选择同一科目的知识点) stay.
- The raw text stays where it is today: the usage record, 调用记录 and the server log. Calls marked private still keep none.
- The usage record also keeps the reason (T185 needs it).

## 3. What a person reads

One pure function turns an error into text. It takes the error, who reads it (child or parent), what was being done (出题, 看照片, 讲解, 批改, 语音, 视频, 保存) and the language.
It also says whether trying again can help.

| Reason | Child | Parent | Try again |
|---|---|---|---|
| `balance` | 喵老师现在出不了题，请爸爸妈妈来看一下。 | DeepSeek 余额不足。请充值，或在设置里换一个模型。 | no |
| `key`, `provider_unavailable` | the same | DeepSeek 的密钥不能用了，请检查 DEEPSEEK_API_KEY。 | no |
| `refused` | the same | DeepSeek 没有接受这次请求。请到调用记录看看原因。 | no |
| `busy` | 喵老师有点忙，过一会儿再试。 | DeepSeek 请求太多，请过几分钟再试。 | yes |
| `down`, `network` | 喵老师这次没连上，过一会儿再试。 | DeepSeek 暂时连不上，不是你的设置问题。请过几分钟再试。 | yes |
| `timeout` | 这次等得太久了，再试一次吧。 | DeepSeek 太久没有回答，请再试一次。 | yes |
| our server unreachable, or an answer without our code (HTML page, empty body) | 喵老师正在休息，过一分钟再试。 | 连不上喵老师的服务器，可能正在更新。请过一分钟再试。 | yes |
| anything else | 出了点问题，再试一次吧。 | the same | yes |

- 出不了题 changes with what was being done: 看不了照片, 讲不了题, 批改不了 and so on. After a photo the text adds 照片没问题.
- The existing texts for `unreadable`, `bad_reply` and `no_items` stay, because they are about the photo or the reply.
- Texts for the child have no code, no provider name and no variable name. Texts for the parent may name the provider and the variable, never a key value. The parent line 在 .env 里设置 … on child pages stays as it is until T185.
- With the English interface the child texts are in simple English.
- The cat says only the child text.
- 再试一次 is not offered when trying again cannot help. 返回修改 and similar buttons stay.

**Used by:** 检查作业 (reading the photo and marking), 拍照读题 (page, explanation, 帮我读懂), 练一练, 讲给我听, video help, 语音输入, 学习情况 forms and photos, 知识库 saves, 设置 → 试一下, 识别测试 and 调用记录 replay.
Read-aloud still falls back to the browser's voice without a message.

**A static check, C12,** refuses web code that shows `error.message`, `body.message` or `HTTP …` from a caught request outside the shared function. A message our server wrote for a person is passed through by the function, and only for 4xx answers with a known code.

## 4. The banner (T185)

- When the newest recorded call of a provider ended with `balance` or `key`, every parent page shows one banner per provider: what is wrong, what stops working, and 去设置.
- The next successful call to that provider removes it. 设置 → 试一下 counts, so a parent can check a top-up at once.
- `busy`, `down`, `network`, `timeout` and `refused` never show a banner. Child pages never do.
- It reads the usage records. No new table, no extra model call, no automatic change of model.

## 5. Acceptance

| ID | Yes if | Proof |
|---|---|---|
| REASON | every row of section 1 gives its reason, a code wins over the status, and unknown shapes never throw | unit |
| BODY | no failed route returns provider text or an internal English message, at once or over keep-alive, and private calls record none | unit |
| TEXT | every reason, reader, action and language has a text that follows the rules of section 3 | unit |
| DOWN | an unreachable server, an HTML page and an empty body give the server text | unit |
| CHECK | C12 is clean on the repository and catches each seeded form | unit |
| PAGE | a scripted 402 on 出题, on a photo and on marking shows the right text without 再试一次 on an iPad and a 390 px phone | ui |
| H1 | the parent approved the texts and the mockup on 2026-12-31 | human |

T185: SHOW (ui), CLEAR (unit), QUIET (unit), H1 (human), as in the task list.
