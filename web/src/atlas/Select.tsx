import {
  Children,
  isValidElement,
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type SelectHTMLAttributes,
  type ReactNode,
} from "react";
import { ChevronDown } from "lucide-react";
import { DropdownOptions, type SelectOption } from "./DropdownOptions";
function collect(children: ReactNode): SelectOption[] {
  return Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{
        value?: string | number;
        children?: ReactNode;
        disabled?: boolean;
      }>(child)
    )
      return [];
    if (child.type === "option") {
      const label = Children.toArray(child.props.children).join("");
      return [
        {
          value: String(child.props.value ?? label),
          label,
          disabled: child.props.disabled,
        },
      ];
    }
    return collect(child.props.children);
  });
}
/** Native form value bridge; the interactive surface follows the ARIA select-only combobox pattern. */
export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement>
>(function Select(
  {
    children,
    value,
    defaultValue,
    onChange,
    className = "",
    disabled,
    id: providedId,
    ...props
  },
  forwardedRef,
) {
  const options = collect(children),
    generated = useId(),
    id = providedId || generated;
  const [local, setLocal] = useState(
      String(defaultValue ?? options[0]?.value ?? ""),
    ),
    [open, setOpen] = useState(false),
    [index, setIndex] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null),
    native = useRef<HTMLSelectElement>(null),
    typed = useRef({ text: "", time: 0 });
  const current = String(value ?? local),
    selected = options.find((o) => o.value === current),
    list = id + "-list";
  const choose = (v: string) => {
    setLocal(v);
    if (native.current) {
      native.current.value = v;
      native.current.dispatchEvent(new Event("change", { bubbles: true }));
    }
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const show = () => {
    setIndex(
      Math.max(
        0,
        options.findIndex((o) => o.value === current),
      ),
    );
    setOpen(true);
  };
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  if (props.multiple || Number(props.size) > 1 || options.length > 100)
    return (
      <select
        {...props}
        id={providedId}
        ref={forwardedRef}
        className={className}
        value={value}
        defaultValue={defaultValue}
        onChange={onChange}
        disabled={disabled}
      >
        {children}
      </select>
    );
  return (
    <span className={"atlas-select " + className}>
      <button
        ref={trigger}
        type="button"
        id={id}
        className="select-control select-trigger"
        role="combobox"
        aria-label={props["aria-label"]}
        aria-labelledby={props["aria-labelledby"]}
        aria-describedby={props["aria-describedby"]}
        aria-invalid={props["aria-invalid"]}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={list}
        aria-activedescendant={open ? list + "-" + index : undefined}
        disabled={disabled}
        title={props.title}
        onClick={() => (open ? setOpen(false) : show())}
        onBlur={(e) => {
          if (!e.relatedTarget?.closest(".dropdown-motion")) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            if (open) {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
            }
            return;
          }
          if (e.key === "Tab") {
            setOpen(false);
            return;
          }
          const enabled = options
            .map((o, i) => (!o.disabled ? i : -1))
            .filter((i) => i >= 0);
          if (!enabled.length) return;
          if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
            e.preventDefault();
            if (!open) {
              show();
              if (e.key === "Home") setIndex(enabled[0]);
              if (e.key === "End") setIndex(enabled.at(-1)!);
              return;
            }
            let at = enabled.indexOf(index);
            setIndex(
              e.key === "Home"
                ? enabled[0]
                : e.key === "End"
                  ? enabled.at(-1)!
                  : enabled[
                      Math.max(
                        0,
                        Math.min(
                          enabled.length - 1,
                          at + (e.key === "ArrowDown" ? 1 : -1),
                        ),
                      )
                    ],
            );
            return;
          }
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (open && options[index] && !options[index].disabled)
              choose(options[index].value);
            else show();
            return;
          }
          if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
            const now = performance.now();
            typed.current.text =
              now - typed.current.time > 650
                ? e.key
                : typed.current.text + e.key;
            typed.current.time = now;
            const i = options.findIndex(
              (o) =>
                !o.disabled &&
                o.label
                  .toLocaleLowerCase()
                  .startsWith(typed.current.text.toLocaleLowerCase()),
            );
            if (i >= 0) {
              if (!open) setOpen(true);
              setIndex(i);
            }
          }
        }}
      >
        <span className="select-value">{selected?.label || "Выберите…"}</span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          style={{ rotate: open ? "180deg" : "0deg" }}
        />
      </button>
      <select
        hidden
        aria-hidden="true"
        tabIndex={-1}
        name={props.name}
        value={current}
        disabled={disabled}
        required={props.required}
        ref={(node) => {
          native.current = node;
          if (typeof forwardedRef === "function") forwardedRef(node);
          else if (forwardedRef) forwardedRef.current = node;
        }}
        onChange={(e) => {
          setLocal(e.target.value);
          onChange?.(e);
        }}
      >
        {children}
      </select>
      <DropdownOptions
        open={open}
        anchor={trigger}
        id={list}
        options={options}
        index={index}
        value={current}
        onIndex={setIndex}
        onChoose={choose}
        onClose={() => setOpen(false)}
      />
    </span>
  );
});
