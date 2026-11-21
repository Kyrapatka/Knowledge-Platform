import { useRef } from "react";
import { SelectionIndicator } from "./selection-indicator";

// Pure donor control. Values belong to the caller, not a copied demo store.
export function Segmented({
  values,
  value,
  onChange,
  label,
}: {
  values: string[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={host}
      className="segmented motion-selection atlas-source-segmented"
      role="group"
      aria-label={label}
    >
      <SelectionIndicator host={host} value={value} />
      {values.map((v) => (
        <button
          type="button"
          key={v}
          aria-label={v}
          aria-pressed={v === value}
          className={v === value ? "selected" : ""}
          onClick={() => onChange(v)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
