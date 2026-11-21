import { useState, useRef, useLayoutEffect, type RefObject } from "react";
export function SelectionIndicator({
  host,
  value,
}: {
  host: RefObject<HTMLElement | null>;
  value: string;
}) {
  const [rect, setRect] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const indicator = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      indicator.current?.getBoundingClientRect();
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useLayoutEffect(() => {
    const node = host.current || indicator.current?.parentElement;
    if (!node) return;
    const measure = () => {
      const selected = node.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!selected) return;
      setRect({
        x: selected.offsetLeft,
        y: selected.offsetTop,
        w: selected.offsetWidth,
        h: selected.offsetHeight,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [value]);
  return (
    <span
      ref={indicator}
      aria-hidden="true"
      className="motion-selection-indicator"
      style={{
        transform: `translate(${rect.x}px,${rect.y}px)`,
        width: rect.w,
        height: rect.h,
        transition: ready ? undefined : "none",
      }}
    />
  );
}
