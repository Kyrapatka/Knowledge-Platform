/* Pure donor motion-ui.tsx feedback and reduced-motion interruption. */
export function installMicroFeedback() {
  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element)?.closest<HTMLButtonElement>(
      "button",
    );
    if (!button || button.disabled) return;
    if (
      !button.classList.contains("folder-bookmark") &&
      !button.getAttribute("aria-label")?.startsWith("В избранное:")
    )
      return;
    requestAnimationFrame(() => {
      const icon = button.querySelector("svg");
      if (
        !icon?.isConnected ||
        typeof icon.animate !== "function" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches ||
        document.documentElement.dataset.motion === "minimal"
      )
        return;
      icon.getAnimations().forEach((animation) => animation.cancel());
      icon.animate(
        [
          { transform: "scale(.9)" },
          {
            transform:
              button.getAttribute("aria-pressed") === "true"
                ? "scale(1.12)"
                : "scale(.96)",
            offset: 0.55,
          },
          { transform: "scale(1)" },
        ],
        { duration: 180, easing: "cubic-bezier(.16,1,.3,1)" },
      );
    });
  };
  document.addEventListener("click", onClick);
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const stop = () => {
    if (media.matches)
      document.getAnimations().forEach((animation) => animation.cancel());
  };
  media.addEventListener("change", stop);
  return () => {
    document.removeEventListener("click", onClick);
    media.removeEventListener("change", stop);
  };
}
