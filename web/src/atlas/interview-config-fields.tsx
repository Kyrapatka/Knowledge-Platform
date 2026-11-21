import type { Dispatch, ReactNode, SetStateAction } from "react";
import { Select } from "./Select";
import { Segmented } from "./Segmented";
import { SoftWindText } from "./SoftWindText";
import {
  interviewLevels,
  interviewProfiles,
  type InterviewGraphConfig,
} from "../interview-types";

// Source configuration layout over the existing graph contract. No planning or
// weighting algorithm runs here; preview/start remain production API commands.
export function InterviewConfigFields({
  config,
  setConfig,
  disabled = false,
  topics = [],
  children,
}: {
  config: InterviewGraphConfig;
  setConfig: Dispatch<SetStateAction<InterviewGraphConfig>>;
  disabled?: boolean;
  topics?: string[];
  children?: ReactNode;
}) {
  function change<K extends keyof InterviewGraphConfig>(
    key: K,
    value: InterviewGraphConfig[K],
  ) {
    setConfig((current) => ({ ...current, [key]: value }));
  }
  return (
    <fieldset className="fidelity-interview-fields" disabled={disabled}>
      <h2>
        <SoftWindText>Режим интервью</SoftWindText>
      </h2>
      <Segmented
        label="Режим интервью"
        values={["Real", "Balanced", "Custom", "Deep"]}
        value={
          config.interview_mode[0].toUpperCase() +
          config.interview_mode.slice(1)
        }
        onChange={(mode) =>
          setConfig((current) => ({
            ...current,
            interview_mode:
              mode.toLowerCase() as InterviewGraphConfig["interview_mode"],
            custom_weights: current.custom_weights || {
              go: 5,
              sql: 3,
              http: 2,
              architecture: 1,
              messaging: 1,
              ops: 1,
              other: 1,
            },
          }))
        }
      />
      <div className="form-grid three">
        <label title="Глубина применяется в режиме Deep">
          Глубина
          <Segmented
            label="Глубина интервью"
            values={["1", "2", "3"]}
            value={String(config.depth_level)}
            onChange={(v) => change("depth_level", Number(v))}
          />
        </label>
        <label>
          Профиль
          <Select
            aria-label="Interview profile"
            value={config.profile}
            onChange={(e) => change("profile", e.target.value)}
          >
            {interviewProfiles.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Уровень
          <Select
            aria-label="Interview level"
            value={config.level}
            onChange={(e) => change("level", +e.target.value)}
          >
            {interviewLevels.map((value, i) => (
              <option key={value} value={i + 1}>
                {value}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {children}
      <div className="form-grid">
        <label>
          Лимит вопросов
          <input
            aria-label="Questions"
            type="number"
            required
            min={1}
            max={100}
            value={config.question_limit}
            onChange={(e) => change("question_limit", +e.target.value)}
          />
        </label>
        <label>
          Корневых тем
          <input
            aria-label="Корневых тем"
            type="number"
            required
            min={1}
            max={24}
            value={config.max_roots}
            onChange={(e) => change("max_roots", +e.target.value)}
          />
        </label>
      </div>
      <details open={config.interview_mode === "custom"}>
        <summary>Дополнительные настройки</summary>
        {config.interview_mode === "custom" && (
          <fieldset className="fidelity-interview-weights">
            <legend>Относительные веса тем</legend>
            <div className="form-grid">
              {topics.map((key) => (
                <label key={key}>
                  {(
                    {
                      go: "Go",
                      sql: "SQL",
                      http: "HTTP / Networks",
                      architecture: "Architecture",
                      messaging: "Messaging",
                      ops: "Testing / Ops",
                      other: "Other",
                    } as Record<string, string>
                  )[key] || key}
                  <input
                    aria-label={`${key} weight`}
                    type="number"
                    min={0}
                    max={1000000}
                    step="any"
                    required
                    value={config.custom_weights?.[key] ?? 0}
                    onChange={(e) =>
                      change("custom_weights", {
                        ...config.custom_weights,
                        [key]: +e.target.value,
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <p className="hint">
              Нулевой вес исключает тему. Распределение рассчитывается сервером
              по доступным вопросам.
            </p>
          </fieldset>
        )}
        <div className="form-grid">
          {(
            [
              ["max_depth_per_branch", "Maximum depth", 1, 20],
              ["max_forks_per_root", "Branches per topic", 0, 10],
            ] as const
          ).map(([key, label, min, max]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                required
                min={min}
                max={max}
                value={config[key]}
                onChange={(e) => change(key, +e.target.value)}
              />
            </label>
          ))}
        </div>
        <label className="check">
          <input
            className="atlas-checkbox"
            type="checkbox"
            aria-label="Bank testing mode / Include drafts"
            checked={config.include_draft}
            onChange={(e) => change("include_draft", e.target.checked)}
          />
          <span>Проверка банка: включить черновики</span>
        </label>
        <p className="hint">
          Практика не меняет расписание SRS. У черновиков могут отсутствовать
          эталонные ответы.
        </p>
      </details>
    </fieldset>
  );
}
