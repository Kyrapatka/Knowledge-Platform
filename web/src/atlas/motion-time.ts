export function cssTimeMs(input: string, fallback = 0) {
  const value = parseFloat(input);
  return Number.isFinite(value)
    ? Math.max(
        0,
        value *
          (input.trim().endsWith("ms")
            ? 1
            : input.trim().endsWith("s")
              ? 1000
              : 1),
      )
    : fallback;
}
export function readMotionMs(key: string, fallback = 0) {
  return cssTimeMs(
    getComputedStyle(document.documentElement).getPropertyValue(key),
    fallback,
  );
}
