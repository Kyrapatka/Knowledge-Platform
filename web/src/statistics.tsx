import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorText } from "./api";
import { useLibrary } from "./library/context";
import { useLibraryPreferences } from "./library/preferences-context";
import { ErrorBox, Spinner } from "./ui";
import type { Statistics } from "./types";
import { SoftWindText } from "./atlas/SoftWindText";
import { Segmented } from "./atlas/Segmented";
import { Select } from "./atlas/Select";
import { DataValue } from "./atlas/DataValue";
import { useContentMotion } from "./atlas/motion";
import { StatisticsPeriods } from "./atlas/statistics-periods";
import { StatisticsChart } from "./atlas/statistics-chart";

export function StatisticsPage() {
  const [days, setDays] = useState(30),
    [tab, setTab] = useState("Обзор");
  const [data, setData] = useState<Statistics | null>(null),
    [periods, setPeriods] = useState<Statistics | null>(null);
  const [error, setError] = useState(""),
    [periodError, setPeriodError] = useState("");
  const [revision, setRevision] = useState(0),
    [direction, setDirection] = useState("all"),
    [historyFilter, setHistoryFilter] = useState("Дни с ответами");
  const { data: library, error: libraryError, reload } = useLibrary(),
    { preferences } = useLibraryPreferences();
  const content = useRef<HTMLDivElement>(null);
  useContentMotion(
    content,
    `${tab}:${days}:${data?.totals.answers ?? "loading"}`,
  );
  useEffect(() => {
    const request = new AbortController();
    setError("");
    setData(null);
    void api<Statistics>(`/statistics?days=${days}&timezone=Europe%2FMoscow`, {
      signal: request.signal,
    })
      .then((value) => {
        if (!request.signal.aborted) setData(value);
      })
      .catch((e) => {
        if (!request.signal.aborted) setError(errorText(e));
      });
    return () => request.abort();
  }, [days, revision]);
  useEffect(() => {
    const request = new AbortController();
    setPeriodError("");
    void api<Statistics>("/statistics?days=365&timezone=Europe%2FMoscow", {
      signal: request.signal,
    })
      .then((value) => {
        if (!request.signal.aborted) setPeriods(value);
      })
      .catch((e) => {
        if (!request.signal.aborted) setPeriodError(errorText(e));
      });
    return () => request.abort();
  }, [revision]);
  const folders = (library?.folders || []).filter(
    (folder) =>
      direction === "all" ||
      preferences.folders[folder.id]?.categoryId === direction,
  );
  return (
    <div className="atlas-library-fidelity atlas-statistics-fidelity">
      <header className="page-header">
        <div>
          <h1>
            <SoftWindText>Статистика</SoftWindText>
          </h1>
          <p>Замечайте изменения. Каждый ответ имеет значение.</p>
        </div>
      </header>
      {periodError ? (
        <ErrorBox
          error={periodError}
          retry={() => setRevision((value) => value + 1)}
        />
      ) : periods ? (
        <StatisticsPeriods statistics={periods} />
      ) : (
        <section className="panel period-history">
          <Spinner label="Загрузка истории обучения…" />
        </section>
      )}
      <div className="statistics-toolbar">
        <Segmented
          label="Раздел статистики"
          values={["Обзор", "Направления", "История"]}
          value={tab}
          onChange={setTab}
        />
        <Segmented
          label="Период статистики"
          values={["7 дней", "30 дней", "90 дней"]}
          value={`${days} дней`}
          onChange={(value) => setDays(Number(value.split(" ")[0]))}
        />
      </div>
      <div ref={content} className="statistics-content">
        {error ? (
          <ErrorBox
            error={error}
            retry={() => setRevision((value) => value + 1)}
          />
        ) : !data ? (
          <Spinner label="Загрузка статистики…" />
        ) : tab === "Обзор" ? (
          <>
            <div className="metric-grid">
              {[
                [
                  "Повторено материалов",
                  data.totals.materials_reviewed,
                  "Уникальные за выбранный период",
                  "materials",
                ],
                [
                  "Переходов по этапам",
                  data.totals.stage_promotions,
                  "По сохранённым правильным ответам",
                  "promotions",
                ],
                [
                  "Ответы",
                  data.totals.answers,
                  `${data.totals.correct} правильно · ${data.totals.wrong} неправильно`,
                  "answers",
                ],
                [
                  "Активные дни",
                  data.totals.active_days,
                  `из ${days} дней`,
                  "active-days",
                ],
              ].map(([label, value, note, key], i) => (
                <div
                  className={`metric-panel panel tone-${i}`}
                  key={String(key)}
                  data-stat-metric={key}
                >
                  <span>{label}</span>
                  <DataValue value={value} />
                  <small>{note}</small>
                </div>
              ))}
            </div>
            <StatisticsChart statistics={data} />
            <div className="two-columns">
              <section className="panel">
                <h2>
                  <SoftWindText>Занятия и прогресс</SoftWindText>
                </h2>
                <dl className="summary-list">
                  <div>
                    <dt>Занятий с ответами</dt>
                    <dd>{data.totals.sessions}</dd>
                  </div>
                  <div>
                    <dt>Материалов повторено</dt>
                    <dd>{data.totals.materials_reviewed}</dd>
                  </div>
                  <div>
                    <dt>Переходов по этапам</dt>
                    <dd>{data.totals.stage_promotions}</dd>
                  </div>
                  <div>
                    <dt>Активных дней</dt>
                    <dd>{data.totals.active_days}</dd>
                  </div>
                </dl>
                <p className="hint">
                  Отменённые оценки не входят в показатели.
                </p>
              </section>
              <section className="panel">
                <h2>
                  <SoftWindText>Самооценка</SoftWindText>
                </h2>
                <dl className="summary-list">
                  <div>
                    <dt>Правильных ответов</dt>
                    <dd>{data.totals.correct}</dd>
                  </div>
                  <div>
                    <dt>Неправильных ответов</dt>
                    <dd>{data.totals.wrong}</dd>
                  </div>
                  <div>
                    <dt>Точность</dt>
                    <dd>
                      {data.totals.answers
                        ? `${Math.round((data.totals.correct / data.totals.answers) * 100)}%`
                        : "Нет данных"}
                    </dd>
                  </div>
                </dl>
                <p className="hint">
                  Показатели относятся к выбранному периоду · {data.timezone}.
                </p>
              </section>
            </div>
          </>
        ) : tab === "Направления" ? (
          <>
            <div className="section-chips">
              <button
                type="button"
                className={direction === "all" ? "active" : ""}
                onClick={() => setDirection("all")}
              >
                Все
              </button>
              {preferences.categories.map((section) => (
                <button
                  type="button"
                  key={section.id}
                  className={direction === section.id ? "active" : ""}
                  onClick={() => setDirection(section.id)}
                >
                  {section.name}
                </button>
              ))}
            </div>
            <section className="panel">
              <h2>
                <SoftWindText>Ваши направления</SoftWindText>
              </h2>
              <p className="hint">
                Состав папок и расписание на текущий момент. Ответы за период
                доступны в Обзоре.
              </p>
              {libraryError && <ErrorBox error={libraryError} retry={reload} />}
              {folders.map((folder) => (
                <div className="direction-row" key={folder.id}>
                  <div>
                    <Link to={`/folders/${folder.id}`}>
                      <strong>{folder.title}</strong>
                    </Link>
                    <small>
                      {
                        (
                          {
                            english_words: "Слова",
                            interview_questions: "Вопросы",
                            formulas: "Формулы",
                          } as Record<string, string>
                        )[folder.template_key]
                      }{" "}
                      ·{" "}
                      {preferences.categories.find(
                        (section) =>
                          section.id ===
                          preferences.folders[folder.id]?.categoryId,
                      )?.name || "Без секции"}
                    </small>
                  </div>
                  <span>{folder.material_count} материалов</span>
                  <span>{folder.due_count} к повторению</span>
                </div>
              ))}
              {!folders.length && (
                <div className="empty">
                  <h2>Нет направлений</h2>
                  <p>Папки выбранной секции появятся здесь.</p>
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="panel">
            <div className="section-title">
              <h2>
                <SoftWindText>История повторений</SoftWindText>
              </h2>
              <Select
                aria-label="Фильтр истории"
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
              >
                <option>Дни с ответами</option>
                <option>Все дни</option>
              </Select>
            </div>
            {data.daily
              .filter((day) => historyFilter === "Все дни" || day.answers > 0)
              .slice()
              .reverse()
              .map((day) => (
                <details className="history-event" key={day.date}>
                  <summary>
                    <span>
                      {day.answers} ответов · {day.correct} правильно ·{" "}
                      {day.wrong} неправильно
                    </span>
                    <time dateTime={day.date}>{day.date}</time>
                  </summary>
                  <dl className="summary-list">
                    <div>
                      <dt>Материалов повторено</dt>
                      <dd>{day.materials_reviewed}</dd>
                    </div>
                    <div>
                      <dt>Занятий с ответами</dt>
                      <dd>{day.sessions}</dd>
                    </div>
                    <div>
                      <dt>Переходов по этапам</dt>
                      <dd>{day.stage_promotions}</dd>
                    </div>
                  </dl>
                </details>
              ))}
            {historyFilter === "Дни с ответами" && !data.totals.answers && (
              <div className="empty">
                <h2>История пуста</h2>
                <p>За выбранный период ответов нет.</p>
              </div>
            )}
            <p className="hint">По дням · {data.timezone}.</p>
          </section>
        )}
      </div>
    </div>
  );
}
