import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
export function FocusContextMenu({
  anchor,
  onClose,
  onEdit,
  onSettings,
  onFolder,
  writable,
  onPause,
}: {
  anchor: { x: number; y: number };
  onClose: () => void;
  onEdit: () => void;
  onSettings: () => void;
  onFolder: () => void;
  writable: boolean;
  onPause: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = [
          ...ref.current!.querySelectorAll<HTMLButtonElement>(
            "button:not(:disabled)",
          ),
        ];
        items[
          (items.indexOf(document.activeElement as HTMLButtonElement) +
            (e.key === "ArrowDown" ? 1 : items.length - 1)) %
            items.length
        ]?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label="Действия текущего материала"
      className="focus-context-menu atlas-library-fidelity"
      style={{
        left: Math.max(8, Math.min(innerWidth - 290, anchor.x)),
        top: Math.max(8, Math.min(innerHeight - 220, anchor.y)),
      }}
    >
      {[
        ["Редактировать текущий материал", onEdit, !writable],
        ["Настройки тренировки", onSettings, false],
        ["Приостановить просмотр", onPause, false],
        ["Настройки папки текущего материала", onFolder, !writable],
      ].map(([label, run, disabled]) => (
        <button
          key={String(label)}
          role="menuitem"
          disabled={!!disabled}
          onClick={() => {
            onClose();
            (run as () => void)();
          }}
        >
          {String(label)}
        </button>
      ))}
    </div>,
    document.body,
  );
}
