import { flushSync } from "react-dom";
import { SoftWindText } from "../atlas/SoftWindText";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  Grid2X2,
  Grid3X3,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  Search,
  Upload,
} from "lucide-react";
import { api, errorText, readStored } from "../api";
import { useAuth } from "../auth";
import { FolderEditor } from "../editors";
import { ImportFolder } from "../import-folder";
import type { Folder, Material, MaterialPage } from "../types";
import { lastFolderAnswer, recentFolderKey } from "../training-state";
import { materialTitle } from "../types";
import type { SavedTraining } from "../training";
import { Empty, ErrorBox, Spinner } from "../ui";
import { useAppearance } from "../atlas/provider";
import { Select } from "../atlas/Select";
import { SelectionIndicator } from "../atlas/selection-indicator";
import { FolderPreview, FolderPreviewContext } from "../atlas/folder-preview";
import {
  animateFolderLayout,
  cancelGooeyLayout,
  captureFolderLayout,
} from "../atlas/gooey-layout";
import { FolderCard } from "./folder-card";
import { FolderBulkActions } from "./folder-bulk-actions";
import { CategoryDialog } from "./category-dialog";
import { SectionList } from "./sections";
import { useLibrary } from "./context";
import { useLibraryPreferences } from "./preferences-context";
import {
  selectFolders,
  type Category,
  type LibraryPreferences,
} from "./preferences";
import { useLibraryScroll } from "./use-library-scroll";

const views = [
  ["grid", "Сетка", LayoutGrid],
  ["compact", "Компактная сетка", Grid2X2],
  ["dense", "Плотная сетка", Grid3X3],
  ["list", "Список", List],
] as const;

function SectionLabel({ children }: { children: string }) {
  return (
    <span className="rolling-text">
      <span className="sr-only">{children}</span>
      <span className="rolling-visual" aria-hidden="true">
        <span>{children}</span>
        <span>{children}</span>
      </span>
    </span>
  );
}

export function LibraryPage({
  initialSection = "",
}: { initialSection?: string } = {}) {
  const { data, loading, error, reload, launch, notify } = useLibrary();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { preferences, dispatch, storageFailed } = useLibraryPreferences();
  const { preferences: appearance, update } = useAppearance();
  const [params, setParams] = useSearchParams();
  const { key: locationKey } = useLocation();
  const section = params.get("section") ?? initialSection;
  const sectionsView = params.get("view") === "sections";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [tab, setTab] = useState("my");
  const [selected, setSelected] = useState<string[]>([]);
  const [create, setCreate] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [categoryEditor, setCategoryEditor] = useState<Category | "new" | null>(
    null,
  );
  const [previewId, setPreviewId] = useState("");
  const [options, setOptions] = useState(false);
  const [recent, setRecent] = useState<Material[]>([]);
  const [recentState, setRecentState] = useState("loading"),
    [recentError, setRecentError] = useState("");
  const layout = useRef<HTMLDivElement>(null),
    viewRef = useRef<HTMLDivElement>(null),
    tabRef = useRef<HTMLDivElement>(null);
  const optionsHost = useRef<HTMLDivElement>(null);
  const pendingLayout = useRef<ReturnType<typeof captureFolderLayout> | null>(
    null,
  );
  useLayoutEffect(() => {
    if (!pendingLayout.current) return;
    const before = pendingLayout.current;
    pendingLayout.current = null;
    animateFolderLayout(
      layout.current,
      () => {},
      (fn) => fn(),
      before,
    );
  }, [section, locationKey]);
  useEffect(() => {
    if (!options) return;
    const pointer = (e: PointerEvent) => {
      if (!optionsHost.current?.contains(e.target as Node)) setOptions(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOptions(false);
        optionsHost.current
          ?.querySelector<HTMLButtonElement>("button")
          ?.focus();
      }
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", key);
    };
  }, [options]);
  const saved = readStored<SavedTraining>(`knowledge:training:${user.id}`);
  useLibraryScroll(!loading && !!data);
  useEffect(() => cancelGooeyLayout, []);
  const [historyRevision, setHistoryRevision] = useState(0);
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith(recentFolderKey(user.id, "")))
        setHistoryRevision((value) => value + 1);
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [user.id]);
  const trainedFolders = useMemo(
    () =>
      (data?.folders || [])
        .map((folder) => ({ folder, at: lastFolderAnswer(user.id, folder.id) }))
        .filter((item) => item.at > 0)
        .sort(
          (a, b) =>
            b.at - a.at || a.folder.title.localeCompare(b.folder.title, "ru"),
        )
        .map((item) => item.folder),
    [data?.folders, user.id, historyRevision],
  );
  const matching = useMemo(
    () =>
      selectFolders(data?.folders || [], preferences, query, filter).filter(
        (f) =>
          (!section ||
            (preferences.folders[f.id]?.categoryId || "uncategorized") ===
              section) &&
          (tab !== "favorites" || preferences.folders[f.id]?.favorite),
      ),
    [data?.folders, preferences, query, filter, section, tab],
  );
  const matchingIds = new Set(matching.map((folder) => folder.id));
  const matchingTrained = trainedFolders.filter((folder) =>
    matchingIds.has(folder.id),
  );
  const folders = tab === "recent" ? matchingTrained : matching;
  useEffect(() => setSelected([]), [query, filter, section, tab]);
  const recentSources = (data?.folders || [])
    .slice(0, 4)
    .map((f) => f.id)
    .join(",");
  useEffect(() => {
    const request = new AbortController();
    setRecent([]);
    setRecentState(recentSources ? "loading" : "ready");
    setRecentError("");
    if (recentSources)
      void Promise.all(
        recentSources
          .split(",")
          .map((id) =>
            api<MaterialPage>(
              `/library/folders/${id}/materials?limit=3&offset=0&sort=created_at`,
              { signal: request.signal },
            ),
          ),
      )
        .then((pages) => {
          if (!request.signal.aborted)
            setRecent(
              pages
                .flatMap((p) => p.items)
                .sort((a, b) =>
                  (b.created_at || "").localeCompare(a.created_at || ""),
                )
                .slice(0, 3),
            );
        })
        .catch((e) => {
          if (!request.signal.aborted) setRecentError(errorText(e));
        })
        .finally(() => {
          if (!request.signal.aborted) setRecentState("ready");
        });
    return () => request.abort();
  }, [recentSources]);
  function setView(libraryView: typeof appearance.libraryView) {
    animateFolderLayout(
      layout.current,
      () => update({ ...appearance, libraryView }),
      flushSync,
    );
  }
  function changeLibrary(update: () => void) {
    animateFolderLayout(layout.current, update, flushSync);
  }
  function toggle(id: string) {
    setSelected((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
    );
  }
  function chooseSection(id: string) {
    if (id === section && !sectionsView && !pendingLayout.current) return;
    pendingLayout.current = captureFolderLayout(layout.current);
    setSelected([]);
    const options = {
      preventScrollReset: true,
      state: { preserveLibraryScroll: true },
    };
    if (initialSection)
      navigate(id ? `/?section=${encodeURIComponent(id)}` : "/", options);
    else setParams(id ? { section: id } : {}, options);
  }
  if (loading) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} retry={reload} />;
  if (!data) return null;
  if (
    initialSection &&
    initialSection !== "uncategorized" &&
    !preferences.categories.some((c) => c.id === initialSection)
  )
    return (
      <Empty
        title="Section not found"
        action={<Link to="/?view=sections">Back to sections</Link>}
      >
        Its folders remain in your library.
      </Empty>
    );
  const preview = data.folders.find((f) => f.id === previewId);
  const showRecent = () => changeLibrary(() => setTab("recent"));
  const renderCard = (folder: Folder) => (
    <FolderCard
      key={folder.id}
      folder={folder}
      selected={selected.includes(folder.id)}
      selecting={selected.length > 0}
      toggle={() => toggle(folder.id)}
    />
  );
  return (
    <FolderPreviewContext.Provider value={(folder) => setPreviewId(folder.id)}>
      <div
        className="atlas-library-fidelity library-navigation-root"
        data-library-view={appearance.libraryView}
        data-recent-state={recentState}
      >
        {error && <ErrorBox error={error} retry={reload} />}
        <header className="page-header">
          <div>
            <h1 aria-label="My library.">
              <SoftWindText>Моя библиотека</SoftWindText>
            </h1>
          </div>
          <div className="inline-actions">
            <div className="fidelity-library-options" ref={optionsHost}>
              <button
                className="icon-btn"
                aria-label="Дополнительные действия библиотеки"
                aria-expanded={options}
                onClick={() => setOptions(!options)}
              >
                <MoreHorizontal size={19} />
              </button>
              {options && (
                <div
                  className="fidelity-options-panel"
                  role="group"
                  aria-label="Параметры библиотеки"
                >
                  <span>
                    {data.totals.folder_count} папок ·{" "}
                    {data.totals.material_count} материалов ·{" "}
                    {data.totals.due_count} к повторению
                  </span>
                  <button
                    className="btn"
                    onClick={() => {
                      setOptions(false);
                      saved?.sources?.length
                        ? navigate("/train")
                        : launch(data.folders.map((f) => f.id));
                    }}
                    disabled={!data.folders.length}
                  >
                    Начать тренировку
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      setOptions(false);
                      if (initialSection)
                        navigate(sectionsView ? "/" : "/?view=sections");
                      else setParams(sectionsView ? {} : { view: "sections" });
                    }}
                  >
                    {sectionsView ? "Все папки" : "Управление секциями"}
                  </button>
                  <button
                    className="btn"
                    disabled={!folders.length}
                    onClick={() => {
                      setSelected(folders.map((f) => f.id));
                      setOptions(false);
                    }}
                  >
                    Выделить все показанные
                  </button>
                  <label>
                    Тип материалов
                    <Select
                      aria-label="Тип папок"
                      value={filter}
                      onChange={(e) =>
                        changeLibrary(() => setFilter(e.target.value))
                      }
                    >
                      <option value="all">Все типы</option>
                      <option value="english_words">Слова</option>
                      <option value="interview_questions">Вопросы</option>
                      <option value="formulas">Формулы</option>
                    </Select>
                  </label>
                  <label className="fidelity-check">
                    <input
                      type="checkbox"
                      checked={preferences.favoritesFirst}
                      onChange={(e) =>
                        dispatch({
                          type: "favorites-first",
                          enabled: e.target.checked,
                        })
                      }
                    />
                    Сначала избранные
                  </label>
                </div>
              )}
            </div>
            <button
              className="btn"
              aria-label="Import folder"
              onClick={() => setImportOpen(true)}
            >
              <Upload size={17} />
              Импорт папки
            </button>
            <button
              className="btn primary"
              aria-label="Create folder"
              onClick={() => setCreate(true)}
            >
              <Plus size={17} />
              Создать папку
            </button>
          </div>
        </header>
        <div className="library-tabs">
          <div
            className="segmented motion-selection atlas-source-segmented"
            role="group"
            aria-label="Доступность папок"
            ref={tabRef}
          >
            <SelectionIndicator host={tabRef} value={tab} />
            <button
              aria-pressed={tab === "my"}
              className={tab === "my" ? "selected" : ""}
              onClick={() =>
                changeLibrary(() => {
                  setTab("my");
                  setSelected([]);
                })
              }
            >
              Мои
            </button>
            <button disabled title="Публичные папки пока недоступны">
              Публичные
            </button>
            <button
              aria-pressed={tab === "favorites"}
              className={tab === "favorites" ? "selected" : ""}
              onClick={() =>
                changeLibrary(() => {
                  setTab("favorites");
                  setSelected([]);
                })
              }
            >
              Избранное
            </button>
            <button
              aria-pressed={tab === "recent"}
              className={tab === "recent" ? "selected" : ""}
              onClick={showRecent}
            >
              Недавние
            </button>
          </div>
          <div className="inline-actions">
            <div className="search-control">
              <label className="search-field">
                <Search size={18} />
                <input
                  type="search"
                  aria-label={
                    sectionsView ? "Filter sections" : "Filter folders"
                  }
                  placeholder="Найти папку…"
                  value={query}
                  onChange={(e) =>
                    changeLibrary(() => setQuery(e.target.value))
                  }
                />
              </label>
            </div>
            <Select
              aria-label="Sort folders"
              value={tab === "recent" ? "last-training" : preferences.sort}
              disabled={tab === "recent"}
              onChange={(e) =>
                animateFolderLayout(
                  layout.current,
                  () =>
                    dispatch({
                      type: "sort",
                      sort: e.target.value as LibraryPreferences["sort"],
                    }),
                  flushSync,
                )
              }
            >
              <option value="recent">По дате</option>
              {tab === "recent" && (
                <option value="last-training">По последней тренировке</option>
              )}
              <option value="created">По дате</option>
              <option value="title-asc">По названию</option>
              <option value="title-desc">Название Я–А</option>
              <option value="count-desc">По числу материалов</option>
              <option value="count-asc">Сначала небольшие</option>
              <option value="due">К повторению</option>
            </Select>
            <div
              className="folder-view-switcher motion-selection"
              ref={viewRef}
              role="group"
              aria-label="Вид библиотеки"
            >
              <SelectionIndicator
                host={viewRef}
                value={appearance.libraryView}
              />
              {views.map(([value, label, Icon]) => (
                <button
                  key={value}
                  className="icon-btn"
                  title={label}
                  aria-label={label}
                  aria-pressed={appearance.libraryView === value}
                  onClick={() => setView(value)}
                >
                  <Icon size={18} />
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="section-chips" aria-label="Секции папок">
          <button
            aria-pressed={!section && !sectionsView}
            className={!section && !sectionsView ? "active" : ""}
            onClick={() => chooseSection("")}
          >
            <SectionLabel>Все</SectionLabel>
          </button>
          {preferences.categories.map((c) => (
            <span className="section-chip" key={c.id}>
              <button
                aria-pressed={section === c.id}
                className={section === c.id ? "active" : ""}
                onClick={() => chooseSection(c.id)}
              >
                <SectionLabel>{c.name}</SectionLabel>
              </button>
              <button
                aria-label={`Управление секцией ${c.name}`}
                onClick={() => setCategoryEditor(c)}
              >
                <MoreHorizontal size={15} />
              </button>
            </span>
          ))}
          <button
            aria-label="Создать секцию"
            onClick={() => setCategoryEditor("new")}
          >
            <Plus size={15} />
            Секция
          </button>
        </div>
        {storageFailed && (
          <ErrorBox error="Не удалось сохранить оформление в браузере." />
        )}
        {sectionsView ? (
          <SectionList query={query} />
        ) : (
          <>
            <div
              ref={layout}
              className={`folder-grid mode-${appearance.libraryView === "grid" ? "comfortable" : appearance.libraryView}`}
              data-view={
                appearance.libraryView === "grid"
                  ? "comfortable"
                  : appearance.libraryView
              }
            >
              {folders.map(renderCard)}
              <button className="add-folder" onClick={() => setCreate(true)}>
                <Plus size={20} />
                Новая папка
              </button>
            </div>
            {!folders.length && (
              <Empty
                title={
                  tab === "recent" && !trainedFolders.length
                    ? "Тренировок пока нет"
                    : data.folders.length
                      ? "Папки не найдены"
                      : "Ваша библиотека начинается здесь"
                }
              >
                {tab === "recent"
                  ? trainedFolders.length
                    ? "Измените поиск или выберите другую секцию."
                    : "Оцените материал в тренировке, и его папка появится здесь."
                  : "Создайте папку или измените фильтр."}
              </Empty>
            )}
            {tab === "my" && (
              <section
                className="fidelity-recent trained-folders"
                aria-label="Недавние папки"
              >
                <h2>Недавние папки</h2>
                {matchingTrained.length ? (
                  <div
                    className={`folder-grid mode-${appearance.libraryView === "grid" ? "comfortable" : appearance.libraryView}`}
                    data-view={
                      appearance.libraryView === "grid"
                        ? "comfortable"
                        : appearance.libraryView
                    }
                  >
                    {matchingTrained.slice(0, 5).map(renderCard)}
                  </div>
                ) : (
                  <p className="hint">
                    {trainedFolders.length
                      ? "В этой выборке пока нет тренировок."
                      : "Здесь появятся папки, в которых вы оценили материал."}
                  </p>
                )}
                {matchingTrained.length > 5 && (
                  <button className="btn" onClick={showRecent}>
                    Все недавние
                  </button>
                )}
              </section>
            )}
            {recentError && (
              <ErrorBox error={recentError} retry={() => void reload()} />
            )}
            {!!recent.length && (
              <section className="fidelity-recent">
                <h2 title="Последние материалы из четырёх последних папок">
                  Недавние материалы
                </h2>
                <div className="fidelity-recent-grid">
                  {recent.map((m) => {
                    const f = data.folders.find((f) => f.id === m.folder_id);
                    return (
                      f && (
                        <Link
                          key={m.id}
                          className="fidelity-recent-card"
                          to={`/folders/${f.id}?material=${m.id}`}
                        >
                          <span className="fidelity-recent-icon">?</span>
                          <span>
                            <strong>{materialTitle(m, f)}</strong>
                            <small>{f.title}</small>
                          </span>
                        </Link>
                      )
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
        {!!selected.length && (
          <FolderBulkActions
            atlas
            selected={selected}
            setSelected={setSelected}
            shown={folders}
          />
        )}
        {categoryEditor && (
          <CategoryDialog
            category={categoryEditor === "new" ? undefined : categoryEditor}
            onClose={() => setCategoryEditor(null)}
          />
        )}
        {create && (
          <FolderEditor
            onClose={() => setCreate(false)}
            onSaved={() => {
              setCreate(false);
              void reload();
            }}
          />
        )}
        {importOpen && (
          <ImportFolder
            onClose={() => setImportOpen(false)}
            onImported={async (result) => {
              await reload();
              notify(`Импортировано ${result.items_created} материалов.`);
            }}
          />
        )}
        {preview && (
          <FolderPreview folder={preview} onClose={() => setPreviewId("")} />
        )}
      </div>
    </FolderPreviewContext.Provider>
  );
}
