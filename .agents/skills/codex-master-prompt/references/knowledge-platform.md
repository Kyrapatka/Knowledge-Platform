# Knowledge Platform — provisional project orientation

Use this as context, **not proof of the present repository**. Inspect actual code before naming paths or contracts in generated prompt.

- Purpose: learning platform for English vocabulary, interview questions, folders, study/training and mock interviews.
- Stack: Go HTTP API, PostgreSQL/GORM/SQL migrations, React + TypeScript; existing structured logs, observability and CI.
- Prior repo versions included `internal/core/folder/importer/` for whole-folder JSON imports; `internal/core/material/` for material operations; `internal/core/importing/material/` for Quick Import into existing folders; `web/src/features/quick-import/`; `web/src/library/folder-page.tsx`.
- Critical distinction: whole-folder import creates folder; Quick Import appends materials to an existing folder. Preserve existing schema and behavior.
- Quick Import frontend parses text/JSON, supports review, source spans, diagnostics, drafts, duplicate decisions, examples, merge/split. Server performs independent authorization, validation and transactional commit; idempotency prevents duplicate replays.
- Past issues: unknown fragment `сатл` in `subtle` should show actionable explanation; state recovery must keep source; stale React state can corrupt revalidation; issue counts must distinguish errors vs affected cards; usability requires navigation to issues, responsive UI, reachable import button, avoiding duplicate scrollbars; `Start again` should discard local draft with appropriate warning even if server outcome is unknown, without undoing server transaction.
- Past deployment error: replacing frontend source without rebuilding served `web/dist` leaves old UI. Verify the live app, not merely source diffs.
- Constraints: don't assume current API, current frontend CSS or precise file names without opening repo; no backend changes during frontend-only task without explicit permission.
