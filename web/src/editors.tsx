import { createClientUUID } from "./uuid";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Select } from "./atlas/Select";
import { MaterialContent } from "./atlas/material-content";
import { Segmented } from "./atlas/Segmented";
import { SelectionIndicator } from "./atlas/selection-indicator";
import { FolderAppearance as FolderAppearanceControls } from "./atlas/FolderAppearance";
import { FolderCardPreview } from "./atlas/folder-card-preview";
import { AppearanceStandards } from "./atlas/AppearanceStandards";
import { resolvedFolderAppearance } from "./atlas/folder-style";
import { useAppearance } from "./atlas/provider";
import { useLibraryPreferences } from "./library/preferences-context";
import type { FolderAppearance as FolderPreferences } from "./library/preferences";
import {
  ArrowRight,
  Check,
  Edit3,
  Eye,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { SoftWindText } from "./atlas/SoftWindText";
import { api, errorText, post } from "./api";
import { useLibrary } from "./library/context";
import { TypeIcon } from "./library/presentation";
import type { Exercise, Folder, Material, SessionView, Topic } from "./types";
import { algorithmNames, materialTitle, templateNames, topicOf } from "./types";
import { DateValue, ErrorBox, Markdown, Modal, Spinner } from "./ui";
import { CardFields, initialConfig } from "./fields";
import { PronounceButton } from "./speech";
import {
  defaultInterviewProfile,
  InterviewProfileFields,
} from "./interview-editor";
import type { InterviewProfile } from "./interview-types";
import "./mobile-editor.css";

export function FolderEditor({
  folder,
  onClose,
  onSaved,
  onDeleted,
  initialDeleting = false,
  initialTemplate = "english_words",
}: {
  folder?: Folder;
  onClose: () => void;
  onSaved: () => void;
  onDeleted?: () => void;
  initialDeleting?: boolean;
  initialTemplate?: "english_words" | "interview_questions" | "formulas";
}) {
  const formID = useId();
  const previewRef = useRef<HTMLElement>(null);
  const carouselChoiceRef = useRef<HTMLDivElement>(null);
  const { preferences: visual } = useAppearance();
  const { preferences, dispatch } = useLibraryPreferences();
  const [appearance, setAppearance] = useState<FolderPreferences>(() =>
    structuredClone(
      folder
        ? preferences.folders[folder.id] || {}
        : visual.folderDefaults
          ? { atlasAppearance: visual.folderDefaults }
          : {},
    ),
  );
  const originalAppearance = useRef(JSON.stringify(appearance));
  const [title, setTitle] = useState(folder?.title || "");
  const [description, setDescription] = useState(folder?.description || "");
  const [kind, setKind] = useState(folder?.template_key || initialTemplate);
  const [config, setConfig] = useState(() =>
    structuredClone(folder?.config || initialConfig(initialTemplate)),
  );
  const [savedFolder, setSavedFolder] = useState(folder);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(initialDeleting);
  const mutation = useRef(false);
  const dirty =
    JSON.stringify(appearance) !== originalAppearance.current ||
    title !== (folder?.title || "") ||
    description !== (folder?.description || "") ||
    kind !== (folder?.template_key || initialTemplate) ||
    JSON.stringify(config) !==
      JSON.stringify(folder?.config || initialConfig(kind));
  function close() {
    if (
      !busy &&
      (!dirty || window.confirm("Discard your unsaved folder changes?"))
    )
      onClose();
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setError("");
    try {
      const enabled = new Set(
        config.schema.fields.filter((f) => f.active).map((f) => f.key),
      );
      const nextConfig = {
        ...config,
        card: {
          question_fields: config.card.question_fields.filter((k) =>
            enabled.has(k),
          ),
          answer_fields: config.card.answer_fields.filter((k) =>
            enabled.has(k),
          ),
        },
      };
      if (
        !nextConfig.card.question_fields.length ||
        !nextConfig.card.answer_fields.length
      )
        throw new Error(
          "Choose at least one active question field and one active answer field.",
        );
      const updated = await api<Folder>(
        `/folders${savedFolder ? `/${savedFolder.id}` : ""}`,
        {
          method: savedFolder ? "PATCH" : "POST",
          body: {
            title: title.trim(),
            description: description.trim(),
            ...(!savedFolder ? { template_key: kind } : {}),
          },
        },
      );
      setSavedFolder(updated);
      await api(`/folders/${updated.id}/workshop`, {
        method: "PATCH",
        body: { expected_version: updated.config_version, config: nextConfig },
      });
      dispatch({ type: "folder", id: updated.id, patch: appearance });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }
  async function remove() {
    if (!folder || mutation.current) return;
    mutation.current = true;
    setBusy(true);
    setError("");
    try {
      await api(`/folders/${folder.id}`, { method: "DELETE" });
      onDeleted?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }
  if (deleting && folder)
    return (
      <Modal
        fidelity
        title={`Delete “${folder.title}”?`}
        onClose={() => {
          if (!busy) onClose();
        }}
        footer={
          <>
            <button
              className="btn"
              disabled={busy}
              onClick={() => setDeleting(false)}
            >
              Keep folder
            </button>
            <button
              className="btn danger"
              disabled={busy}
              onClick={() => void remove()}
            >
              <Trash2 size={18} />
              {busy ? "Deleting…" : "Delete folder"}
            </button>
          </>
        }
      >
        <div className="fidelity-secondary-form">
          <p>
            This removes the folder and its {folder.material_count} materials
            from your library and training. Past training history is retained.
          </p>
          {error && <ErrorBox error={error} />}
        </div>
      </Modal>
    );
  const resolved = resolvedFolderAppearance(
    visual,
    kind,
    appearance.categoryId,
    appearance.color,
    appearance.icon,
    appearance.atlasAppearance,
  );
  const section =
    preferences.categories.find((c) => c.id === appearance.categoryId)?.name ||
    "Без секции";
  return (
    <Modal
      fidelity
      windTitle
      wide
      title={folder ? "Редактировать папку" : "Создать папку"}
      onClose={close}
      footer={
        <>
          <button className="btn" type="button" onClick={close} disabled={busy}>
            Отмена
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => {
              previewRef.current?.scrollIntoView({
                block: "nearest",
                behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? "instant"
                  : "smooth",
              });
              previewRef.current?.focus({ preventScroll: true });
            }}
          >
            <Eye size={17} />
            Предпросмотр
          </button>
          <button
            className="btn primary"
            type="submit"
            form={formID}
            aria-label={folder ? "Save changes" : "Create folder"}
            disabled={busy || !title.trim()}
          >
            {folder ? <Save size={17} /> : <Plus size={17} />}
            {busy
              ? "Сохранение…"
              : folder
                ? "Сохранить папку"
                : "Создать папку"}
          </button>
        </>
      }
    >
      <div className="folder-editor-layout">
        <form id={formID} className="folder-editor-form" onSubmit={save}>
          <p className="folder-editor-intro muted">
            Название, структура материалов и оформление вашей папки.
          </p>
          <fieldset disabled={busy}>
            <legend>Основное</legend>
            <fieldset
              className="carousel-choices"
              aria-describedby={`${formID}-carousel-boundary`}
            >
              <legend>Режим карусели</legend>
              <div
                ref={carouselChoiceRef}
                className="motion-selection carousel-visual-selection"
              >
                <SelectionIndicator
                  host={carouselChoiceRef}
                  value={appearance.trainingCarousel || "inherit"}
                />
                {(
                  [
                    ["inherit", "Наследовать"],
                    ["on", "Включено"],
                    ["off", "Выключено"],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={
                      mode === (appearance.trainingCarousel || "inherit")
                    }
                    onClick={() =>
                      setAppearance((p) => ({ ...p, trainingCarousel: mode }))
                    }
                  >
                    <span
                      className={`carousel-mini mode-${mode}`}
                      aria-hidden="true"
                    >
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>{label}</span>
                    <small>
                      {mode === "inherit"
                        ? "Общие настройки"
                        : mode === "on"
                          ? "Три карточки"
                          : "Одна карточка"}
                    </small>
                  </button>
                ))}
              </div>
            </fieldset>
            <p className="hint" id={`${formID}-carousel-boundary`}>
              Карусель показывает текущую и ранее просмотренные карточки.
              Расписание и следующий вопрос определяются сервером.
            </p>
            <label>
              Название папки
              <input
                autoFocus
                name="title"
                aria-label="Folder name"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label>
              Описание
              <textarea
                name="description"
                aria-label="Description optional"
                rows={3}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <div className="form-grid">
              <label>
                Тип материалов
                <Select
                  aria-label="Тип материалов"
                  value={kind}
                  disabled={!!savedFolder}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setConfig(initialConfig(e.target.value));
                  }}
                >
                  <option value="interview_questions">Вопросы</option>
                  <option value="english_words">Слова</option>
                  <option value="formulas">Формулы</option>
                </Select>
              </label>
              <label>
                Секция
                <Select
                  aria-label="Folder section"
                  value={appearance.categoryId || ""}
                  onChange={(e) =>
                    setAppearance((a) => ({
                      ...a,
                      categoryId: e.target.value || null,
                    }))
                  }
                >
                  <option value="">Без секции</option>
                  {preferences.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            {savedFolder && (
              <p className="hint">
                Тип существующей папки сохраняется вместе с её материалами и
                учебными планами.
              </p>
            )}
          </fieldset>
          <fieldset disabled={busy}>
            <FolderAppearanceControls
              value={resolved}
              kind={
                kind === "english_words"
                  ? "word"
                  : kind === "formulas"
                    ? "formula"
                    : "question"
              }
              onChange={(value) =>
                setAppearance((a) => ({ ...a, atlasAppearance: value }))
              }
            />
          </fieldset>
          <details className="folder-editor-additional">
            <summary>Дополнительные настройки</summary>
            <label className="fidelity-favorite-check">
              <input
                type="checkbox"
                className="atlas-checkbox"
                checked={!!appearance.favorite}
                onChange={(e) =>
                  setAppearance((a) => ({ ...a, favorite: e.target.checked }))
                }
              />
              Добавить в избранное
            </label>
            <CardFields value={config} onChange={setConfig} />
            {folder && (
              <button
                type="button"
                className="btn danger"
                aria-label="Delete folder"
                onClick={() => setDeleting(true)}
              >
                <Trash2 size={16} />
                Удалить папку
              </button>
            )}
            <p className="hint">
              Содержимое папки сохраняется в аккаунте. Оформление и секция
              сохраняются в этом браузере для вашего аккаунта.
            </p>
          </details>
          {error && <ErrorBox error={error} />}
        </form>
        <aside
          className="folder-editor-preview"
          ref={previewRef}
          tabIndex={-1}
          aria-label="Предпросмотр папки"
        >
          <span className="eyebrow">LIVE PREVIEW</span>
          <h3>
            <SoftWindText>Так будет выглядеть папка</SoftWindText>
          </h3>
          <FolderCardPreview
            folder={{
              title: title.trim() || "Новая папка",
              template_key: kind,
              material_count: folder?.material_count || 0,
            }}
            appearance={{ ...appearance, atlasAppearance: resolved }}
            section={section}
          />
          <AppearanceStandards
            appearance={resolved}
            sectionId={appearance.categoryId}
          />
          <p className="hint">{section}</p>
          {description && (
            <p className="folder-preview-description">{description}</p>
          )}
          <small>
            Наведите курсор или нажмите Tab, чтобы проверить состояния карточки.
          </small>
        </aside>
      </div>
    </Modal>
  );
}

export function MaterialEditor({
  folder,
  material,
  topics,
  onClose,
  onSaved,
  inTraining = false,
}: {
  folder: Folder;
  material?: Material;
  topics: Topic[];
  onClose: () => void;
  onSaved: () => void;
  inTraining?: boolean;
}) {
  const interview = folder.template_key === "interview_questions";
  const saving = useRef(false);
  const [savedID, setSavedID] = useState(material?.id || "");
  const [profile, setProfile] = useState<InterviewProfile>(() =>
    defaultInterviewProfile(),
  );
  const [profileLoading, setProfileLoading] = useState(interview && !!material);
  const [profileFailed, setProfileFailed] = useState(false);
  async function loadProfile() {
    if (!interview || !material) return;
    setProfileLoading(true);
    setProfileFailed(false);
    try {
      setProfile(
        await api<InterviewProfile>(
          `/folders/${folder.id}/interview/questions/${material.id}/profile`,
        ),
      );
    } catch (e) {
      setError(errorText(e));
      setProfileFailed(true);
    } finally {
      setProfileLoading(false);
    }
  }
  useEffect(() => {
    void loadProfile();
  }, [folder.id, material?.id]);
  const [values, setValues] = useState<Record<string, string | null>>({
    ...material?.values,
  });
  const [metadata, setMetadata] = useState<Record<string, string | null>>({
    ...material?.metadata,
    topic: material ? topicOf(material) : "",
  });
  const [difficulty, setDifficulty] = useState(
    material?.difficulty || "medium",
  );
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  function close() {
    if (
      !busy &&
      (!dirty || window.confirm("Discard your unsaved material changes?"))
    )
      onClose();
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const missing = [
        ...folder.config.schema.fields.map((f) => ({
          ...f,
          value: values[f.key],
        })),
        ...folder.config.metadata_schema.fields.map((f) => ({
          ...f,
          value: metadata[f.key],
        })),
      ].find((f) => f.active && f.required && !f.value?.trim());
      if (missing) {
        setPreview(false);
        throw new Error(`Заполните обязательное поле «${missing.label}».`);
      }
      const activeValues = Object.fromEntries(
        folder.config.schema.fields
          .filter((f) => f.active)
          .map((f) => [f.key, values[f.key]?.trim() || null]),
      );
      const activeMetadata = Object.fromEntries(
        folder.config.metadata_schema.fields
          .filter((f) => f.active)
          .map((f) => [f.key, metadata[f.key]?.trim() || null]),
      );
      const saved = await api<Material>(
        `/folders/${folder.id}/materials${savedID ? `/${savedID}` : ""}`,
        {
          method: savedID ? "PATCH" : "POST",
          body: { values: activeValues, metadata: activeMetadata, difficulty },
        },
      );
      const id = savedID || saved.id;
      setSavedID(id);
      if (interview) {
        const next = await api<InterviewProfile>(
          `/folders/${folder.id}/interview/questions/${id}/profile`,
          {
            method: "PUT",
            body: {
              expected_version: profile.profile_version || 0,
              domain: profile.domain,
              frequency: profile.frequency,
              frequency_confidence: profile.frequency_confidence,
              interview_difficulty: profile.interview_difficulty,
              specificity: profile.specificity,
              root_weight: profile.root_weight,
              followup_weight: profile.followup_weight,
              level_min: profile.level_min,
              level_max: profile.level_max,
              topic: metadata.topic || "",
              subtopic: profile.subtopic,
              interview_profiles: profile.interview_profiles,
              status: profile.status,
              concepts: profile.concepts,
            },
          },
        );
        setProfile(next);
      }
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const formID = useId();
  const activeFields = folder.config.schema.fields.filter((f) => f.active);
  const questionKey = folder.config.card.question_fields[0];
  const answerKey =
    interview && activeFields.some((f) => f.key === "short_answer")
      ? "short_answer"
      : folder.config.card.answer_fields[0];
  const mainFields = activeFields.filter(
    (f) => f.key === questionKey || f.key === answerKey,
  );
  const fullField = interview
    ? activeFields.find((f) => f.key === "answer" && f.key !== answerKey)
    : undefined;
  const exampleFields = activeFields.filter(
    (f) =>
      ["example", "example_translation"].includes(f.key) &&
      !mainFields.includes(f),
  );
  const additionalFields = activeFields.filter(
    (f) =>
      !mainFields.includes(f) && f !== fullField && !exampleFields.includes(f),
  );
  const defaults = initialConfig(folder.template_key);
  const labels: Record<string, string> = {
    question: "Вопрос",
    short_answer: "Краткий ответ",
    answer: "Full Answer",
    foreign: "Слово или фраза",
    native: "Перевод",
    name: "Формула / название",
    formula: "Формула",
    topic: "Тема",
  };
  const labelFor = (field: Folder["config"]["schema"]["fields"][number]) => {
    const original = [
      ...defaults.schema.fields,
      ...defaults.metadata_schema.fields,
    ].find((f) => f.key === field.key);
    return original?.label === field.label
      ? labels[field.key] || field.label
      : field.label;
  };
  const fieldInput = (field: Folder["config"]["schema"]["fields"][number]) => (
    <label key={field.key}>
      {labelFor(field)}
      {field.required ? " *" : ""}
      <textarea
        autoFocus={field.key === questionKey}
        aria-label={field.label}
        required={field.required}
        rows={3}
        maxLength={64000}
        value={values[field.key] || ""}
        onChange={(e) => {
          setValues((v) => ({ ...v, [field.key]: e.target.value }));
          setDirty(true);
        }}
      />
    </label>
  );
  const metadataInput = (
    field: Folder["config"]["metadata_schema"]["fields"][number],
  ) => (
    <label key={field.key}>
      {labelFor(field)}
      <input
        aria-label={field.label}
        required={field.required}
        list={field.key === "topic" ? `${formID}-topics` : undefined}
        maxLength={field.key === "topic" ? 200 : undefined}
        value={metadata[field.key] || ""}
        onChange={(e) => {
          setMetadata((v) => ({ ...v, [field.key]: e.target.value }));
          setDirty(true);
        }}
      />
    </label>
  );
  const draft = {
    ...material,
    id: material?.id || "draft",
    values,
    metadata,
    difficulty,
  } as Material;
  const kindName =
    folder.template_key === "english_words"
      ? "слово"
      : folder.template_key === "formulas"
        ? "формулу"
        : "вопрос";
  return (
    <Modal
      fidelity
      drawer
      title={`${material ? "Редактировать" : "Создать"} ${kindName}`}
      onClose={close}
      footer={
        <>
          <button className="btn" type="button" onClick={close} disabled={busy}>
            Отмена
          </button>
          <button
            className="btn primary"
            type="submit"
            form={formID}
            aria-label="Save material"
            disabled={busy || profileLoading || profileFailed}
          >
            {busy ? "Сохранение…" : "Сохранить"}
          </button>
        </>
      }
    >
      <form
        id={formID}
        className="fidelity-material-form"
        onSubmit={save}
        onInvalidCapture={(e) => {
          let node = (e.target as HTMLElement).parentElement;
          while (node && node !== e.currentTarget) {
            if (node instanceof HTMLDetailsElement) node.open = true;
            node = node.parentElement;
          }
        }}
      >
        <Segmented
          label="Режим редактора"
          values={["Редактор", "Предпросмотр"]}
          value={preview ? "Предпросмотр" : "Редактор"}
          onChange={(value) => setPreview(value === "Предпросмотр")}
        />
        {inTraining && (
          <p className="hint">
            Изменения появятся при следующем показе. Текущая карточка сессии
            сохраняет свой снимок.
          </p>
        )}
        {preview ? (
          <MaterialContent folder={folder} material={draft} />
        ) : (
          <div className="editor-form">
            {mainFields.map(fieldInput)}
            {fullField && (
              <details open={!!values[fullField.key]}>
                <summary>Полный ответ</summary>
                {fieldInput(fullField)}
              </details>
            )}
            <div className="form-grid">
              {folder.config.metadata_schema.fields
                .filter((f) => f.active && f.key === "topic")
                .map(metadataInput)}
              <label>
                Сложность
                <Select
                  aria-label="Difficulty"
                  value={difficulty}
                  onChange={(e) => {
                    setDifficulty(e.target.value as Material["difficulty"]);
                    setDirty(true);
                  }}
                >
                  <option value="easy">Лёгкая</option>
                  <option value="medium">Средняя</option>
                  <option value="hard">Сложная</option>
                </Select>
              </label>
            </div>
            <datalist id={`${formID}-topics`}>
              {topics
                .filter((t) => t.name)
                .map((t) => (
                  <option key={t.name} value={t.name} />
                ))}
            </datalist>
            {!!exampleFields.length && (
              <details open={folder.template_key === "english_words"}>
                <summary>Примеры</summary>
                {exampleFields.map(fieldInput)}
              </details>
            )}
            {(additionalFields.length > 0 ||
              folder.config.metadata_schema.fields.some(
                (f) => f.active && f.key !== "topic",
              )) && (
              <details className="editor-additional">
                <summary>Дополнительные поля</summary>
                {additionalFields.map(fieldInput)}
                {folder.config.metadata_schema.fields
                  .filter((f) => f.active && f.key !== "topic")
                  .map(metadataInput)}
                <p className="hint">
                  Markdown, код и формулы сохраняются как текст. HTML не
                  исполняется.
                </p>
              </details>
            )}
            {interview && (
              <details className="editor-interview-profile">
                <summary>Профиль интервью</summary>
                {profileLoading ? (
                  <Spinner label="Loading interview profile…" />
                ) : (
                  <InterviewProfileFields
                    value={profile}
                    disabled={busy || profileFailed}
                    onChange={(next) => {
                      setProfile(next);
                      setDirty(true);
                    }}
                  />
                )}
              </details>
            )}
          </div>
        )}
        {error && (
          <ErrorBox
            error={error}
            retry={profileFailed ? () => void loadProfile() : undefined}
          />
        )}
      </form>
      {!preview && folder.template_key === "formulas" && savedID && (
        <details className="editor-exercises">
          <summary>Практические упражнения</summary>
          <ExerciseManager materialID={savedID} />
        </details>
      )}
    </Modal>
  );
}

export function MaterialDetails({
  folder,
  material,
  planId,
  onClose,
  onEdit,
  onCopy,
  onChanged,
}: {
  folder: Folder;
  material: Material;
  planId?: string;
  onClose: () => void;
  onEdit: () => void;
  onCopy?: () => void;
  onChanged: () => void;
}) {
  const { notify } = useLibrary();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const p = material.progress;
  async function progressAction(action: string) {
    if (!planId || !p) return;
    setBusy(true);
    setError("");
    try {
      const session = await post<SessionView>(
        `/training/plans/${planId}/sessions`,
      );
      await post(
        `/training/sessions/${session.session.id}/materials/${material.id}/${action}`,
        { command_id: createClientUUID(), expected_version: p.version },
      );
      notify(
        action === "start-final"
          ? "Final review is ready. Open training to begin."
          : "Rehab skipped. Your main review date is unchanged.",
      );
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await api(`/folders/${folder.id}/materials/${material.id}`, {
        method: "DELETE",
      });
      notify("Material removed from your library.");
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      fidelity
      title="Material details"
      subtitle={folder.title}
      onClose={onClose}
      drawer
    >
      <div className="material-details-body" data-testid="material-details">
        <div className="details-heading">
          <span className="subtle-tag">{topicOf(material) || "No topic"}</span>
          <span className={`difficulty-label ${material.difficulty}`}>
            {material.difficulty}
          </span>
          {onCopy && (
            <button className="btn" onClick={onCopy}>
              Copy question
            </button>
          )}
          <button className="btn" onClick={onEdit}>
            <Edit3 size={18} />
            {folder.template_key === "english_words"
              ? "Edit word"
              : "Edit material"}
          </button>
        </div>
        {folder.config.schema.fields
          .filter((f) => f.active && material.values[f.key])
          .map((field) => (
            <section className="detail-field" key={field.key}>
              <div className="detail-field-heading">
                <span className="eyebrow">{field.label}</span>
                {folder.template_key === "english_words" &&
                  field.key === "foreign" && (
                    <PronounceButton text={material.values[field.key]!} />
                  )}
              </div>
              <Markdown value={material.values[field.key]!} field={field.key} />
            </section>
          ))}
        <div className="panel material-details-progress">
          <h3>Learning progress</h3>
          {p ? (
            <>
              <div className="detail-pair">
                <span>Algorithm</span>
                <strong>
                  {algorithmNames[p.algorithm_key] || p.algorithm_key}
                </strong>
              </div>
              <div className="detail-pair">
                <span>Stage</span>
                <strong>{p.completed_at ? "Completed" : p.stage}</strong>
              </div>
              <div className="detail-pair">
                <span>Main review</span>
                <DateValue value={p.stage_review_at} />
              </div>
              {p.rehab_active && (
                <div className="detail-pair">
                  <span>Rehab · day {p.rehab_step + 1}</span>
                  <DateValue value={p.rehab_review_at} />
                </div>
              )}
              {p.extra_review_at && (
                <div className="detail-pair">
                  <span>Extra review</span>
                  <DateValue value={p.extra_review_at} />
                </div>
              )}
              {p.target_at && (
                <div className="detail-pair">
                  <span>Final review target</span>
                  <DateValue value={p.target_at} />
                </div>
              )}
              {p.can_start_final && (
                <button
                  className="btn small"
                  disabled={busy}
                  onClick={() => progressAction("start-final")}
                >
                  Start final review early
                  <ArrowRight size={15} />
                </button>
              )}
              {p.rehab_active && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => progressAction("skip-rehab")}
                >
                  Skip rehab
                </button>
              )}
            </>
          ) : (
            <p className="muted">
              Not started yet. This material will enter its learning schedule
              when it joins the training pool.
            </p>
          )}
        </div>
        {folder.template_key === "formulas" && (
          <ExerciseManager materialID={material.id} />
        )}
        {error && <ErrorBox error={error} />}
        {deleting ? (
          <div className="delete-confirm">
            <p>
              Remove “{materialTitle(material, folder)}” from your library and
              future training?
            </p>
            <button className="btn danger" disabled={busy} onClick={remove}>
              Delete material
            </button>
            <button className="text-button" onClick={() => setDeleting(false)}>
              Keep material
            </button>
          </div>
        ) : (
          <button
            className="text-button danger-text"
            onClick={() => setDeleting(true)}
          >
            <Trash2 size={15} />
            Delete material
          </button>
        )}
      </div>
    </Modal>
  );
}
function ExerciseManager({ materialID }: { materialID: string }) {
  const [items, setItems] = useState<Exercise[]>([]);
  const [editing, setEditing] = useState<Exercise | "new" | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let alive = true;
    void api<Exercise[]>(`/materials/${materialID}/exercises?limit=100`)
      .then((x) => {
        if (alive) setItems(x || []);
      })
      .catch((e) => {
        if (alive) setError(errorText(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [materialID, revision]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const fields = Object.fromEntries(
        ["problem", "answer", "solution", "hint"].map((key) => [
          key,
          String(form.get(key) || ""),
        ]),
      );
      await api(
        `/materials/${materialID}/exercises${editing && editing !== "new" ? `/${editing.id}` : ""}`,
        {
          method: editing === "new" ? "POST" : "PUT",
          body: {
            ...fields,
            ...(editing && editing !== "new"
              ? { expected_version: editing.version }
              : {}),
          },
        },
      );
      setEditing(null);
      setRevision((n) => n + 1);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  async function remove(exercise: Exercise) {
    if (
      !window.confirm(
        "Delete this exercise? Already displayed cards will keep their current content.",
      )
    )
      return;
    setBusy(true);
    try {
      await api(
        `/materials/${materialID}/exercises/${exercise.id}?expected_version=${exercise.version}`,
        { method: "DELETE" },
      );
      setRevision((n) => n + 1);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="exercises">
      <div className="section-top">
        <h3>Practice exercises</h3>
        <button className="button small" onClick={() => setEditing("new")}>
          <Plus size={14} />
          Add exercise
        </button>
      </div>
      <p className="muted">
        Add at least one exercise to include this formula in training.
      </p>
      {loading ? (
        <Spinner label="Loading exercises…" />
      ) : (
        items.map((ex) => (
          <div className="exercise-item" key={ex.id}>
            <p>{ex.problem}</p>
            <div className="button-row">
              <button className="text-button" onClick={() => setEditing(ex)}>
                Edit
              </button>
              <button
                className="icon-button danger-text"
                aria-label="Delete exercise"
                disabled={busy}
                onClick={() => remove(ex)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ))
      )}
      {editing && (
        <form
          key={editing === "new" ? "new" : editing.id}
          className="exercise-form"
          onSubmit={save}
        >
          {(["problem", "answer", "solution", "hint"] as const).map((key) => (
            <label key={key}>
              {key[0].toUpperCase() + key.slice(1)}
              {key === "hint" && <span className="optional">optional</span>}
              <textarea
                name={key}
                required={key !== "hint"}
                rows={key === "solution" ? 4 : 2}
                maxLength={key === "hint" ? 16000 : 64000}
                defaultValue={editing === "new" ? "" : editing[key]}
              />
            </label>
          ))}
          <div className="button-row">
            <button className="button primary small" disabled={busy}>
              {busy ? "Saving…" : "Save exercise"}
            </button>
            <button
              className="button small"
              type="button"
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && <ErrorBox error={error} />}
    </section>
  );
}
