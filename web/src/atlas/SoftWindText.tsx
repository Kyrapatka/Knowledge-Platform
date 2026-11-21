import { useEffect, useRef, type HTMLAttributes } from "react";
import "./soft-wind.css";
export function graphemes(text: string) {
  return typeof Intl.Segmenter === "function"
    ? Array.from(
        new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(
          text,
        ),
        (v) => v.segment,
      )
    : [text];
}
export function SoftWindText({
  children,
  as: Tag = "span",
  strength = 1,
  radius = 60,
  disabled = false,
  className = "",
  ...props
}: {
  children: string;
  as?: "span" | "h1" | "h2" | "h3";
  strength?: number;
  radius?: number;
  disabled?: boolean;
} & Omit<HTMLAttributes<HTMLElement>, "children">) {
  const root = useRef<HTMLElement>(null),
    frame = useRef(0),
    point = useRef({ x: 0, y: 0 }),
    cache = useRef<{
      left: number;
      top: number;
      points: { x: number; y: number }[];
    } | null>(null);
  const quiet = () =>
    disabled ||
    typeof Intl.Segmenter !== "function" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.motion === "minimal";
  const reset = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    root.current
      ?.querySelectorAll<HTMLElement>(".wind-char")
      .forEach(
        (el) => (el.style.transform = "translate(0px,0px) rotate(0deg)"),
      );
    cache.current = null;
  };
  useEffect(() => {
    reset();
    if (disabled) return;
    const obs = new ResizeObserver(() => {
      cache.current = null;
    });
    if (root.current) obs.observe(root.current);
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => reset();
    media.addEventListener("change", change);
    return () => {
      cancelAnimationFrame(frame.current);
      obs.disconnect();
      media.removeEventListener("change", change);
    };
  }, [children, disabled]);
  const update = () => {
    frame.current = 0;
    if (quiet() || getSelection()?.toString()) {
      reset();
      return;
    }
    const node = root.current;
    if (!node) return;
    const rect = node.getBoundingClientRect(),
      letters = Array.from(node.querySelectorAll<HTMLElement>(".wind-char"));
    if (!cache.current)
      cache.current = {
        left: rect.left,
        top: rect.top,
        points: letters.map((el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.left - rect.left + r.width / 2,
            y: r.top - rect.top + r.height / 2,
          };
        }),
      };
    const r = Math.max(20, Math.min(120, radius)),
      s = Math.max(0, Math.min(1, strength));
    letters.forEach((el, i) => {
      const p = cache.current!.points[i];
      if (!p) return;
      const dx = point.current.x - rect.left - p.x,
        dy = point.current.y - rect.top - p.y,
        d = Math.hypot(dx, dy),
        force = Math.pow(Math.max(0, 1 - d / r), 2) * s;
      el.style.transform = `translate(${(-Math.sign(dx) * 1.5 * force).toFixed(3)}px,${(Math.sin(i * 1.7) * 2 * force).toFixed(3)}px) rotate(${(0.45 * Math.sin(i) * force).toFixed(3)}deg)`;
    });
  };
  return (
    <Tag
      {...props}
      ref={root as any}
      className={"soft-wind " + className}
      data-wind-disabled={disabled || undefined}
      data-wind-text={children}
      onPointerEnter={() => {
        cache.current = null;
      }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || quiet()) return;
        point.current = { x: e.clientX, y: e.clientY };
        if (!frame.current) frame.current = requestAnimationFrame(update);
      }}
      onPointerLeave={reset}
    >
      {disabled ? (
        children
      ) : (
        <>
          <span className="wind-semantic">{children}</span>
          <span className="wind-visual" aria-hidden="true">
            {children.split(/(\s+)/u).map((word, i) =>
              /\s/u.test(word) ? (
                word
              ) : (
                <span className="wind-word" key={i}>
                  {graphemes(word).map((letter, j) => (
                    <span className="wind-char" key={j}>
                      {letter}
                    </span>
                  ))}
                </span>
              ),
            )}
          </span>
        </>
      )}
    </Tag>
  );
}
