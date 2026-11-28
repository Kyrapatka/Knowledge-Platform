import { api, readStored, saveStored } from "./api";
import { algorithmNames, type Source } from "./types";

export type SavedTraining = {
  sources: Source[];
  session_ids: string[];
  completed?: boolean;
};

const stringList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.every((id) => typeof id === "string" && id.trim().length > 0);

function validSources(value: unknown): value is Source[] {
  return (
    Array.isArray(value) &&
    value.every(
      (s) =>
        s &&
        typeof s === "object" &&
        typeof s.folder_id === "string" &&
        s.folder_id.trim() &&
        [s.plan_id, s.algorithm_key].every(
          (x) => x === undefined || (typeof x === "string" && x.trim()),
        ) &&
        [s.topics, s.material_ids].every(
          (x) => x === undefined || stringList(x),
        ) &&
        [s.pool_size, s.refill_threshold, s.horizon_days].every(
          (x) => x === undefined || (Number.isInteger(x) && x >= 0),
        ) &&
        (s.pool_size === undefined ||
          (s.pool_size >= 1 && s.pool_size <= 100)) &&
        (s.refill_threshold === undefined ||
          s.refill_threshold < (s.pool_size ?? 100)) &&
        (s.algorithm_key === undefined ||
          Object.hasOwn(algorithmNames, s.algorithm_key)),
    ) &&
    new Set(value.map((s) => s.folder_id)).size === value.length
  );
}

export function lastTrainingSources(userId: string) {
  const value = readStored<unknown>(`knowledge:last-training:${userId}`);
  return validSources(value) && value.length ? value : null;
}

export function hasTrainingSnapshot(key: string) {
  try {
    const raw = localStorage.getItem(key);
    return raw !== null && raw.trim() !== "null";
  } catch {
    return false;
  }
}

export type AnswerReceipt = {
  event?: {
    action: string;
    created_at: string;
    presentation_id?: string;
    command_id: string;
    material_id?: string;
  };
  session?: {
    session: { selection?: Pick<Source, "folder_id" | "material_ids">[] };
  };
};

export const recentFolderKey = (userId: string, folderId: string) =>
  `knowledge:graded:${userId}:${folderId}`;
export function lastFolderAnswer(userId: string, folderId: string) {
  const value = readStored<unknown>(recentFolderKey(userId, folderId));
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
// A replay returns the original server timestamp. Each folder owns its own key.
export async function rememberAnswer(
  userId: string,
  folderId: string | undefined,
  command: { command_id: string; presentation_id?: string },
  receipt: AnswerReceipt,
) {
  const event = receipt.event;
  if (
    !event ||
    !["correct", "wrong"].includes(event.action) ||
    event.command_id !== command.command_id ||
    event.presentation_id !== command.presentation_id
  )
    return true;
  if (!folderId) {
    const sources = receipt.session?.session.selection ?? [];
    const material = event.material_id;
    const exact = sources.find(
      (s) => material && s.material_ids?.includes(material),
    );
    const candidates = sources.filter((s) => !s.material_ids?.length);
    folderId =
      exact?.folder_id ??
      (candidates.length === 1 ? candidates[0].folder_id : undefined);
    if (!folderId && material) {
      for (const source of candidates) {
        try {
          const item = await api<{ folder_id: string }>(
            `/folders/${encodeURIComponent(source.folder_id)}/materials/${encodeURIComponent(material)}`,
          );
          if (item.folder_id === source.folder_id) {
            folderId = item.folder_id;
            break;
          }
        } catch {
          // Legacy pending commands may refer to a folder the user can no longer read.
        }
      }
    }
  }
  if (!folderId) return false;
  const at = Date.parse(event.created_at);
  if (at > lastFolderAnswer(userId, folderId))
    return saveStored(recentFolderKey(userId, folderId), at);
  return Number.isFinite(at);
}

// A local shortcut is untrusted presentation state, never a second session store.
// Keep valid saved DTOs intact; malformed/old JSON must not crash Home or Focus.
export function readSavedTraining(key: string): SavedTraining | null {
  const value = readStored<unknown>(key);
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const saved = value as Record<string, unknown>;
  if (
    !validSources(saved.sources) ||
    !stringList(saved.session_ids) ||
    (!saved.sources.length && !saved.session_ids.length) ||
    (saved.completed !== undefined && typeof saved.completed !== "boolean")
  )
    return null;
  return value as SavedTraining;
}
