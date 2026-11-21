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
