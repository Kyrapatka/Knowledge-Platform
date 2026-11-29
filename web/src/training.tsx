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
import type {
  CombinedView,
  Folder,
  Material,
  Presentation,
  Source,
  TrainingPoolPreview,
} from "./types";
import { algorithmNames } from "./types";
import { Empty, ErrorBox, Markdown, Modal, Spinner } from "./ui";
import { FolderEditor, MaterialEditor } from "./editors";
import { defaultThreshold, validPool } from "./settings";
import { FocusExperience } from "./atlas/focus-experience";
import { FocusSummary } from "./atlas/focus-summary";
import { FocusMaterialDifficulty } from "./atlas/material-difficulty";
import { useAppearance } from "./atlas/provider";
import { SoftWindText } from "./atlas/SoftWindText";
import { TrainingAudio } from "./atlas/TrainingAudio";
import { FocusContextMenu } from "./atlas/FocusContextMenu";
import {
  TrainingConfigFields,
  revealTrainingInvalid,
} from "./atlas/training-config-fields";
import { TrainingPresets } from "./atlas/training-presets";

import {
  readSavedTraining,
  rememberAnswer,
  type AnswerReceipt,
} from "./training-state";
export type { SavedTraining } from "./training-state";
type PendingAnswer = {
  automatic?: boolean;
  folderId?: string;
  sessionId: string;
  body: {
    command_id: string;
    presentation_id: string;
    expected_version: number;
    action: string;
    pool_preview?: boolean;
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
    sources?: Source[];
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
  const { reload, launch } = useLibrary();
  const navigate = useNavigate();
  const [selected, setSelected] = useState(initial.ids);
  const [sources, setSources] = useState<Record<string, Source>>(() =>
    Object.fromEntries(
      folders.map((f) => {
        const stored = initial.sources?.find(
          (source) => source.folder_id === f.id,
        );
        const preset = f.training_config;
        const algorithm = stored?.algorithm_key ?? preset.default_algorithm_key;
        const pool = stored?.pool_size ?? preset.pool_size;
        const plan =
          stored?.plan_id ??
          (initial.ids.length === 1 && initial.ids[0] === f.id
            ? initial.planId
            : undefined) ??
          (!stored ||
          [
            stored.algorithm_key,
            stored.pool_size,
            stored.refill_threshold,
            stored.horizon_days,
          ].every((v) => v === undefined)
            ? f.selected_plan?.id
            : undefined);
        return [
          f.id,
          {
            folder_id: f.id,
            ...(initial.materialIDs
              ? { material_ids: initial.materialIDs }
              : {}),
            ...(initial.ids.includes(f.id) && initial.topics
              ? { topics: initial.topics }
              : {}),
            ...(plan
              ? { plan_id: plan }
              : {
                  algorithm_key: algorithm,
                  pool_size: pool,
                  refill_threshold: Math.min(
                    pool - 1,
                    preset.refill_threshold ??
                      defaultThreshold(algorithm, pool),
                  ),
                  ...(algorithm.startsWith("interview")
                    ? { horizon_days: algorithm === "interview_cram" ? 5 : 150 }
                    : {}),
                }),
            ...stored,
          },
        ];
      }),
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
        completed:
          view.sessions.length > 0 &&
          view.sessions.every((s) => s.session.status === "completed"),
      };
      saveStored(`knowledge:last-training:${user.id}`, chosen);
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
          {error && initial.sources && (
            <button type="button" className="btn" onClick={() => launch([])}>
              Выбрать папки заново
            </button>
          )}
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
  const [audioHost, setAudioHost] = useState<HTMLDivElement | null>(null);
  const [context, setContext] = useState<{ x: number; y: number } | null>(null);
  const [mobileFocus, setMobileFocus] = useState(
    () => window.matchMedia("(max-width: 700px)").matches,
  );
  useEffect(() => {
    const viewport = window.matchMedia("(max-width: 700px)");
    const update = () => setMobileFocus(viewport.matches);
    viewport.addEventListener("change", update);
    update();
    return () => viewport.removeEventListener("change", update);
  }, []);
  const [folderSettings, setFolderSettings] = useState<Folder | null>(null);
  const { preferences: visual } = useAppearance();
  const { preferences: libraryPreferences } = useLibraryPreferences();
  const [browseSelection, setBrowseSelection] = useState<
    Presentation | TrainingPoolPreview | null
  >(null);
  const browsing = browseSelection !== null;
  const previewSelection =
    browseSelection && "session_id" in browseSelection
      ? browseSelection
      : undefined;
  const browsingHistory = browsing && !previewSelection;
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
  const [autoCredit, setAutoCredit] = useState<string | null>(null);
  useEffect(() => {
    if (!autoCredit) return;
    const timer = window.setTimeout(() => setAutoCredit(null), 2000);
    return () => window.clearTimeout(timer);
  }, [autoCredit]);
  const [clock, setClock] = useState(Date.now());
  const [editor, setEditor] = useState<Material | null>(null);
  const pending = useRef(readStored<PendingAnswer>(pendingKey));
  const earlyCommand = useRef<string | null>(null);
  const [uncertain, setUncertain] = useState(
    !!pending.current || !!undoPending.current,
  );
  const [editBusy, setEditBusy] = useState(false);
  const mounted = useRef(false);
  function apply(next: CombinedView) {
    if (!mounted.current) return;
    setView(next);
    if (savedRef.current) {
      savedRef.current = {
        ...savedRef.current,
        session_ids: next.sessions.map((s) => s.session.id),
        completed:
          next.sessions.length > 0 &&
          next.sessions.every((s) => s.session.status === "completed"),
      };
      saveStored(storageKey, savedRef.current);
    }
  }
  async function confirmAnswer(command: PendingAnswer) {
    const receipt = await post<AnswerReceipt>(
      `/training/sessions/${command.sessionId}/actions`,
      command.body,
    );
    if (
      !(await rememberAnswer(user.id, command.folderId, command.body, receipt))
    )
      notify(
        "Ответ сохранён. Не удалось обновить недавние папки в этом браузере.",
      );
    if (
      readStored<PendingAnswer>(pendingKey)?.body?.command_id ===
      command.body.command_id
    )
      saveStored(pendingKey, null);
    if (!mounted.current) return;
    if (command.automatic) setAutoCredit(command.body.command_id);
    pending.current = null;
    setUncertain(false);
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
        await confirmAnswer(pending.current);
      }
      if (!mounted.current) return;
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
      if (!mounted.current) return;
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
      } else if (
        e instanceof ApiError &&
        [400, 403, 404].includes(e.status) &&
        !pending.current &&
        !undoPending.current
      ) {
        savedRef.current = null;
        saveStored(storageKey, null);
        notify(
          "Сохранённая тренировка недоступна. Выберите папки для нового занятия.",
        );
        launch([]);
      } else setError(errorText(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
      void reload();
    };
  }, []);
  const current = view?.current;
  const card = current?.presentation;
  const displayedCard = browseSelection ?? card;
  const displayedFolder = data?.folders.find(
    (f) => f.id === displayedCard?.folder_id,
  );
  const editorFolder = data?.folders.find((f) => f.id === editor?.folder_id);
  const canEditDisplayed =
    !!displayedFolder &&
    !busy &&
    !uncertain &&
    !editBusy &&
    !difficultyBusy &&
    !paused &&
    !error;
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
  async function answer(
    action: string,
    automatic = false,
    preview = previewSelection,
  ) {
    if (
      !current ||
      !card ||
      busyRef.current ||
      difficultyBusy ||
      (browsing && !preview) ||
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
        sessionId: preview?.session_id ?? current.session_id,
        folderId: preview?.folder_id ?? card.folder_id,
        automatic,
        body: {
          command_id: createClientUUID(),
          presentation_id: preview?.id ?? card.id,
          expected_version: preview?.progress_version ?? card.progress_version,
          action,
          ...(preview ? { pool_preview: true } : {}),
        },
      };
      pending.current = command;
      saveStored(pendingKey, command);
      await confirmAnswer(command);
      if (!mounted.current) return;
      const next = await post<CombinedView>("/training/combined/current", {
        session_ids: savedRef.current!.session_ids,
      });
      if (!mounted.current) return;
      apply(next);
    } catch (e) {
      if (!mounted.current) return;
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
      busyRef.current = false;
      setBusy(false);
    }
  }
  async function undo() {
    if (
      undoDisabled ||
      busyRef.current ||
      !view?.undo_actions?.length ||
      !savedRef.current
    )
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
        browsingHistory ||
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
      if (e.code === "Space" && card && !browsing) {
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
    browseSelection,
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
    if (!displayedCard || !canEditDisplayed || busyRef.current) return;
    setEditBusy(true);
    try {
      setEditor(
        await api<Material>(
          `/folders/${displayedCard.folder_id}/materials/${displayedCard.material_id}`,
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
    setBrowseSelection(null);
    setShowSummary(true);
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }
  function resumeView() {
    if (busyRef.current || uncertain) return;
    setShowSummary(false);
    setShownCardId(null);
    void refresh();
  }
  const activeFocus = !!(card && current && !showSummary);
  const compactFocus = activeFocus && mobileFocus;
  const undoDisabled =
    busy || uncertain || !!error || !view?.undo_actions?.length;
  const materialActions = (
    <button
      className="btn focus-material-actions"
      disabled={busy || uncertain}
      aria-label="Действия текущего материала"
      aria-haspopup="menu"
      aria-expanded={!!context}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setContext({ x: rect.left, y: rect.bottom + 6 });
      }}
    >
      •••
    </button>
  );
  const settings = (
    <button
      className="btn focus-settings-trigger"
      aria-label="Настройки тренировки"
      onClick={openSettings}
    >
      <Settings size={compactFocus ? 22 : 17} aria-hidden="true" />
      {!compactFocus && "Настройки тренировки"}
    </button>
  );
  const canSkipRehab = card?.kind === "rehab" || card?.kind === "extra";
  const reviewActions = card && view && (
    <div className="inline-actions">
      <button
        className="btn"
        aria-label="Undo last answer"
        title={`Отменить последний ответ · осталось ${view.undo_actions?.length ?? 0}`}
        disabled={undoDisabled}
        onClick={undo}
      >
        <RotateCcw size={17} />
        Отмена
      </button>
      {canSkipRehab && (
        <button
          className="btn"
          disabled={busy || uncertain || browsing || !!error}
          onClick={skipRehab}
        >
          Skip rehab
        </button>
      )}
    </div>
  );
  return (
    <div className="atlas-library-fidelity atlas-focus-fidelity">
      {libraryError && <ErrorBox error={libraryError} retry={reload} />}
      <header
        className={`page-header${compactFocus ? " focus-mobile-header" : ""}`}
      >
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
                {compactFocus ? (
                  <span className="focus-return-label">Библиотека</span>
                ) : (
                  <SoftWindText>Библиотека</SoftWindText>
                )}
              </Link>
            </h1>
            {activeFocus && materialActions}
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
              <FocusMaterialDifficulty
                key={card.id}
                folderId={card.folder_id}
                materialId={card.material_id}
                initial={card.difficulty}
                disabled={busy || uncertain || browsing || paused}
                onPending={setDifficultyBusy}
              />
            )}
            {compactFocus && settings}
          </div>
          {!savedRef.current && <h2>Немного практики каждый день</h2>}
        </div>
        {!compactFocus && (
          <div className="inline-actions">
            {card && !showSummary && (
              <>
                <button
                  className="btn"
                  aria-label="Edit current material"
                  onClick={edit}
                  disabled={!canEditDisplayed}
                >
                  {editBusy ? "Открытие…" : "Редактировать"}
                </button>
              </>
            )}
            {activeFocus && (
              <div className="focus-desktop-audio" ref={setAudioHost} />
            )}
            {settings}
          </div>
        )}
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
                onContextMenu={(e) => {
                  if ((e.target as Element).closest(".slot-current")) {
                    e.preventDefault();
                    setContext({ x: e.clientX, y: e.clientY });
                  }
                }}
              >
                <FocusExperience
                  key={view.sessions
                    .map(({ session }) => session.id)
                    .sort()
                    .join(":")}
                  card={card}
                  algorithm={current.algorithm_key}
                  folder={folderLabel}
                  shown={shown}
                  flip={flip}
                  next={(preview) => void answer("correct", true, preview)}
                  undo={
                    carousel
                      ? {
                          disabled: undoDisabled,
                          remaining: view.undo_actions?.length ?? 0,
                          onUndo: undo,
                        }
                      : undefined
                  }
                  busy={
                    busy ||
                    difficultyBusy ||
                    paused ||
                    uncertain ||
                    editBusy ||
                    !!context ||
                    !!folderSettings ||
                    !!error ||
                    !!editor
                  }
                  carousel={carousel}
                  previews={view.pool_previews?.map((preview) => ({
                    ...preview,
                    algorithm:
                      view.sessions.find(
                        ({ session }) => session.id === preview.session_id,
                      )?.plan.algorithm_key ?? current.algorithm_key,
                    folder:
                      data?.folders.find(
                        (item) => item.id === preview.folder_id,
                      )?.title || "Папка",
                  }))}
                  onBrowsing={(value, displayed) =>
                    setBrowseSelection(value ? (displayed ?? null) : null)
                  }
                  answered={view.summary.correct + view.summary.wrong}
                  desktopAudioHost={compactFocus ? null : audioHost}
                  cardAudio={({ card: playing, algorithm, revealed }) => {
                    const fields = revealed ? playing.answer : playing.question;
                    const english = algorithm.startsWith("english_");
                    const foreign = fields.find(
                      (field) => field.key === "foreign",
                    )?.value;
                    const direction =
                      playing.direction ??
                      (playing.question[0]?.key === "native"
                        ? "native"
                        : "foreign");
                    const speaksForeign =
                      english &&
                      (revealed
                        ? direction === "native"
                        : direction === "foreign");
                    const text =
                      (speaksForeign && (foreign || playing.foreign_word)) ||
                      fields
                        .filter((field) => field.key !== "example")
                        .map((field) => field.value)
                        .join(". ");
                    return (
                      <TrainingAudio
                        key={playing.id}
                        question={text}
                        lang={speaksForeign ? "en-US" : "ru-RU"}
                      />
                    );
                  }}
                  navActions={compactFocus ? reviewActions : undefined}
                />
                {!compactFocus && (
                  <div className="focus-toolbar focus-toolbar-bottom">
                    {reviewActions}
                  </div>
                )}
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
                      browsingHistory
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
                      browsingHistory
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
                      : browsingHistory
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
                  undoDisabled={undoDisabled}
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
      <div className="focus-credit-toast" role="status">
        {autoCredit && (
          <span>
            <Check size={15} aria-hidden="true" /> Помню · зачтено
          </span>
        )}
      </div>
      {context && (
        <FocusContextMenu
          anchor={context}
          onClose={() => setContext(null)}
          onEdit={() => void edit()}
          onSettings={openSettings}
          onFolder={() => {
            if (canEditDisplayed) setFolderSettings(displayedFolder ?? null);
          }}
          onPause={() => setPaused(true)}
          writable={canEditDisplayed}
        />
      )}
      {folderSettings && (
        <FolderEditor
          folder={folderSettings}
          onClose={() => setFolderSettings(null)}
          onSaved={() => {
            setFolderSettings(null);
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
      {editor && editorFolder && (
        <MaterialEditor
          folder={editorFolder}
          material={editor}
          topics={editorFolder.topics}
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
