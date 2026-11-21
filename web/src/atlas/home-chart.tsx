import { useEffect, useRef, useState } from "react";
import { Activity } from "lucide-react";
import type { Statistics, Summary } from "../types";
import { ErrorBox, Spinner } from "../ui";
import { SoftWindText } from "./SoftWindText";
import { focusMotionQuiet as motionQuiet } from "./focus-motion";

// Daily buckets and session totals are real API projections. They cannot be
// expanded into a fabricated sequence of individual answers or timestamps.
export function HomeChart({
  statistics,
  session,
  error,
  onRetry,
}: {
  statistics: Statistics | null;
  session: Summary | null;
  error: string;
  onRetry: () => void;
}) {
  const [period, setPeriod] = useState<"Текущая сессия" | "Сегодня">(
      "Текущая сессия",
    ),
    [selected, setSelected] = useState<number | null>(null);
  const chartHost = useRef<HTMLElement>(null),
    chartAnimations = useRef<Animation[]>([]),
    revealFrame = useRef(0),
    transitionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
      undefined,
    );
  const [changing, setChanging] = useState(false);
  function stopMotion() {
    clearTimeout(transitionTimer.current);
    cancelAnimationFrame(revealFrame.current);
    chartAnimations.current.forEach((animation) => animation.cancel());
    chartAnimations.current = [];
    chartHost.current?.querySelector(".hp-chart-outgoing")?.remove();
  }
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => {
      if (media.matches) {
        stopMotion();
        setChanging(false);
      }
    };
    media.addEventListener("change", change);
    return () => {
      media.removeEventListener("change", change);
      stopMotion();
    };
  }, []);
  function changePeriod(value: typeof period) {
    stopMotion();
    const host = chartHost.current;
    setChanging(!motionQuiet());
    if (host && !motionQuiet()) {
      const old = host.querySelector(".hp-chart")?.cloneNode(true) as
        HTMLElement | undefined;
      if (old) {
        old.classList.add("hp-chart-outgoing");
        old.inert = true;
        old.setAttribute("aria-hidden", "true");
        host.querySelector(".hp-chart")?.append(old);
        const animation = old.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 400,
          fill: "forwards",
        });
        chartAnimations.current.push(animation);
        void animation.finished.then(
          () => old.remove(),
          () => old.remove(),
        );
      }
      revealFrame.current = requestAnimationFrame(() => {
        const svg = host.querySelector(".hp-chart>svg");
        if (svg) {
          const animation = svg.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 400,
          });
          chartAnimations.current.push(animation);
          void animation.finished.catch(() => {});
        }
      });
      transitionTimer.current = setTimeout(() => setChanging(false), 400);
    }
    setPeriod(value);
    setSelected(null);
  }
  const today = statistics?.daily.at(-1);
  const aggregate = period === "Текущая сессия" ? session : today;
  const available = !!aggregate;
  const data = {
    correct: aggregate?.correct ?? 0,
    wrong: aggregate?.wrong ?? 0,
    unique: aggregate?.materials_reviewed ?? 0,
  };
  const points =
    available && data.correct + data.wrong
      ? [
          {
            label: period === "Сегодня" ? today!.date : "Итог сессии",
            correct: data.correct,
            wrong: data.wrong,
          },
        ]
      : [];
  const maximum = Math.max(1, data.correct, data.wrong);
  const x = (i: number) => 20 + (i * 360) / Math.max(1, points.length - 1),
    y = (n: number) => 120 - (n / maximum) * 100;
  const line = (key: "correct" | "wrong") =>
    points
      .map((point, i) => `${i ? "L" : "M"}${x(i)},${y(point[key])}`)
      .join(" ");
  const tooltip = changing || selected === null ? undefined : points[selected];
  return (
    <section
      ref={chartHost}
      className="panel hp-statistics"
      aria-label="Ритм обучения"
    >
      <header>
        <div>
          <span className="hp-eyebrow">РИТМ ОБУЧЕНИЯ</span>
          <h2>
            <SoftWindText>Каждый ответ — шаг вперёд</SoftWindText>
          </h2>
        </div>
        <Activity size={20} />
      </header>
      <div className="segmented" role="group" aria-label="Период Home">
        {(["Текущая сессия", "Сегодня"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={period === value}
            onClick={() => changePeriod(value)}
          >
            {value}
          </button>
        ))}
      </div>
      {error && period !== "Текущая сессия" ? (
        <ErrorBox error={error} retry={onRetry} />
      ) : !statistics && period !== "Текущая сессия" ? (
        <Spinner />
      ) : (
        <>
          <div className="hp-chart">
            <svg
              viewBox="0 0 400 145"
              tabIndex={0}
              role="img"
              aria-label={`Правильных ${data.correct}, неправильных ${data.wrong}. Стрелки выбирают итог графика.`}
              onFocus={() =>
                setSelected(points.length ? points.length - 1 : null)
              }
              onBlur={() => setSelected(null)}
              onKeyDown={(e) => {
                if (
                  points.length &&
                  ["ArrowLeft", "ArrowRight"].includes(e.key)
                ) {
                  e.preventDefault();
                  setSelected((i) =>
                    Math.max(
                      0,
                      Math.min(
                        points.length - 1,
                        (i ?? points.length - 1) +
                          (e.key === "ArrowRight" ? 1 : -1),
                      ),
                    ),
                  );
                }
                if (e.key === "Escape") setSelected(null);
              }}
              onPointerMove={(e) => {
                if (!points.length || changing) return;
                const r = e.currentTarget.getBoundingClientRect();
                setSelected(
                  Math.max(
                    0,
                    Math.min(
                      points.length - 1,
                      Math.round(
                        ((((e.clientX - r.left) / r.width) * 400 - 20) / 360) *
                          (points.length - 1),
                      ),
                    ),
                  ),
                );
              }}
              onPointerLeave={(e) => {
                if (document.activeElement !== e.currentTarget)
                  setSelected(null);
              }}
            >
              {[20, 70, 120].map((value) => (
                <line
                  key={value}
                  x1="20"
                  x2="380"
                  y1={value}
                  y2={value}
                  className="hp-chart-grid"
                />
              ))}
              {!!points.length && (
                <>
                  <path d={line("correct")} className="hp-line correct" />
                  <path d={line("wrong")} className="hp-line wrong" />
                  <circle
                    cx={x(points.length - 1)}
                    cy={y(data.correct)}
                    r="3"
                    className="hp-chart-point"
                  />
                  <circle
                    cx={x(points.length - 1)}
                    cy={y(data.wrong)}
                    r="3"
                    className="hp-chart-point bad"
                  />
                  {tooltip && (
                    <circle
                      cx={x(selected!)}
                      cy={y(tooltip.correct)}
                      r="4"
                      className="hp-chart-point"
                    />
                  )}
                </>
              )}
            </svg>
            {!points.length && (
              <p className="hp-chart-empty">
                {available
                  ? "Пока нет ответов за этот период"
                  : "Итоги сессии доступны в самом занятии"}
              </p>
            )}
          </div>
          <p className="hp-chart-tooltip" aria-live="polite">
            {tooltip
              ? `${tooltip.label} · верно ${tooltip.correct} / неверно ${tooltip.wrong}`
              : period === "Сегодня"
                ? "Итоги дня"
                : "Итоги текущей сессии"}
          </p>
          <div className={`hp-metrics ${changing ? "chart-changing" : ""}`}>
            <span>
              <strong data-home-metric="answers">
                {available ? data.correct + data.wrong : "—"}
              </strong>
              ответов
            </span>
            <span>
              <strong className="hp-good" data-home-metric="correct">
                {available ? data.correct : "—"}
              </strong>
              верно
            </span>
            <span>
              <strong className="hp-bad" data-home-metric="wrong">
                {available ? data.wrong : "—"}
              </strong>
              неверно
            </span>
            <span>
              <strong data-home-metric="materials">
                {available ? data.unique : "—"}
              </strong>
              повторено материалов
            </span>
          </div>
          <div className="hp-legend">
            <span>● Правильные</span>
            <span>● Неправильные</span>
          </div>
        </>
      )}
    </section>
  );
}
