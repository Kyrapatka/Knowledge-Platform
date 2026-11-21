import {
  useId,
  useRef,
  type FocusEventHandler,
  type KeyboardEventHandler,
} from "react";
import { Search, X } from "lucide-react";
export function SearchField({
  value,
  onChange,
  placeholder = "Найти…",
  label = "Поиск",
  error,
  disabled,
  className = "",
  onFocus,
  onKeyDown,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
  onFocus?: FocusEventHandler<HTMLInputElement>;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
  id?: string;
}) {
  const input = useRef<HTMLInputElement>(null),
    errorId = useId();
  return (
    <div className={`search-control ${className}`}>
      <div className={`search-field${error ? " has-error" : ""}`}>
        <Search size={18} aria-hidden="true" />
        <input
          ref={input}
          id={id}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          disabled={disabled}
          onFocus={onFocus}
          onKeyDown={onKeyDown}
        />
        {value && (
          <button
            type="button"
            className="search-clear icon-btn"
            aria-label={`Очистить: ${label}`}
            disabled={disabled}
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {error && (
        <span className="field-error" aria-hidden="true" id={errorId}>
          {error}
        </span>
      )}
    </div>
  );
}
