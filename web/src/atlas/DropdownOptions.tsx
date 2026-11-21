import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
export type SelectOption = { value: string; label: string; disabled?: boolean };
/** Shared presence/geometry/text/highlight layer for compact Select and searchable Combobox. */
export function DropdownOptions({
  open,
  anchor,
  id,
  options,
  index,
  value,
  onIndex,
  onChoose,
  onClose,
}: {
  open: boolean;
  anchor: RefObject<HTMLElement | null>;
  id: string;
  options: SelectOption[];
  index: number;
  value: string;
  onIndex: (i: number) => void;
  onChoose: (v: string) => void;
  onClose: () => void;
}) {
  const [present, setPresent] = useState(open),
    panel = useRef<HTMLDivElement>(null),
    highlight = useRef<HTMLSpanElement>(null),
    animations = useRef<Animation[]>([]),
    generation = useRef(0);
  useEffect(() => {
    if (open) setPresent(true);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (
        !anchor.current?.contains(e.target as Node) &&
        !panel.current?.contains(e.target as Node)
      )
        onClose();
    };
    const resize = () => onClose();
    document.addEventListener("pointerdown", close);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", resize);
    };
  }, [open, onClose]);
  useLayoutEffect(() => {
    const node = panel.current,
      trigger = anchor.current;
    if (!node || !trigger || !present) return;
    const token = ++generation.current,
      r = trigger.getBoundingClientRect();
    const interrupted = animations.current.some(
      (a) => a.playState === "running",
    );
    const current = interrupted ? node.getBoundingClientRect() : null;
    const textCurrent = Array.from(
      node.querySelectorAll<HTMLElement>(".dropdown-roll"),
    ).map((n) => ({
      n,
      transform: getComputedStyle(n).transform,
      opacity: getComputedStyle(n).opacity,
    }));
    animations.current.forEach((a) => a.cancel());
    animations.current = [];
    const reduce =
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motion === "minimal";
    const width = Math.min(innerWidth - 16, Math.max(r.width, 220)),
      height = Math.min(288, Math.max(48, options.length * 38 + 12));
    const above =
      innerHeight - r.bottom < Math.min(180, height) && r.top > height;
    const left = Math.max(8, Math.min(innerWidth - width - 8, r.left));
    const top = above ? r.top - height - 4 : r.bottom + 4;
    Object.assign(node.style, {
      left: left + "px",
      top: Math.max(8, top) + "px",
      width: width + "px",
      height: height + "px",
      transformOrigin: above ? "bottom left" : "top left",
    });
    node.dataset.direction = above ? "up" : "down";
    node.dataset.state = open ? "opening" : "closing";
    if (reduce) {
      node.dataset.state = open ? "open" : "closed";
      if (!open) setPresent(false);
      return;
    }
    const duration = open ? 350 : 310,
      delayCap = 120;
    const panelAnimation = node.animate(
      [
        {
          top: (current?.top ?? (open ? r.top : top)) + "px",
          left: (current?.left ?? (open ? r.left : left)) + "px",
          width: (current?.width ?? (open ? r.width : width)) + "px",
          height: (current?.height ?? (open ? r.height : height)) + "px",
          borderRadius: open ? "12px" : "16px",
        },
        {
          top: (open ? top : r.top) + "px",
          left: (open ? left : r.left) + "px",
          width: (open ? width : r.width) + "px",
          height: (open ? height : r.height) + "px",
          borderRadius: open ? "16px" : "12px",
        },
      ],
      { duration, easing: "cubic-bezier(.24,.68,.22,1)", fill: "both" },
    );
    animations.current.push(panelAnimation);
    textCurrent.forEach(({ n, transform, opacity }, i) => {
      const delta =
        r.top -
        n.getBoundingClientRect().top +
        Math.max(0, (r.height - 20) / 2);
      const home = `translateY(${delta}px) rotateX(${above ? -65 : 65}deg)`;
      const delay = Math.min(
        delayCap,
        (open ? i : options.length - 1 - i) * 28,
      );
      const a = n.animate(
        [
          {
            transform: interrupted
              ? transform
              : open
                ? home
                : "translateY(0) rotateX(0)",
            opacity: interrupted ? opacity : open ? 0 : 1,
          },
          {
            transform: open ? "translateY(0) rotateX(0)" : home,
            opacity: open ? 1 : 0,
          },
        ],
        {
          duration: open ? 240 : 185,
          delay,
          easing: "cubic-bezier(.22,.7,.25,1)",
          fill: "both",
        },
      );
      animations.current.push(a);
    });
    const done = Promise.all(
      animations.current.map((a) => a.finished.catch(() => {})),
    );
    done.then(() => {
      if (generation.current !== token) return;
      node.dataset.state = open ? "open" : "closed";
      if (open) {
        animations.current.forEach((a) => a.cancel());
        animations.current = [];
      } else setPresent(false);
    });
    return () => {
      generation.current++;
    };
  }, [open, present, options.length]);
  useLayoutEffect(() => {
    const node = panel.current,
      row = node?.querySelector<HTMLElement>(`[data-option-index="${index}"]`),
      h = highlight.current;
    if (row && h) {
      h.style.transform = `translateY(${row.offsetTop}px)`;
      h.style.height = row.offsetHeight + "px";
      row.scrollIntoView({ block: "nearest" });
    }
  }, [index, present, options.length]);
  useEffect(
    () => () => {
      generation.current++;
      animations.current.forEach((a) => a.cancel());
    },
    [],
  );
  if (!present) return null;
  return createPortal(
    <div
      ref={panel}
      className="dropdown-motion"
      aria-hidden={!open}
      inert={!open}
    >
      <div
        role="listbox"
        id={id}
        className="dropdown-list"
        aria-label="Варианты"
      >
        <span
          ref={highlight}
          className="dropdown-highlight"
          aria-hidden="true"
        />
        {options.map((o, i) => (
          <button
            type="button"
            role="option"
            id={id + "-" + i}
            key={o.value}
            data-option-index={i}
            data-active={index === i}
            aria-selected={value === o.value}
            aria-disabled={o.disabled || undefined}
            disabled={o.disabled}
            tabIndex={-1}
            onPointerMove={() => !o.disabled && onIndex(i)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => !o.disabled && onChoose(o.value)}
          >
            <span className="dropdown-roll">{o.label}</span>
            <Check
              className="dropdown-check"
              size={15}
              aria-hidden="true"
              style={{ opacity: value === o.value ? 1 : 0 }}
            />
          </button>
        ))}
        {!options.length && <p>Ничего не найдено</p>}
      </div>
    </div>,
    anchor.current?.closest("dialog") || document.body,
  );
}
