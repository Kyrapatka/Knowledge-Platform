# Module 01 — production library appearance

Source: user orchestrator attachment 4df78afe and D:/Новая папка/Atlas_UI_Codex_MODULAR, stage 01 only. Baseline HEAD 03bae92. Existing .gitignore edit is user-owned. Stages 02–05 are not authorized in this run.

## DISCOVER / SPECIFY

| Requirement | Owner / contract | Verification |
|---|---|---|
| FR01 / AC01–03 | LibraryPage + existing native FLIP/Gooey; stable server folder IDs; URL section; local sort/view | sections, interruption, grid/list/sort, reduced motion |
| FR02 / AC04 | library header / sticky application header | 320/360/390 and Back geometry |
| FR03 / AC05–06 | folderVisual + shared folderVisualStyle; FolderCard and preview | five styles, own-color bookmark/selection/press, dark/light |
| FR04 / AC07–08 | existing user-scoped LibraryPreferences + AppearanceProvider | Save/Cancel/reload/routes/390→1280; SYNC-01 below |
| FR05–06 / AC09–10,13 | FolderCard Link, checkbox, favorite dispatch, context menu | independent hit areas, long titles, pointer cancellation, keyboard |
| FR07 / AC11 | CustomizeDialog + FolderAppearance + Modal | catalog/search/category/default icon and footer reachable |
| FR08 / AC12 | shared Modal safe heading focus; explicit field tap; opener restore | mobile touch and keyboard; shared search routes |

Real data remains GET /api/v1/library and existing folder/material endpoints. No backend, domain, auth, API or DB changes. Loading/error/retry/empty states and real action handlers remain owned by the library context. Appearance drafts remain local until Save; Cancel preserves prior preferences.

SYNC-01: registered backend routes contain no server appearance preference read/write contract. Existing persistence is localStorage, user-scoped, shared only between tabs of one browser profile. Independent-device sync is BLOCKED. Required separately approved backend integration: authenticated versioned preferences read/write, folder IDs, validation, conflict/revision handling, legacy migration and account isolation. No endpoint is invented by this module.

## RED

Initial harness startup/fixture mistakes were corrected and are not product RED. Corrected browser tests then reproduced all three defects: appearance heading not focused (input receives focus); section removal creates no animation/ghost; service control ends at y532.8 while icon starts at y513.8 on 390px. Baseline screenshot: evidence/before-390.png. Functional tests added before production edits. Existing five styles share muted gradients; stronger gradients are a visual requirement, verified separately.
