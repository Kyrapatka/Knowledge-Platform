import { readMotionMs } from "./motion-time";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function settings(node: HTMLElement, key: string) {
  const root = getComputedStyle(document.documentElement);
  return {
    duration: readMotionMs(key),
    easing:
      root.getPropertyValue("--motion-ease-out").trim() ||
      "cubic-bezier(.16,1,.3,1)",
  };
}
function offset(kind: string) {
  if (document.documentElement.dataset.motion === "minimal") return "none";
  return kind === "menu"
    ? "translateY(-4px)"
    : kind === "question"
      ? "translateX(8px)"
      : kind === "drawer" && !matchMedia("(max-width:700px)").matches
        ? "translateX(10px)"
        : "translateY(8px)";
}
export function animateContent(
  node: HTMLElement | null,
  kind: "fade" | "panel" | "drawer" | "menu" | "question" = "fade",
) {
  if (!node || typeof node.animate !== "function") return;
  node.getAnimations().forEach((a) => a.cancel());
  if (reduced()) return;
  if (kind === "fade" && Number(node.dataset.motionCount) > 80) return;
  const root = getComputedStyle(document.documentElement),
    duration = readMotionMs(
      kind === "fade" || kind === "question"
        ? "--motion-reveal"
        : kind === "menu"
          ? "--motion-menu"
          : kind === "drawer"
            ? "--motion-drawer"
            : "--motion-modal",
      190,
    );
  node.animate(
    kind === "fade"
      ? [{ opacity: 0.65 }, { opacity: 1 }]
      : [
          {
            opacity: 0.5,
            transform: offset(kind),
          },
          { opacity: 1, transform: "translate(0,0)" },
        ],
    {
      duration,
      easing: root.getPropertyValue("--motion-ease").trim() || "ease-out",
    },
  );
}
export async function animateExit(
  node: HTMLElement | null,
  kind: "panel" | "drawer" | "menu" = "panel",
) {
  if (!node || typeof node.animate !== "function") return;
  node.getAnimations().forEach((a) => a.cancel());
  if (reduced()) return;
  const minimal = document.documentElement.dataset.motion === "minimal";
  const animation = node.animate(
    [
      { opacity: 1, transform: "translate(0,0)" },
      { opacity: 0, transform: offset(kind) },
    ],
    {
      ...settings(
        node,
        kind === "menu" ? "--motion-menu-exit" : "--motion-exit",
      ),
      fill: "forwards",
    },
  );
  try {
    await animation.finished;
  } catch {
    /* Interrupted exit owns no pending work. */
  }
}
export function useContentMotion<T extends HTMLElement>(
  ref: RefObject<T | null>,
  key: unknown,
  kind: "fade" | "panel" | "question" = "fade",
) {
  const previous = useRef(key);
  useLayoutEffect(() => {
    const first = previous.current === key;
    const node = ref.current;
    animateContent(node, kind === "question" ? kind : first ? kind : "fade");
    previous.current = key;
    return () => node?.getAnimations().forEach((a) => a.cancel());
  }, [key]);
}
export function useMotionPresence(
  value: string,
  ref: RefObject<HTMLElement | null>,
) {
  const [rendered, setRendered] = useState(value);
  const generation = useRef(0);
  useLayoutEffect(() => {
    const token = ++generation.current;
    if (value !== rendered && value) {
      ref.current?.getAnimations().forEach((a) => a.cancel());
      setRendered(value);
      return;
    }
    if (!value && rendered) {
      void animateExit(ref.current, "menu").then(() => {
        if (generation.current === token) setRendered("");
      });
      return;
    }
    if (value) animateContent(ref.current, "menu");
  }, [value, rendered]);
  useLayoutEffect(
    () => () => {
      generation.current++;
      ref.current?.getAnimations().forEach((a) => a.cancel());
    },
    [],
  );
  return rendered;
}
