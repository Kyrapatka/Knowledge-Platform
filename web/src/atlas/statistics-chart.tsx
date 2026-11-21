import { useState } from "react";
import type { Statistics } from "../types";
import { Select } from "./Select";
import { SoftWindText } from "./SoftWindText";

export function StatisticsChart({ statistics }: { statistics: Statistics }) {
  const [metric, setMetric] = useState("Учебная активность"),
    [selected, setSelected] = useState<string | null>(null);
  const count = statistics.days === 90 ? 13 : statistics.days;
  const stride = statistics.days === 90 ? 7 : 1;
  const stamp = (value: string) => Date.parse(value + "T00:00:00Z");
  const last = stamp(statistics.daily.at(-1)!.date),
    first = stamp(statistics.daily[0].date);
  const buckets = Array.from({ length: count }, (_, i) => {
    const to = last - (count - i - 1) * stride * 86400000,
      from = Math.max(first, to - (stride - 1) * 86400000);
    const toDay = new Date(to).toISOString().slice(0, 10),
      fromDay = new Date(from).toISOString().slice(0, 10);
    const rows = statistics.daily.filter(
      (day) => day.date >= fromDay && day.date <= toDay,
    );
    const answers = rows.reduce((n, day) => n + day.answers, 0),
      correct = rows.reduce((n, day) => n + day.correct, 0),
      wrong = rows.reduce((n, day) => n + day.wrong, 0);
    const value =
      metric === "Правильные ответы"
        ? correct
        : metric === "Неправильные ответы"
          ? wrong
          : answers;
    return {
      key: toDay,
      from: fromDay,
      answers,
      correct,
      wrong,
      value,
      promotions: rows.reduce((n, day) => n + day.stage_promotions, 0),
      label: new Intl.DateTimeFormat("ru-RU", {
        timeZone: "Europe/Moscow",
        day: "numeric",
        month: "short",
      }).format(new Date(to)),
    };
  });
  const maximum = Math.max(1, ...buckets.map((bucket) => bucket.value)),
    active = buckets.find((bucket) => bucket.key === selected);
  return (
    <section className="panel chart-panel">
      <div className="section-title">
        <h2>
          <SoftWindText>{metric}</SoftWindText>
        </h2>
        <Select
          aria-label="Данные графика"
          value={metric}
          onChange={(e) => {
            setMetric(e.target.value);
            setSelected(null);
          }}
        >
          {[
            "Учебная активность",
            "Правильные ответы",
            "Неправильные ответы",
          ].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </Select>
      </div>
      {buckets.some((bucket) => bucket.value) ? (
        <div className="chart" aria-label="График повторений">
          {buckets.map((bucket, i) => (
            <div className="chart-column" key={bucket.key}>
              <button
                type="button"
                style={{
                  height: `${Math.max((bucket.value / maximum) * 100, 1)}%`,
                }}
                aria-label={`${bucket.label}: ${bucket.value} ответов`}
                data-tooltip={`${bucket.label}: ${bucket.value}`}
                onPointerEnter={() => setSelected(bucket.key)}
                onFocus={() => setSelected(bucket.key)}
                onBlur={() => setSelected(null)}
                onClick={() => setSelected(bucket.key)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSelected(null);
                }}
              >
                <span className="sr-only">{bucket.value}</span>
              </button>
              <small>{count <= 13 || i % 5 === 0 ? bucket.label : ""}</small>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">
          <h2>Нет ответов за этот период</h2>
          <p>Сохранённые оценки появятся на графике.</p>
        </div>
      )}
      {active && (
        <div className="fidelity-statistics-inspector" role="status">
          <strong>
            {active.from === active.key
              ? active.key
              : `${active.from} — ${active.key}`}
          </strong>
          <span>
            Ответов: {active.answers} · Правильно: {active.correct} ·
            Неправильно: {active.wrong} · Переходов по этапам:{" "}
            {active.promotions}
          </span>
        </div>
      )}
      <p className="hint">
        {statistics.timezone} ·{" "}
        {statistics.days === 90 ? "группировка по неделям" : "по дням"} ·
        сохранённые ответы
      </p>
    </section>
  );
}
