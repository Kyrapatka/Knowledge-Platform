import { MaterialWorkspace } from "../atlas/material-workspace";
import { FolderDescription } from "./folder-description";
import { SoftWindText } from "../atlas/SoftWindText";
import { Select } from "../atlas/Select";
import { folderNavigation } from "../atlas/spatial-motion";
import { useAppearance, useSystemDark } from "../atlas/provider";
import {
  folderVisualStyle,
  resolvedFolderAppearance,
} from "../atlas/folder-style";
import { QuickImport } from "../features/quick-import/components/quick-import";
import {
  ArrowLeft,
  Play,
  Upload,
  BookOpen,
  ChevronRight,
  MoreHorizontal,
  Plus,
  Search,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router-dom";
import { api, errorText } from "../api";
import { FolderEditor, MaterialDetails, MaterialEditor } from "../editors";
import { PlanSettings } from "../settings";
import type { Material, MaterialPage } from "../types";
import { algorithmNames } from "../types";
import { Empty, ErrorBox, Spinner } from "../ui";

import { useSearchParams } from "react-router-dom";
import { FolderIcon } from "./appearance";
import { useLibrary } from "./context";
import { MaterialBulkActions } from "./material-bulk-actions";
import { CopyDialog } from "./copy-dialog";
import { CustomizeDialog } from "./customize-dialog";
import { useLibraryPreferences } from "./preferences-context";
export function FolderPage() {
  const folderOptions = useRef<HTMLDetailsElement>(null);
  const { preferences: visual } = useAppearance();
  const dark = useSystemDark();
  const folderID = useLocation().pathname.split("/")[2];
  const navigationType = useNavigationType();
  useLayoutEffect(() => {
    // BrowserRouter keeps the document scroll on client-side navigation.
    // New collections start at the top before paint; history traversal keeps
    // the browser's restoration. Data refreshes must not reset the reader.
    if (navigationType !== "POP")
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [folderID, navigationType]);
  const { data, reload, launch, notify } = useLibrary();
  const navigate = useNavigate();
  const folder = data?.folders.find((f) => f.id === folderID);
  const { preferences, markUsed } = useLibraryPreferences();
  useEffect(() => {
    if (folder?.id) markUsed([folder.id]);
  }, [folder?.id, markUsed]);
  const section = preferences.categories.find(
    (c) => c.id === preferences.folders[folderID]?.categoryId,
  );
  const [quickImport, setQuickImport] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [copyMaterial, setCopyMaterial] = useState<Material | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedMaterial = searchParams.get("material");
  const [page, setPage] = useState<MaterialPage | null>(null);
  const [error, setError] = useState("");
  const [materialError, setMaterialError] = useState("");
  const [busy, setBusy] = useState(true);
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("");
  const [sort, setSort] = useState("created_at");
  const [plan, setPlan] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(
    () => setSelected([]),
    [folderID, query, topic, sort, plan, offset],
  );
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<Material | "new" | null>(null);
  const [details, setDetails] = useState<Material | null>(null);
  useEffect(() => {
    setMaterialError("");
    if (!requestedMaterial) return;
    setDetails(null);
    const controller = new AbortController();
    void api<Material>(`/folders/${folderID}/materials/${requestedMaterial}`, {
      signal: controller.signal,
    })
      .then((value) => {
        if (!controller.signal.aborted) setDetails(value);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setMaterialError(errorText(err));
      });
    return () => controller.abort();
  }, [folderID, requestedMaterial]);
  function closeDetails() {
    setDetails(null);
    setMaterialError("");
    if (requestedMaterial) {
      const next = new URLSearchParams(searchParams);
      next.delete("material");
      setSearchParams(next, { replace: true });
    }
  }
  const [editFolder, setEditFolder] = useState(false);
  const [deleteFolder, setDeleteFolder] = useState(false);
  const [settings, setSettings] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        setBusy(true);
        setError("");
        const params = new URLSearchParams({
          q: query,
          topic,
          sort,
          direction: sort === "created_at" ? "desc" : "asc",
          limit: "30",
          offset: String(offset),
        });
        if (plan) params.set("plan_id", plan);
        void api<MaterialPage>(
          `/library/folders/${folderID}/materials?${params}`,
          { signal: controller.signal },
        )
          .then((value) => {
            if (!controller.signal.aborted) setPage(value);
          })
          .catch((e) => {
            if (!controller.signal.aborted) setError(errorText(e));
          })
          .finally(() => {
            if (!controller.signal.aborted) setBusy(false);
          });
      },
      query ? 200 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [folderID, query, topic, sort, plan, offset, revision]);
  function refresh() {
    setRevision((r) => r + 1);
    void reload();
  }
  if (!folder)
    return data ? (
      <Empty
        title="Folder not found"
        action={
          <Link className="button" to="/">
            Back to library
          </Link>
        }
      >
        This folder may have been removed.
      </Empty>
    ) : (
      <Spinner />
    );
  return (
    <div className="atlas-library-fidelity library-navigation-root atlas-folder-workspace">
      <div className="page-header library-folder-header">
        <div>
          <div className="folder-breadcrumb-region">
            <nav className="folder-breadcrumb" aria-label="Навигация папки">
              <ol>
                <li>
                  <Link
                    className="library-return-link"
                    aria-label="Back to library"
                    to="/"
                    onClick={(e) =>
                      folderNavigation(
                        e,
                        folder.id,
                        () =>
                          navigate("/", {
                            state: { restoreLibraryScroll: true },
                          }),
                        true,
                      )
                    }
                  >
                    <ArrowLeft size={22} />
                    <SoftWindText>Библиотека</SoftWindText>
                  </Link>
                </li>
                {section && (
                  <li className="folder-parent-section">
                    <ChevronRight size={18} />
                    <Link to={`/sections/${encodeURIComponent(section.id)}`}>
                      {section.name}
                    </Link>
                  </li>
                )}
                <li className="folder-current" aria-current="page">
                  <ChevronRight size={18} />
                  <div
                    className="folder-shared-heading"
                    data-folder-heading={folder.id}
                    style={folderVisualStyle(
                      visual,
                      folder.template_key,
                      preferences.folders[folder.id]?.categoryId,
                      preferences.folders[folder.id]?.color,
                      dark,
                      preferences.folders[folder.id]?.atlasAppearance
                        ? resolvedFolderAppearance(
                            visual,
                            folder.template_key,
                            preferences.folders[folder.id]?.categoryId,
                            preferences.folders[folder.id]?.color,
                            preferences.folders[folder.id]?.icon,
                            preferences.folders[folder.id]?.atlasAppearance,
                          )
                        : undefined,
                    )}
                  >
                    <span
                      className={`folder-symbol folder-icon shape-${preferences.folders[folder.id]?.atlasAppearance?.shape || visual.folderShape}`}
                    >
                      <FolderIcon
                        kind={folder.template_key}
                        appearance={preferences.folders[folder.id]}
                        size={27}
                      />
                    </span>
                    <h1
                      data-folder-title
                      data-long={folder.title.length > 80}
                      tabIndex={-1}
                      title={folder.title}
                    >
                      <SoftWindText disabled={folder.title.length > 80}>
                        {folder.title}
                      </SoftWindText>
                    </h1>
                  </div>
                </li>
              </ol>
            </nav>
            {folder.title.length > 80 && (
              <details className="folder-full-title">
                <summary>Полное название</summary>
                <p>{folder.title}</p>
              </details>
            )}
          </div>
          <FolderDescription value={folder.description} />
        </div>
        <div className="inline-actions">
          <button
            className="btn primary folder-training-primary"
            aria-label={topic ? "Train topic" : "Train folder"}
            disabled={!folder.material_count}
            onClick={() =>
              launch(
                [folder.id],
                topic ? [topic] : undefined,
                page?.selected_plan?.id,
              )
            }
          >
            <Play size={16} />
            Тренировка
          </button>
          <span
            className={`selection-clear-slot ${selected.length ? "visible" : ""}`}
            aria-hidden={!selected.length}
            inert={!selected.length}
          >
            <span>
              <button
                className="btn"
                aria-label="Очистить выделение материалов"
                onClick={() => setSelected([])}
              >
                <X size={17} />
              </button>
            </span>
          </span>
          <button
            className="btn"
            aria-label="Import"
            disabled={
              !["english_words", "interview_questions"].includes(
                folder.template_key,
              )
            }
            title={
              folder.template_key === "formulas"
                ? "Текстовый импорт формул пока не поддерживается сервером"
                : undefined
            }
            onClick={() => setQuickImport(true)}
          >
            <Upload size={17} />
            Импорт материалов
          </button>
          <details ref={folderOptions} className="fidelity-folder-options">
            <summary className="btn" aria-label="Настройки папки">
              <MoreHorizontal size={18} />
            </summary>
            <div
              className="fidelity-options-panel"
              role="group"
              aria-label="Действия папки"
            >
              <span>
                {folder.material_count} материалов · {folder.due_count} к
                повторению · {folder.learning_count} в изучении
              </span>
              <button
                className="btn"
                aria-label="Edit folder"
                onClick={() => {
                  folderOptions.current?.removeAttribute("open");
                  setEditFolder(true);
                }}
              >
                Настройки папки и полей
              </button>
              <button
                className="btn"
                aria-label="Settings"
                onClick={() => {
                  folderOptions.current?.removeAttribute("open");
                  setSettings(true);
                }}
              >
                Учебные планы
              </button>
              <button
                className="btn"
                aria-label="Customize"
                onClick={() => {
                  folderOptions.current?.removeAttribute("open");
                  setCustomize(true);
                }}
              >
                Оформление
              </button>
              <button
                className="btn danger"
                aria-label="Delete folder"
                onClick={() => {
                  folderOptions.current?.removeAttribute("open");
                  setDeleteFolder(true);
                }}
              >
                Удалить папку
              </button>
            </div>
          </details>
        </div>
      </div>
      <div className="library-content" aria-busy={busy}>
        <div className="toolbar folder-material-toolbar">
          <div className="folder-toolbar-start">
            <span className="muted">
              {page?.items.length || 0} из{" "}
              {page?.total ?? folder.material_count} материалов
            </span>
            <button
              className="btn"
              aria-label="Add material"
              onClick={() => setEditor("new")}
            >
              <Plus size={17} />
              Создать материал
            </button>
          </div>
          <div className="folder-toolbar-end">
            <div className="search-control">
              <label className="search-field">
                <Search size={18} />
                <input
                  type="search"
                  aria-label="Search materials"
                  placeholder="Поиск по материалам…"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setOffset(0);
                  }}
                />
              </label>
            </div>
            <Select
              aria-label="Filter by topic"
              value={topic}
              onChange={(e) => {
                setTopic(e.target.value);
                setOffset(0);
              }}
            >
              <option value="">Все темы</option>
              {page?.topics.map((t) => (
                <option key={t.name || "__none__"} value={t.name || "__none__"}>
                  {t.name || "Без темы"}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {materialError && (
          <div className="material-link-error">
            <ErrorBox error={materialError} />
            <button className="btn" onClick={closeDetails}>
              Закрыть уведомление
            </button>
          </div>
        )}
        {error ? (
          <ErrorBox error={error} retry={refresh} />
        ) : busy ? (
          <Spinner label="Loading materials…" />
        ) : !page ? null : (
          <>
            <MaterialWorkspace
              folder={folder}
              items={page.items}
              emptyState={
                <Empty
                  icon={<BookOpen size={26} />}
                  title={
                    query || topic
                      ? "Материалы не найдены"
                      : "Здесь пока нет материалов"
                  }
                  action={
                    !query && !topic ? (
                      <button className="btn" onClick={() => setEditor("new")}>
                        <Plus size={17} />
                        Создать материал
                      </button>
                    ) : undefined
                  }
                >
                  Измените фильтры или добавьте материал.
                </Empty>
              }
              selected={selected}
              toggle={(id) =>
                setSelected((ids) =>
                  ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
                )
              }
              onSelectVisible={setSelected}
              onOpen={setDetails}
              onEdit={setEditor}
              sortControl={
                <label>
                  Сортировка материалов
                  <Select
                    aria-label="Sort materials"
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value);
                      setOffset(0);
                    }}
                  >
                    <option value="created_at">По дате создания</option>
                    <option value="question">По названию</option>
                    <option value="topic">По теме</option>
                    <option value="next_review_at">
                      По следующему повторению
                    </option>
                    <option value="stage">По стадии</option>
                  </Select>
                </label>
              }
              progressControl={
                <label>
                  Профиль прогресса
                  <Select
                    aria-label="Progress plan"
                    value={plan || page.selected_plan?.id || ""}
                    disabled={!page.plans.length}
                    onChange={(e) => {
                      setPlan(e.target.value);
                      setOffset(0);
                    }}
                  >
                    {!page.plans.length && (
                      <option value="">Текущее состояние</option>
                    )}
                    {page.plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {algorithmNames[p.algorithm_key]}
                        {p.horizon_days ? ` · ${p.horizon_days} дней` : ""}
                        {p.status !== "active" ? ` · ${p.status}` : ""} ·{" "}
                        {new Date(p.created_at).toLocaleDateString("ru", {
                          timeZone: "Europe/Moscow",
                          month: "short",
                          day: "numeric",
                        })}
                      </option>
                    ))}
                  </Select>
                </label>
              }
            />
            {(page.total > page.limit || offset > 0) && (
              <div className="pagination">
                <span>
                  {offset + 1}–{Math.min(offset + page.limit, page.total)} из{" "}
                  {page.total}
                </span>
                <div className="inline-actions">
                  <button
                    className="btn"
                    disabled={offset === 0}
                    onClick={() => setOffset(Math.max(0, offset - 30))}
                  >
                    Назад
                  </button>
                  <button
                    className="btn"
                    disabled={offset + page.limit >= page.total}
                    onClick={() => setOffset(offset + 30)}
                  >
                    Далее
                  </button>
                </div>
              </div>
            )}
            {!!selected.length && (
              <MaterialBulkActions
                folder={folder}
                shown={page.items}
                selected={selected}
                setSelected={setSelected}
                onSaved={refresh}
              />
            )}
          </>
        )}
      </div>
      {quickImport && (
        <QuickImport
          folder={folder}
          onClose={() => setQuickImport(false)}
          onSaved={refresh}
        />
      )}
      {editor && (
        <MaterialEditor
          folder={folder}
          material={editor === "new" ? undefined : editor}
          topics={page?.topics || []}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            refresh();
            notify("Material saved. A little more knowledge to keep.");
          }}
        />
      )}
      {details && (
        <MaterialDetails
          folder={folder}
          material={details}
          planId={page?.selected_plan?.id}
          onClose={closeDetails}
          onCopy={
            folder.template_key === "interview_questions"
              ? () => {
                  setCopyMaterial(details);
                  closeDetails();
                }
              : undefined
          }
          onEdit={() => {
            setEditor(details);
            setDetails(null);
          }}
          onChanged={() => {
            closeDetails();
            refresh();
          }}
        />
      )}
      {copyMaterial && (
        <CopyDialog
          folder={folder}
          material={copyMaterial}
          onClose={() => setCopyMaterial(null)}
        />
      )}
      {customize && (
        <CustomizeDialog folder={folder} onClose={() => setCustomize(false)} />
      )}
      {(editFolder || deleteFolder) && (
        <FolderEditor
          folder={folder}
          initialDeleting={deleteFolder}
          onClose={() => {
            setEditFolder(false);
            setDeleteFolder(false);
          }}
          onSaved={() => {
            setEditFolder(false);
            setDeleteFolder(false);
            refresh();
          }}
          onDeleted={() => {
            void reload();
            navigate("/");
          }}
        />
      )}
      {settings && (
        <PlanSettings
          folder={folder}
          planId={page?.selected_plan?.id}
          onClose={() => setSettings(false)}
          onSaved={() => {
            setSettings(false);
            setPlan("");
            refresh();
          }}
        />
      )}
    </div>
  );
}
