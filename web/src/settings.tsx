import { createClientUUID } from "./uuid";
import { useEffect, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { api, errorText, post, readStored, saveStored } from "./api";
import { useAuth } from "./auth";
import type { SavedTraining } from "./training";
import type { Folder, Plan } from "./types";
import { algorithmNames } from "./types";
import { ErrorBox, Modal, Spinner } from "./ui";
import { Select } from "./atlas/Select";

export const defaultThreshold = (key: string, size: number) =>
  key.startsWith("interview") ? 3 : key.startsWith("english") ? 5 : size - 1;
export const validPool = (size: number, threshold: number) =>
  Number.isInteger(size) &&
  size >= 1 &&
  size <= 100 &&
  Number.isInteger(threshold) &&
  threshold >= 0 &&
  threshold < size;
export const algorithmsFor = (folder: Folder) =>
  folder.template_key === "interview_questions"
    ? ["interview_long_term", "interview_cram"]
    : folder.template_key === "formulas"
      ? ["formula_adaptive"]
      : ["english_basic", "english_adaptive"];
export function PlanSettings({
  folder,
  planId,
  onClose,
  onSaved,
}: {
  folder: Folder;
  planId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [key, setKey] = useState(folder.training_config.default_algorithm_key);
  const [pool, setPool] = useState(folder.training_config.pool_size);
  const [threshold, setThreshold] = useState(
    folder.training_config.refill_threshold ?? defaultThreshold(key, pool),
  );
  const [horizon, setHorizon] = useState(150);
  const [mode, setMode] = useState("keep");
  const [loading, setLoading] = useState(!!planId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (planId)
      void api<Plan>(`/training/plans/${planId}`)
        .then((p) => {
          setPlan(p);
          setKey(p.algorithm_key);
          setPool(p.config.pool_size);
          setThreshold(
            p.config.refill_threshold ??
              defaultThreshold(p.algorithm_key, p.config.pool_size),
          );
          setHorizon(p.config.horizon_days || 150);
        })
        .catch((e) => setError(errorText(e)))
        .finally(() => setLoading(false));
  }, [planId]);
  const isInterview = key.startsWith("interview");
  const trackChanged =
    !!plan &&
    (key === "interview_cram") !== (plan.algorithm_key === "interview_cram");
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!validPool(pool, threshold)) {
      setError(
        "Pool size must be 1–100; refill threshold must be 0 or more and less than pool size.",
      );
      return;
    }
    if (
      mode === "reset" &&
      !window.confirm(
        "Reset the current plan’s material progress to stage 1? Past training history will be retained.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      let target = plan?.status === "active" && !trackChanged ? plan : null;
      if (!target) {
        for (let offset = 0; ; offset += 100) {
          const candidates = await api<Plan[]>(
            `/training/plans?limit=100&offset=${offset}`,
          );
          target =
            candidates.find(
              (p) =>
                p.status === "active" &&
                p.algorithm_key === key &&
                p.source_folder_ids.includes(folder.id),
            ) || null;
          if (target || candidates.length < 100) break;
        }
      }
      let updated: Plan;
      if (target) {
        const result = await post<{ plan: Plan }>(
          `/training/plans/${target.id}/algorithm`,
          {
            command_id: createClientUUID(),
            expected_version: target.version,
            algorithm_key: key,
            algorithm_version: 1,
            mode,
            horizon_days: isInterview ? horizon : 0,
            pool_size: pool,
            refill_threshold: threshold,
            end_active_session: true,
          },
        );
        updated = result.plan;
      } else {
        updated = await post<Plan>("/training/plans", {
          source_folder_ids: [folder.id],
          algorithm_key: key,
          pool_size: pool,
          refill_threshold: threshold,
          horizon_days: isInterview ? horizon : 0,
        });
      }
      setPlan(updated);
      const storageKey = `knowledge:training:${user.id}`;
      const saved = readStored<SavedTraining>(storageKey);
      if (saved)
        saveStored(storageKey, {
          sources: saved.sources.map((s) =>
            s.folder_id === folder.id
              ? {
                  folder_id: folder.id,
                  topics: s.topics,
                  material_ids: s.material_ids,
                  plan_id: updated.id,
                }
              : s,
          ),
          session_ids: [],
        });
      await api(`/folders/${folder.id}/training-config`, {
        method: "PATCH",
        body: {
          version: folder.training_config_version,
          training_config: {
            default_algorithm_key: key,
            pool_size: pool,
            refill_threshold: threshold,
          },
        },
      });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  function changeKey(value: string) {
    setKey(value);
    if (value === "interview_cram") setHorizon(5);
    else if (value === "interview_long_term") setHorizon(150);
  }
  return (
    <Modal
      fidelity
      title="Learning settings"
      subtitle={folder.title}
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        !loading && (
          <>
            <button
              type="button"
              className="btn"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              form="learning-plan-settings"
              className="btn primary"
              disabled={busy || !validPool(pool, threshold)}
            >
              {busy ? "Saving…" : "Save settings"}
              <Check size={16} />
            </button>
          </>
        )
      }
    >
      <form
        id="learning-plan-settings"
        className="fidelity-secondary-form"
        onSubmit={save}
      >
        {loading ? (
          <Spinner />
        ) : (
          <>
            <label>
              Learning algorithm
              <Select value={key} onChange={(e) => changeKey(e.target.value)}>
                {algorithmsFor(folder).map((k) => (
                  <option key={k} value={k}>
                    {algorithmNames[k]}
                  </option>
                ))}
              </Select>
            </label>
            <div className="form-grid">
              <label>
                Pool size
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={pool}
                  onChange={(e) => setPool(Number(e.target.value))}
                />
              </label>
              <label>
                Refill threshold
                <input
                  type="number"
                  min={0}
                  max={pool - 1}
                  required
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                />
              </label>
              {isInterview && (
                <label>
                  Learning horizon · days
                  <input
                    type="number"
                    min={key === "interview_cram" ? 1 : 7}
                    max={key === "interview_cram" ? 7 : 365}
                    required
                    value={horizon}
                    onChange={(e) => setHorizon(Number(e.target.value))}
                  />
                </label>
              )}
            </div>
            {!validPool(pool, threshold) && (
              <ErrorBox error="Pool size must be 1–100; refill threshold must be 0 or more and less than pool size." />
            )}
            <p className="info-note">
              When active materials reach the refill threshold or fall below it,
              the pool tries to refill to the pool size.
            </p>
            <p className="info-note">
              The pool is the number of materials in active practice. Each
              material follows its own schedule.
              {isInterview &&
                " The learning horizon starts individually when a material begins learning."}
            </p>
            {plan?.status === "active" && !trackChanged ? (
              <label>
                Existing progress
                <Select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="keep">
                    Keep progress and apply the updated plan
                  </option>
                  <option value="reset">Reset progress to stage 1</option>
                </Select>
              </label>
            ) : (
              <p className="info-note">
                {trackChanged
                  ? "This switches learning tracks, reusing an existing plan when available. Progress in your previous plan will be retained."
                  : "These settings will create your learning plan."}
              </p>
            )}
            {!!plan && plan.source_folder_ids.length > 1 && (
              <p className="info-note">
                This plan is shared by {plan.source_folder_ids.length} folders.
                Updating it applies to all its materials.
              </p>
            )}
            {error && <ErrorBox error={error} />}
          </>
        )}
      </form>
    </Modal>
  );
}
