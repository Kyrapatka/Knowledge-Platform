import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api, ApiError, errorText, post } from "./api";
import { createClientUUID } from "./uuid";
import type { Folder, Source } from "./types";
import {
  defaultGraphConfig,
  type InterviewGraphConfig,
  type InterviewPlan,
  type InterviewSession,
} from "./interview-types";
import { ErrorBox, Modal, Spinner } from "./ui";
import { InterviewConfigFields } from "./atlas/interview-config-fields";
import { InterviewSetupView } from "./atlas/interview-setup-view";
import { SectionFolderSelector } from "./library/section-folder-selector";
import { useLibraryPreferences } from "./library/preferences-context";
import { InterviewBankTools } from "./interview-editor";
export type MockPreset = {
  id: string;
  name: string;
  folder_ids: string[];
  settings: InterviewGraphConfig | null;
  version: number;
  created_at: string;
  updated_at: string;
  last_used_at: string | null;
  unavailable_folder_ids: string[];
};
const endpoint = "/training/mock-presets";
const equal = (a: InterviewGraphConfig, b: InterviewGraphConfig) =>
  JSON.stringify(a) === JSON.stringify(b);
export function MockSetup({
  folders,
  onStarted,
  initialSources,
}: {
  folders: Folder[];
  onStarted: (view: InterviewSession) => void;
  initialSources?: Source[];
}) {
  const { markTrained } = useLibraryPreferences();
  const [presets, setPresets] = useState<MockPreset[]>([]);
  const [global, setGlobal] = useState(defaultGraphConfig);
  const [config, setConfig] = useState(defaultGraphConfig);
  const [selected, setSelected] = useState<string[]>([]);
  const [manual, setManual] = useState(!!initialSources?.length);
  const [manualSources, setManualSources] = useState<Source[]>(
    initialSources || [],
  );
  const [editor, setEditor] = useState<MockPreset | "new" | null>(null);
  const [sort, setSort] = useState("used");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [canResume, setCanResume] = useState(false);
  const [preview, setPreview] = useState<InterviewPlan | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [topicKeys, setTopicKeys] = useState<string[]>([]);
  const explicit = useRef(false);
  const starting = useRef(false);
  const command = useRef<{
    command_id: string;
    config: InterviewGraphConfig;
    sources?: Source[];
    preset_ids?: string[];
  } | null>(null);
  async function load() {
    setLoading(true);
    setError("");
    try {
      const [p, c] = await Promise.all([
        api<MockPreset[]>(endpoint),
        api<InterviewGraphConfig>("/training/interview-graph/config"),
      ]);
      setPresets(p);
      setGlobal(c);
      setConfig(c);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (initialSources?.length) {
      setManual(true);
      setManualSources(initialSources);
      setSelected([]);
    }
  }, [initialSources]);
  const chosen = presets.filter((p) => selected.includes(p.id));
  const single = !manual && chosen.length === 1 ? chosen[0] : null;
  const baseline = single?.settings || global;
  const dirty = !equal(config, baseline);
  const sources = manual
    ? manualSources
    : [...new Set(chosen.flatMap((p) => p.folder_ids))].map((folder_id) => ({
        folder_id,
      }));
  const exact = manualSources.some((s) => s.material_ids !== undefined);
  const selectionBody = manual ? { sources } : { preset_ids: selected };
  const locked = busy || !!command.current;
  const previewKey = JSON.stringify({
    selectionBody,
    config,
    folders: folders.map((f) => [f.id, f.material_count, f.updated_at]),
  });
  useEffect(() => {
    let alive = true;
    setPreview(null);
    setPreviewError("");
    setPreviewBusy(!!sources.length);
    if (!sources.length) {
      setTopicKeys([]);
      return;
    }
    const timer = setTimeout(() => {
      void post<InterviewPlan>("/training/mock-interviews/preview", {
        ...selectionBody,
        config,
      })
        .then((p) => {
          if (alive) {
            setPreview(p);
            setTopicKeys(p.topics.map((t) => t.key));
          }
        })
        .catch(async (e) => {
          if (alive) setPreviewError(errorText(e));
          if (config.interview_mode === "custom")
            try {
              const p = await post<InterviewPlan>(
                "/training/mock-interviews/preview",
                {
                  ...selectionBody,
                  config: {
                    ...config,
                    interview_mode: "balanced",
                    custom_weights: undefined,
                  },
                },
              );
              if (alive) setTopicKeys(p.topics.map((t) => t.key));
            } catch {
              /* retain original error */
            }
        })
        .finally(() => {
          if (alive) setPreviewBusy(false);
        });
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [previewKey]);
  function choose(ids: string[], continueToSettings = false) {
    setSelected(ids);
    setManual(false);
    setError("");
    if (ids.length === 1) {
      setConfig(
        structuredClone(
          presets.find((p) => p.id === ids[0])?.settings || global,
        ),
      );
      explicit.current = false;
    } else if (!explicit.current) setConfig(structuredClone(global));
    if (continueToSettings)
      document
        .getElementById("atlas-interview-setup")
        ?.scrollIntoView({ block: "start" });
  }
  const changeConfig: React.Dispatch<
    React.SetStateAction<InterviewGraphConfig>
  > = (value) => {
    explicit.current = true;
    setConfig(value);
  };
  async function start(e: FormEvent) {
    e.preventDefault();
    if (starting.current || !sources.length) return;
    starting.current = true;
    setBusy(true);
    setError("");
    setCanResume(false);
    try {
      if (!command.current)
        command.current = {
          command_id: createClientUUID(),
          config: structuredClone(config),
          ...structuredClone(selectionBody),
        };
      const view = await post<InterviewSession>(
        "/training/mock-interviews",
        command.current,
      );
      markTrained(sources.map((s) => s.folder_id));
      command.current = null;
      onStarted(view);
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500)
        command.current = null;
      setError(errorText(e));
      if (e instanceof ApiError && e.code === "active_mock_interview")
        setCanResume(true);
    } finally {
      starting.current = false;
      setBusy(false);
    }
  }
  function updated(p: MockPreset) {
    setPresets((values) =>
      values.some((v) => v.id === p.id)
        ? values.map((v) => (v.id === p.id ? p : v))
        : [p, ...values],
    );
  }
  async function saveSettings() {
    if (!single || locked) return;
    setBusy(true);
    setError("");
    try {
      const p = await api<MockPreset>(`${endpoint}/${single.id}`, {
        method: "PUT",
        body: {
          name: single.name,
          folder_ids: single.folder_ids,
          settings: config,
          expected_version: single.version,
        },
      });
      updated(p);
      explicit.current = false;
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function action(p: MockPreset, kind: string) {
    if (kind === "edit" || kind === "rename") {
      setEditor(p);
      return;
    }
    if (
      kind === "delete" &&
      !window.confirm(
        `Delete preset “${p.name}”? Folders and questions are retained.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      if (kind === "duplicate") {
        updated(await post<MockPreset>(`${endpoint}/${p.id}/duplicate`, {}));
      } else if (kind === "delete") {
        await api(`${endpoint}/${p.id}`, { method: "DELETE" });
        setPresets((values) => values.filter((v) => v.id !== p.id));
        choose(selected.filter((id) => id !== p.id));
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const sorted = [...presets].sort((a, b) =>
    sort === "name"
      ? a.name.localeCompare(b.name)
      : sort === "created"
        ? b.created_at.localeCompare(a.created_at)
        : (b.last_used_at || "").localeCompare(a.last_used_at || "") ||
          b.created_at.localeCompare(a.created_at),
  );
  if (loading) return <Spinner label="Loading Mock presets…" />;
  return (
    <>
      {error && (
        <ErrorBox
          error={error}
          retry={!presets.length ? () => void load() : undefined}
        />
      )}
      <InterviewSetupView
        folders={folders}
        presets={sorted}
        selected={selected}
        manual={manual}
        sources={sources}
        exact={exact}
        locked={locked}
        busy={busy}
        retry={!!command.current}
        config={config}
        setConfig={changeConfig}
        sort={sort}
        setSort={setSort}
        choose={choose}
        onManual={() => {
          setManual(true);
          setManualSources([]);
          setSelected([]);
          setConfig(structuredClone(global));
          explicit.current = false;
        }}
        onSources={setManualSources}
        onCreate={() => setEditor("new")}
        onAction={(preset, kind) => void action(preset, kind)}
        onStart={start}
        onReset={() => {
          setConfig(structuredClone(baseline));
          explicit.current = false;
        }}
        onSave={() => void saveSettings()}
        single={single}
        dirty={dirty}
        preview={preview}
        previewBusy={previewBusy}
        previewError={previewError}
        topicKeys={topicKeys}
        canResume={canResume}
        onResume={() => {
          setBusy(true);
          void api<InterviewSession>("/training/mock-interviews/active")
            .then(onStarted)
            .catch((e) => setError(errorText(e)))
            .finally(() => setBusy(false));
        }}
      />
      <div className="fidelity-interview-bank-tools">
        <InterviewBankTools />
      </div>
      {editor && (
        <PresetEditor
          folders={folders}
          preset={editor === "new" ? null : editor}
          defaults={global}
          onClose={() => setEditor(null)}
          onSaved={(p) => {
            updated(p);
            setEditor(null);
            if (
              selected.length === 1 &&
              selected[0] === p.id &&
              !explicit.current
            )
              setConfig(structuredClone(p.settings || global));
          }}
        />
      )}
    </>
  );
}
function PresetEditor({
  folders,
  preset,
  defaults,
  onClose,
  onSaved,
}: {
  folders: Folder[];
  preset: MockPreset | null;
  defaults: InterviewGraphConfig;
  onClose: () => void;
  onSaved: (p: MockPreset) => void;
}) {
  const [name, setName] = useState(preset?.name || "");
  const [ids, setIDs] = useState(preset?.folder_ids || []);
  const [custom, setCustom] = useState(!!preset?.settings);
  const [config, setConfig] = useState(() =>
    structuredClone(preset?.settings || defaults),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const formId = useId();
  const original = useRef(JSON.stringify({ name, ids, custom, config }));
  function requestClose() {
    if (busy) return;
    if (
      JSON.stringify({ name, ids, custom, config }) !== original.current &&
      !window.confirm("Закрыть редактор без сохранения изменений пресета?")
    )
      return;
    onClose();
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const p = await api<MockPreset>(
        preset ? `${endpoint}/${preset.id}` : endpoint,
        {
          method: preset ? "PUT" : "POST",
          body: {
            name,
            folder_ids: ids,
            settings: custom ? config : null,
            expected_version: preset?.version,
          },
        },
      );
      onSaved(p);
    } catch (e) {
      setError(errorText(e));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={preset ? "Редактировать пресет" : "Создать пресет"}
      fidelity
      wide
      onClose={requestClose}
      footer={
        <>
          <button
            type="button"
            className="btn"
            aria-label="Cancel"
            disabled={busy}
            onClick={requestClose}
          >
            Отмена
          </button>
          <button
            className="btn primary"
            form={formId}
            aria-label="Save preset"
            disabled={busy || !name.trim()}
          >
            {busy ? "Сохранение…" : "Сохранить пресет"}
          </button>
        </>
      }
    >
      <form
        id={formId}
        className="editor-form fidelity-material-form"
        onSubmit={save}
      >
        <label>
          Название пресета
          <input
            aria-label="Name"
            autoFocus
            required
            maxLength={120}
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {!!preset?.unavailable_folder_ids?.length && (
          <p>Unavailable folders will be removed when you save.</p>
        )}
        <SectionFolderSelector
          folders={folders}
          value={ids}
          onChange={setIDs}
          disabled={busy}
        />
        <label className="check">
          <input
            className="atlas-checkbox"
            aria-label="Save Mock default settings"
            type="checkbox"
            checked={custom}
            disabled={busy}
            onChange={(e) => setCustom(e.target.checked)}
          />
          Сохранить параметры интервью в пресет
        </label>
        {custom ? (
          <section className="config-panel">
            <InterviewConfigFields
              config={config}
              setConfig={setConfig}
              disabled={busy}
              topics={[
                "go",
                "sql",
                "http",
                "architecture",
                "messaging",
                "ops",
                "other",
              ]}
            />
          </section>
        ) : (
          <p className="hint">
            При выборе пресета применяются общие параметры интервью.
          </p>
        )}
        {error && <ErrorBox error={error} />}
      </form>
    </Modal>
  );
}
