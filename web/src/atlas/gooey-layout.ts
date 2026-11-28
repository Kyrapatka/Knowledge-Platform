// One owner of card geometry. Existing native FLIP is retained; SVG is decorative only.
let running: Animation[] = [],
  cleanup: (() => void) | undefined,
  raf = 0;
let serial = 0;
type Box = {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
};
const visible = (r: Box) =>
  r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
export function cancelGooeyLayout() {
  cancelAnimationFrame(raf);
  running.forEach((a) => a.cancel());
  running = [];
  cleanup?.();
  cleanup = undefined;
}
export function captureFolderLayout(container: HTMLElement | null) {
  const material = !!container?.classList.contains("material-collection");
  const nodes = container
    ? [
        ...container.querySelectorAll<HTMLElement>(
          container.classList.contains("folder-grid") || material
            ? "[data-layout-id]"
            : "[data-layout-card]",
        ),
      ]
    : [];
  // Capture the actual in-flight position before cancelling: interruption has no jump to old endpoint.
  let cloneCount = 0;
  return new Map(
    nodes.map((n) => {
      const rect = n.getBoundingClientRect();
      return [
        (n.dataset.layoutId || n.dataset.layoutCard)!,
        {
          rect,
          clone:
            visible(rect) && cloneCount++ < 8
              ? (n.cloneNode(true) as HTMLElement)
              : null,
        },
      ] as const;
    }),
  );
}
export function animateFolderLayout(
  container: HTMLElement | null,
  update: () => void,
  commit: (fn: () => void) => void,
  before = captureFolderLayout(container),
) {
  const material = !!container?.classList.contains("material-collection");
  const duration = material ? 580 : 320;
  const easing = "cubic-bezier(.3,.62,.22,1)";
  const nodes = container
    ? [
        ...container.querySelectorAll<HTMLElement>(
          "[data-layout-id],[data-layout-card]",
        ),
      ]
    : [];
  nodes.forEach((node) =>
    node.getAnimations().forEach((animation) => animation.cancel()),
  );
  cancelGooeyLayout();
  commit(update);
  if (!container) return;
  const quiet =
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.motion === "minimal";
  if (quiet) {
    container.dataset.gooeyState = "reduced-motion";
    return;
  }
  container.dataset.gooeyState = "measuring";
  const after = [
    ...container.querySelectorAll<HTMLElement>(
      container.classList.contains("folder-grid") || material
        ? "[data-layout-id]"
        : "[data-layout-card]",
    ),
  ];
  const current = new Set(
    after.map((n) => n.dataset.layoutId || n.dataset.layoutCard),
  );
  const resets: (() => void)[] = [];
  const animated: HTMLElement[] = [];
  const ghostNodes: HTMLElement[] = [];
  const createTile = container
    .querySelector(":scope > .add-folder")
    ?.getBoundingClientRect();
  for (const [id, item] of before) {
    if (
      current.has(id) ||
      !item.clone ||
      !visible(item.rect) ||
      (createTile &&
        item.rect.left < createTile.right &&
        item.rect.right > createTile.left &&
        item.rect.top - 6 < createTile.bottom &&
        item.rect.bottom > createTile.top) ||
      ghostNodes.length >= 8
    )
      continue;
    const ghost = item.clone;
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    [ghost, ...ghost.querySelectorAll("*")].forEach((n) => {
      n.removeAttribute("id");
      n.removeAttribute("data-layout-id");
      n.removeAttribute("data-layout-card");
      n.removeAttribute("data-folder-card-id");
    });
    ghost.classList.add("library-filter-ghost");
    Object.assign(ghost.style, {
      left: item.rect.left + "px",
      top: item.rect.top + "px",
      width: item.rect.width + "px",
      height: item.rect.height + "px",
    });
    // Keep exiting folders inside their styling/stacking context. A clone on
    // body loses scoped skins and service-row geometry, and covers live text.
    if (!material) ghost.style.zIndex = "0";
    (material ? document.body : container).append(ghost);
    ghostNodes.push(ghost);
    running.push(
      ghost.animate(
        [
          { opacity: 1, transform: "translateY(0)" },
          { opacity: 0, transform: "translateY(-6px)" },
        ],
        { duration: 180, easing: "ease-out", fill: "forwards" },
      ),
    );
  }
  const fallback =
    after.length > 80 ||
    new URLSearchParams(location.search).get("gooey") === "off";
  container.dataset.gooeyFallback = fallback ? "large-library-or-user" : "none";
  for (const n of after) {
    const first = before.get(
        (n.dataset.layoutId || n.dataset.layoutCard)!,
      )?.rect,
      last = n.getBoundingClientRect();
    if (!visible(last) && (!first || !visible(first))) continue;
    if (animated.length >= 48) break;
    if (!first) {
      running.push(
        n.animate(
          [
            { opacity: 0, translate: "0 8px" },
            { opacity: 1, translate: "0 0" },
          ],
          { duration: 280, easing: "ease-out" },
        ),
      );
      continue;
    }
    const dx = first.left - last.left,
      dy = first.top - last.top;
    if (
      Math.abs(dx) +
        Math.abs(dy) +
        Math.abs(first.width - last.width) +
        Math.abs(first.height - last.height) <
      0.5
    )
      continue;
    animated.push(n);
    const card = material
        ? n
        : n.querySelector<HTMLElement>(".fidelity-folder-surface,.folder-card"),
      skin = card?.querySelector<HTMLElement>(".folder-native-surface");
    if (card && skin) {
      const c = getComputedStyle(card);
      Object.assign(skin.style, {
        background: c.background,
        border: c.border,
        boxShadow: c.boxShadow,
        borderRadius: c.borderRadius,
      });
      card.classList.add("is-morphing");
      resets.push(() => {
        card.classList.remove("is-morphing");
        skin.removeAttribute("style");
      });
      const horizontal =
        Math.abs(dx) + Math.abs(first.width - last.width) >
        Math.abs(dy) + Math.abs(first.height - last.height);
      const sign = (horizontal ? dx : dy) >= 0 ? 1 : -1;
      running.push(
        skin.animate(
          [
            { transform: "scale(1,1)" },
            {
              transform: `scale(${horizontal ? (material ? 1.012 : 1.025) : material ? 0.994 : 0.988},${horizontal ? (material ? 0.994 : 0.988) : material ? 1.012 : 1.025}) skew(${horizontal ? sign * (material ? 0.18 : 0.35) : 0}deg,${horizontal ? 0 : sign * (material ? 0.18 : 0.35)}deg)`,
              offset: 0.3,
            },
            { transform: "scale(1,1)" },
          ],
          { duration, easing },
        ),
      );
    }
    running.push(
      n.animate(
        [
          {
            transform: `translate(${dx}px,${dy}px)`,
            width: first.width + "px",
            height: first.height + "px",
          },
          {
            transform: "translate(0,0)",
            width: last.width + "px",
            height: last.height + "px",
          },
        ],
        {
          duration,
          easing,
          composite: "replace",
        },
      ),
    );
  }
  const ns = "http://www.w3.org/2000/svg";
  let svg: SVGSVGElement | undefined;
  let ticks = 0,
    totalMs = 0,
    lastFrame = performance.now(),
    maxGap = 0,
    missed = 0;
  if (!fallback && animated.length > 1) {
    svg = document.createElementNS(ns, "svg");
    svg.classList.add("gooey-surface-layer");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("viewBox", `0 0 ${innerWidth} ${innerHeight}`);
    const filter = "atlas-gooey-" + ++serial;
    svg.innerHTML = `<defs><filter id="${filter}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="12"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 18 -7"/></filter></defs><g filter="url(#${filter})" fill="${getComputedStyle(document.documentElement).getPropertyValue("--surface").trim() || "#17191c"}"></g>`;
    container.prepend(svg);
  }
  const start = performance.now();
  container.dataset.gooeyState = "transitioning";
  const stop = () => {
    svg?.remove();
    ghostNodes.forEach((n) => n.remove());
    resets.forEach((fn) => fn());
    if (container.isConnected) {
      container.dataset.gooeyState = "idle";
      container.dataset.gooeyPairs = "0";
      container.dataset.gooeyFrames = String(ticks);
      container.dataset.gooeyAverageMs = String(ticks ? totalMs / ticks : 0);
      container.dataset.gooeyMaxGap = String(maxGap);
      container.dataset.gooeyEstimatedMissed = String(missed);
    }
  };
  cleanup = stop;
  const tick = (now: number) => {
    if (!container.isConnected) {
      cancelGooeyLayout();
      return;
    }
    const gap = now - lastFrame;
    maxGap = Math.max(maxGap, gap);
    missed += Math.max(0, Math.round(gap / 16.667) - 1);
    lastFrame = now;
    const frameStart = performance.now(),
      t = Math.min(1, (now - start) / duration);
    let pairs = 0;
    if (svg) {
      const group = svg.querySelector("g")!;
      const rects = animated.slice(0, 24).map((n) => n.getBoundingClientRect());
      const used = new Set<number>();
      const shapes: string[] = [];
      for (let i = 0; i < rects.length && pairs < 8; i++) {
        if (used.has(i)) continue;
        const a = rects[i];
        let nearest = -1,
          best = Infinity;
        for (let j = i + 1; j < rects.length; j++) {
          if (used.has(j)) continue;
          const b = rects[j];
          const gx = Math.max(a.left - b.right, b.left - a.right, 0),
            gy = Math.max(a.top - b.bottom, b.top - a.bottom, 0),
            gap = Math.hypot(gx, gy);
          if (gap < best) {
            best = gap;
            nearest = j;
          }
        }
        if (nearest < 0 || best > 42) continue;
        const b = rects[nearest];
        const proximity = Math.max(0, 1 - Math.abs(best - 12) / 32),
          alpha = Math.sin(Math.PI * t) ** 2 * proximity;
        if (alpha < 0.03) continue;
        used.add(i);
        used.add(nearest);
        pairs++;
        shapes.push(
          `<g opacity="${alpha}"><rect x="${a.left}" y="${a.top}" width="${a.width}" height="${a.height}" rx="20"/><rect x="${b.left}" y="${b.top}" width="${b.width}" height="${b.height}" rx="20"/></g>`,
        );
      }
      group.innerHTML = shapes.join("");
      container.dataset.gooeyPairs = String(pairs);
      if (ticks > 8 && maxGap > 90) {
        svg.remove();
        svg = undefined;
        container.dataset.gooeyFallback = "slow-frames";
      }
    }
    totalMs += performance.now() - frameStart;
    ticks++;
    if (t < 1) {
      if (t > 0.8) container.dataset.gooeyState = "settling";
      raf = requestAnimationFrame(tick);
    } else {
      stop();
      running.forEach((a) => a.cancel());
      running = [];
      cleanup = undefined;
    }
  };
  raf = requestAnimationFrame(tick);
}
