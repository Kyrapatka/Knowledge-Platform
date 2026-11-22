import {
  useState,
  useRef,
  useEffect,
  useMemo,
  useId,
  useLayoutEffect,
} from "react";
import type { Statistics } from "../types";
export type Period = {
  start: string;
  end: string;
  label: string;
  incomplete: boolean;
};
const DAY = 86400000,
  stamp = (s: string) => Date.parse(s + "T00:00:00Z"),
  iso = (n: number) => new Date(n).toISOString().slice(0, 10);
export function periods(
  mode: string,
  now = new Date(),
  timezone = "Europe/Moscow",
  anchorDay?: string,
): Period[] {
  let day = now.toISOString().slice(0, 10);
  try {
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const part = (type: string) => parts.find((p) => p.type === type)?.value;
    day = `${part("year")}-${part("month")}-${part("day")}`;
  } catch {
    /* Server daily dates remain authoritative for an unknown zone. */
  }
  const today = stamp(anchorDay || day);
  return Array.from(
    {
      length:
        mode === "Дни" ? 14 : mode === "Недели" ? 8 : mode === "Месяцы" ? 6 : 3,
    },
    (_, i) => {
      let start = today,
        end = today + DAY;
      if (mode === "Дни") {
        start = today - i * DAY;
        end = start + DAY;
      } else if (mode === "Недели") {
        const weekday = (new Date(today).getUTCDay() + 6) % 7;
        start = today - (weekday + i * 7) * DAY;
        end = start + 7 * DAY;
      } else if (mode === "Месяцы") {
        const d = new Date(today);
        start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1);
        end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i + 1, 1);
      } else {
        end = today + DAY - i * 90 * DAY;
        start = end - 90 * DAY;
      }
      return {
        start: iso(start),
        end: iso(end),
        label: iso(start) + " — " + iso(end - DAY),
        incomplete: end > today,
      };
    },
  ).reverse();
}
// Presentation aggregation only: counts are additive, distinct materials are not.
function aggregate(days: Statistics["daily"], period: Period) {
  const list = days.filter(
    (day) => day.date >= period.start && day.date < period.end,
  );
  const attempts = list.reduce((n, day) => n + day.answers, 0);
  const correct = list.reduce((n, day) => n + day.correct, 0);
  const active = list.filter((day) => day.answers > 0);
  return {
    attempts,
    correct,
    wrong: attempts - correct,
    promotions: list.reduce((n, day) => n + day.stage_promotions, 0),
    unique: active.length <= 1 ? active[0]?.materials_reviewed || 0 : null,
    sessions: active.length <= 1 ? active[0]?.sessions || 0 : null,
    accuracy: attempts ? Math.round((correct / attempts) * 100) : null,
  };
}
export function StatisticsPeriods({ statistics }: { statistics: Statistics }) {
  const [mode, setMode] = useState("Дни"),
    [index, setIndex] = useState(13),
    [details, setDetails] = useState<string | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(13);
  const [height, setHeight] = useState<number>();
  const infoId = useId();
  const [infoPosition, setInfoPosition] = useState({ left: 8, top: 80 });
  let timezoneKnown = false;
  try {
    timezoneKnown =
      !!statistics.timezone &&
      !!new Intl.DateTimeFormat("ru-RU", {
        timeZone: statistics.timezone,
      }).resolvedOptions().timeZone;
  } catch {
    /* Explain missing server timezone without inventing a zone. */
  }
  const layoutWidth = useRef(0);
  const resizing = useRef(false);
  const indexRef = useRef(index);
  indexRef.current = index;
  const list = useMemo(
    () =>
      periods(
        mode,
        new Date(),
        statistics.timezone,
        statistics.daily.at(-1)?.date,
      ),
    [mode, statistics],
  );
  const dataByPeriod = useMemo(
    () => list.map((period) => aggregate(statistics.daily, period)),
    [statistics, list],
  );
  useLayoutEffect(() => {
    const card = track.current?.querySelector<HTMLElement>(
      ".period-card.current",
    );
    if (!card) return;
    const measure = () => setHeight(card.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, [index, details, mode, statistics]);
  const move = (i: number) => {
    i = Math.min(list.length - 1, Math.max(0, i));
    track.current?.scrollTo({
      left:
        i * ((track.current.firstElementChild as HTMLElement)?.offsetWidth + 8),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };
  useEffect(() => {
    if (track.current)
      track.current.scrollLeft =
        (list.length - 1) *
        ((track.current.firstElementChild as HTMLElement)?.offsetWidth + 8);
  }, [mode]);
  useEffect(() => {
    const node = track.current;
    if (!node) return;
    layoutWidth.current = node.clientWidth;
    let frame = 0;
    let target = indexRef.current;
    const resize = () => {
      if (!resizing.current) target = indexRef.current;
      resizing.current = true;
      layoutWidth.current = node.clientWidth;
      node.style.scrollSnapType = "none";
      cancelAnimationFrame(frame);
      const align = () =>
        node.scrollTo({
          left:
            target * ((node.firstElementChild as HTMLElement)?.offsetWidth + 8),
          behavior: "instant",
        });
      align();
      frame = requestAnimationFrame(() => {
        align();
        frame = requestAnimationFrame(() => {
          align();
          setIndex(target);
          setPosition(target);
          node.style.scrollSnapType = "";
          resizing.current = false;
        });
      });
    };
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(frame);
      resizing.current = false;
    };
  }, [mode]);
  const total = {
    attempts: statistics.totals.answers,
    unique: statistics.totals.materials_reviewed,
    accuracy: statistics.totals.answers
      ? Math.round(
          (statistics.totals.correct / statistics.totals.answers) * 100,
        )
      : null,
  };
  return (
    <section className="period-history panel">
      <header className="period-heading">
        <h2>История обучения</h2>
        <div className="period-scale">
          <div className="segmented" role="group" aria-label="Масштаб истории">
            {["Дни", "Недели", "Месяцы", "90 дней"].map((v) => (
              <button
                key={v}
                aria-pressed={mode === v}
                onClick={() => {
                  if (mode === v) return;
                  setMode(v);
                  setIndex(
                    v === "Дни"
                      ? 13
                      : v === "Недели"
                        ? 7
                        : v === "Месяцы"
                          ? 5
                          : 2,
                  );
                  setDetails(null);
                }}
              >
                {v}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="period-info"
            aria-label="Часовой пояс статистики"
            popoverTarget={infoId}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setInfoPosition({
                left: Math.max(8, Math.min(innerWidth - 304, r.right - 296)),
                top: Math.max(8, Math.min(innerHeight - 250, r.bottom + 8)),
              });
            }}
          >
            ⓘ
          </button>
        </div>
      </header>
      <div
        id={infoId}
        className="period-timezone atlas-library-fidelity"
        popover="auto"
        role="dialog"
        aria-label="Учёт времени"
        style={infoPosition}
      >
        <strong>Как учитывается время</strong>
        <p>
          {timezoneKnown
            ? `Часовой пояс: ${statistics.timezone}. День начинается в 00:00, неделя — в понедельник в 00:00 этого часового пояса.`
            : "Часовой пояс не определён. Показаны даты, полученные от сервера; границы суток и недель нельзя уточнить без корректного часового пояса."}
        </p>
        <button
          type="button"
          className="btn"
          popoverTarget={infoId}
          popoverTargetAction="hide"
        >
          Закрыть
        </button>
      </div>
      <div className="period-window">
        <div
          className="period-track"
          style={{ height }}
          ref={track}
          tabIndex={0}
          aria-label="Карусель периодов"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              move(index + (e.key === "ArrowRight" ? 1 : -1));
            }
          }}
          onScroll={(e) => {
            if (resizing.current) return;
            if (
              layoutWidth.current &&
              e.currentTarget.clientWidth !== layoutWidth.current
            )
              return;
            const stride =
              (e.currentTarget.firstElementChild as HTMLElement)?.offsetWidth +
              8;
            const next = Math.max(
              0,
              Math.min(list.length - 1, e.currentTarget.scrollLeft / stride),
            );
            setPosition(next);
            setIndex(Math.round(next));
          }}
        >
          {list.map((period, i) => {
            const data = dataByPeriod[i];
            return (
              <article
                className={"period-card " + (index === i ? "current" : "")}
                style={{
                  transform: `perspective(1000px) scale(${1 - Math.min(1, Math.abs(position - i)) * 0.08}) rotateY(${Math.max(-1, Math.min(1, position - i)) * 3}deg)`,
                  opacity: 1 - Math.min(1, Math.abs(position - i)) * 0.4,
                }}
                key={period.start}
                onClick={() => move(i)}
              >
                <h3>{period.label}</h3>
                {period.incomplete && (
                  <small>Текущий период · данные неполные</small>
                )}
                <dl>
                  <div>
                    <dt>Повторений</dt>
                    <dd>{data.attempts}</dd>
                  </div>
                  <div>
                    <dt>Переходов по этапам</dt>
                    <dd>{data.promotions}</dd>
                  </div>
                  <div>
                    <dt>Успешных / ошибок</dt>
                    <dd>
                      {data.correct} / {data.wrong}
                    </dd>
                  </div>
                  <div>
                    <dt>Точность</dt>
                    <dd>
                      {data.accuracy === null
                        ? "Нет данных"
                        : data.accuracy + "%"}
                    </dd>
                  </div>
                </dl>
                {!data.attempts && <p>Нет повторений в этом периоде</p>}
                {index === i && details === period.start && (
                  <div className="period-details">
                    <p>
                      Уникальных материалов:{" "}
                      {data.unique === null ? "доступно по дням" : data.unique}
                    </p>
                    <p>
                      Занятий с ответами:{" "}
                      {data.sessions === null
                        ? "доступно по дням"
                        : data.sessions}
                    </p>
                  </div>
                )}
                <button
                  className="btn"
                  aria-expanded={details === period.start}
                  onClick={(e) => {
                    e.stopPropagation();
                    move(i);
                    setDetails((previous) =>
                      previous === period.start ? null : period.start,
                    );
                  }}
                >
                  Подробнее
                </button>
              </article>
            );
          })}
        </div>
      </div>
      <div className="period-navigation">
        <button
          className="btn"
          disabled={index === 0}
          onClick={() => move(index - 1)}
        >
          Предыдущий период
        </button>
        <span>
          {index + 1} / {list.length}
        </span>
        <button
          className="btn"
          disabled={index === list.length - 1}
          onClick={() => move(index + 1)}
        >
          Следующий период
        </button>
      </div>
      <div className="period-dots" role="group" aria-label="Периоды истории">
        {list.map((p, i) => (
          <button
            key={p.start}
            aria-label={"Период " + p.label}
            aria-pressed={index === i}
            onClick={() => move(i)}
          >
            ●
          </button>
        ))}
      </div>
      <aside className="all-time">
        <h3>За последние {statistics.days} дней</h3>
        <p>
          {total.attempts} ответов · {total.unique} уникальных материалов ·
          точность{" "}
          {total.accuracy === null ? "Нет данных" : total.accuracy + "%"}
        </p>
      </aside>
    </section>
  );
}
