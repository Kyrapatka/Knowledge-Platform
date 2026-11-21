import { useState, useEffect, useRef } from "react";
export function IntensityInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(String(value));
  }, [value]);
  const commit = () => {
    const n = Number(draft);
    if (draft.trim() && Number.isInteger(n) && n >= 0 && n <= 200) {
      onChange(n);
      setDraft(String(n));
    } else setDraft(String(value));
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label="Точное значение интенсивности"
      value={draft}
      onFocus={() => (focused.current = true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setDraft(String(value));
        }
      }}
    />
  );
}
export function magneticValue(raw: number) {
  const guide = Math.round(raw / 5) * 5,
    d = raw - guide;
  const radius = guide % 50 === 0 ? 2.5 : guide % 10 === 0 ? 2.4 : 2.2;
  return Math.round(raw - d * 0.95 * Math.max(0, 1 - Math.abs(d) / radius));
}
