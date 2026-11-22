import { Check, Clock3, RotateCcw, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { useEffect, useRef } from "react";
import type { CombinedView } from "../types";
import { DateValue } from "../ui";

// Donor Summary composition, with production-owned counters and transitions.
// The server owns the combined session lifecycle. This view sends no finish
// command and keeps the persistent plan and the existing Undo flow intact.
export function FocusSummary({
  view,
  clock,
  busy,
  undoDisabled,
  onUndo,
  onRefresh,
  onNew,
  onResume,
  viewFinished = false,
}: {
  view: CombinedView;
  clock: number;
  busy: boolean;
  undoDisabled: boolean;
  onUndo: () => void;
  onRefresh: (early?: boolean) => void;
  onNew: () => void;
  onResume?: () => void;
  viewFinished?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  const next =
    !view.current &&
    view.next_review_at &&
    new Date(view.next_review_at).getTime();
  return (
    <section className="panel summary-card" aria-label="Итоги тренировки">
      <span className="large-icon">
        <Check size={32} />
      </span>
      <h2 className="editorial-reveal" ref={heading} tabIndex={-1}>
        <span>
          {viewFinished
            ? "Итоги тренировки"
            : view.sessions.length &&
                view.sessions.every((s) => s.session.status === "completed")
              ? "Тренировка завершена"
              : "На сейчас всё"}
        </span>
      </h2>
      {view.empty_reason === "no_matching_materials" && (
        <p>
          В выбранных папках нет доступных материалов. Для формул нужно хотя бы
          одно практическое упражнение.
        </p>
      )}
      <p>Ответов: {view.summary.correct + view.summary.wrong}</p>
      <div className="summary-numbers">
        <span data-summary="correct">
          <strong>{view.summary.correct}</strong>Правильно
        </span>
        <span data-summary="wrong">
          <strong>{view.summary.wrong}</strong>Неправильно
        </span>
        <span data-summary="materials">
          <strong>{view.summary.materials_reviewed}</strong>Материалов повторено
        </span>
      </div>
      {!view.current && view.next_review_at && (
        <p className="focus-next-review">
          <Clock3 size={17} />
          <span>
            Следующее повторение: <DateValue value={view.next_review_at} />
          </span>
        </p>
      )}
      {next && next > clock && next - clock < 3 * 3600000 ? (
        <div className="focus-early-review">
          <p>
            Следующую карточку уже можно повторить досрочно. Это засчитывается
            как обычное повторение.
          </p>
          <button
            className="btn"
            disabled={busy}
            onClick={() => onRefresh(true)}
          >
            <Zap size={18} />
            Повторить досрочно
          </button>
        </div>
      ) : null}
      <p>Ответы сохранены в вашем аккаунте.</p>
      <div className="inline-actions summary-actions">
        <Link className="btn" to="/">
          В библиотеку
        </Link>
        <Link className="btn" to="/statistics">
          Результаты
        </Link>
        <button
          className="btn"
          aria-label="Undo last answer"
          disabled={undoDisabled}
          onClick={onUndo}
        >
          <RotateCcw size={16} />
          Отменить последнюю оценку
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={onResume || (() => onRefresh())}
        >
          {onResume ? "Продолжить тренировку" : "Проверить снова"}
        </button>
        <button className="btn primary" disabled={busy} onClick={onNew}>
          Новое занятие
        </button>
      </div>
    </section>
  );
}
