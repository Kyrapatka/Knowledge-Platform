import { oklch, mix, contrast, accentHues } from "./theme-color";
type FolderAppearance = {
  color: string;
  customColor?: string;
  intensity?: number;
  brightness?: number;
  tint?: number;
};
export const folderHues: Record<string, number> = {
  ...accentHues,
  red: 25,
  scarlet: 35,
  coral: 45,
  orange: 58,
  amber: 78,
  yellow: 100,
  lime: 125,
  emerald: 165,
  sky: 220,
  indigo: 275,
  violet: 310,
  raspberry: 345,
};
export const validHex = (s: unknown): s is string =>
  typeof s === "string" && /^#[\da-f]{6}$/i.test(s);
function hueOf(hex: string) {
  const v = hex
    .slice(1)
    .match(/../g)!
    .map((x) => {
      const n = parseInt(x, 16) / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    });
  const l = Math.cbrt(
      0.4122214708 * v[0] + 0.5363325363 * v[1] + 0.0514459929 * v[2],
    ),
    m = Math.cbrt(
      0.2119034982 * v[0] + 0.6806995451 * v[1] + 0.1073969566 * v[2],
    ),
    s = Math.cbrt(
      0.0883024619 * v[0] + 0.2817188376 * v[1] + 0.6299787005 * v[2],
    );
  const aa = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    hue: (Math.atan2(bb, aa) * 180) / Math.PI,
    chroma: Math.hypot(aa, bb),
  };
}
export function folderVisual(
  a: FolderAppearance,
  dark: boolean,
  surface: string,
  elevated: string,
  muted: string,
  text = dark ? "#ecedef" : "#20252d",
) {
  if (a.color === "neutral" && !a.customColor)
    return {
      color: muted,
      tinted: surface,
      iconBg: mix(surface, muted, 0.08),
      border: mix(surface, muted, 0.6),
    };
  const custom = validHex(a.customColor) ? hueOf(a.customColor) : null;
  const intensity = a.intensity ?? 100,
    tint = a.tint ?? 50,
    hue = custom?.hue ?? folderHues[a.color] ?? 150;
  let L = Math.max(
      0.25,
      Math.min(
        0.94,
        (dark ? 0.74 : 0.4) + ((a.brightness ?? 100) - 100) * 0.0015,
      ),
    ),
    C = custom
      ? custom.chroma * (intensity / 100)
      : 0.006 + (intensity / 200) * 0.25;
  let color =
    a.color === "neutral" && !a.customColor ? muted : oklch(L, C, hue);
  let influence = (0.015 + (intensity / 200) * 0.28) * (tint / 50);
  const tinted = mix(surface, color, Math.min(0.5, influence));
  for (
    let i = 0;
    i < 35 && [tinted, elevated].some((bg) => contrast(color, bg) < 4.5);
    i++
  ) {
    L += dark ? 0.006 : -0.006;
    color = oklch(L, C, hue);
  }
  for (
    let i = 0;
    i < 40 &&
    (contrast(color, mixedTint(surface, color, influence)) < 4.5 ||
      contrast(text, mixedTint(surface, color, influence)) < 4.5);
    i++
  )
    influence *= 0.94;
  return {
    color,
    tinted: mixedTint(surface, color, influence),
    iconBg: mix(surface, color, dark ? 0.13 : 0.07),
    border: mix(surface, color, 0.65),
  };
}
const mixedTint = (surface: string, color: string, influence: number) =>
  mix(surface, color, Math.min(0.5, influence));
