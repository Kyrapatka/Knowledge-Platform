import { Bookmark, MoreHorizontal } from "lucide-react";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { FolderEditor } from "../editors";
import type { Folder } from "../types";
import { FolderPreviewContext } from "../atlas/folder-preview";
import { folderNavigation } from "../atlas/spatial-motion";
import { useAppearance, useSystemDark } from "../atlas/provider";
import {
  folderVisualStyle,
  resolvedFolderAppearance,
} from "../atlas/folder-style";
import { animateContent } from "../atlas/motion";
import { FolderIcon } from "./appearance";
import { useLibrary } from "./context";
import { CustomizeDialog } from "./customize-dialog";
import { useLibraryPreferences } from "./preferences-context";

export function FolderCard({
  folder,
  layoutKey,
  selected,
  selecting = false,
  toggle,
  selectable = true,
  standalone = false,
}: {
  folder: Folder;
  layoutKey?: string;
  selected: boolean;
  selecting?: boolean;
  toggle: () => void;
  selectable?: boolean;
  standalone?: boolean;
}) {
  const { launch, reload } = useLibrary();
  const navigate = useNavigate();
  const preview = useContext(FolderPreviewContext);
  const { preferences: visual } = useAppearance();
  const dark = useSystemDark();
  const { preferences, dispatch } = useLibraryPreferences();
  const appearance = preferences.folders[folder.id];
  const localAppearance = resolvedFolderAppearance(
    visual,
    folder.template_key,
    appearance?.categoryId,
    appearance?.color,
    appearance?.icon,
    appearance?.atlasAppearance,
  );
  const section = preferences.categories.find(
    (c) => c.id === appearance?.categoryId,
  );
  const [customize, setCustomize] = useState(false),
    [editor, setEditor] = useState(false),
    [deleting, setDeleting] = useState(false);
  const [menu, setMenu] = useState<{ top: number; left: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null),
    popup = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!editor && !deleting) return;
    // The menu item that opened the editor is removed. Restore the surviving
    // card trigger after the editor's modal cleanup, including guarded closes.
    return () => {
      requestAnimationFrame(() =>
        trigger.current?.focus({ preventScroll: true }),
      );
    };
  }, [editor, deleting]);
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const [pressing, setPressing] = useState(false);
  const release = useCallback((cancelled: boolean) => {
    if (!press.current) return;
    if (cancelled) suppressClick.current = true;
    press.current = null;
    setPressing(false);
  }, []);
  useEffect(() => {
    if (!pressing) return;
    const cancel = () => release(true);
    const end = (event: PointerEvent) => {
      const start = press.current;
      if (!start || event.pointerId !== start.id) return;
      release(
        event.type === "pointercancel" ||
          Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10,
      );
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("blur", cancel);
    window.addEventListener("scroll", cancel, true);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("scroll", cancel, true);
    };
  }, [pressing, release]);
  function close() {
    setMenu(null);
    trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!menu) return;
    animateContent(popup.current, "menu");
    popup.current
      ?.querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
    const pointer = (e: PointerEvent) => {
      if (
        !popup.current?.contains(e.target as Node) &&
        !trigger.current?.contains(e.target as Node)
      )
        setMenu(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    const position = { x: window.scrollX, y: window.scrollY };
    const reposition = (event: Event) => {
      // A queued scroll event from focusing/revealing the trigger may arrive
      // after the popup opens, even though its anchor has not moved.
      const ancestor =
        event.target instanceof Element &&
        event.target.contains(trigger.current);
      if (
        event.type === "resize" ||
        window.scrollX !== position.x ||
        window.scrollY !== position.y ||
        ancestor
      )
        setMenu(null);
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [menu]);
  const style = folderVisualStyle(
    visual,
    folder.template_key,
    appearance?.categoryId,
    appearance?.color,
    dark,
    localAppearance,
  );
  const open = () => navigate(`/folders/${folder.id}`);
  return (
    <>
      <article
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu({
            top: Math.max(12, Math.min(e.clientY, innerHeight - 340)),
            left: Math.max(12, Math.min(e.clientX, innerWidth - 232)),
          });
        }}
        onKeyDown={(e) => {
          if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            setMenu({
              top: Math.max(12, Math.min(r.top, innerHeight - 340)),
              left: Math.max(12, Math.min(r.left, innerWidth - 232)),
            });
          }
        }}
        className={`folder-card ${standalone ? "home-folder-container" : "folder-container"} ${selected ? "is-selected selected" : ""}`}
        data-layout-id={layoutKey || folder.id}
        data-folder-card-id={folder.id}
        data-pressing={pressing || undefined}
        style={
          {
            ...style,
            "--folder-color": "var(--folder-tone)",
          } as React.CSSProperties
        }
      >
        <a
          data-layout-card={layoutKey || folder.id}
          style={style}
          className={`fidelity-folder-surface folder-style-${localAppearance?.style || (appearance?.categoryId && visual.folderStandards[appearance.categoryId]?.style) || visual.folderStandards.global?.style || visual.folderStyle} folder-border-${localAppearance?.border || "subtle"}`}
          href={selecting ? undefined : `/folders/${folder.id}`}
          role={selecting ? "button" : undefined}
          tabIndex={selecting ? 0 : undefined}
          aria-pressed={selecting ? selected : undefined}
          onKeyDown={(e) => {
            if (selecting && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              if (!e.repeat) toggle();
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || (e.isPrimary === false && press.current))
              return;
            suppressClick.current = false;
            press.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            setPressing(true);
          }}
          onPointerMove={(e) => {
            const start = press.current;
            if (
              start?.id === e.pointerId &&
              Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10
            ) {
              release(true);
            }
          }}
          onPointerLeave={(e) => {
            if (press.current?.id === e.pointerId) release(true);
          }}
          onClick={(e) => {
            if (suppressClick.current && e.detail !== 0) {
              e.preventDefault();
              suppressClick.current = false;
              return;
            }
            if (selecting) {
              // Clearing the last selection restores href during this click.
              e.preventDefault();
              toggle();
            } else folderNavigation(e, folder.id, open);
          }}
          title={folder.title}
          aria-label={folder.title}
        >
          <span className="folder-native-surface" aria-hidden="true" />
          <span
            className={`folder-symbol folder-icon shape-${localAppearance?.shape || visual.folderShape}`}
            data-folder-icon={appearance?.icon || "default"}
          >
            <FolderIcon
              kind={folder.template_key}
              appearance={
                appearance?.atlasAppearance
                  ? { ...appearance, atlasAppearance: localAppearance }
                  : appearance
              }
              size={27}
            />
          </span>
          <span className="folder-card-copy">
            <strong>{folder.title}</strong>
            <small>
              <span className="folder-count">
                {folder.material_count} материалов
              </span>
              <span className="folder-type">
                {" "}
                ·{" "}
                {
                  {
                    english_words: "Слова",
                    interview_questions: "Вопросы",
                    formulas: "Формулы",
                  }[folder.template_key]
                }
              </span>
            </small>
            {!standalone && folder.template_key === "english_words" && (
              <small className="folder-ready">
                К повторению: {folder.due_count}
              </small>
            )}
            <small className="folder-section">
              {section?.name || "Без секции"}
            </small>
          </span>
        </a>
        {!standalone && (
          <div className="folder-controls">
            {selectable && (
              <label className="folder-select-target">
                <input
                  className="atlas-checkbox"
                  type="checkbox"
                  aria-label={`Select ${folder.title}`}
                  checked={selected}
                  onChange={toggle}
                />
              </label>
            )}
            <button
              className="icon-btn folder-bookmark"
              aria-label={`${appearance?.favorite ? "Unfavorite" : "Favorite"} ${folder.title}`}
              aria-pressed={!!appearance?.favorite}
              onClick={() =>
                dispatch({
                  type: "folder",
                  id: folder.id,
                  patch: { favorite: !appearance?.favorite },
                })
              }
            >
              <Bookmark
                size={20}
                fill={appearance?.favorite ? "currentColor" : "none"}
              />
            </button>
            <button
              ref={trigger}
              className="icon-btn folder-menu-trigger"
              aria-label={`Действия папки ${folder.title}`}
              aria-expanded={!!menu}
              onClick={() => {
                if (menu) {
                  close();
                  return;
                }
                const r = trigger.current!.getBoundingClientRect();
                setMenu({
                  top: Math.max(12, Math.min(r.bottom + 6, innerHeight - 340)),
                  left: Math.max(12, Math.min(r.right - 220, innerWidth - 232)),
                });
              }}
            >
              <MoreHorizontal size={19} />
            </button>
          </div>
        )}
      </article>
      {menu &&
        createPortal(
          <div
            className="fidelity-folder-menu"
            role="group"
            aria-label={`Действия: ${folder.title}`}
            ref={popup}
            style={menu}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const items = Array.from(
                  e.currentTarget.querySelectorAll<HTMLButtonElement>(
                    "button:not(:disabled)",
                  ),
                );
                const i = items.indexOf(
                  document.activeElement as HTMLButtonElement,
                );
                items[
                  (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                    items.length
                ]?.focus();
              }
            }}
          >
            <button
              onClick={() => {
                setMenu(null);
                open();
              }}
            >
              Открыть папку
            </button>
            {preview && (
              <button
                aria-label={`Preview ${folder.title}`}
                onClick={() => {
                  setMenu(null);
                  preview(folder);
                }}
              >
                Предпросмотр
              </button>
            )}
            <button
              onClick={() => {
                setMenu(null);
                setEditor(true);
              }}
            >
              Настройки папки
            </button>
            <button
              aria-label={`Customize ${folder.title}`}
              onClick={() => {
                setMenu(null);
                setCustomize(true);
              }}
            >
              Изменить оформление
            </button>
            <button
              onClick={() => {
                dispatch({
                  type: "folder",
                  id: folder.id,
                  patch: {
                    color: "default",
                    icon: "default",
                    atlasAppearance: undefined,
                  },
                });
                close();
              }}
            >
              Сбросить оформление
            </button>
            <button
              aria-label={`Train ${folder.title}`}
              onClick={() => {
                setMenu(null);
                launch([folder.id]);
              }}
            >
              Тренировка
            </button>
            <button
              onClick={() => {
                setMenu(null);
                setDeleting(true);
              }}
            >
              Удалить папку
            </button>
          </div>,
          document.body,
        )}
      {customize && (
        <CustomizeDialog
          folder={folder}
          returnFocus={trigger.current}
          onClose={() => setCustomize(false)}
        />
      )}
      {(editor || deleting) && (
        <FolderEditor
          folder={folder}
          initialDeleting={deleting}
          onClose={() => {
            setEditor(false);
            setDeleting(false);
          }}
          onSaved={() => {
            setEditor(false);
            void reload();
          }}
          onDeleted={() => {
            setDeleting(false);
            void reload();
          }}
        />
      )}
    </>
  );
}
