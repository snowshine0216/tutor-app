# T145 One switch for follow-up questions, off by default

Spec: [SPEC-followup-switch](../docs/SPEC-followup-switch.md). Plan: [finish first](plan-finish-first.md). Criteria: `tasks/acceptance.yaml` T145.

- [ ] **T145 One switch for follow-up questions, off by default**
  - Accept: FLAG Only `1` or `true` turns it on, and `/api/settings` reports it (unit); SERVER Off, `/api/read/ask` and both kinds of voice session are refused with `followup_off`, and nothing is recorded, called or spent (unit); PAGE Off or unknown, there is no 聊一聊 tab, question box, 语音追问 or 自动模式, and a saved auto mode starts nothing (unit); ON On, all earlier tests and journeys pass unchanged (unit); OFF J19 passes at both sizes (ui); REPLAY The free reading replay gives the same result as before (eval); H1 The parent agreed to the switch, its default and what it hides (human)
- [x] Switch, `.env.example`, `/api/settings`
- [x] Server refuses `/api/read/ask` and both voice sessions while off
- [x] Pages: tab, `/talk` address, question box, 语音追问, 自动模式
- [x] J19 and the feature map
- [ ] Review, full verify, independent grade
