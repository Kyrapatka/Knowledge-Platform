import { DropdownOptions } from "./DropdownOptions";
import { useState, useId, useRef, useEffect } from "react";
export function Combobox({
  label,
  value,
  onChange,
  options,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [index, setIndex] = useState(0),
    id = useId(),
    ref = useRef<HTMLInputElement>(null),
    ignoreFocus = useRef(false);
  const filtered = options.filter((o) =>
    o.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  );
  useEffect(() => {
    if (open)
      document
        .getElementById(id + "-list-" + index)
        ?.scrollIntoView({ block: "nearest" });
  }, [index, open, id]);
  return (
    <div className="combobox-control">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        ref={ref}
        disabled={disabled}
        role="combobox"
        placeholder="Поиск и выбор…"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={id + "-list"}
        aria-activedescendant={
          open && filtered[index] ? id + "-list-" + index : undefined
        }
        value={
          open ? query : options.find((o) => o.value === value)?.label || ""
        }
        onClick={() => {
          if (!open) {
            setQuery("");
            setIndex(
              Math.max(
                0,
                options.findIndex((o) => o.value === value),
              ),
            );
            setOpen(true);
          }
        }}
        onFocus={() => {
          if (ignoreFocus.current) {
            ignoreFocus.current = false;
            return;
          }
          setOpen(true);
          setQuery("");
          setIndex(0);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.parentElement?.contains(e.relatedTarget))
            setOpen(false);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setIndex(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Tab") setOpen(false);
          if (open && (e.key === "Home" || e.key === "End")) {
            e.preventDefault();
            setIndex(e.key === "Home" ? 0 : Math.max(0, filtered.length - 1));
            return;
          }
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            return;
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setIndex((i) =>
              Math.max(
                0,
                Math.min(
                  filtered.length - 1,
                  i + (e.key === "ArrowDown" ? 1 : -1),
                ),
              ),
            );
          }
          if (e.key === "Enter" && open) {
            e.preventDefault();
            if (filtered[index]) onChange(filtered[index].value);
            setOpen(false);
          }
        }}
      />
      <DropdownOptions
        open={open}
        anchor={ref}
        id={id + "-list"}
        options={filtered}
        index={index}
        value={value}
        onIndex={setIndex}
        onClose={() => setOpen(false)}
        onChoose={(v) => {
          onChange(v);
          setOpen(false);
          if (document.activeElement !== ref.current) {
            ignoreFocus.current = true;
            ref.current?.focus();
          }
        }}
      />
    </div>
  );
}
