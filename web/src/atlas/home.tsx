import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Clock3,
  FolderPlus,
  Mic,
  Play,
  Upload,
} from "lucide-react";
import { useAuth } from "../auth";
import { useLibrary } from "../library/context";
import { useLibraryPreferences } from "../library/preferences-context";
import { api, ApiError, errorText, readStored } from "../api";
import type { Folder, MaterialPage, Plan, Statistics } from "../types";
import {
  hasTrainingSnapshot,
  lastTrainingSources,
  readSavedTraining,
} from "../training-state";
import { FolderEditor } from "../editors";
import { ImportFolder } from "../import-folder";
import { ErrorBox, Spinner } from "../ui";
import { FolderCard } from "../library/folder-card";
import { SoftWindText } from "./SoftWindText";
import { SelectionIndicator } from "./selection-indicator";
import { animateFolderLayout, cancelGooeyLayout } from "./gooey-layout";
import { HomeChart } from "./home-chart";
import { HomeHelp } from "./HomeHelp";

type Template = "english_words" | "interview_questions" | "formulas";

export function AtlasHome() {
  const { user } = useAuth(),
    { data, loading, error, reload, launch, repeatTraining, notify } =
      useLibrary();
  const { preferences } = useLibraryPreferences();
  const navigate = useNavigate();
  const [statistics, setStatistics] = useState<Statistics | null>(null),
    [statisticsError, setStatisticsError] = useState("");
  const [revision, setRevision] = useState(0),
    [section, setSection] = useState("all");
  const [expanded, setExpanded] = useState(false),
    [toolsExpanded, setToolsExpanded] = useState(false);
  const [creating, setCreating] = useState<Template | null>(null),
    [importing, setImporting] = useState(false);
  const sectionHost = useRef<HTMLDivElement>(null),
    cardsHost = useRef<HTMLDivElement>(null),
    closeToolsTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
      undefined,
    );
  const actionsId = useId();
  const recentId = useId();
  const [recentOpen, setRecentOpen] = useState(false),
    [allRecent, setAllRecent] = useState(false);
  const checkingLast = useRef(false);
  const saved = readSavedTraining(`knowledge:training:${user.id}`);
  const interviewId = readStored<string>(`knowledge:interview:${user.id}`);
  // Saved IDs are navigation shortcuts, not proof of a current server status.
  // Session GETs refill pools/advance graphs, so Home uses only dashboard reads.
  const resume = saved?.session_ids.length
    ? { route: "/train", kind: "Тренировка" }
    : interviewId
      ? { route: "/interview", kind: "Интервью" }
      : null;
  useEffect(() => {
    const request = new AbortController();
    setStatisticsError("");
    void api<Statistics>("/statistics?days=7&timezone=Europe%2FMoscow", {
      signal: request.signal,
    })
      .then((value) => {
        if (!request.signal.aborted) setStatistics(value);
      })
      .catch((e) => {
        if (!request.signal.aborted) setStatisticsError(errorText(e));
      });
    return () => request.abort();
  }, [revision, user.id]);
  useEffect(
    () => () => {
      clearTimeout(closeToolsTimer.current);
      cancelGooeyLayout();
    },
    [],
  );
  if (loading && !data) return <Spinner />;
  if (!data) return error ? <ErrorBox error={error} retry={reload} /> : null;
  const folders = data.folders;
  const activeFocus = !!saved?.session_ids.length && !saved.completed;
  const activeSources = saved?.sources.length ? saved.sources : null;
  const lastSources =
    (activeFocus ? activeSources : null) ??
    lastTrainingSources(user.id) ??
    activeSources;
  let lastIssue = "";
  if (
    (lastSources || saved?.sources)?.some(
      (s) => !folders.some((f) => f.id === s.folder_id && f.material_count),
    )
  )
    lastIssue = "Исходная папка удалена, пуста или недоступна.";
  else if (
    (!saved && hasTrainingSnapshot(`knowledge:training:${user.id}`)) ||
    (!lastSources && hasTrainingSnapshot(`knowledge:last-training:${user.id}`))
  )
    lastIssue = "Сохранённые настройки тренировки повреждены.";
  const chooseSources = () => {
    if (data.totals.material_count) launch([]);
    else if (folders.length) navigate(`/folders/${folders[0].id}`);
    else setCreating("english_words");
  };
  async function openLastTraining() {
    if (checkingLast.current) return;
    if (lastIssue) {
      notify(lastIssue);
      chooseSources();
      return;
    }
    if (activeFocus) {
      navigate("/train");
      return;
    }
    if (!lastSources) {
      chooseSources();
      return;
    }
    checkingLast.current = true;
    try {
      for (const source of lastSources) {
        const folder = folders.find((f) => f.id === source.folder_id);
        if (
          source.topics?.some(
            (topic) =>
              !folder?.topics.some((t) => (t.name || "__none__") === topic),
          )
        ) {
          notify(
            "Темы последней тренировки недоступны. Выберите папки заново.",
          );
          chooseSources();
          return;
        }
        const missing = new Set(source.material_ids);
        let offset = 0;
        while (missing.size) {
          const page = await api<MaterialPage>(
            `/library/folders/${encodeURIComponent(source.folder_id)}/materials?limit=100&offset=${offset}`,
          );
          for (const item of page.items) missing.delete(item.id);
          offset += page.items.length;
          if (!page.items.length || offset >= page.total) break;
        }
        if (missing.size) {
          notify(
            "Материалы последней тренировки недоступны. Выберите папки заново.",
          );
          chooseSources();
          return;
        }
      }
      for (const id of new Set(
        lastSources.map((s) => s.plan_id).filter((id): id is string => !!id),
      )) {
        const plan = await api<Plan>(
          `/training/plans/${encodeURIComponent(id)}`,
        );
        if (plan.status === "cancelled") {
          notify("План последней тренировки отменён. Выберите папки заново.");
          chooseSources();
          return;
        }
        if (
          lastSources.some(
            (s) =>
              s.plan_id === id && !plan.source_folder_ids.includes(s.folder_id),
          )
        ) {
          notify(
            "План тренировки недоступен для сохранённой папки. Выберите папки заново.",
          );
          chooseSources();
          return;
        }
      }
      repeatTraining(lastSources);
    } catch (error) {
      notify(
        error instanceof ApiError && [400, 403, 404].includes(error.status)
          ? "План тренировки недоступен. Выберите папки заново."
          : errorText(error),
      );
      chooseSources();
    } finally {
      checkingLast.current = false;
    }
  }
  const lastHint = lastIssue
    ? lastIssue + " Выберите папки для нового занятия."
    : activeFocus
      ? "Продолжить тренировку с текущей карточки."
      : lastSources
        ? "Начать новое занятие с папками и настройками последней тренировки."
        : data.totals.material_count
          ? "Выберите папки для первой тренировки."
          : folders.length
            ? "Добавьте материалы в папку для первой тренировки."
            : "Создайте папку для первой тренировки.";
  const favourites = folders.filter(
    (folder) => preferences.folders[folder.id]?.favorite,
  );
  const recent = folders
    .filter((folder) => preferences.folders[folder.id]?.lastTrainedAt)
    .sort(
      (a, b) =>
        (preferences.folders[b.id]?.lastTrainedAt || 0) -
        (preferences.folders[a.id]?.lastTrainedAt || 0),
    );
  const shown = folders.filter(
    (folder) =>
      section === "all" ||
      preferences.folders[folder.id]?.categoryId === section,
  );
  const actionLabel = resume
    ? "Вернуться к занятию"
    : data.totals.material_count
      ? "Начать новое занятие"
      : "Создать первую папку";
  const continueAction = () => {
    if (resume) navigate(resume.route);
    else if (data.totals.material_count)
      launch(
        folders
          .filter((folder) => folder.material_count)
          .map((folder) => folder.id),
      );
    else setCreating("english_words");
  };
  const actions = [
    {
      title: "Создать папку",
      icon: FolderPlus,
      run: () => setCreating("english_words"),
      text: "Название, тип материалов и оформление сохраняются в вашем аккаунте.",
    },
    {
      title: "Импортировать папку",
      icon: Upload,
      run: () => setImporting(true),
      text: "Импорт JSON с проверкой данных перед добавлением.",
    },
    {
      title: "Последняя тренировка",
      icon: Play,
      run: openLastTraining,
      text: lastHint,
    },
    {
      title: "Интервью",
      icon: Mic,
      run: () => navigate("/interview"),
      text: "Практика интервью по вашим вопросам. Переходы и результаты сохраняются в аккаунте.",
    },
  ];
  const card = (folder: Folder, key: string) => (
    <FolderCard
      key={folder.id}
      folder={folder}
      layoutKey={`${key}:${folder.id}`}
      selected={false}
      selectable={false}
      standalone
      toggle={() => {}}
    />
  );
  return (
    <div className="atlas-library-fidelity home-v1 hp-layout-A">
      {error && <ErrorBox error={error} retry={reload} />}
      <header className="hp-heading">
        <div>
          <span className="hp-eyebrow">ВАШЕ ПРОСТРАНСТВО ЗНАНИЙ</span>
          <h1 className="editorial-reveal">
            <span>Добрый день, {user.nickname}.</span>
          </h1>
          <p>Всё для следующего шага в обучении.</p>
        </div>
        <span className="hp-local">Личное пространство</span>
      </header>
      <div className="hp-dashboard">
        <section className="hp-hero" aria-label="Продолжение обучения">
          <div className="hp-lift-base" data-lift="vertical">
            <div className="hp-lift-face">
              <span className="hp-eyebrow">
                <Play size={16} />
                ВАШ СЛЕДУЮЩИЙ ШАГ
              </span>
              <h2>
                {resume
                  ? "Вернитесь в свой ритм"
                  : "Немного практики. Каждый день."}
              </h2>
              <p>
                {resume
                  ? "Откройте сохранённое занятие. Вопрос и прогресс восстановятся из вашего аккаунта."
                  : "Выберите материал и начните занятие. Здесь будет быстрый возврат к активной сессии."}
              </p>
              <button
                type="button"
                className="hp-continue-hit"
                aria-label={actionLabel}
                onClick={continueAction}
              >
                <span>
                  {actionLabel}
                  <ArrowRight size={17} />
                </span>
              </button>
              <button
                type="button"
                className="btn hp-choose"
                onClick={() => navigate("/")}
              >
                Выбрать папку
              </button>
              <span className="hp-timer">
                <Clock3 size={15} />
                {resume ? "Сохранённое занятие" : "Готовы к новому занятию"}
              </span>
            </div>
          </div>
        </section>
        <div className="hp-stats-slot">
          <HomeChart
            statistics={statistics}
            session={null}
            error={statisticsError}
            onRetry={() => setRevision((n) => n + 1)}
          />
        </div>
        <section
          className="panel hp-actions"
          onPointerEnter={(e) => {
            clearTimeout(closeToolsTimer.current);
            if (e.pointerType === "mouse") setToolsExpanded(true);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse")
              closeToolsTimer.current = setTimeout(() => {
                if (!document.querySelector(".hp-help:popover-open"))
                  setToolsExpanded(false);
              }, 180);
          }}
          onBlurCapture={(e) => {
            if (
              !e.currentTarget.contains(e.relatedTarget) &&
              !document.querySelector(".hp-help:popover-open")
            )
              setToolsExpanded(false);
          }}
        >
          <header>
            <h2>
              <SoftWindText>Начать работу</SoftWindText>
            </h2>
            <button
              type="button"
              className="btn hp-tools-toggle"
              aria-label="Все быстрые действия"
              aria-expanded={toolsExpanded}
              aria-controls={actionsId}
              onClick={() => setToolsExpanded((value) => !value)}
            >
              {toolsExpanded ? "Свернуть" : "Все действия"}
            </button>
          </header>
          <div
            id={actionsId}
            className={`hp-actions-grid hp-stack ${toolsExpanded ? "expanded" : ""}`}
            onFocusCapture={() => setToolsExpanded(true)}
          >
            {actions.map(({ title, icon: Icon, run, text }, i) => (
              <div
                className="hp-action hp-stack-card"
                key={title}
                style={{ "--stack-index": i } as CSSProperties}
                inert={!toolsExpanded && i > 0}
                aria-hidden={!toolsExpanded && i > 0}
              >
                <button type="button" className="hp-action-main" onClick={run}>
                  <Icon size={22} />
                  <span>{title}</span>
                  <ArrowRight size={15} />
                </button>
                <HomeHelp title={title} description={text} />
              </div>
            ))}
          </div>
          <div className="hp-templates">
            <span>С шаблона</span>
            {(
              ["interview_questions", "english_words", "formulas"] as Template[]
            ).map((template, i) => (
              <button
                type="button"
                key={template}
                className="btn"
                onClick={() => setCreating(template)}
              >
                {["Вопросы", "Слова", "Формулы"][i]}
              </button>
            ))}
          </div>
        </section>
        <section
          className="panel hp-activity"
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") setExpanded(true);
          }}
          onPointerLeave={(e) => {
            if (
              e.pointerType === "mouse" &&
              !e.currentTarget.contains(document.activeElement)
            )
              setExpanded(false);
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false);
          }}
        >
          <header>
            <h2>
              <SoftWindText>Недавние тренировки</SoftWindText>
            </h2>
            <button
              type="button"
              className="btn"
              aria-label="Раскрыть активность"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? "Свернуть" : "Показать"}
            </button>
          </header>
          {recent.length ? (
            <div className={`hp-stack ${expanded ? "expanded" : ""}`}>
              {recent.slice(0, 3).map((folder, i) => (
                <button
                  type="button"
                  key={folder.id}
                  className="hp-stack-card"
                  style={{ "--stack-index": i } as CSSProperties}
                  tabIndex={expanded || !i ? 0 : -1}
                  inert={!expanded && i > 0}
                  aria-hidden={!expanded && i > 0}
                  onFocus={() => setExpanded(true)}
                  onClick={() => navigate(`/folders/${folder.id}`)}
                >
                  <strong>{folder.title}</strong>
                  <small>
                    {new Date(
                      preferences.folders[folder.id].lastTrainedAt!,
                    ).toLocaleString("ru-RU", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <p>Пока нет недавних тренировок. Начните занятие в папке.</p>
          )}
          <small className="muted">История тренировок на этом устройстве</small>
        </section>
        <section className="hp-favourites">
          <header>
            <h2>
              <SoftWindText>Избранное</SoftWindText>
            </h2>
            <span>{favourites.length} папок</span>
          </header>
          <div className="hp-folders">
            {favourites
              .slice(0, 3)
              .map((folder) => card(folder, "home-favorite"))}
          </div>
          {!favourites.length && (
            <p className="muted">
              Отмечайте папки в библиотеке — они появятся здесь.
            </p>
          )}
        </section>
        <section className="hp-sections">
          <header>
            <h2>
              <SoftWindText>Продолжайте исследовать</SoftWindText>
            </h2>
            <div className="hp-explore-actions">
              <button
                type="button"
                className="btn"
                onClick={() => navigate("/")}
              >
                Вся библиотека
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="btn"
                aria-expanded={recentOpen}
                aria-controls={recentId}
                onClick={() => setRecentOpen((v) => !v)}
              >
                Недавние
              </button>
            </div>
          </header>
          {recentOpen && (
            <div className="hp-recent-list" id={recentId}>
              <h3>Последние тренировки</h3>
              <small className="muted">
                На этом устройстве · папки, в которых вы начали занятие
              </small>
              {recent.length ? (
                <>
                  <ol>
                    {recent
                      .slice(0, allRecent ? recent.length : 5)
                      .map((folder) => (
                        <li key={folder.id}>
                          <Link to={`/folders/${folder.id}`}>
                            <strong>{folder.title}</strong>
                            <time
                              dateTime={new Date(
                                preferences.folders[folder.id].lastTrainedAt!,
                              ).toISOString()}
                            >
                              {new Date(
                                preferences.folders[folder.id].lastTrainedAt!,
                              ).toLocaleString("ru-RU")}
                            </time>
                          </Link>
                        </li>
                      ))}
                  </ol>
                  {recent.length > 5 && (
                    <button
                      type="button"
                      className="btn"
                      aria-expanded={allRecent}
                      onClick={() => setAllRecent((v) => !v)}
                    >
                      {allRecent
                        ? "Свернуть список"
                        : `Показать все (${recent.length})`}
                    </button>
                  )}
                </>
              ) : (
                <p>Пока нет недавних тренировок</p>
              )}
            </div>
          )}
          <div
            ref={sectionHost}
            className="hp-section-filters motion-selection"
            role="group"
            aria-label="Секции Home"
          >
            <SelectionIndicator host={sectionHost} value={section} />
            {[{ id: "all", name: "Все папки" }, ...preferences.categories].map(
              (item) => (
                <button
                  type="button"
                  key={item.id}
                  className="btn"
                  aria-pressed={section === item.id}
                  onClick={() =>
                    animateFolderLayout(
                      cardsHost.current,
                      () => setSection(item.id),
                      flushSync,
                    )
                  }
                >
                  {item.name}
                </button>
              ),
            )}
          </div>
          <div className="hp-folders" ref={cardsHost}>
            {shown.map((folder) => card(folder, "home-section"))}
          </div>
          {!shown.length && (
            <p className="hp-empty">
              {folders.length
                ? "В этой секции пока нет папок."
                : "Библиотека пока пуста."}
            </p>
          )}
        </section>
        <section className="panel hp-review">
          <h2>
            <SoftWindText>К повторению</SoftWindText> ·{" "}
            <span data-home-due>{data.totals.due_count}</span>
          </h2>
          <p className="muted">По вашему расписанию повторений.</p>
          <button
            className="btn"
            disabled={!data.totals.due_count}
            onClick={() =>
              launch(
                folders
                  .filter((folder) => folder.due_count > 0)
                  .map((folder) => folder.id),
              )
            }
          >
            Начать повторение
          </button>
          {recent.length > 0 && (
            <>
              <h3>Недавно тренировались</h3>
              {recent.slice(0, 3).map((folder) => (
                <button
                  type="button"
                  className="btn"
                  key={folder.id}
                  onClick={() => navigate(`/folders/${folder.id}`)}
                >
                  {folder.title}
                </button>
              ))}
            </>
          )}
          {interviewId && (
            <button
              type="button"
              className="btn"
              onClick={() => navigate("/interview")}
            >
              Продолжить интервью
            </button>
          )}
          {!resume && !!saved?.session_ids.length && (
            <button
              type="button"
              className="btn"
              onClick={() => navigate("/train")}
            >
              Последняя тренировка
            </button>
          )}
        </section>
      </div>
      {creating && (
        <FolderEditor
          initialTemplate={creating}
          onClose={() => setCreating(null)}
          onSaved={() => {
            setCreating(null);
            void reload();
          }}
        />
      )}
      {importing && (
        <ImportFolder
          onClose={() => setImporting(false)}
          onImported={async (result) => {
            await reload();
            notify(`Импортировано ${result.items_created} материалов.`);
          }}
        />
      )}
    </div>
  );
}
