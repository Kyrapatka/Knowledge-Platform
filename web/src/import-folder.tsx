import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  Upload,
  ArrowRight,
  FileCheck,
} from "lucide-react";
import { ApiError, errorText, upload } from "./api";
import {
  exampleFileNames,
  exampleJSON,
  importPrompts,
  type ImportTemplate,
} from "./import-spec";
import { ErrorBox, Modal } from "./ui";
import { useLibrary } from "./library/context";
import { useLibraryPreferences } from "./library/preferences-context";
import { useAppearance } from "./atlas/provider";
import { FolderAppearance as AppearanceControls } from "./atlas/FolderAppearance";
import type { FolderAppearance } from "./atlas/folder-appearance";
import { resolvedFolderAppearance } from "./atlas/folder-style";
import { FolderCardPreview } from "./atlas/folder-card-preview";
import { SoftWindText } from "./atlas/SoftWindText";

type ImportIssue = { item?: number; field: string; message: string };
type ImportPreview = {
  valid: boolean;
  format_version: number;
  template: ImportTemplate;
  folder_name: string;
  items_count: number;
  warnings: string[];
  errors?: ImportIssue[];
};
type ImportResult = {
  folder_id: string;
  folder_name: string;
  template: ImportTemplate;
  items_created: number;
  warnings: string[];
};

const labels: Record<ImportTemplate, string> = {
  interview_questions: "Вопросы для интервью",
  english_words: "Английские слова",
};

export function ImportFolder({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (result: ImportResult) => void | Promise<void>;
}) {
  const navigate = useNavigate();
  const { reload } = useLibrary();
  const { preferences: visual } = useAppearance();
  const { dispatch } = useLibraryPreferences();
  const generation = useRef(0),
    alive = useRef(true),
    mutation = useRef(false),
    lastSource = useRef("");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(
    () => () => {
      alive.current = false;
      generation.current++;
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );
  const [step, setStep] = useState<0 | 1 | 2>(0),
    [source, setSource] = useState(""),
    [result, setResult] = useState<ImportResult | null>(null),
    [unconfirmed, setUnconfirmed] = useState(false),
    [appearance, setAppearance] = useState<FolderAppearance>();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [issues, setIssues] = useState<ImportIssue[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [template, setTemplate] = useState<ImportTemplate>(
    "interview_questions",
  );
  const [copied, setCopied] = useState(false);

  async function validate(next: File) {
    const token = ++generation.current;
    setFile(next);
    setPreview(null);
    setIssues([]);
    setError("");
    if (!next.name.toLowerCase().endsWith(".json")) {
      setError("Only .json files are supported.");
      return;
    }
    if (next.size > 10 * 1024 * 1024) {
      setError("The file is larger than 10 MB.");
      return;
    }
    setBusy(true);
    try {
      const result = await upload<ImportPreview>(
        "/folders/import/validate",
        next,
      );
      if (!alive.current || token !== generation.current) return;
      setPreview(result);
      setTemplate(result.template);
      setIssues(result.errors || []);
      setStep(1);
    } catch (cause) {
      if (!alive.current || token !== generation.current) return;
      const details = importErrors(cause);
      setIssues(details);
      setError(details.length ? "Cannot import this file." : errorText(cause));
    } finally {
      if (alive.current && token === generation.current) setBusy(false);
    }
  }

  async function selectFile(next: File) {
    if (mutation.current) return;
    const token = ++generation.current;
    setFile(next);
    setPreview(null);
    setResult(null);
    setAppearance(undefined);
    setIssues([]);
    setError("");
    setSource("");
    setBusy(false);
    setStep(0);
    setUnconfirmed(false);
    try {
      if (!next.name.toLowerCase().endsWith(".json"))
        throw new Error("Выберите файл .json.");
      if (next.size > 10 * 1024 * 1024) throw new Error("Файл больше 10 МиБ.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await next.arrayBuffer(),
      );
      if (alive.current && generation.current === token) {
        setSource(text);
        lastSource.current = text;
      }
    } catch (cause) {
      if (alive.current && generation.current === token)
        setError(errorText(cause));
    }
  }
  function checkFile() {
    if (!file || busy) return;
    const next =
      source === lastSource.current
        ? file
        : new File([source], file.name, { type: "application/json" });
    lastSource.current = source;
    void validate(next);
  }
  function close() {
    if (busy) return;
    if (
      !result &&
      file &&
      !window.confirm(
        "Выйти без импорта? Выбранный файл и несохранённые правки будут закрыты.",
      )
    )
      return;
    onClose();
  }
  function reset() {
    if (
      busy ||
      !window.confirm(
        "Начать импорт папки заново? Файл и правки будут очищены; существующие папки сохранятся.",
      )
    )
      return;
    generation.current++;
    setFile(null);
    setSource("");
    lastSource.current = "";
    setPreview(null);
    setResult(null);
    setIssues([]);
    setError("");
    setAppearance(undefined);
    setUnconfirmed(false);
    setStep(0);
  }

  function dropped(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const next = event.dataTransfer.files[0];
    if (event.dataTransfer.files.length !== 1) {
      setError("Перетащите ровно один JSON-файл.");
      return;
    }
    if (next) void selectFile(next);
  }

  async function submit() {
    if (!file || !preview?.valid || mutation.current || unconfirmed) return;
    mutation.current = true;
    const token = ++generation.current;
    setBusy(true);
    setError("");
    setIssues([]);
    try {
      const created = await upload<ImportResult>("/folders/import", file);
      if (!alive.current || generation.current !== token) return;
      if (appearance)
        dispatch({
          type: "folder",
          id: created.folder_id,
          patch: { atlasAppearance: appearance },
        });
      setResult(created);
      setStep(2);
      try {
        await onImported(created);
      } catch {
        setError(
          "Папка сохранена, но библиотека не обновилась. Повторите обновление перед открытием.",
        );
      }
    } catch (cause) {
      if (!alive.current || generation.current !== token) return;
      const details = importErrors(cause);
      setIssues(details);
      setError(details.length ? "Cannot import this file." : errorText(cause));
      if (!(cause instanceof ApiError) || cause.status >= 500)
        setUnconfirmed(true);
    } finally {
      mutation.current = false;
      if (alive.current && generation.current === token) setBusy(false);
    }
  }

  async function copyPrompt() {
    let success = false;
    try {
      await navigator.clipboard.writeText(importPrompts[template]);
      success = true;
    } catch {
      const area = document.createElement("textarea");
      area.value = importPrompts[template];
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      try {
        success = document.execCommand("copy");
      } catch {
        success = false;
      } finally {
        area.remove();
      }
    }
    if (!alive.current) return;
    if (!success) {
      setError(
        "Копирование недоступно. Выделите текст промпта или скачайте пример файла.",
      );
      return;
    }
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1800);
  }

  function downloadExample() {
    const blob = new Blob([exampleJSON(template) + "\n"], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exampleFileNames[template];
    link.click();
    URL.revokeObjectURL(url);
  }

  const samples = useMemo<Array<{ q: string; a: string }>>(() => {
    if (!preview?.valid) return [];
    try {
      const raw = JSON.parse(source);
      if (!Array.isArray(raw.items)) return [];
      return raw.items.slice(0, 3).flatMap((item: Record<string, unknown>) => {
        const q =
          preview.template === "english_words" ? item.word : item.question;
        const a =
          preview.template === "english_words"
            ? item.translation
            : item.short_answer;
        return typeof q === "string" && typeof a === "string" ? [{ q, a }] : [];
      });
    } catch {
      return [];
    }
  }, [preview, source]);
  const resolved = resolvedFolderAppearance(
    visual,
    preview?.template || template,
    undefined,
    undefined,
    undefined,
    appearance,
  );
  const phase = result
    ? "success"
    : busy
      ? "validating"
      : error || issues.length
        ? "error"
        : preview?.valid
          ? "preview"
          : file
            ? "selected"
            : "idle";
  return (
    <Modal
      fidelity
      windTitle
      wide
      title="Импорт папки"
      onClose={close}
      footer={
        result ? (
          <button className="btn primary" aria-label="Done" onClick={onClose}>
            Готово
          </button>
        ) : (
          <>
            <button className="btn" disabled={busy} onClick={close}>
              Отмена
            </button>
            {file && (
              <button className="btn" disabled={busy} onClick={reset}>
                Начать заново
              </button>
            )}
            {step === 1 && (
              <button
                className="btn"
                disabled={busy}
                onClick={() => setStep(0)}
              >
                Назад к файлу
              </button>
            )}
            {step === 0 || !preview?.valid ? (
              <button
                className="btn primary"
                aria-label="Check file"
                disabled={!file || !source || busy}
                onClick={checkFile}
              >
                {busy ? "Проверка…" : "Проверить файл"}
              </button>
            ) : (
              <button
                className="btn primary"
                aria-label="Import folder"
                disabled={busy || unconfirmed}
                onClick={() => void submit()}
              >
                <Upload size={17} />
                {busy ? "Импорт…" : "Импортировать папку"}
              </button>
            )}
          </>
        )
      }
    >
      <div className="folder-import atlas-folder-import" data-phase={phase}>
        <nav className="folder-import-steps" aria-label="Шаги импорта папки">
          {["Файл", "Проверка", "Результат"].map((label, index) => (
            <button
              key={label}
              aria-current={step === index ? "step" : undefined}
              disabled={
                busy ||
                (index === 2
                  ? !result
                  : !!result || (index === 1 && !preview?.valid))
              }
              onClick={() => setStep(index as 0 | 1 | 2)}
            >
              <span>{index + 1}</span>
              <SoftWindText>{label}</SoftWindText>
            </button>
          ))}
        </nav>
        <p className="folder-import-subtitle">
          Загрузите JSON-файл, проверьте содержимое и начните обучение.
          <br />
          <span className="hint">
            Файл проверяется до сохранения. Папка и материалы сохраняются в
            вашем аккаунте.
          </span>
        </p>
        {result ? (
          <div className="folder-import-success" role="status">
            {error && <ErrorBox error={error} retry={reload} />}
            <CheckCircle2 size={48} />
            <h2>Папка импортирована</h2>
            <h3>{result.folder_name}</h3>
            <button
              className="btn primary"
              onClick={async () => {
                await reload();
                onClose();
                navigate(`/folders/${result.folder_id}`);
              }}
            >
              Открыть папку
              <ArrowRight size={17} />
            </button>
            <p>
              Добавлено материалов: <strong>{result.items_created}</strong>.
            </p>
            {(result.warnings || []).map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        ) : (
          <>
            {step === 0 && (
              <div
                className={`folder-dropzone ${dragging ? "drag-over" : ""}`}
                data-testid="folder-dropzone"
                onDragEnter={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "copy";
                }}
                onDragLeave={(e) => {
                  if (!(
                    e.relatedTarget instanceof Node &&
                    e.currentTarget.contains(e.relatedTarget)
                  ))
                    setDragging(false);
                }}
                onDrop={dropped}
              >
                <FileJson size={35} />
                <h3>Перетащите JSON-файл сюда</h3>
                <p>.json · UTF-8 · до 10 МиБ</p>
                <button
                  className="btn"
                  aria-label="Choose file"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  <Upload size={17} />
                  {file ? "Заменить файл" : "Выбрать файл"}
                </button>
                <input
                  ref={input}
                  type="file"
                  className="sr-only"
                  aria-label="JSON file"
                  tabIndex={-1}
                  accept=".json,application/json"
                  onChange={(e) => {
                    const next = e.target.files?.[0];
                    if (next) void selectFile(next);
                    e.target.value = "";
                  }}
                />
              </div>
            )}
            {file && (
              <div className="selected-file" role="status">
                <FileCheck size={23} />
                <span>
                  <strong>{file.name}</strong>
                  <small>
                    {file.size.toLocaleString("ru")} байт ·{" "}
                    {busy
                      ? "Проверка…"
                      : preview?.valid
                        ? "Проверено"
                        : "Требует проверки"}
                  </small>
                </span>
              </div>
            )}
            {error && <ErrorBox error={error} />}
            {!!issues.length && (
              <div className="folder-import-errors" role="alert">
                <div>
                  {issues.map((issue, index) => (
                    <p key={index}>
                      <code>
                        {issue.item !== undefined
                          ? `items[${issue.item}].`
                          : ""}
                        {issue.field}
                      </code>{" "}
                      — {issue.message}
                    </p>
                  ))}
                </div>
              </div>
            )}
            {unconfirmed && (
              <div className="folder-import-errors" role="alert">
                <p>
                  Результат импорта не подтверждён. Проверьте библиотеку перед
                  повторной попыткой: папка могла сохраниться.
                </p>
                <button
                  className="btn"
                  onClick={async () => {
                    await reload();
                    onClose();
                    navigate("/");
                  }}
                >
                  Проверить библиотеку
                </button>
              </div>
            )}
            {preview?.valid && step === 1 && (
              <section
                className="folder-file-preview panel"
                aria-label="Import preview"
              >
                <div className="section-title">
                  <h3>{preview.folder_name}</h3>
                  <span className="badge">{labels[preview.template]}</span>
                </div>
                <p className="hint">
                  Материалов: {preview.items_count}. Файл проверен и ещё не
                  сохранён.
                </p>
                <ol>
                  {samples.map((sample, index) => (
                    <li key={index}>
                      <strong>{sample.q}</strong>
                      <span>{sample.a}</span>
                    </li>
                  ))}
                </ol>
                {(preview.warnings || []).map((w) => (
                  <p className="hint" key={w}>
                    {w}
                  </p>
                ))}
              </section>
            )}
            {preview?.valid && step === 1 && (
              <details className="import-appearance">
                <summary>Оформление импортируемой папки</summary>
                <AppearanceControls
                  value={resolved}
                  onChange={setAppearance}
                  kind={
                    preview.template === "english_words" ? "word" : "question"
                  }
                />
                <div className="import-appearance-preview">
                  <FolderCardPreview
                    folder={{
                      title: preview.folder_name,
                      template_key: preview.template,
                      material_count: preview.items_count,
                    }}
                    appearance={{ atlasAppearance: resolved }}
                    section="Без секции"
                  />
                </div>
              </details>
            )}
            {!!source && (
              <details className="folder-source-editor">
                <summary>Исправить JSON без повторного выбора файла</summary>
                <label>
                  JSON папки
                  <textarea
                    aria-label="JSON папки"
                    spellCheck={false}
                    value={source}
                    disabled={busy}
                    onChange={(e) => {
                      setSource(e.target.value);
                      setPreview(null);
                      setIssues([]);
                      setError("");
                    }}
                  />
                </label>
                <button
                  className="btn"
                  disabled={busy || !source || unconfirmed}
                  onClick={checkFile}
                >
                  Проверить изменения
                </button>
              </details>
            )}
          </>
        )}
        <details className="folder-import-help">
          <summary>Как подготовить файл</summary>
          <ol>
            <li>Один объект JSON в UTF-8, до 10 МиБ.</li>
            <li>
              <code>format_version: 1</code>, объект <code>folder</code> и
              непустой массив <code>items</code>.
            </li>
            <li>
              Вопросы для интервью или английские слова. Проверка выполняется до
              импорта.
            </li>
          </ol>
          <div
            className="segmented"
            role="group"
            aria-label="Пример структуры JSON"
          >
            {(Object.keys(labels) as ImportTemplate[]).map((key) => (
              <button
                key={key}
                className={template === key ? "selected" : ""}
                aria-pressed={template === key}
                onClick={() => {
                  setTemplate(key);
                  setCopied(false);
                }}
              >
                {labels[key]}
              </button>
            ))}
          </div>
          <div className="section-title">
            <h3>Пример JSON</h3>
            <div className="inline-actions">
              <button
                className="btn"
                aria-label="Download example"
                onClick={downloadExample}
              >
                <Download size={16} />
                Скачать пример
              </button>
            </div>
          </div>
          <pre tabIndex={0} aria-label="Пример JSON">
            <code>{exampleJSON(template)}</code>
          </pre>
          <details>
            <summary>Подготовить файл с помощью AI</summary>
            <p>
              Замените тему в квадратных скобках и используйте промпт для
              подготовки файла. Проверьте результат перед импортом.
            </p>
            <button
              className="btn"
              aria-label="Copy prompt"
              onClick={() => void copyPrompt()}
            >
              <Copy size={16} />
              {copied ? "Скопировано" : "Скопировать промпт"}
            </button>
            <pre tabIndex={0}>
              <code>{importPrompts[template]}</code>
            </pre>
          </details>
        </details>
      </div>
    </Modal>
  );
}

function importErrors(error: unknown): ImportIssue[] {
  if (!(error instanceof ApiError)) return [];
  const direct = error.data?.errors;
  if (Array.isArray(direct)) return direct as ImportIssue[];
  const validation = error.data?.validation as
    { errors?: ImportIssue[] } | undefined;
  return Array.isArray(validation?.errors) ? validation.errors : [];
}
