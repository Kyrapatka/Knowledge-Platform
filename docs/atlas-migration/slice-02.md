# Срез 02 — Dropdown и библиотечная геометрия

Production endpoints/DTO не меняются. Перенесены `Select.tsx`, `DropdownOptions.tsx`, `gooey-layout.ts` из текущего донора; CSS извлечён только для используемых компонентов. Select применяется пока только к локальным настройкам appearance: rollout в production editors требует отдельной проверки required/disabled/optgroup semantics и native validation. Старые select в редакторах и планах сохранены.

Библиотека: `LibraryPage` сохраняет все API hooks, CRUD, поиск, сортировку, секции, фильтры, bulk и preferences. Новый grid/list переключает только user-scoped appearance preference. `flushSync` передаётся донорскому `animateFolderLayout`; стабильные React keys и уникальный `data-layout-card` (scope + folder ID) сохраняют контролы и выделение, включая повтор папки в Favorites. SVG filter применяется только к декоративному слою. Текст не размыт. Cleanup останавливает animations/RAF и удаляет SVG при уходе со страницы. >80 элементов и slow frames включают донорский fallback; reduced-motion/minimal исключают перестроечную анимацию.

AC-0024/0069/0070/0071/0072/0074: переключение вида сохраняет DOM карточки и checkbox, не отправляет domain writes; keyboard selection/End/Enter/Escape возвращает focus; reduced motion не создаёт SVG/движение. Полный профиль FPS на всех устройствах, all-screen fidelity и все gesture/hotkey сценарии остаются NOT_RUN.

Проверки: новые Playwright тесты сначала RED (отсутствуют listbox и кнопка списка), затем GREEN. Production regressions выполняются отдельно через Go-served bundle. У legacy MVP теста исправлен устаревший locator `Train together`: текущий production toolbar уже до миграции называл кнопку `Train`; ожидания training behavior не ослаблены.

Rollback: убрать новые local view controls, вызов animateFolderLayout, data-layout-card и Atlas CSS/imports; вернуть старую оболочку из исходного архива. Данные PostgreSQL, API и учебные события не меняются.
