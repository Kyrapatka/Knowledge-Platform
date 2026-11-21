import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Edit3, Play, Plus, Trash2 } from "lucide-react";
import { useAuth } from "../auth";
import { readStored } from "../api";
import { createClientUUID } from "../uuid";
import type { Folder, Source } from "../types";
import { algorithmsFor, validPool } from "../settings";
import { ErrorBox, Modal } from "../ui";
import { SoftWindText } from "./SoftWindText";
import {
  TrainingConfigFields,
  revealTrainingInvalid,
} from "./training-config-fields";

type Preset = {
  id: string;
  name: string;
  description: string;
  sources: Source[];
};
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
function compatibleSources(
  value: unknown,
  folders: Folder[],
  base: Record<string, Source>,
): Source[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.slice(0, 5000).flatMap((raw) => {
    if (
      !record(raw) ||
      typeof raw.folder_id !== "string" ||
      seen.has(raw.folder_id)
    )
      return [];
    const folder = folders.find((f) => f.id === raw.folder_id),
      initial = base[raw.folder_id];
    if (!folder || !initial) return [];
    seen.add(folder.id);
    const topics = Array.isArray(raw.topics)
      ? raw.topics.filter(
          (t): t is string =>
            typeof t === "string" &&
            (folder.topics || []).some(
              (topic) => (topic.name || "__none__") === t,
            ),
        )
      : initial.topics;
    if (initial.plan_id) return [{ ...initial, topics }];
    const algorithm =
      typeof raw.algorithm_key === "string" &&
      algorithmsFor(folder).includes(raw.algorithm_key)
        ? raw.algorithm_key
        : initial.algorithm_key;
    const pool =
      typeof raw.pool_size === "number" &&
      typeof raw.refill_threshold === "number" &&
      validPool(raw.pool_size, raw.refill_threshold)
        ? { pool_size: raw.pool_size, refill_threshold: raw.refill_threshold }
        : {
            pool_size: initial.pool_size,
            refill_threshold: initial.refill_threshold,
          };
    const min = algorithm === "interview_cram" ? 1 : 7,
      max = algorithm === "interview_cram" ? 7 : 365;
    const horizon =
      typeof raw.horizon_days === "number" &&
      Number.isInteger(raw.horizon_days) &&
      raw.horizon_days >= min &&
      raw.horizon_days <= max
        ? raw.horizon_days
        : algorithm === "interview_cram"
          ? 5
          : 150;
    return [
      {
        ...initial,
        ...pool,
        algorithm_key: algorithm,
        topics,
        horizon_days: algorithm?.startsWith("interview") ? horizon : undefined,
      },
    ];
  });
}

// Presets are explicitly local account preferences. Applying one only fills the
// production form; Start still executes its original /training/combined command.
export function TrainingPresets({
  folders,
  selected,
  sources,
  defaultSources,
  onApply,
}: {
  folders: Folder[];
  selected: string[];
  sources: Record<string, Source>;
  defaultSources: Record<string, Source>;
  onApply: (sources: Source[]) => void;
}) {
  const { user } = useAuth(),
    formId = useId();
  const key = `knowledge:training-presets:v1:${user.id}`;
  const original = useRef("");
  const [presets, setPresets] = useState<Preset[]>(() => {
    const raw = readStored<unknown>(key);
    return Array.isArray(raw)
      ? raw
          .filter(record)
          .slice(0, 100)
          .flatMap((p) => {
            const items = compatibleSources(p.sources, folders, sources);
            return typeof p.id === "string" &&
              typeof p.name === "string" &&
              p.name.trim() &&
              items.length
              ? [
                  {
                    id: p.id,
                    name: p.name.trim().slice(0, 120),
                    description:
                      typeof p.description === "string"
                        ? p.description.slice(0, 2000)
                        : "",
                    sources: items,
                  },
                ]
              : [];
          })
      : [];
  });
  const [editor, setEditor] = useState<{
      id: string;
      name: string;
      description: string;
      resetVersion: number;
      selected: string[];
      sources: Record<string, Source>;
    } | null>(null),
    [error, setError] = useState("");
  function persist(next: Preset[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setPresets(next);
      setError("");
      return true;
    } catch {
      setError(
        "Не удалось сохранить пресет в этом браузере. Освободите место и повторите попытку.",
      );
      return false;
    }
  }
  function open(preset?: Preset) {
    const values = preset
      ? compatibleSources(preset.sources, folders, sources)
      : selected.map((id) => sources[id]).filter(Boolean);
    const draft = {
      id: preset?.id || createClientUUID(),
      name: preset?.name || "",
      description: preset?.description || "",
      resetVersion: 0,
      selected: values.map((s) => s.folder_id),
      sources: {
        ...sources,
        ...Object.fromEntries(values.map((s) => [s.folder_id, s])),
      },
    };
    original.current = JSON.stringify(draft);
    setEditor(draft);
    setError("");
  }
  function close() {
    if (
      JSON.stringify(editor) === original.current ||
      window.confirm("Закрыть редактор пресета без сохранения изменений?")
    )
      setEditor(null);
  }
  return (
    <>
      <section className="training-presets">
        <header>
          <h2>
            <SoftWindText>Пресеты</SoftWindText>
          </h2>
          <button
            type="button"
            className="btn"
            onClick={() => open()}
            disabled={presets.length >= 100}
          >
            <Plus size={16} />
            Создать пресет
          </button>
        </header>
        <p className="hint">
          Пресеты сохраняются в этом браузере для вашего аккаунта.
        </p>
        {presets.map((p) => (
          <div className="training-preset" key={p.id}>
            <div className="training-preset-copy">
              <strong>{p.name}</strong>
              <small>
                {p.description ? `${p.description} · ` : ""}
                {p.sources.length} папок
              </small>
            </div>
            <button
              type="button"
              className="btn training-preset-apply"
              onClick={() => {
                const next = compatibleSources(p.sources, folders, sources);
                if (next.length) onApply(next);
                else setError("Папки этого пресета больше недоступны.");
              }}
            >
              <Play size={16} />
              Применить
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Редактировать пресет ${p.name}`}
              onClick={() => open(p)}
            >
              <Edit3 size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Удалить пресет ${p.name}`}
              onClick={() => {
                if (
                  window.confirm(
                    `Удалить пресет «${p.name}»? Папки и материалы сохранятся.`,
                  )
                )
                  persist(presets.filter((item) => item.id !== p.id));
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {error && !editor && <ErrorBox error={error} />}
      </section>
      {editor &&
        createPortal(
          <Modal
            fidelity
            windTitle
            wide
            title={
              presets.some((p) => p.id === editor.id)
                ? "Изменить пресет"
                : "Создать пресет"
            }
            onClose={close}
            footer={
              <>
                <button type="button" className="btn" onClick={close}>
                  Отмена
                </button>
                <button
                  type="submit"
                  form={formId}
                  className="btn primary"
                  disabled={!editor.name.trim() || !editor.selected.length}
                >
                  Сохранить пресет
                </button>
              </>
            }
          >
            <form
              id={formId}
              className="training-settings-v52"
              onInvalidCapture={revealTrainingInvalid}
              onSubmit={(e) => {
                e.preventDefault();
                const next = compatibleSources(
                  editor.selected.map((id) => editor.sources[id]),
                  folders,
                  sources,
                );
                if (!next.length) {
                  setError("Выберите доступную папку.");
                  return;
                }
                const preset = {
                  id: editor.id,
                  name: editor.name.trim().slice(0, 120),
                  description: editor.description.trim().slice(0, 2000),
                  sources: next,
                };
                if (
                  persist(
                    presets.some((p) => p.id === preset.id)
                      ? presets.map((p) => (p.id === preset.id ? preset : p))
                      : [...presets, preset],
                  )
                )
                  setEditor(null);
              }}
            >
              <label>
                Название пресета
                <input
                  aria-label="Название пресета"
                  required
                  maxLength={120}
                  value={editor.name}
                  onChange={(e) =>
                    setEditor((v) => v && { ...v, name: e.target.value })
                  }
                />
              </label>
              <label>
                Описание пресета
                <textarea
                  aria-label="Описание пресета"
                  maxLength={2000}
                  value={editor.description}
                  onChange={(e) =>
                    setEditor((v) => v && { ...v, description: e.target.value })
                  }
                />
              </label>
              {!presets.some((p) => p.id === editor.id) && (
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    setEditor(
                      (v) =>
                        v && {
                          ...v,
                          selected: [],
                          sources: structuredClone(defaultSources),
                          resetVersion: v.resetVersion + 1,
                        },
                    )
                  }
                >
                  Новая конфигурация
                </button>
              )}
              {error && <ErrorBox error={error} />}
              <TrainingConfigFields
                key={editor.resetVersion}
                folders={folders}
                selected={editor.selected}
                sources={editor.sources}
                onSelected={(ids) =>
                  setEditor((v) => v && { ...v, selected: ids })
                }
                onSource={(id, patch) =>
                  setEditor(
                    (v) =>
                      v && {
                        ...v,
                        sources: {
                          ...v.sources,
                          [id]: { ...v.sources[id], ...patch },
                        },
                      },
                  )
                }
              />
            </form>
          </Modal>,
          document.body,
        )}
    </>
  );
}
