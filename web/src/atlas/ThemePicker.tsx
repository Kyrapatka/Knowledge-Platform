import {
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
  useId,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { Palette, Check } from "lucide-react";
import { useAppearance } from "./provider";
import { useMotionPresence } from "./motion";
import {
  palettes,
  selectPalette,
  resolvePalette,
  type Palette as Theme,
} from "./appearance";
const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;
const subscribeSystem = (notify: () => void) => {
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
export function ThemeThumbnail({ palette }: { palette: Theme }) {
  return (
    <span
      className="palette-thumbnail"
      aria-hidden="true"
      style={
        {
          background: palette.colors.bg,
          borderColor: palette.colors["control-border"],
          "--thumb-surface": palette.colors.elevated,
          "--thumb-accent": palette.colors.accent,
        } as CSSProperties
      }
    >
      <i />
      <i />
      <b />
    </span>
  );
}
export function ThemePicker({ compact = false }: { compact?: boolean }) {
  const { preferences, update } = useAppearance();
  const isSystemDark = useSyncExternalStore(subscribeSystem, systemDark);
  const [open, setOpen] = useState(false),
    [index, setIndex] = useState(0),
    [position, setPosition] = useState({ top: 70, left: 0 });
  const trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null),
    items = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId();
  const displayed = useMotionPresence(open ? uid : "", menu);
  const active = resolvePalette(preferences, isSystemDark);
  const close = (restore = true) => {
    setOpen(false);
    if (restore) trigger.current?.focus();
  };
  useLayoutEffect(() => {
    if (!open) return;
    const r = trigger.current!.getBoundingClientRect();
    setPosition({
      top: Math.max(
        12,
        Math.min(
          r.bottom + 8,
          innerHeight - Math.min(640, innerHeight - 30) - 12,
        ),
      ),
      left: Math.max(12, Math.min(r.right - 260, innerWidth - 272)),
    });
    menu.current?.showPopover();
    const i = palettes.findIndex((p) => p.id === active.id);
    setIndex(i);
    items.current[i]?.focus();
    const outside = (e: PointerEvent) => {
      if (
        !menu.current?.contains(e.target as Node) &&
        !trigger.current?.contains(e.target as Node)
      )
        close(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    const reposition = () => close();
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("resize", reposition);
    };
  }, [open, displayed]);
  return (
    <>
      <button
        ref={trigger}
        className={compact ? "icon-btn palette-trigger" : "btn palette-trigger"}
        aria-label={compact ? "Выбрать палитру" : "Палитра: " + active.name}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={uid}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Palette size={19} />
        {!compact && <span>Палитра: {active.name}</span>}
      </button>
      {displayed &&
        createPortal(
          <div
            id={uid}
            ref={menu}
            inert={!open}
            popover="manual"
            role="menu"
            aria-label="Палитры Atlas"
            className="theme-popover"
            style={position}
            onKeyDown={(e) => {
              let next = index;
              if (e.key === "ArrowDown") next = (index + 1) % palettes.length;
              else if (e.key === "ArrowUp")
                next = (index + palettes.length - 1) % palettes.length;
              else if (e.key === "Home") next = 0;
              else if (e.key === "End") next = palettes.length - 1;
              else if (e.key === "Tab") {
                close();
                return;
              } else return;
              e.preventDefault();
              setIndex(next);
              items.current[next]?.focus();
            }}
          >
            <div className="palette-menu-title">ПАЛИТРА</div>
            {(["Свои", "Классика", "Светлые"] as const).map((group) => (
              <div
                className="palette-group"
                role="group"
                aria-label={group}
                key={group}
              >
                <h3>{group}</h3>
                {palettes
                  .filter((p) => p.group === group)
                  .map((p) => {
                    const n = palettes.indexOf(p);
                    return (
                      <button
                        ref={(el) => {
                          items.current[n] = el;
                        }}
                        tabIndex={n === index ? 0 : -1}
                        role="menuitemradio"
                        aria-checked={active.id === p.id}
                        className={active.id === p.id ? "chosen" : ""}
                        key={p.id}
                        onFocus={() => setIndex(n)}
                        onClick={() => update(selectPalette(preferences, p.id))}
                      >
                        <ThemeThumbnail palette={p} />
                        <span>{p.name}</span>
                        {active.id === p.id && <Check size={17} />}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>,
          trigger.current?.closest("dialog") || document.body,
        )}
    </>
  );
}
