# Срез 01 — Atlas presentation foundation

## Решение и границы

Production: существующий React Router + AuthProvider + useLibraryData остаются владельцами маршрутов, пользователя и API. Новый AtlasShell заменяет только оформление оболочки. Корневой `/` остаётся библиотекой (DEC-0001 pending); полный Global Search не добавляется (DEC-0002 pending). `/settings` — страница локального оформления, без demo reset, mock nickname или настроек серверного алгоритма.

Донор: `src/App.tsx` (shell), `appearance.ts` (палитры/нормализация/resolveColors), `theme-color.ts` (контраст и OKLCH), `ThemePicker.tsx`, `motion.ts`, `motion-time.ts`, `public/fonts`. Donor store, mock DTO, training queue, nickname/pool/threshold preferences не переносятся. Legacy backend/API/CRUD/import/training/interview/statistics сохраняются в исходных компонентах.

## Контракты и состояния

- `POST /api/v1/auth/browser/{login,register,refresh,logout}`: существующий api.ts и HttpOnly refresh, без новой auth модели.
- `GET /api/v1/library`: существующие Folder/Library DTO, totals и серверные ошибки. Оболочка показывает только реальный nickname и количество папок.
- Appearance: `knowledge:appearance:v1:<user.id>` в localStorage. Не синхронизируется между устройствами; чужой аккаунт и экран входа получают defaults. Ошибка записи видима, оформление остаётся применённым только в памяти. `storage` event принимает изменения только своего ключа.
- Sidebar: desktop persistent; <=700px off-canvas. Closed -> trigger -> open (focus first link, main inert) -> navigation/Escape/backdrop -> closed (restore focus). Tab удерживается внутри открытого меню. Resize и Back/Forward закрывают меню.
- Theme menu: donor keyboard/presence behavior; local visual change, без API/побочных domain events. System mode слушает prefers-color-scheme; reduced motion имеет приоритет над preferences.

## AC и проверки

- AC-0012/0013: прежние пути, Back/Forward/reload и ссылки остаются достижимы; settings не заменяет `/`.
- AC-0066/0068: семь донорских палитр, три локальных шрифта, режим system, акцент/насыщенность/яркость/плотность; reload и смена аккаунта изолированы; logout сбрасывает DOM appearance.
- AC-0073/0074: 320/375/420/768/1024/1440 без overflow в реализованной оболочке/settings; focus/Escape/keyboard и reduced-motion.
- AC-0006/0007/0008 и AC-0080/0082 проверяются отдельно настоящим Go/PostgreSQL контуром; API fixtures не доказывают эти AC.
- Сборки/typecheck + существующие frontend regressions; новые Playwright presentation tests сначала RED на baseline, затем GREEN. Полная visual parity всех экранов остаётся NOT_RUN до их переноса.

## Rollback

Вернуть Shell/import/route/provider и Logo из исходного ZIP; удалить новые `web/src/atlas` и перенесённые fonts после удаления ссылок. Собрать web/dist. БД и API не меняются. Не откатывать несвязанные пользовательские Quick Import изменения. Локальный appearance ключ можно оставить: старый UI его не читает.
