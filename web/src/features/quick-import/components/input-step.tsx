import { Upload } from "lucide-react";
import type { RefObject } from "react";
export function InputStep({
  input,
  kind,
  busy,
  hasDraft,
  changed,
  original,
  template,
  textRef,
  onInput,
  onKind,
  onUpload,
  onReview,
  onEdited,
}: {
  input: string;
  kind: "text" | "json";
  busy: boolean;
  hasDraft: boolean;
  changed: boolean;
  original: boolean;
  template: string;
  textRef: RefObject<HTMLTextAreaElement | null>;
  onInput: (s: string) => void;
  onKind: (s: "text" | "json") => void;
  onUpload: (f?: File) => void;
  onReview: () => void;
  onEdited: () => void;
}) {
  return (
    <fieldset disabled={busy} className="qi-form qi-input import-input">
      <p>
        {template === "english_words"
          ? "Текст: слово — перевод. Примеры добавляйте отдельными строками. Неоднозначные фрагменты можно исправить при проверке."
          : "Текст: вопрос и ответ с подписями полей. Неоднозначные фрагменты можно исправить при проверке."}{" "}
        JSON загружается в формате основной платформы.
      </p>
      {original && (
        <p>
          Исходный текст сохранён отдельно от правок карточек.{" "}
          <button className="qi-source-link" onClick={onEdited}>
            Вернуться к изменённому тексту
          </button>
        </p>
      )}
      <label>
        Исходный текст
        <textarea
          ref={textRef}
          autoFocus
          className="qi-source source-input"
          aria-label="Import source"
          rows={12}
          value={input}
          readOnly={original}
          onChange={(e) => onInput(e.target.value)}
          placeholder={
            template === "english_words"
              ? "subtle — тонкий\nThere is a subtle difference."
              : "Question: What is a goroutine?\nShort answer: A lightweight concurrent function."
          }
        />
      </label>
      <div className="inline-actions qi-source-tools">
        <label className="upload-label">
          <Upload size={17} />
          Загрузить JSON
          <input
            type="file"
            aria-label="JSON file"
            accept=".json,application/json"
            disabled={original}
            onChange={(e) => {
              onKind("json");
              onUpload(e.target.files?.[0]);
            }}
          />
        </label>
        <small className="muted">
          {input.length.toLocaleString("ru")} символов ·{" "}
          {kind === "text" ? "текст до 1 МиБ" : "JSON UTF-8 до 10 МиБ"}
        </small>
        <details
          className="qi-format-options"
          onKeyDown={(e) => {
            if (e.key === "Escape" && e.currentTarget.open) {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.open = false;
              e.currentTarget
                .querySelector<HTMLElement>("summary")
                ?.focus({ preventScroll: true });
            }
          }}
        >
          <summary>Формат ввода</summary>
          <div className="segmented" role="group" aria-label="Input format">
            <button
              className={kind === "text" ? "selected" : ""}
              aria-label="Paste text"
              aria-pressed={kind === "text"}
              disabled={original}
              onClick={() => onKind("text")}
            >
              Текст
            </button>
            <button
              className={kind === "json" ? "selected" : ""}
              aria-label="Upload JSON"
              aria-pressed={kind === "json"}
              disabled={original}
              onClick={() => onKind("json")}
            >
              JSON
            </button>
          </div>
        </details>
      </div>
      {changed && hasDraft && (
        <p className="hint">
          Источник изменён. Повторная проверка заменит правки карточек после
          подтверждения.
        </p>
      )}
      {hasDraft && (
        <button className="btn" aria-label="Back to review" onClick={onReview}>
          Вернуться к проверке
        </button>
      )}
    </fieldset>
  );
}
