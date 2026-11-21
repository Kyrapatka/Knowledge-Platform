// Pure donor presentation; no training store or queue is imported.
import { useRef, useState, useLayoutEffect, type ReactNode } from "react";
import { focusMotionQuiet as motionQuiet } from "./focus-motion";
export function SupplementaryCarousel({
  items,
  label = "Пример",
  initialIndex = 0,
  onIndexChange,
}: {
  items: ReactNode[];
  label?: string;
  initialIndex?: number;
  onIndexChange?: (index: number) => void;
}) {
  const track = useRef<HTMLDivElement>(null),
    strip = useRef<HTMLDivElement>(null),
    frame = useRef(0),
    widthRef = useRef(0),
    positionRef = useRef(0),
    emittedIndex = useRef(initialIndex),
    drag = useRef<{
      x: number;
      scroll: number;
      moved: boolean;
      strip: boolean;
    } | null>(null);
  const [position, setPosition] = useState(0),
    [height, setHeight] = useState<number>();
  const current = Math.max(0, Math.min(items.length - 1, Math.round(position)));
  const cancel = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (track.current) track.current.style.scrollSnapType = "";
  };
  const measure = () => {
    const t = track.current;
    if (!t) return;
    if (!widthRef.current) widthRef.current = t.clientWidth;
    if (t.clientWidth !== widthRef.current) {
      cancel();
      widthRef.current = t.clientWidth;
      t.scrollLeft = Math.round(positionRef.current) * widthRef.current;
    }
    positionRef.current = t.scrollLeft / (t.clientWidth || 1);
    const index = Math.max(
      0,
      Math.min(
        items.length - 1,
        Math.round(t.scrollLeft / (t.clientWidth || 1)),
      ),
    );
    setPosition(t.scrollLeft / (t.clientWidth || 1));
    const child = t.children[index] as HTMLElement;
    setHeight(child?.offsetHeight);
    if (index !== emittedIndex.current) {
      emittedIndex.current = index;
      onIndexChange?.(index);
    }
  };
  useLayoutEffect(() => {
    const t = track.current;
    if (!t) return;
    t.scrollLeft =
      Math.max(0, Math.min(items.length - 1, initialIndex)) * t.clientWidth;
    const observer = new ResizeObserver(measure);
    observer.observe(t);
    Array.from(t.children).forEach((n) => observer.observe(n));
    measure();
    return () => {
      cancel();
      observer.disconnect();
    };
  }, [items.length]);
  const go = (index: number) => {
    const t = track.current;
    if (!t) return;
    cancel();
    index = Math.max(0, Math.min(items.length - 1, index));
    const from = t.scrollLeft,
      to = index * t.clientWidth;
    if (motionQuiet()) {
      t.scrollLeft = to;
      measure();
      return;
    }
    const start = performance.now(),
      duration = Math.min(
        440,
        240 + (Math.abs(to - from) / Math.max(1, t.clientWidth)) * 35,
      );
    t.style.scrollSnapType = "none";
    const tick = (now: number) => {
      const f = motionQuiet() ? 1 : Math.min(1, (now - start) / duration);
      t.scrollLeft = from + (to - from) * (1 - (1 - f) ** 3);
      if (f < 1) frame.current = requestAnimationFrame(tick);
      else {
        frame.current = 0;
        t.style.scrollSnapType = "";
        measure();
      }
    };
    frame.current = requestAnimationFrame(tick);
  };
  const stripIndex = (x: number) => {
    const r = strip.current!.getBoundingClientRect();
    return Math.max(0, Math.min(items.length - 1, (x - r.left - 16) / 32));
  };
  const base = Math.floor(position),
    fraction = position - base,
    smooth = (v: number) => {
      v = Math.max(0, Math.min(1, v));
      return v * v * (3 - 2 * v);
    };
  const left = base * 32 + smooth((fraction - 0.35) / 0.65) * 32,
    right = base * 32 + smooth(fraction / 0.65) * 32 + 8;
  return (
    <div className="supplementary-carousel">
      <div
        ref={track}
        className="supplement-track"
        style={{ height }}
        onScroll={measure}
        onWheel={cancel}
        onPointerDown={(e) => {
          cancel();
          if (
            (e.target as Element).closest(
              "button,a,input,textarea,select,summary,[contenteditable=true]",
            )
          )
            return;
          if (e.pointerType !== "mouse") return;
          drag.current = {
            x: e.clientX,
            scroll: e.currentTarget.scrollLeft,
            moved: false,
            strip: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.strip) return;
          if (Math.abs(e.clientX - d.x) > 4) d.moved = true;
          if (d.moved) {
            e.currentTarget.style.scrollSnapType = "none";
            e.currentTarget.scrollLeft = d.scroll + d.x - e.clientX;
          }
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (d?.moved)
            go(
              Math.round(
                track.current!.scrollLeft / (track.current!.clientWidth || 1),
              ),
            );
        }}
        onPointerCancel={() => {
          drag.current = null;
          go(
            Math.round(
              track.current!.scrollLeft / (track.current!.clientWidth || 1),
            ),
          );
        }}
      >
        {items.map((item, i) => (
          <div
            className="supplement-slide"
            key={i}
            role="group"
            aria-label={`${label} ${i + 1} из ${items.length}`}
            aria-hidden={i !== current}
            inert={i !== current}
          >
            {item}
          </div>
        ))}
      </div>
      {items.length > 1 && (
        <div className="worm-navigation">
          <div
            className="worm-strip"
            ref={strip}
            role="group"
            aria-label="Дополнительные материалы"
            style={{ width: items.length * 32 }}
            onPointerDown={(e) => {
              cancel();
              drag.current = {
                x: e.clientX,
                scroll: track.current!.scrollLeft,
                moved: false,
                strip: true,
              };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d?.strip) return;
              if (Math.abs(e.clientX - d.x) > 4) d.moved = true;
              if (d.moved) {
                track.current!.style.scrollSnapType = "none";
                track.current!.scrollLeft =
                  stripIndex(e.clientX) * track.current!.clientWidth;
              }
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = null;
              go(
                d?.moved
                  ? Math.round(position)
                  : Math.round(stripIndex(e.clientX)),
              );
            }}
            onPointerCancel={() => {
              drag.current = null;
              go(
                Math.round(
                  track.current!.scrollLeft / (track.current!.clientWidth || 1),
                ),
              );
            }}
            onKeyDown={(e) => {
              let n = current;
              if (e.key === "ArrowRight") n++;
              else if (e.key === "ArrowLeft") n--;
              else if (e.key === "Home") n = 0;
              else if (e.key === "End") n = items.length - 1;
              else return;
              e.preventDefault();
              n = Math.max(0, Math.min(items.length - 1, n));
              go(n);
              strip.current?.querySelectorAll("button")[n]?.focus();
            }}
          >
            <span
              aria-hidden="true"
              className="worm-indicator"
              style={{
                transform: `translateX(${12 + left}px)`,
                width: right - left,
              }}
            />
            {items.map((_, i) => (
              <button
                type="button"
                key={i}
                aria-label={`${label} ${i + 1} из ${items.length}`}
                aria-pressed={i === current}
                onClick={(e) => {
                  if (e.detail === 0) go(i);
                }}
              >
                <span aria-hidden="true" />
              </button>
            ))}
          </div>
          <output aria-live="polite">
            {current + 1} / {items.length}
          </output>
        </div>
      )}
    </div>
  );
}
