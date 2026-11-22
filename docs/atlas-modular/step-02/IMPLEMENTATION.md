# Stage 02 — production materials

User authorized stage 02 on 2026-11-22 and explicitly deferred SYNC-01. Stage 01 source and user .gitignore retained. Stage 03 not started.

FR09/AC14: launch(folder IDs, topic, selected plan) retained; green CTA, dark text, empty folder disabled. Real keyboard API flow validates empty state and actual training after material creation.

FR10/AC15–18: visibility defaults true, resets on folder change; selected IDs owned by FolderPage. First checkbox activates bulk actions. Main row opens preview until selection active, then retains toggle semantics. Hide clears temporary selection with feedback. Select-all covers exactly the current server page (up to 30), with query/topic/plan. Existing resets on query/topic/sort/plan/offset preserved; no speculative cross-page selection.

FR11/AC19–20: compact sort/profile row, view/selection controls, static select-all, removed 40px offsets. Existing search/topic/profile/sort/pagination handlers and disabled unsupported bookmarks retained. No API/domain/DB changes.

RED: before-390.png and failing hide/show test; legacy peek/gutter and muted CTA observed. First green screenshots exposed remaining CSS offsets/CTA specificity, corrected in scoped adapters. An existing bulk test raced folder loading; now waits for first material before checking selection visibility.

Tests: five widths, first checkbox, hide/show, exact 30/7 selections, views, sorting, unavailable profile/bookmark states, context menu, no overflow; real API material edit and keyboard training; Mock and bulk copy/metadata/delete; stage 01 focus/motion. Native mobile OS not claimed.
