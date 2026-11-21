import { useRef, useState, type FormEvent } from "react";
import { ChevronDown } from "lucide-react";
import { SearchField } from "./SearchField";
import { Combobox } from "./Combobox";
import type { Folder, Source } from "../types";
import { algorithmNames } from "../types";
import { algorithmsFor } from "../settings";
import { Select } from "./Select";
import { SoftWindText } from "./SoftWindText";

const kinds: Record<string, string> = {
  english_words: "Слова",
  interview_questions: "Вопросы",
  formulas: "Формулы",
};
export function revealTrainingInvalid(event: FormEvent<HTMLFormElement>) {
  const control = event.target;
  if (!(control instanceof HTMLElement)) return;
  let parent = control.parentElement;
  while (parent && parent !== event.currentTarget) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
    parent = parent.parentElement;
  }
  requestAnimationFrame(() => control.focus());
}

// The same Source DTOs and production validation feed both the live setup and
// local preset editor. No session, scheduler or material state is simulated here.
export function TrainingConfigFields({
  folders,
  selected,
  sources,
  onSelected,
  onSource,
}: {
  folders: Folder[];
  selected: string[];
  sources: Record<string, Source>;
  onSelected: (ids: string[]) => void;
  onSource: (id: string, patch: Partial<Source>) => void;
}) {
  const [query, setQuery] = useState(""),
    [kind, setKind] = useState("all"),
    [expanded, setExpanded] = useState<string | null>(null);
  const advanced = useRef<HTMLDetailsElement>(null);
  const visible = folders.filter((f) =>
    f.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  const compatible = folders.filter(
    (f) => kind === "all" || f.template_key === kind,
  );
  const active = folders.filter((f) => selected.includes(f.id));
  const editable = active.filter((f) => !sources[f.id]?.plan_id);
  const algorithms = [...new Set(active.flatMap((f) => algorithmsFor(f)))];
  const activeAlgorithm =
    editable.length &&
    editable.every(
      (f) =>
        sources[f.id]?.algorithm_key === sources[editable[0].id]?.algorithm_key,
    )
      ? sources[editable[0].id]?.algorithm_key
      : "default";
  function chooseAlgorithm(key: string) {
    for (const f of editable) {
      const algorithm =
        key === "default" ? f.training_config.default_algorithm_key : key;
      if (algorithmsFor(f).includes(algorithm))
        onSource(f.id, {
          algorithm_key: algorithm,
          horizon_days:
            algorithm === "interview_cram"
              ? 5
              : algorithm === "interview_long_term"
                ? 150
                : undefined,
        });
    }
  }
  function configure(id: string) {
    setExpanded(id);
    if (advanced.current) advanced.current.open = true;
  }
  return (
    <div className="training-config-fields">
      <section>
        <header>
          <h2>
            <SoftWindText>Материалы</SoftWindText>
          </h2>
          <button
            type="button"
            className="btn"
            aria-label={
              compatible.every((f) => selected.includes(f.id))
                ? "Clear selection"
                : "Select all"
            }
            onClick={() =>
              onSelected(
                compatible.every((f) => selected.includes(f.id))
                  ? []
                  : compatible.map((f) => f.id),
              )
            }
          >
            {compatible.every((f) => selected.includes(f.id))
              ? "Снять выбор"
              : "Выбрать все"}
          </button>
        </header>
        <SearchField
          label="Найти папку для тренировки"
          value={query}
          onChange={setQuery}
        />
        <Combobox
          label="Тип материала"
          value={kind}
          onChange={(next) => {
            setKind(next);
            onSelected(
              selected.filter(
                (id) =>
                  next === "all" ||
                  folders.find((f) => f.id === id)?.template_key === next,
              ),
            );
          }}
          options={[
            { value: "all", label: "Все типы" },
            ...Object.entries(kinds).map(([value, label]) => ({
              value,
              label,
            })),
          ]}
        />
        <div
          className="training-source-list"
          role="group"
          aria-label="Папки тренировки"
        >
          {visible.map((f) => (
            <div className="fidelity-training-source" key={f.id}>
              <label
                className={`training-source ${selected.includes(f.id) ? "selected" : ""}`}
              >
                <input
                  type="checkbox"
                  className="atlas-checkbox"
                  aria-label={`Train with ${f.title}`}
                  checked={selected.includes(f.id)}
                  disabled={kind !== "all" && f.template_key !== kind}
                  onChange={() =>
                    onSelected(
                      selected.includes(f.id)
                        ? selected.filter((id) => id !== f.id)
                        : [...selected, f.id],
                    )
                  }
                />
                <span>
                  <strong>{f.title}</strong>
                  <small>
                    {kinds[f.template_key]} · {f.material_count} материалов
                  </small>
                </span>
              </label>
              <button
                type="button"
                className="icon-btn fidelity-source-configure"
                aria-label={`Configure ${f.title}`}
                title="Параметры этой папки"
                onClick={() => configure(f.id)}
              >
                <ChevronDown size={16} />
              </button>
            </div>
          ))}
        </div>
        {!visible.length && (
          <p className="hint">По этому запросу папки не найдены.</p>
        )}
      </section>
      <section>
        <h2>
          <SoftWindText>Режим тренировки</SoftWindText>
        </h2>
        <div className="training-mode-tile selected">
          <strong>Focus</strong>
          <span>Один вопрос. Ваш ритм.</span>
        </div>
      </section>
      <section>
        <h2>
          <SoftWindText>Алгоритм повторения</SoftWindText>
        </h2>
        <div className="training-algorithms">
          <button
            type="button"
            className={activeAlgorithm === "default" ? "selected" : ""}
            disabled={!editable.length}
            onClick={() => chooseAlgorithm("default")}
          >
            <strong>По типу папки</strong>
            <small>Использовать параметры каждой папки</small>
          </button>
          {algorithms.map((key) => (
            <button
              type="button"
              key={key}
              className={activeAlgorithm === key ? "selected" : ""}
              disabled={
                !editable.length ||
                !editable.every((f) => algorithmsFor(f).includes(key))
              }
              onClick={() => chooseAlgorithm(key)}
            >
              <strong>{algorithmNames[key]}</strong>
              <small>Серверный алгоритм повторения</small>
            </button>
          ))}
        </div>
        {active.some((f) => sources[f.id]?.plan_id) && (
          <p className="hint">
            Для папок с существующим планом сохраняются его алгоритм и
            расписание. Параметры плана доступны в настройках папки.
          </p>
        )}
      </section>
      <details ref={advanced} className="training-extra">
        <summary>Дополнительные параметры</summary>
        {folders
          .filter((f) => selected.includes(f.id) || expanded === f.id)
          .map((f) => {
            const src = sources[f.id];
            if (!src) return null;
            return (
              <section key={f.id} className="fidelity-training-options">
                <button
                  type="button"
                  className="btn"
                  aria-expanded={expanded === f.id}
                  onClick={() => setExpanded(expanded === f.id ? null : f.id)}
                >
                  {f.title}
                  <ChevronDown size={16} />
                </button>
                {expanded === f.id && (
                  <div className="source-options">
                    {!src.plan_id ? (
                      <>
                        <label>
                          Алгоритм
                          <Select
                            aria-label="Algorithm"
                            value={src.algorithm_key}
                            onChange={(e) =>
                              onSource(f.id, {
                                algorithm_key: e.target.value,
                                horizon_days:
                                  e.target.value === "interview_cram"
                                    ? 5
                                    : e.target.value === "interview_long_term"
                                      ? 150
                                      : undefined,
                              })
                            }
                          >
                            {algorithmsFor(f).map((key) => (
                              <option key={key} value={key}>
                                {algorithmNames[key]}
                              </option>
                            ))}
                          </Select>
                        </label>
                        <div className="form-grid">
                          <label>
                            Размер пула
                            <input
                              aria-label="Pool size"
                              type="number"
                              min={1}
                              max={100}
                              value={src.pool_size}
                              onChange={(e) =>
                                onSource(f.id, {
                                  pool_size: Number(e.target.value),
                                })
                              }
                            />
                          </label>
                          <label>
                            Порог пополнения
                            <input
                              aria-label="Refill threshold"
                              type="number"
                              min={0}
                              max={(src.pool_size ?? 1) - 1}
                              required
                              value={src.refill_threshold}
                              onChange={(e) =>
                                onSource(f.id, {
                                  refill_threshold: Number(e.target.value),
                                })
                              }
                            />
                          </label>
                          {src.algorithm_key?.startsWith("interview") && (
                            <label>
                              Горизонт обучения, дней
                              <input
                                aria-label="Learning horizon · days"
                                type="number"
                                min={
                                  src.algorithm_key === "interview_cram" ? 1 : 7
                                }
                                max={
                                  src.algorithm_key === "interview_cram"
                                    ? 7
                                    : 365
                                }
                                value={src.horizon_days}
                                onChange={(e) =>
                                  onSource(f.id, {
                                    horizon_days: Number(e.target.value),
                                  })
                                }
                              />
                            </label>
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="hint">
                        Используется существующий план. Алгоритм и расписание
                        меняются в настройках папки.
                      </p>
                    )}
                    {!!f.topics?.length && (
                      <div>
                        <span className="field-label">Темы</span>
                        <div className="topic-choices">
                          <button
                            type="button"
                            className={!src.topics?.length ? "selected" : ""}
                            onClick={() => onSource(f.id, { topics: [] })}
                          >
                            Все темы
                          </button>
                          {f.topics.map((t) => {
                            const name = t.name || "__none__",
                              chosen = src.topics?.includes(name);
                            return (
                              <button
                                type="button"
                                key={name}
                                className={chosen ? "selected" : ""}
                                onClick={() =>
                                  onSource(f.id, {
                                    topics: chosen
                                      ? src.topics!.filter(
                                          (topic) => topic !== name,
                                        )
                                      : [...(src.topics || []), name],
                                  })
                                }
                              >
                                {t.name || "Без темы"}
                                <span>{t.count}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
      </details>
    </div>
  );
}
