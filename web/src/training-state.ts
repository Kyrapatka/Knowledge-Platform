import { readStored } from "./api";
import type { Source } from "./types";

export type SavedTraining = { sources: Source[]; session_ids: string[] };

// A local shortcut is untrusted presentation state, never a second session store.
// Keep valid saved DTOs intact; malformed/old JSON must not crash Home or Focus.
export function readSavedTraining(key: string): SavedTraining | null {
  const value = readStored<unknown>(key);
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const saved = value as Record<string, unknown>;
  if (
    !Array.isArray(saved.sources) ||
    !Array.isArray(saved.session_ids) ||
    (!saved.sources.length && !saved.session_ids.length) ||
    !saved.session_ids.every((id) => typeof id === "string" && id.trim()) ||
    !saved.sources.every(
      (source) =>
        source &&
        typeof source === "object" &&
        !Array.isArray(source) &&
        typeof source.folder_id === "string" &&
        source.folder_id.trim(),
    )
  )
    return null;
  return value as SavedTraining;
}
