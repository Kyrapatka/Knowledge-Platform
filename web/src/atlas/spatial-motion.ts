// Atlas spatial-motion adapter: only presentation changes; production router owns URLs.
import { flushSync } from "react-dom";
import type { MouseEvent } from "react";
import { cancelGooeyLayout } from "./gooey-layout";

type Transition = {
  finished: Promise<void>;
  ready: Promise<void>;
  skipTransition: () => void;
};
let active: Transition | undefined;
let generation = 0;
const marked = new Set<HTMLElement>();
function clean() {
  marked.forEach((node) => node.style.removeProperty("view-transition-name"));
  marked.clear();
  delete document.documentElement.dataset.sharedMotion;
}
export function cancelSpatial() {
  generation++;
  active?.skipTransition();
  active = undefined;
  clean();
}
window.addEventListener("resize", cancelSpatial);
window.addEventListener("popstate", cancelSpatial);
document.addEventListener(
  "click",
  (event) => {
    if (
      active &&
      event.target instanceof Element &&
      event.target.closest("a[href]")
    )
      cancelSpatial();
  },
  true,
);
const visible = (node: Element | null) => {
  const r = node?.getBoundingClientRect();
  return (
    !!r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight
  );
};
function mark(node: Element | null) {
  const icon = node?.querySelector<HTMLElement>(".folder-icon");
  if (icon) {
    icon.style.setProperty("view-transition-name", "atlas-folder-icon");
    marked.add(icon);
  }
}
export function folderNavigation(
  event: MouseEvent<HTMLAnchorElement>,
  id: string,
  update: () => void,
  returning = false,
) {
  // Preserve native new-tab, download, keyboard and external-link behavior.
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  cancelSpatial();
  cancelGooeyLayout();
  const token = generation;
  const source = returning
    ? document.querySelector("[data-folder-heading]")
    : event.currentTarget.closest(".folder-card");
  const start = (
    document as Document & {
      startViewTransition?: (fn: () => void) => Transition;
    }
  ).startViewTransition;
  if (
    !start ||
    !visible(source) ||
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.motion === "minimal"
  ) {
    update();
    return;
  }
  mark(source);
  document.documentElement.dataset.sharedMotion = "true";
  let committed = false;
  try {
    const transition = start.call(document, () => {
      if (token !== generation) return;
      flushSync(update);
      committed = true;
      const destination = returning
        ? Array.from(
            document.querySelectorAll<HTMLElement>("[data-folder-card-id]"),
          ).find((n) => n.dataset.folderCardId === id) || null
        : document.querySelector("[data-folder-heading]");
      // Outgoing nodes are detached; clear their names before naming the destination.
      marked.forEach((node) =>
        node.style.removeProperty("view-transition-name"),
      );
      marked.clear();
      if (visible(destination)) mark(destination);
    });
    active = transition;
    void transition.ready.catch(() => {});
    void transition.finished
      .catch(() => {})
      .finally(() => {
        if (active === transition) {
          active = undefined;
          clean();
        }
      });
  } catch {
    clean();
    if (!committed) update();
  }
}
