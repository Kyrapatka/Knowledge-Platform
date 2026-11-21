import type { Dispatch, FormEvent, SetStateAction } from "react";
import { Play, Plus } from "lucide-react";
import type { Folder, Source } from "../types";
import type { MockPreset } from "../mock-setup";
import type { InterviewGraphConfig, InterviewPlan } from "../interview-types";
import { SectionFolderSelector } from "../library/section-folder-selector";
import { ErrorBox } from "../ui";
import { Select } from "./Select";
import { SoftWindText } from "./SoftWindText";
import { InterviewConfigFields } from "./interview-config-fields";

export function InterviewSetupView(p: {
  folders: Folder[];
  presets: MockPreset[];
  selected: string[];
  manual: boolean;
  sources: Source[];
  exact: boolean;
  locked: boolean;
  busy: boolean;
  retry: boolean;
  config: InterviewGraphConfig;
  setConfig: Dispatch<SetStateAction<InterviewGraphConfig>>;
  sort: string;
  setSort: (value: string) => void;
  choose: (ids: string[], start?: boolean) => void;
  onManual: () => void;
  onSources: Dispatch<SetStateAction<Source[]>>;
  onCreate: () => void;
  onAction: (preset: MockPreset, action: string) => void;
  onStart: (e: FormEvent) => void;
  onReset: () => void;
  onSave: () => void;
  single: MockPreset | null;
  dirty: boolean;
  preview: InterviewPlan | null;
  previewBusy: boolean;
  previewError: string;
  topicKeys: string[];
  canResume: boolean;
  onResume: () => void;
}) {
  const materialCount = p.exact
    ? p.sources.reduce((n, s) => n + (s.material_ids?.length || 0), 0)
    : p.folders
        .filter((f) => p.sources.some((s) => s.folder_id === f.id))
        .reduce((n, f) => n + f.material_count, 0);
  return (
    <>
      <header className="page-header">
        <div>
          <div className="breadcrumbs">Интервью / Настройка</div>
          <h1>
            <SoftWindText>Настройка интервью</SoftWindText>
          </h1>
        </div>
      </header>
      <div className="interview-setup">
        <div>
          <h2>
            <SoftWindText>Мои пресеты</SoftWindText>
          </h2>
          <details className="presets">
            <summary>Мои пресеты ({p.presets.length})</summary>
            <div className="inline-actions">
              <button
                type="button"
                className="btn"
                aria-label="Create preset"
                disabled={p.locked}
                onClick={p.onCreate}
              >
                <Plus size={17} />
                Создать пресет
              </button>
              <label>
                Сортировка
                <Select
                  aria-label="Sort presets"
                  value={p.sort}
                  onChange={(e) => p.setSort(e.target.value)}
                >
                  <option value="used">Недавно использованные</option>
                  <option value="created">Новые</option>
                  <option value="name">По названию</option>
                </Select>
              </label>
            </div>
            {!p.presets.length && (
              <p>
                Сохраните набор папок и параметры интервью в своём аккаунте.
              </p>
            )}
            {p.presets.map((preset) => (
              <div className="preset-row" key={preset.id}>
                <label className="check">
                  <input
                    className="atlas-checkbox"
                    type="checkbox"
                    disabled={p.locked}
                    checked={p.selected.includes(preset.id)}
                    onChange={() =>
                      p.choose(
                        p.selected.includes(preset.id)
                          ? p.selected.filter((id) => id !== preset.id)
                          : [...p.selected, preset.id],
                      )
                    }
                  />
                  <span>
                    <strong>{preset.name}</strong>
                    <small>
                      {preset.folder_ids.length} папок ·{" "}
                      {preset.settings
                        ? `${preset.settings.interview_mode} · ${preset.settings.question_limit} вопросов`
                        : "Общие параметры"}
                    </small>
                    {!!preset.unavailable_folder_ids?.length && (
                      <small role="status">
                        Недоступных папок:{" "}
                        {preset.unavailable_folder_ids.length}
                      </small>
                    )}
                  </span>
                </label>
                <div className="inline-actions">
                  <button
                    className="btn"
                    type="button"
                    disabled={p.locked || !preset.folder_ids.length}
                    onClick={() => p.choose([preset.id], true)}
                  >
                    Применить
                  </button>
                  <Select
                    aria-label={`Actions for ${preset.name}`}
                    value=""
                    disabled={p.locked}
                    onChange={(e) => p.onAction(preset, e.target.value)}
                  >
                    <option value="" disabled>
                      Действия…
                    </option>
                    <option value="edit">Редактировать</option>
                    <option value="rename">Переименовать</option>
                    <option value="duplicate">Дублировать</option>
                    <option value="delete">Удалить</option>
                  </Select>
                </div>
              </div>
            ))}
          </details>
          <form
            id="atlas-interview-setup"
            className="panel config-panel"
            onSubmit={p.onStart}
          >
            <InterviewConfigFields
              config={p.config}
              setConfig={p.setConfig}
              disabled={p.locked}
              topics={p.topicKeys}
            >
              <fieldset>
                <legend>Источники / папки</legend>
                {p.exact ? (
                  <p>Участвуют только выбранные вопросы: {materialCount}.</p>
                ) : p.manual ? (
                  <>
                    {p.folders.map((folder) => (
                      <label className="check" key={folder.id}>
                        <input
                          className="atlas-checkbox"
                          type="checkbox"
                          checked={p.sources.some(
                            (s) => s.folder_id === folder.id,
                          )}
                          disabled={p.locked}
                          onChange={() =>
                            p.onSources((all) =>
                              all.some((s) => s.folder_id === folder.id)
                                ? all.filter((s) => s.folder_id !== folder.id)
                                : [...all, { folder_id: folder.id }],
                            )
                          }
                        />
                        {folder.title}
                      </label>
                    ))}
                    <details>
                      <summary>Поиск и выбор по секциям</summary>
                      <SectionFolderSelector
                        folders={p.folders}
                        value={p.sources.map((s) => s.folder_id)}
                        disabled={p.locked}
                        onChange={(ids) =>
                          p.onSources(
                            ids.map(
                              (folder_id) =>
                                p.sources.find(
                                  (s) => s.folder_id === folder_id,
                                ) || { folder_id },
                            ),
                          )
                        }
                      />
                    </details>
                  </>
                ) : (
                  <>
                    <p>Выбрано папок из пресетов: {p.sources.length}.</p>
                    <button
                      type="button"
                      className="btn"
                      aria-label="Choose folders manually"
                      disabled={p.locked}
                      onClick={p.onManual}
                    >
                      Выбрать папки вручную
                    </button>
                  </>
                )}
                {p.manual && !p.exact && (
                  <button
                    type="button"
                    className="btn"
                    disabled={p.locked}
                    onClick={() => p.choose([])}
                  >
                    Вернуться к пресетам
                  </button>
                )}
                {p.manual &&
                  !p.exact &&
                  p.sources.map((source) => {
                    const folder = p.folders.find(
                      (f) => f.id === source.folder_id,
                    );
                    return (
                      !!folder?.topics?.length && (
                        <details key={source.folder_id}>
                          <summary>Темы · {folder.title}</summary>
                          <div className="fidelity-interview-topic-choices">
                            {folder.topics
                              .filter((t) => t.name)
                              .map((topic) => (
                                <button
                                  className={`btn ${source.topics?.includes(topic.name) ? "active" : ""}`}
                                  type="button"
                                  key={topic.name}
                                  aria-pressed={
                                    !!source.topics?.includes(topic.name)
                                  }
                                  disabled={p.locked}
                                  onClick={() =>
                                    p.onSources((all) =>
                                      all.map((s) =>
                                        s.folder_id === source.folder_id
                                          ? {
                                              ...s,
                                              topics: s.topics?.includes(
                                                topic.name,
                                              )
                                                ? s.topics.filter(
                                                    (t) => t !== topic.name,
                                                  )
                                                : [
                                                    ...(s.topics || []),
                                                    topic.name,
                                                  ],
                                            }
                                          : s,
                                      ),
                                    )
                                  }
                                >
                                  {topic.name}
                                </button>
                              ))}
                          </div>
                        </details>
                      )
                    );
                  })}
              </fieldset>
            </InterviewConfigFields>
            {p.dirty && (
              <p className="hint" role="status">
                Параметры занятия изменены. Пресет пока не обновлён.
              </p>
            )}
            {!p.manual && p.selected.length > 1 && (
              <p className="hint">
                Папки выбранных пресетов объединены. Их параметры не
                смешиваются; применяются параметры этого занятия.
              </p>
            )}
            <div className="inline-actions">
              <button
                className="btn"
                type="button"
                disabled={p.locked || !p.dirty}
                onClick={p.onReset}
              >
                Сбросить параметры
              </button>
              {p.single && (
                <button
                  className="btn"
                  type="button"
                  disabled={p.locked || !p.dirty}
                  onClick={p.onSave}
                >
                  Сохранить изменения в пресет
                </button>
              )}
            </div>
          </form>
        </div>
        <aside className="panel interview-plan">
          <h2>
            <SoftWindText>План интервью</SoftWindText>
          </h2>
          <div className="plan-row">
            Выбрано папок<strong>{p.sources.length}</strong>
          </div>
          <div className="plan-row">
            Корневых тем
            <strong>{p.preview?.strategy.target_roots ?? "—"}</strong>
          </div>
          <div className="plan-row">
            {p.exact ? "Выбрано вопросов" : "Материалов в папках"}
            <strong>{materialCount}</strong>
          </div>
          <div className="plan-row">
            Режим
            <strong>
              {p.config.interview_mode[0].toUpperCase() +
                p.config.interview_mode.slice(1)}
              {p.config.interview_mode === "deep"
                ? ` · ${p.config.depth_level}`
                : ""}
            </strong>
          </div>
          {p.previewBusy && <p role="status">Проверка доступных вопросов…</p>}
          {p.preview && (
            <details className="fidelity-interview-distribution">
              <summary>Распределение по темам</summary>
              <div
                className="interview-distribution"
                aria-label="Interview distribution"
              >
                {p.preview.topics.map((t) => (
                  <div className="plan-row" key={t.key}>
                    <span>
                      {t.label}
                      <small>
                        {t.roots} корней · {t.available} доступных областей
                      </small>
                    </span>
                    <strong>{(t.weight * 100).toFixed(1)}%</strong>
                  </div>
                ))}
              </div>
            </details>
          )}
          {p.previewError && <ErrorBox error={p.previewError} />}
          <button
            className="btn primary"
            form="atlas-interview-setup"
            aria-label={p.retry ? "Retry start" : "Start Mock"}
            disabled={
              p.busy ||
              !p.sources.length ||
              p.previewBusy ||
              !!p.previewError ||
              !p.preview
            }
          >
            <Play size={18} />
            {p.busy
              ? "Подготовка…"
              : p.retry
                ? "Повторить запуск"
                : "Начать интервью"}
          </button>
          {p.canResume && (
            <button className="btn" disabled={p.busy} onClick={p.onResume}>
              Продолжить активную сессию
            </button>
          )}
          <p className="hint">
            Вопросы и переходы выбирает сервер. Самооценка, без AI-проверки.
            Практика не меняет расписание SRS.
          </p>
        </aside>
      </div>
    </>
  );
}
