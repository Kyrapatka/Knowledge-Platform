# Этап04 — production, FR-20…24

Источник: MASTER ORCHESTRATOR Production, tasks/spec/acceptance04 модульного комплекта. HEAD03bae92, main; предыдущие незакоммиченные этапы01–03 и пользовательский .gitignore сохраняются. Stage05 не начинается. SYNC-01 отложен пользователем.

| Дефект / FR | Компонент и контракт | Проверка / AC |
|---|---|---|
| Открытия ошибочно считались тренировками, FR20 | Отдельный lastTrainedAt в существующих user-scoped preferences; событие после успешного existing combined/current/mock-interview POST. lastUsedAt и библиотечная сортировка сохраняются. Home выводит только существующие folder IDs, заголовки берёт из library. Никакой миграции старого lastUsedAt в training history. | Открыть≠тренироваться, реальный start→порядок→повтор→rename/delete/reload; fixtures0/1/5/10; AC38–39 |
| Зелёный hover/focus Home, FR21 | Shared FolderCard/FolderAppearance, scoped Home own-color border/skin/focus; существующий stage01 Lift+Glow. Dashboard и API statistics7days не изменяются. | Две персональные расцветки при реальном hold, keyboard, длинное имя; реальные Сегодня/favorite/create; AC40,48 |
| Периоды и постоянный timezone текст, FR22–23 | StatisticsPeriods: header со scale, response timezone, native auto popover по click/Enter/tap, Escape/outside/Close. Daily dates сервера авторитетны; календарные границы прежние, Intl вместо фиксированного +3. Текущие API-запросы Europe/Moscow сохраняются. Unknown zone объясняется без выдуманного timezone. | Дни4 vs недели/месяцы/90дней12 в deterministic fixtures; real server counts; locale, Monday boundary, invalid zone, desktop hover/focus и touch320; AC41–44,47 |
| Пустота карточек, FR24 | Существующий carousel с previews, scroll-snap, bounds/dots/keys; active content height через ResizeObserver, reduced-motion. Details — прежние реальные агрегаты внутри карточки, перед нижней кнопкой. | First/last, prev/next, detail, footer gap, no overflow, reload resets days/current как ранее; AC45–47 |
| Общие элементы | Нет новых dependencies, backend/API/auth/DB/SRS не изменяются | library preferences, Modal/appearance/Home persistence и materials regression; AC48 |

История только на текущем устройстве, явная подпись в UI. Нельзя восстановить исторические тренировки из lastUsedAt: в прежних данных смешаны открытия. Серверная history API по folder IDs не добавляется, существующие session GET не используются ради Home (они могут двигать сессию). Ошибочный/отменённый start не записывается: событие после await успешного ответа. Удалённые папки фильтруются живой library и очищаются существующим prune; переименования не копируются в отдельное хранилище.

RED: браузер на Vite5181 показал отсутствие Недавние рядом с библиотекой (падающий тест). Исходные Home и Statistics изображения сохранены в test-results/step04-red и step04-baseline; финальные свидетельства копируются в evidence без приватных traces/credentials.
