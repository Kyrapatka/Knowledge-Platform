# User decisions during Fidelity Recovery

## Acceptance boundaries and source geometry — approved 2026-11-16

User selected: «Принять перечисленные границы переноса (рекомендуется)» and «Сохранить размеры донора и принять исключение по 44px».

This approves the exact current-version boundaries in ACCEPTANCE_LIMITS.md: existing routes/API, folder-scoped search, account-scoped local sections/preferences, no new public catalog/folder-copy/atomic material move/general export, actual Moscow statistics, guarded recovery from an uncertain Folder Import result. DEC-0001/0002/0003/0004/0005/0006/0010/0011 are resolved for this UI migration. It does not approve backend/API expansion or imply that excluded capabilities were implemented.

Explicit acceptance exceptions: a new SHA of unavailable original ZIPs cannot be reproduced (1302 donor files were verified against saved per-file hashes), and donor40–42px geometry is retained instead of asserting universal44px targets. Keyboard/focus/AX/reduced-motion proof stays scoped; no physical external screen-reader session or full WCAG certification is claimed. Remaining mandatory checks must still finish successfully before COMPLETE.

## DEC-0009 — approved 2026-11-16

User selected: «Показать итоги (рекомендуется)».

Focus «Завершить» opens the donor-style summary using the current real server counters. It sends no grade/finish/cancel command, preserves the server plan and saved session IDs, and offers continuation. This is local presentation state: leaving/reloading can restore the existing current server card. Hidden-card hotkeys must not grade from the summary; Resume and Undo still use the original API. Do not fabricate a persisted server completion or timer-based result. Direct switch does not require another confirmation.

## Scoped Go build repair — approved 2026-11-15

User: «Да, исправить return p».

The original b60bdd3 commit has a compile error in internal/core/importing/material/validator.go: policy(p string) string ends with an empty return. User explicitly approved the one-line correction return p (reviewable GO_BUILD_REPAIR.patch). Go test and vet first passed against a temporary overlay; the real correction is applied and ordinary go test/vet/race PASSED (tmp/fidelity-go-test-final-2.log, tmp/fidelity-go-vet-final-2.log, tmp/fidelity-go-race-final-1.log). The built QA Go server on8089 is used by the current regression suite. This approval covers this return statement only; API/SQL/domain redesign remains out of scope.

## DEC-0008 — approved 2026-11-15

User: «если карточка открыта, а потом далее, то она засчитываеться за правильно».

When a revealed Focus card advances through Next, send the existing production correct-answer command exactly once. The server remains authoritative for progress, scheduling, sessions and receipts. Double clicks, stale responses, retries and animation must not produce duplicate answers. Closed-card navigation and rewind must not invent server transitions. The folder carousel presentation setting can be implemented; its effect and revealed Next grading require browser/API verification during Focus recovery.

## DEC-0007 — previously approved

Material difficulty can change in the editor, training and interview directly through the existing material API without an additional confirmation. Difficulty is material metadata; this does not authorize a local scheduler or a fabricated persisted progress result.
