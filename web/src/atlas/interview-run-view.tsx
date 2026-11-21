import { useState } from "react";
import {
  BookOpen,
  Check,
  ChevronRight,
  RotateCcw,
  Settings,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api, errorText } from "../api";
import type { Material } from "../types";
import type { InterviewSession } from "../interview-types";
import { interviewLevels, interviewProfiles } from "../interview-types";
import { useLibrary } from "../library/context";
import { useLibraryPreferences } from "../library/preferences-context";
import { useAppearance } from "./provider";
import { MaterialEditor } from "../editors";
import { useQuestionScroll } from "../question-scroll";
import { ErrorBox, Modal } from "../ui";
import { MaterialDifficulty } from "./material-difficulty";
import { FocusExperience } from "./focus-experience";

export function InterviewRunView({
  view,
  busy,
  difficultyBusy,
  onDifficulty,
  revealed,
  onFlip,
  onAnswer,
  onUndo,
  onFinish,
  onSetup,
  onDebug,
}: {
  view: InterviewSession;
  busy: boolean;
  difficultyBusy: boolean;
  onDifficulty: (value: boolean) => void;
  revealed: boolean;
  onFlip: () => void;
  onAnswer: (action: string) => void;
  onUndo: () => void;
  onFinish: () => Promise<void>;
  onSetup: () => void;
  onDebug: () => void;
}) {
  const { data } = useLibrary(),
    { preferences } = useLibraryPreferences(),
    { preferences: appearance } = useAppearance();
  const card = view.current,
    graph = view.graph?.state,
    statistics = view.graph?.statistics;
  const questionContainer = useQuestionScroll(card?.id);
  const [browsing, setBrowsing] = useState(false),
    [settings, setSettings] = useState(false),
    [confirm, setConfirm] = useState(false),
    [paused, setPaused] = useState(false);
  const [bankWarningDismissed, setBankWarningDismissed] = useState(false);
  const [editor, setEditor] = useState<Material | null>(null),
    [editBusy, setEditBusy] = useState(false),
    [editError, setEditError] = useState("");
  const folder = data?.folders.find((f) => f.id === card?.folder_id);
  const carouselMode =
    card && preferences.folders[card.folder_id]?.trainingCarousel;
  const carousel =
    carouselMode === "on" ||
    (carouselMode !== "off" && appearance.trainingCarouselEnabled);
  const locked = busy || difficultyBusy || !!editor || paused || editBusy;
  async function edit() {
    if (!card || locked || browsing) return;
    setEditBusy(true);
    setEditError("");
    try {
      setEditor(
        await api<Material>(
          `/folders/${card.folder_id}/materials/${card.material_id}`,
        ),
      );
    } catch (e) {
      setEditError(errorText(e));
    } finally {
      setEditBusy(false);
    }
  }
  return (
    <>
      <header className="page-header interview-header">
        <div className="breadcrumbs">
          Интервью /{" "}
          {graph
            ? interviewProfiles.find(
                ([id]) => id === graph.config.profile,
              )?.[1] || graph.config.profile
            : "Практика"}
        </div>
        <div className="inline-actions">
          <span
            className="counter"
            title={`Показано: ${graph?.questions_asked ?? "—"}. Ответов: ${view.summary.correct + view.summary.wrong}. Лимит вопросов: ${graph?.config.question_limit ?? "—"}.`}
          >
            {graph?.questions_asked ?? "—"} ·{" "}
            {view.summary.correct + view.summary.wrong} ответов
          </span>
          {view.session.status === "active" && (
            <button
              className="btn"
              aria-label="End interview"
              disabled={locked}
              onClick={() => setConfirm(true)}
            >
              Завершить интервью
            </button>
          )}
          <button
            className="btn"
            aria-label="Настройки интервью"
            aria-expanded={settings}
            onClick={() => setSettings(true)}
          >
            <Settings size={17} />
            Настройки
          </button>
        </div>
      </header>
      {card ? (
        <div className="interview-session">
          <div>
            <div className="interview-question" ref={questionContainer}>
              <FocusExperience
                card={card}
                algorithm="interview_graph_v1"
                folder={folder?.title || "Вопросы"}
                shown={revealed}
                flip={onFlip}
                next={() => {}}
                automaticNext={false}
                mode="Interview"
                metaControl={
                  <MaterialDifficulty
                    key={card.id}
                    compact
                    folderId={card.folder_id}
                    materialId={card.material_id}
                    initial={card.difficulty}
                    disabled={locked || browsing}
                    onPending={onDifficulty}
                  />
                }
                busy={locked}
                carousel={carousel}
                onBrowsing={setBrowsing}
                answered={view.summary.correct + view.summary.wrong}
              />
            </div>
            {graph?.config.include_draft && !bankWarningDismissed && (
              <p className="hint fidelity-interview-bank-warning" role="status">
                <span>
                  Проверка банка: включены черновики, эталонные ответы могут
                  быть не заполнены. Практика не меняет SRS.
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Dismiss bank testing warning"
                  onClick={() => setBankWarningDismissed(true)}
                >
                  <X size={18} />
                </button>
              </p>
            )}
            {!graph?.config.include_draft &&
              card.interview_graph?.answer_incomplete && (
                <p className="hint" role="status">
                  Эталонный ответ ещё не заполнен.
                </p>
              )}
            <div className="focus-secondary">
              <button
                type="button"
                className="btn"
                aria-label={revealed ? "Hide Answer" : "Reveal Answer"}
                aria-expanded={revealed}
                disabled={locked || browsing}
                onClick={onFlip}
              >
                <BookOpen size={18} />
                Посмотреть ответ
              </button>
              <button
                type="button"
                className="btn"
                aria-label="Undo last action"
                disabled={locked || !view.undo_actions?.length}
                onClick={onUndo}
              >
                <RotateCcw size={18} />
              </button>
            </div>
            <div className="rating-row">
              <button
                className="btn danger"
                aria-label="Wrong"
                disabled={locked || browsing}
                onClick={() => onAnswer("wrong")}
              >
                <X size={20} />
                Неправильно
              </button>
              <button
                className="btn primary"
                aria-label="Correct"
                disabled={locked || browsing}
                onClick={() => onAnswer("correct")}
              >
                <Check size={20} />
                Правильно
              </button>
            </div>
            <button
              className="btn fidelity-interview-next-root"
              aria-label="Next Root"
              disabled={locked || browsing}
              onClick={() => onAnswer("next_route")}
            >
              <ChevronRight size={20} />
              Следующий root
            </button>
          </div>
          <aside className="panel session-stats">
            <details open>
              <summary>Сессия</summary>
              <dl>
                <div>
                  <dt>Правильно</dt>
                  <dd data-testid="interview-correct">
                    {view.summary.correct}
                  </dd>
                </div>
                <div>
                  <dt>Неправильно</dt>
                  <dd data-testid="interview-wrong">{view.summary.wrong}</dd>
                </div>
                <div>
                  <dt>Пропущено root</dt>
                  <dd data-testid="interview-skipped">
                    {graph?.skipped_root_ids?.length ?? 0}
                  </dd>
                </div>
              </dl>
            </details>
            <p className="hint">
              Самооценка. Переход root не считается ответом.
            </p>
            <details>
              <summary>Ход интервью</summary>
              <dl>
                <div>
                  <dt>Завершено корней</dt>
                  <dd data-testid="completed-roots">
                    {graph?.completed_root_ids?.length ?? 0}
                  </dd>
                </div>
                <div>
                  <dt>Текущий root / глубина</dt>
                  <dd>
                    {graph?.current_root ?? "—"} / {graph?.current_depth ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt>Режим</dt>
                  <dd>
                    {graph?.config.interview_mode}{" "}
                    {graph?.config.interview_mode === "deep"
                      ? graph.config.depth_level
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt>Уровень</dt>
                  <dd>{graph && interviewLevels[graph.config.level - 1]}</dd>
                </div>
                <div>
                  <dt>Тем исследовано</dt>
                  <dd>{graph?.roots_used ?? 0}</dd>
                </div>
                <div>
                  <dt>Максимальная глубина</dt>
                  <dd>{statistics?.max_depth ?? graph?.current_depth ?? 0}</dd>
                </div>
                <div>
                  <dt>Покрыто концепций</dt>
                  <dd>{statistics?.concept_coverage?.length ?? 0}</dd>
                </div>
                <div>
                  <dt>Практических вопросов</dt>
                  <dd>{statistics?.interview_probes ?? 0}</dd>
                </div>
              </dl>
            </details>
          </aside>
        </div>
      ) : (
        <section className="panel summary-card" aria-label="Итоги интервью">
          <span className="large-icon">
            <Check size={32} />
          </span>
          <h2 className="editorial-reveal">
            <span>
              {view.session.status === "active"
                ? "Вопросы закончились"
                : "Занятие завершено"}
            </span>
          </h2>
          <p>Ответов: {view.summary.correct + view.summary.wrong}</p>
          <div className="summary-numbers">
            <span>
              <strong>{view.summary.correct}</strong>Правильно
            </span>
            <span>
              <strong>{view.summary.wrong}</strong>Неправильно
            </span>
            <span>
              <strong>{graph?.skipped_root_ids?.length ?? 0}</strong>Пропущено
              root
            </span>
          </div>
          <p>
            Результаты сохранены в вашем аккаунте. Расписание SRS не изменено.
          </p>
          {!!statistics?.concept_coverage?.length && (
            <details>
              <summary>Покрытие концепций</summary>
              <dl className="summary-list">
                {statistics.concept_coverage.map((c) => (
                  <div key={c.slug}>
                    <dt>{c.slug}</dt>
                    <dd>
                      {c.correct} / {c.asked}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
          <div className="inline-actions">
            <Link className="btn" to="/">
              В библиотеку
            </Link>
            <button
              className="btn"
              aria-label="Undo last action"
              disabled={locked || !view.undo_actions?.length}
              onClick={onUndo}
            >
              <RotateCcw size={16} />
              Отменить последнюю оценку
            </button>
            <button className="btn primary" disabled={locked} onClick={onSetup}>
              Новое занятие
            </button>
          </div>
        </section>
      )}
      {editError && <ErrorBox error={editError} />}
      {settings && (
        <Modal
          fidelity
          title="Настройки интервью"
          onClose={() => setSettings(false)}
        >
          <div className="fidelity-interview-menu">
            <button
              className="btn"
              disabled={!card || locked || browsing}
              onClick={() => {
                setSettings(false);
                void edit();
              }}
            >
              Редактировать текущую карточку
            </button>
            <button className="btn" disabled={locked} onClick={onSetup}>
              Параметры / возобновление
            </button>
            <button
              className="btn"
              disabled={locked}
              onClick={() => {
                setSettings(false);
                setPaused(true);
              }}
            >
              Пауза просмотра
            </button>
            <button
              className="btn"
              onClick={() => {
                setSettings(false);
                onDebug();
              }}
            >
              Graph debug
            </button>
          </div>
        </Modal>
      )}
      {paused && (
        <Modal
          fidelity
          title="Просмотр приостановлен"
          onClose={() => setPaused(false)}
        >
          <div className="layer-body">
            <p>
              Пауза относится к просмотру. Серверная сессия и сохранённые ответы
              остаются в аккаунте.
            </p>
            <button className="btn primary" onClick={() => setPaused(false)}>
              Продолжить
            </button>
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal
          fidelity
          title="Завершить интервью?"
          onClose={() => setConfirm(false)}
        >
          <div className="layer-body">
            <p>
              Сохранённые ответы останутся в аккаунте. Следующий root и
              неправильный ответ учитываются отдельно.
            </p>
          </div>
          <div className="layer-foot">
            <button className="btn" onClick={() => setConfirm(false)}>
              Отмена
            </button>
            <button
              className="btn primary"
              aria-label="Подтвердить завершение"
              onClick={() => {
                setConfirm(false);
                void onFinish();
              }}
            >
              Завершить интервью
            </button>
          </div>
        </Modal>
      )}
      {editor && folder && (
        <MaterialEditor
          folder={folder}
          material={editor}
          topics={folder.topics || []}
          inTraining
          onClose={() => setEditor(null)}
          onSaved={() => setEditor(null)}
        />
      )}
    </>
  );
}
