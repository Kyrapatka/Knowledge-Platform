import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import {
  Bookmark,
  CheckSquare,
  FileQuestion,
  Languages,
  List,
  MoreHorizontal,
  Sigma,
  Table2,
} from "lucide-react";
import type { Folder, Material } from "../types";
import { materialTitle, topicOf } from "../types";
import { DateValue } from "../ui";
import { MaterialPreview } from "./material-preview";
import { SelectionIndicator } from "./selection-indicator";
import { animateFolderLayout, cancelGooeyLayout } from "./gooey-layout";

// Presentation adapter of donor MaterialWorkspace; page/query/progress remain server-owned.
export function MaterialWorkspace({
  folder,
  items,
  selected,
  toggle,
  onOpen,
  onEdit,
  onSelectVisible,
  sortControl,
  progressControl,
  emptyState,
}: {
  folder: Folder;
  items: Material[];
  selected: string[];
  toggle: (id: string) => void;
  onOpen: (m: Material) => void;
  onEdit: (m: Material) => void;
  onSelectVisible: (ids: string[]) => void;
  sortControl: ReactNode;
  progressControl: ReactNode;
  emptyState?: ReactNode;
}) {
  const [view, setView] = useState<"list" | "table">(() => {
      try {
        return localStorage.getItem(
          `knowledge:material-view:v1:${folder.id}`,
        ) === "table"
          ? "table"
          : "list";
      } catch {
        return "list";
      }
    }),
    [selectionMode, setSelectionMode] = useState(true),
    [previewId, setPreviewId] = useState(""),
    [menu, setMenu] = useState(""),
    [progressId, setProgressId] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [selectionNotice, setSelectionNotice] = useState("");
  useEffect(() => {
    setSelectionMode(true);
    setSelectionNotice("");
  }, [folder.id]);
  useEffect(() => {
    try {
      localStorage.setItem(`knowledge:material-view:v1:${folder.id}`, view);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [folder.id, view]);
  const layout = useRef<HTMLDivElement>(null),
    viewRef = useRef<HTMLDivElement>(null),
    popup = useRef<HTMLDivElement>(null);
  const current = items.find((m) => m.id === previewId);
  const all = !!items.length && items.every((m) => selected.includes(m.id));
  const kind =
    folder.template_key === "english_words"
      ? "word"
      : folder.template_key === "formulas"
        ? "formula"
        : "question";
  const Icon =
    kind === "word" ? Languages : kind === "formula" ? Sigma : FileQuestion;
  const type = { word: "Слова", question: "Вопросы", formula: "Формулы" }[kind];
  const difficulty = { easy: "Лёгкая", medium: "Средняя", hard: "Сложная" };
  function closeMenu() {
    const id = menu;
    setMenu("");
    document
      .getElementById(`material-actions-${id}`)
      ?.focus({ preventScroll: true });
  }
  useEffect(() => cancelGooeyLayout, []);
  useEffect(() => {
    if (!menu) return;
    popup.current
      ?.querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeMenu();
      }
      if (
        ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) &&
        popup.current?.contains(document.activeElement)
      ) {
        const buttons = Array.from(
          popup.current.querySelectorAll<HTMLButtonElement>(
            "button:not(:disabled)",
          ),
        );
        const index = buttons.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        e.preventDefault();
        buttons[
          e.key === "Home"
            ? 0
            : e.key === "End"
              ? buttons.length - 1
              : (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) %
                buttons.length
        ]?.focus();
      }
    };
    const pointer = (e: PointerEvent) => {
      if (
        !popup.current?.contains(e.target as Node) &&
        !(e.target as HTMLElement).closest(`[id="material-actions-${menu}"]`)
      )
        setMenu("");
    };
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", pointer);
    return () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", pointer);
    };
  }, [menu]);
  return (
    <div className={`library-workspace ${current ? "with-preview" : ""}`}>
      <section className="material-workspace-v2" aria-label="Материалы папки">
        <div className="material-controls">
          {sortControl}
          {progressControl}
          <div
            className="segmented material-view-switch motion-selection atlas-source-segmented"
            ref={viewRef}
            role="group"
            aria-label="Вид материалов"
          >
            <SelectionIndicator host={viewRef} value={view} />
            {[
              ["list", "Компактный список", List],
              ["table", "Подробная таблица", Table2],
            ].map(([value, label, ViewIcon]) => {
              const ButtonIcon = ViewIcon as typeof List;
              return (
                <button
                  key={value as string}
                  title={label as string}
                  aria-label={label as string}
                  aria-pressed={view === value}
                  className={view === value ? "selected" : ""}
                  onClick={() =>
                    animateFolderLayout(
                      layout.current,
                      () => setView(value as "list" | "table"),
                      flushSync,
                    )
                  }
                >
                  <ButtonIcon size={18} />
                </button>
              );
            })}
          </div>
          <div className="material-selection-anchor">
            <button
              className="btn"
              disabled={!items.length}
              aria-pressed={selectionMode}
              onClick={() => {
                setSelectionMode(!selectionMode);
                if (selectionMode) {
                  onSelectVisible([]);
                  setSelectionNotice(
                    selected.length
                      ? "Выделение снято. Материалы не изменены."
                      : "",
                  );
                } else setSelectionNotice("");
              }}
            >
              <CheckSquare size={17} />
              {selectionMode ? "Скрыть выделение" : "Показать выделение"}
            </button>
            {selectionMode && (
              <label className="material-select-all">
                <input
                  className="atlas-checkbox"
                  type="checkbox"
                  aria-label="Выбрать все найденные материалы"
                  checked={all}
                  onChange={() =>
                    onSelectVisible(all ? [] : items.map((m) => m.id))
                  }
                />
                Все найденные ({items.length})
              </label>
            )}
          </div>
        </div>
        {selectionNotice && <p role="status">{selectionNotice}</p>}
        <p className="material-progress-note">
          Показаны данные текущего серверного плана. Для новых материалов
          прогресс ещё не начат.
        </p>
        {storageError && (
          <p role="status">
            Вид материалов изменён для текущего экрана. Браузер не разрешил
            сохранить настройку.
          </p>
        )}
        <div
          ref={layout}
          className={`material-collection material-${view}`}
          data-material-view={view}
          data-motion-count={items.length}
          role={view === "table" ? "table" : "list"}
          aria-label="Материалы"
        >
          {view === "table" && (
            <div className="material-table-head" role="row">
              <span role="columnheader">Материал</span>
              <span role="columnheader">Тема</span>
              <span role="columnheader">Следующее повторение</span>
              <span role="columnheader">Стадия</span>
              <span role="columnheader">Действия</span>
            </div>
          )}
          {items.map((m) => {
            const title = materialTitle(m, folder);
            return (
              <article
                key={m.id}
                role={view === "table" ? "row" : "listitem"}
                data-layout-id={m.id}
                data-material-id={m.id}
                className={`material-row material-v2-row ${selected.includes(m.id) ? "is-selected" : ""}`}
              >
                <span className="folder-native-surface" aria-hidden="true" />
                <div
                  className="material-main"
                  role={view === "table" ? "cell" : undefined}
                >
                  {selectionMode && (
                    <input
                      className="atlas-checkbox material-row-checkbox"
                      type="checkbox"
                      aria-label={`Select ${title}`}
                      checked={selected.includes(m.id)}
                      onChange={() => toggle(m.id)}
                    />
                  )}
                  <button
                    className="material-row-open"
                    title={title}
                    onClick={() =>
                      selected.length ? toggle(m.id) : setPreviewId(m.id)
                    }
                  >
                    <span className={`type-icon ${kind}`}>
                      <Icon size={18} strokeWidth={1.6} />
                    </span>
                    <span>
                      <strong>{title}</strong>
                      <small>
                        {type} · {difficulty[m.difficulty]}
                        {view === "list"
                          ? ` · ${topicOf(m) || "Без темы"}`
                          : ""}
                      </small>
                      {progressId === m.id && (
                        <small className="material-progress-inline">
                          {m.progress
                            ? `Стадия ${m.progress.stage}`
                            : "Прогресс не начат"}
                        </small>
                      )}
                    </span>
                  </button>
                </div>
                {view === "table" && (
                  <>
                    <span
                      role="cell"
                      className="material-cell"
                      data-label="Тема"
                    >
                      {topicOf(m) || "Без темы"}
                    </span>
                    <span
                      role="cell"
                      className="material-cell"
                      data-label="Следующее повторение"
                    >
                      {m.progress?.completed_at ? (
                        "Завершено"
                      ) : m.progress ? (
                        <DateValue value={m.progress.next_review_at} />
                      ) : (
                        "Не начато"
                      )}
                    </span>
                    <span
                      role="cell"
                      className="material-cell"
                      data-label="Стадия"
                    >
                      {m.progress?.completed_at
                        ? "Завершено"
                        : m.progress
                          ? `S${m.progress.stage}`
                          : "—"}
                    </span>
                  </>
                )}
                <div
                  className="material-row-actions"
                  role={view === "table" ? "cell" : undefined}
                >
                  <button
                    className="icon-btn"
                    disabled
                    title="Закладки материалов пока не поддерживаются production API"
                    aria-label={`Закладка: ${title}`}
                  >
                    <Bookmark size={19} />
                  </button>
                  <button
                    className="icon-btn"
                    id={`material-actions-${m.id}`}
                    aria-label={`Действия материала: ${title}`}
                    aria-expanded={menu === m.id}
                    onClick={() => setMenu(menu === m.id ? "" : m.id)}
                  >
                    <MoreHorizontal size={19} />
                  </button>
                  {menu === m.id && (
                    <div
                      className="material-context"
                      role="group"
                      aria-label="Действия материала"
                      ref={popup}
                    >
                      <button
                        onClick={() => {
                          closeMenu();
                          setPreviewId(m.id);
                        }}
                      >
                        Открыть материал
                      </button>
                      <button
                        onClick={() => {
                          closeMenu();
                          onEdit(m);
                        }}
                      >
                        Редактировать материал
                      </button>
                      <button
                        onClick={() => {
                          setProgressId(progressId === m.id ? "" : m.id);
                          closeMenu();
                        }}
                      >
                        Сведения о прогрессе
                      </button>
                      <button
                        onClick={() => {
                          closeMenu();
                          onOpen(m);
                        }}
                      >
                        Подробности и операции
                      </button>
                      <button onClick={closeMenu}>Закрыть меню</button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {!items.length && emptyState}
      </section>
      {current && (
        <MaterialPreview
          folder={folder}
          material={current}
          onClose={() => setPreviewId("")}
          onOpen={() => onOpen(current)}
          onEdit={() => onEdit(current)}
        />
      )}
    </div>
  );
}
