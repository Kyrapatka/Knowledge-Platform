import { useLibraryPreferences } from "./library/preferences-context";
import { createClientUUID } from "./uuid";
import { useQuestionScroll } from "./question-scroll";
import {
  useCallback,
  useId,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Check,
  Layers3,
  RotateCcw,
  Settings,
  X,
  Zap,
} from "lucide-react";
import { api, ApiError, errorText, post, readStored, saveStored } from "./api";
import { useAuth } from "./auth";
import { useLibrary } from "./library/context";
import type { CombinedView, Folder, Material, Source } from "./types";
import { algorithmNames } from "./types";
import { Empty, ErrorBox, Markdown, Modal, Spinner } from "./ui";
import { FolderEditor, MaterialEditor } from "./editors";
import { defaultThreshold, validPool } from "./settings";
import { FocusExperience } from "./atlas/focus-experience";
import { FocusSummary } from "./atlas/focus-summary";
import { MaterialDifficulty } from "./atlas/material-difficulty";
import { useAppearance } from "./atlas/provider";
import { SoftWindText } from "./atlas/SoftWindText";
import { TrainingAudio } from "./atlas/TrainingAudio";
import { FocusContextMenu } from "./atlas/FocusContextMenu";
import {
  TrainingConfigFields,
  revealTrainingInvalid,
} from "./atlas/training-config-fields";
import { TrainingPresets } from "./atlas/training-presets";

import { readSavedTraining } from "./training-state";
export type { SavedTraining } from "./training-state";
type PendingAnswer = {
  sessionId: string;
  body: {
    command_id: string;
    presentation_id: string;
    expected_version: number;
    action: string;
  };
};
export function TrainingSetup({
  initial,
  folders,
  onClose,
}: {
  initial: {
    ids: string[];
    topics?: string[];
    planId?: string;
    materialIDs?: string[];
  };
  folders: Folder[];
  onClose: () => void;
}) {
  if (initial.materialIDs)
    folders = folders.filter((f) => initial.ids.includes(f.id));
  const {
    preferences: display,
    update: updateDisplay,
    storageFailed,
  } = useAppearance();
  const { markTrained } = useLibraryPreferences();
  const starting = useRef(false);
  const { user } = useAuth();
  const { reload } = useLibrary();
  const navigate = useNavigate();
  const [selected, setSelected] = useState(initial.ids);
  const [sources, setSources] = useState<Record<string, Source>>(() =>
    Object.fromEntries(
      folders.map((f) => [
        f.id,
        {
          folder_id: f.id,
          ...(initial.materialIDs ? { material_ids: initial.materialIDs } : {}),
          ...(initial.ids.includes(f.id) && initial.topics
            ? { topics: initial.topics }
            : {}),
          ...(initial.ids.length === 1 &&
          initial.ids[0] === f.id &&
          initial.planId
            ? { plan_id: initial.planId }
            : f.selected_plan
              ? { plan_id: f.selected_plan.id }
              : {
                  algorithm_key: f.training_config.default_algorithm_key,
                  pool_size: f.training_config.pool_size,
                  refill_threshold:
                    f.training_config.refill_threshold ??
                    defaultThreshold(
                      f.training_config.default_algorithm_key,
                      f.training_config.pool_size,
                    ),
                  ...(f.training_config.default_algorithm_key.startsWith(
                    "interview",
                  )
                    ? {
                        horizon_days:
                          f.training_config.default_algorithm_key ===
                          "interview_cram"
                            ? 5
                            : 150,
                      }
                    : {}),
                }),
        },
      ]),
    ),
  );
  const sourceDefaults = useRef(sources);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function update(id: string, patch: Partial<Source>) {
    setSources((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  }
  async function start(e: FormEvent) {
    e.preventDefault();
    if (starting.current) return;
    if (
      selected.some(
        (id) =>
          !sources[id].plan_id &&
          !validPool(sources[id].pool_size!, sources[id].refill_threshold!),
      )
    ) {
      setError(
        "Pool size must be 1–100; refill threshold must be 0 or more and less than pool size.",
      );
      return;
    }
    starting.current = true;
    setBusy(true);
    setError("");
    try {
      const chosen = selected.map((id) => sources[id]);
      const view = await post<CombinedView>("/training/combined", {
        sources: chosen,
      });
      markTrained(chosen.map((source) => source.folder_id));
      const saved = {
        sources: chosen,
        session_ids: view.sessions.map((s) => s.session.id),
      };
      saveStored(`knowledge:training:${user.id}`, saved);
      onClose();
      void reload();
      navigate("/train", { state: { initialView: view } });
    } catch (err) {
      setError(errorText(err));
    } finally {
      starting.current = false;
      setBusy(false);
    }
  }
  const formId = useId();
  const original = useRef(JSON.stringify({ selected, sources }));
  const dirty = original.current !== JSON.stringify({ selected, sources });
  function close() {
    if (
      !busy &&
      (!dirty ||
        window.confirm(
          "Закрыть настройки без запуска тренировки? Несохранённые изменения будут потеряны.",
        ))
    )
      onClose();
  }
  return (
    <Modal
      fidelity
      windTitle
      drawer
      title="Настройки тренировки"
      onClose={close}
      footer={
        <>
          <button type="button" className="btn" disabled={busy} onClick={close}>
            Отмена
          </button>
          <button
            type="submit"
            form={formId}
            className="btn primary"
            aria-label="Start training"
            disabled={busy || !selected.length}
          >
            {busy ? "Подготовка…" : "Начать тренировку"}
          </button>
        </>
      }
    >
      <div className="training-settings-v52">
        <TrainingPresets
          folders={folders}
          selected={selected}
          sources={sources}
          defaultSources={sourceDefaults.current}
          onApply={(next) => {
            setSelected(next.map((source) => source.folder_id));
            setSources((previous) => ({
              ...previous,
              ...Object.fromEntries(
                next.map((source) => [source.folder_id, source]),
              ),
            }));
          }}
        />
        <form
          id={formId}
          onSubmit={start}
          onInvalidCapture={revealTrainingInvalid}
        >
          {initial.materialIDs && (
            <p className="hint">
              Тренировка ограничена выбранными материалами:{" "}
              {initial.materialIDs.length}.
            </p>
          )}
          <fieldset disabled={busy} className="fidelity-training-controls">
            <TrainingConfigFields
              folders={folders}
              selected={selected}
              sources={sources}
              onSelected={setSelected}
              onSource={update}
            />
            <section>
              <h2>Отображение</h2>
              <label className="check">
                <input
                  type="checkbox"
                  checked={display.trainingCarouselEnabled}
                  onChange={(e) =>
                    updateDisplay({
                      ...display,
                      trainingCarouselEnabled: e.target.checked,
                    })
                  }
                />
                Карусель карточек
              </label>
              <p className="hint">
                Настройка отображения сохраняется сразу для этого аккаунта в
                браузере.
              </p>
              {storageFailed && (
                <ErrorBox error="Не удалось сохранить настройки отображения в этом браузере." />
              )}
            </section>
          </fieldset>
          {error && <ErrorBox error={error} />}
          <p className="hint" role="status">
            Выбрано папок: {selected.length}. Всего материалов в них:{" "}
            {folders
              .filter((folder) => selected.includes(folder.id))
              .reduce((count, folder) => count + folder.material_count, 0)}
            . Доступную карточку и расписание определяет сервер.
          </p>
        </form>
      </div>
    </Modal>
  );
}
export function TrainingPage() {
  const [context, setContext] = useState<{ x: number; y: number } | null>(null);
  const [folderSettings, setFolderSettings] = useState(false);
  const { preferences: visual } = useAppearance();
  const { preferences: libraryPreferences } = useLibraryPreferences();
  const [browsing, setBrowsing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [difficultyBusy, setDifficultyBusy] = useState(false);
  const { markTrained } = useLibraryPreferences();
  const visitRecorded = useRef(false);
  const { user } = useAuth();
  const {
    data,
    loading: libraryLoading,
    error: libraryError,
    reload,
    notify,
    launch,
  } = useLibrary();
  const storageKey = `knowledge:training:${user.id}`;
  const pendingKey = `knowledge:pending:${user.id}`;
  const undoKey = `knowledge:undo:${user.id}`;
  const undoPending = useRef(
    readStored<{ command_id: string; event_id: string; session_ids: string[] }>(
      undoKey,
    ),
  );
  const savedRef = useRef(readSavedTraining(storageKey));
  const [view, setView] = useState<CombinedView | null>(null);
  const [busy, setBusy] = useState(true);
  const busyRef = useRef(true);
  const [error, setError] = useState("");
  const [shownCardId, setShownCardId] = useState<string | null>(null);
  const [swipe, setSwipe] = useState("");
  const [clock, setClock] = useState(Date.now());
  const [editor, setEditor] = useState<Material | null>(null);
  const pending = useRef(readStored<PendingAnswer>(pendingKey));
  const earlyCommand = useRef<string | null>(null);
  const [uncertain, setUncertain] = useState(
    !!pending.current || !!undoPending.current,
  );
  const [editBusy, setEditBusy] = useState(false);
  function apply(next: CombinedView) {
    setView(next);
    if (savedRef.current) {
      savedRef.current = {
        ...savedRef.current,
        session_ids: next.sessions.map((s) => s.session.id),
      };
      saveStored(storageKey, savedRef.current);
    }
  }
  async function refresh(early = false) {
    const saved = savedRef.current;
    if (!saved) {
      setBusy(false);
      busyRef.current = false;
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      if (undoPending.current) {
        const restored = await post<CombinedView>(
          "/training/combined/undo",
          undoPending.current,
        );
        apply(restored);
        undoPending.current = null;
        saveStored(undoKey, null);
        setUncertain(false);
        setShownCardId(null);
        setShowSummary(false);
        return;
      }
      if (early && !earlyCommand.current)
        earlyCommand.current = createClientUUID();
      if (pending.current) {
        await post(
          `/training/sessions/${pending.current.sessionId}/actions`,
          pending.current.body,
        );
        pending.current = null;
        saveStored(pendingKey, null);
        setUncertain(false);
      }
      const next = saved.session_ids.length
        ? await post<CombinedView>("/training/combined/current", {
            session_ids: saved.session_ids,
            review_early: early,
            ...(early ? { command_id: earlyCommand.current } : {}),
          })
        : await post<CombinedView>("/training/combined", {
            sources: saved.sources,
          });
      apply(next);
      if (!visitRecorded.current) {
        markTrained(saved.sources.map((source) => source.folder_id));
        visitRecorded.current = true;
      }
      earlyCommand.current = null;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        undoPending.current = null;
        saveStored(undoKey, null);
        pending.current = null;
        saveStored(pendingKey, null);
        setUncertain(false);
        savedRef.current = { ...saved, session_ids: [] };
        saveStored(storageKey, savedRef.current);
        setError(
          "This training changed in another tab. Refresh to load its current state.",
        );
      } else setError(errorText(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
    return () => {
      void reload();
    };
  }, []);
  const current = view?.current;
  const card = current?.presentation;
  const questionContainer = useQuestionScroll(
    current?.algorithm_key.startsWith("interview_") ? card?.id : undefined,
  );
  // A new presentation starts on its question in the very first render.
  const shown = !!card && shownCardId === card.id;
  function flip() {
    if (card && !showSummary)
      setShownCardId((id) => (id === card.id ? null : card.id));
  }
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  async function answer(action: string, automatic = false) {
    if (
      !current ||
      !card ||
      busyRef.current ||
      difficultyBusy ||
      browsing ||
      editBusy ||
      context ||
      folderSettings ||
      editor ||
      paused ||
      showSummary ||
      uncertain ||
      error
    )
      return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const command = pending.current || {
        sessionId: current.session_id,
        body: {
          command_id: createClientUUID(),
          presentation_id: card.id,
          expected_version: card.progress_version,
          action,
        },
      };
      pending.current = command;
      saveStored(pendingKey, command);
      await post(
        `/training/sessions/${command.sessionId}/actions`,
        command.body,
      );
      pending.current = null;
      saveStored(pendingKey, null);
      setUncertain(false);
      if (automatic) notify("Помню · засчитано автоматически");
      const next = await post<CombinedView>("/training/combined/current", {
        session_ids: savedRef.current!.session_ids,
      });
      setSwipe(action);
      await new Promise((resolve) =>
        window.setTimeout(
          resolve,
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? 0
            : 260,
        ),
      );
      apply(next);
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        pending.current = null;
        saveStored(pendingKey, null);
        setUncertain(false);
        setError(
          e.status === 409
            ? "This card changed elsewhere. Refresh to continue with the current card."
            : errorText(e),
        );
      } else if (!pending.current) {
        setUncertain(false);
        setError(errorText(e));
      } else {
        setUncertain(true);
        setError(
          "Your connection was interrupted. Retry to safely confirm this answer.",
        );
      }
    } finally {
      setSwipe("");
      busyRef.current = false;
      setBusy(false);
    }
  }
  async function undo() {
    if (busyRef.current || !view?.undo_actions?.length || !savedRef.current)
      return;
    try {
      undoPending.current = {
        command_id: createClientUUID(),
        event_id: view.undo_actions[0],
        session_ids: savedRef.current.session_ids,
      };
      saveStored(undoKey, undoPending.current);
      setUncertain(true);
      await refresh();
    } catch (err) {
      setError(errorText(err));
    }
  }
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (
        !visual.hotkeys ||
        paused ||
        showSummary ||
        difficultyBusy ||
        browsing ||
        editBusy ||
        context ||
        folderSettings ||
        e.repeat ||
        busyRef.current ||
        editor ||
        uncertain ||
        error ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target instanceof HTMLElement &&
          e.target.closest(
            "input, textarea, select, [contenteditable], dialog",
          ))
      )
        return;
      if (e.code === "Space" && card) {
        if (
          e.target instanceof HTMLElement &&
          e.target.closest("button, a, [role=button]")
        )
          return;
        e.preventDefault();
        flip();
      } else if (card && (e.key === "1" || e.key === "2")) {
        e.preventDefault();
        void answer(e.key === "1" ? "wrong" : "correct");
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [
    shown,
    card,
    current,
    editor,
    uncertain,
    error,
    paused,
    showSummary,
    difficultyBusy,
    browsing,
    editBusy,
    context,

    folderSettings,
    visual.hotkeys,
  ]);
  useEffect(() => {
    let last = Date.now();
    function focus() {
      if (Date.now() - last > 60000 && !busyRef.current && !editor)
        void refresh();
      last = Date.now();
    }
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, [editor]);
  async function edit() {
    if (!card) return;
    setEditBusy(true);
    try {
      setEditor(
        await api<Material>(
          `/folders/${card.folder_id}/materials/${card.material_id}`,
        ),
      );
    } catch (e) {
      notify(errorText(e));
    } finally {
      setEditBusy(false);
    }
  }
  async function skipRehab() {
    if (!card || !current || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await post(
        `/training/sessions/${current.session_id}/materials/${card.material_id}/skip-rehab`,
        {
          command_id: createClientUUID(),
          expected_version: card.progress_version,
        },
      );
      await refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const folder = data?.folders.find((f) => f.id === card?.folder_id);
  const hiddenContext = ["independent", "mixed", "maintenance"].includes(
    card?.practice_mode || "",
  );
  const folderLabel = hiddenContext
    ? "Практика формул"
    : folder?.title || "Папка";
  const carouselMode = card
    ? libraryPreferences.folders[card.folder_id]?.trainingCarousel
    : undefined;
  const carousel =
    carouselMode === "on" ||
    (carouselMode !== "off" && visual.trainingCarouselEnabled);
  function openSettings() {
    launch(
      savedRef.current?.sources.map((source) => source.folder_id) ||
        data?.folders.map((folder) => folder.id) ||
        [],
    );
  }
  function finishView() {
    if (!view || busyRef.current || uncertain || difficultyBusy || editBusy)
      return;
    setShownCardId(null);
    setContext(null);
    setPaused(false);
    setBrowsing(false);
    setShowSummary(true);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }
  function resumeView() {
    if (busyRef.current || uncertain) return;
    setShowSummary(false);
    setShownCardId(null);
    void refresh();
  }
  return (
    <div className="atlas-library-fidelity atlas-focus-fidelity">
      {libraryError && <ErrorBox error={libraryError} retry={reload} />}
      <header className="page-header">
        <div>
          <div className="breadcrumbs">
            Тренировка / {card ? folderLabel : "Focus"}
          </div>
          <div className="training-heading-controls">
            <h1 className="training-focus-title">
              <Link
                className="training-return"
                to="/"
                aria-label="Back to library"
              >
                <span aria-hidden="true">←</span>
                <SoftWindText>Библиотека</SoftWindText>
              </Link>
            </h1>
            {savedRef.current && card && !showSummary && (
              <button
                className="btn focus-finish"
                onClick={finishView}
                disabled={busy || uncertain || difficultyBusy || editBusy}
              >
                Завершить
              </button>
            )}
            {card && !showSummary && (
              <MaterialDifficulty
                key={card.id}
                segmented
                folderId={card.folder_id}
                materialId={card.material_id}
                initial={card.difficulty}
                disabled={busy || uncertain || browsing || paused}
                onPending={setDifficultyBusy}
              />
            )}
          </div>
          {!savedRef.current && <h2>Немного практики каждый день</h2>}
        </div>
        <div className="inline-actions">
          {card && !showSummary && (
            <>
              <button
                className="btn"
                aria-label="Edit current material"
                onClick={edit}
                disabled={editBusy || busy || uncertain || browsing}
              >
                {editBusy ? "Открытие…" : "Редактировать"}
              </button>
              <button
                className="btn"
                disabled={busy || uncertain}
                aria-label="Действия текущего материала"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setContext({ x: rect.left, y: rect.bottom + 6 });
                }}
              >
                •••
              </button>
            </>
          )}
          {card && !showSummary && (
            <TrainingAudio
              question={card.question.map((f) => f.value).join(". ")}
              lang={
                current?.algorithm_key.startsWith("english_") &&
                card.direction !== "native"
                  ? "en-US"
                  : "ru-RU"
              }
            />
          )}
          <button className="btn" onClick={openSettings}>
            <Settings size={17} />
            Настройки тренировки
          </button>
        </div>
      </header>
      <div className="focus-content" ref={questionContainer}>
        {!savedRef.current && libraryLoading ? (
          <Spinner />
        ) : !savedRef.current ? (
          <div className="panel practice-welcome">
            <span className="large-icon">
              <Layers3 size={30} />
            </span>
            <h2>Понимать. Вспоминать. Применять.</h2>
            <p>
              Выберите папки и начните Focus-тренировку.
              <br />
              Один вопрос, спокойный ритм, ваш честный ответ.
            </p>
            <button
              className="btn primary"
              disabled={!data?.folders.length}
              onClick={openSettings}
            >
              <Zap size={18} />
              Начать тренировку
            </button>
            <p className="hint">
              Ответы и прогресс сохраняются в вашем аккаунте.
            </p>
            {!data?.folders.length && (
              <Link className="btn" to="/">
                Создать первую папку
              </Link>
            )}
          </div>
        ) : !view && busy ? (
          <Spinner label="Bringing your knowledge into focus…" />
        ) : (
          <>
            {error && <ErrorBox error={error} retry={() => refresh()} />}
            {card && current && !showSummary ? (
              <div
                className="focus-page"
                data-testid="focus"
                data-difficulty={card.difficulty}
                data-swipe={swipe}
                onContextMenu={(e) => {
                  if ((e.target as Element).closest(".slot-current")) {
                    e.preventDefault();
                    setContext({ x: e.clientX, y: e.clientY });
                  }
                }}
              >
                <FocusExperience
                  card={card}
                  algorithm={current.algorithm_key}
                  folder={folderLabel}
                  shown={shown}
                  flip={flip}
                  next={() => {
                    if (shown) void answer("correct", true);
                  }}
                  busy={
                    busy ||
                    difficultyBusy ||
                    paused ||
                    uncertain ||
                    !!error ||
                    !!editor
                  }
                  carousel={carousel}
                  onBrowsing={setBrowsing}
                  answered={view.summary.correct + view.summary.wrong}
                />
                <div className="focus-toolbar focus-toolbar-bottom">
                  <div className="inline-actions">
                    <button
                      className="btn"
                      aria-label="Undo last answer"
                      title="Отменить последний ответ"
                      disabled={
                        busy ||
                        uncertain ||
                        !!error ||
                        !view.undo_actions?.length
                      }
                      onClick={undo}
                    >
                      <RotateCcw size={17} />
                    </button>
                    {(card.kind === "rehab" || card.kind === "extra") && (
                      <button
                        className="btn"
                        disabled={busy || uncertain || browsing || !!error}
                        onClick={skipRehab}
                      >
                        Skip rehab
                      </button>
                    )}
                  </div>
                </div>
                <div className="rating-row">
                  <button
                    className="btn"
                    aria-label="Wrong"
                    disabled={
                      busy ||
                      difficultyBusy ||
                      paused ||
                      uncertain ||
                      !!error ||
                      browsing
                    }
                    onClick={() => void answer("wrong")}
                  >
                    <X size={20} />
                    Не помню
                  </button>
                  <button
                    className="btn primary"
                    aria-label="Correct"
                    disabled={
                      busy ||
                      difficultyBusy ||
                      paused ||
                      uncertain ||
                      !!error ||
                      browsing
                    }
                    onClick={() => void answer("correct")}
                  >
                    <Check size={20} />
                    Помню
                  </button>
                </div>
                <p className="hint text-center" role="status">
                  {busy
                    ? "Сохранение…"
                    : uncertain
                      ? "Ожидается подтверждение ответа"
                      : browsing
                        ? "История просмотра. Для изменения последней оценки используйте отмену ответа."
                        : "Раскройте ответ и нажмите «Вперёд», чтобы засчитать «Помню»."}
                </p>
              </div>
            ) : (
              view && (
                <FocusSummary
                  view={view}
                  viewFinished={showSummary}
                  clock={clock}
                  busy={busy}
                  undoDisabled={
                    busy || uncertain || !!error || !view.undo_actions?.length
                  }
                  onUndo={undo}
                  onRefresh={(early) => void refresh(early)}
                  onNew={openSettings}
                  onResume={showSummary && current ? resumeView : undefined}
                />
              )
            )}
          </>
        )}
      </div>
      {context && (
        <FocusContextMenu
          anchor={context}
          onClose={() => setContext(null)}
          onEdit={() => void edit()}
          onSettings={openSettings}
          onFolder={() => setFolderSettings(true)}
          onPause={() => setPaused(true)}
          writable={!busy && !uncertain && !browsing}
        />
      )}
      {folderSettings && folder && (
        <FolderEditor
          folder={folder}
          onClose={() => setFolderSettings(false)}
          onSaved={() => {
            setFolderSettings(false);
            void reload();
          }}
        />
      )}
      {paused && (
        <Modal
          fidelity
          title="Просмотр приостановлен"
          onClose={() => setPaused(false)}
        >
          <div className="fidelity-secondary-form">
            <p>
              Пауза скрывает карточку в этой вкладке. Серверное расписание
              продолжает действовать.
            </p>
            <button className="btn primary" onClick={() => setPaused(false)}>
              Продолжить просмотр
            </button>
            <Link className="button" to="/training">
              Выбрать источники
            </Link>
          </div>
        </Modal>
      )}
      {editor && folder && (
        <MaterialEditor
          folder={folder}
          material={editor}
          topics={folder.topics}
          inTraining
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            notify("Saved. Your changes will appear on the next presentation.");
            void reload();
          }}
        />
      )}
    </div>
  );
}
