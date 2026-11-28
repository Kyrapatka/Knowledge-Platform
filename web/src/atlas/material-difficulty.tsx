import { useEffect, useRef, useState } from "react";
import { api, errorText } from "../api";
import type { Material } from "../types";
import { Select } from "./Select";

// Same difficulty-only PATCH used by the original material editor. Presentation
// snapshots, required streaks, graph/session state and answer commands stay server-owned.
export function MaterialDifficulty({
  folderId,
  materialId,
  initial,
  disabled,
  onPending,
  segmented = false,
  compact = false,
}: {
  folderId: string;
  materialId: string;
  initial: string;
  disabled: boolean;
  onPending?: (busy: boolean) => void;
  segmented?: boolean;
  compact?: boolean;
}) {
  const [value, setValue] = useState(initial),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const alive = useRef(true),
    lock = useRef(false);
  useEffect(() => {
    alive.current = true;
    const request = new AbortController();
    void api<Material>(`/folders/${folderId}/materials/${materialId}`, {
      signal: request.signal,
    })
      .then((m) => {
        if (!request.signal.aborted) setValue(m.difficulty);
      })
      .catch((e) => {
        if (!request.signal.aborted) setError(errorText(e));
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => {
      alive.current = false;
      request.abort();
      if (lock.current) onPending?.(false);
    };
  }, [folderId, materialId]);
  async function change(difficulty: string) {
    if (lock.current || disabled || loading || difficulty === value) return;
    lock.current = true;
    onPending?.(true);
    setError("");
    setSaved(false);
    try {
      const m = await api<Material>(
        `/folders/${folderId}/materials/${materialId}`,
        { method: "PATCH", body: { difficulty } },
      );
      if (alive.current) {
        setValue(m.difficulty);
        setSaved(true);
      }
    } catch (e) {
      if (alive.current) setError(errorText(e));
    } finally {
      lock.current = false;
      if (alive.current) onPending?.(false);
    }
  }
  return (
    <div className={`atlas-material-difficulty${compact ? " compact" : ""}`}>
      {segmented ? (
        <div className="difficulty">
          <span>Сложность:</span>
          <div
            data-level={
              value === "easy"
                ? "Лёгкая"
                : value === "hard"
                  ? "Сложная"
                  : "Средняя"
            }
          >
            <div
              className="segmented"
              role="group"
              aria-label="Сложность материала"
            >
              {[
                ["easy", "Лёгкая"],
                ["medium", "Средняя"],
                ["hard", "Сложная"],
              ].map(([level, label]) => (
                <button
                  type="button"
                  key={level}
                  aria-pressed={value === level}
                  disabled={disabled || loading || lock.current}
                  onClick={() => void change(level)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <label>
          {!compact && "Сложность материала"}
          <Select
            aria-label="Сложность материала"
            value={value}
            disabled={disabled || loading || lock.current}
            onChange={(e) => void change(e.target.value)}
          >
            <option value="easy">
              {compact ? "Самооценка · Лёгкая" : "Лёгкая"}
            </option>
            <option value="medium">
              {compact ? "Самооценка · Средняя" : "Средняя"}
            </option>
            <option value="hard">
              {compact ? "Самооценка · Сложная" : "Сложная"}
            </option>
          </Select>
        </label>
      )}
      {saved && <small role="status">Сохранено</small>}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

/** Focus can accept a newer choice while keeping server writes in order. */
export function FocusMaterialDifficulty({
  folderId,
  materialId,
  initial,
  disabled,
  onPending,
}: {
  folderId: string;
  materialId: string;
  initial: string;
  disabled: boolean;
  onPending: (busy: boolean) => void;
}) {
  const [value, setValue] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const confirmed = useRef(initial);
  const desired = useRef(initial);
  const writing = useRef(false);
  const lifetime = useRef<AbortController | null>(null);
  const endpoint = `/folders/${folderId}/materials/${materialId}`;

  useEffect(() => {
    const scope = new AbortController();
    lifetime.current = scope;
    void api<Material>(endpoint, { signal: scope.signal })
      .then((material) => {
        if (scope.signal.aborted) return;
        confirmed.current = desired.current = material.difficulty;
        setValue(material.difficulty);
      })
      .catch((cause: unknown) => {
        if (!scope.signal.aborted) setError(errorText(cause));
      })
      .finally(() => {
        if (!scope.signal.aborted) setLoading(false);
      });
    return () => {
      scope.abort();
      if (writing.current) onPending(false);
    };
  }, [endpoint, onPending]);

  async function choose(level: string) {
    const signal = lifetime.current?.signal;
    if (disabled || loading || !signal || signal.aborted) return;
    if (level === desired.current && !error) return;
    desired.current = level;
    setValue(level);
    if (writing.current) return;

    writing.current = true;
    onPending(true);
    setError("");
    setStatus("saving");
    let wrote = false;
    try {
      while (desired.current !== confirmed.current && !signal.aborted) {
        const next = desired.current;
        // Keep the PATCH alive once sent. A cancelled fetch cannot undo a server write.
        const material = await api<Material>(endpoint, {
          method: "PATCH",
          body: { difficulty: next },
        });
        if (signal.aborted) return;
        confirmed.current = material.difficulty;
        wrote = true;
        if (desired.current === next && material.difficulty !== next) {
          desired.current = material.difficulty;
          setValue(material.difficulty);
          setStatus("idle");
          setError("Сервер вернул другой уровень сложности. Проверьте выбор.");
          return;
        }
      }
      if (!signal.aborted) setStatus(wrote ? "saved" : "idle");
    } catch (cause) {
      if (signal.aborted) return;
      try {
        const material = await api<Material>(endpoint, { signal });
        if (!signal.aborted) confirmed.current = material.difficulty;
      } catch {
        // Keep the last confirmed value and expose the failed save.
      }
      if (signal.aborted) return;
      desired.current = confirmed.current;
      setValue(confirmed.current);
      setStatus("idle");
      setError(errorText(cause));
    } finally {
      writing.current = false;
      if (!signal.aborted) onPending(false);
    }
  }

  return (
    <div className="atlas-material-difficulty focus-difficulty">
      <div className="difficulty">
        <span>Сложность:</span>
        <div
          data-level={
            { easy: "Лёгкая", medium: "Средняя", hard: "Сложная" }[value]
          }
        >
          <div
            className="segmented"
            role="group"
            aria-label="Сложность материала"
          >
            {[
              ["easy", "Лёгкая"],
              ["medium", "Средняя"],
              ["hard", "Сложная"],
            ].map(([level, label]) => (
              <button
                type="button"
                key={level}
                aria-pressed={value === level}
                disabled={disabled || loading}
                onClick={() => void choose(level)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="focus-difficulty-feedback">
        {error ? (
          <small role="alert" tabIndex={0}>
            {error}
          </small>
        ) : (
          <small role="status">
            {loading
              ? "Загрузка…"
              : status === "saving"
                ? "Сохраняем…"
                : status === "saved"
                  ? "Сохранено"
                  : ""}
          </small>
        )}
      </div>
    </div>
  );
}
