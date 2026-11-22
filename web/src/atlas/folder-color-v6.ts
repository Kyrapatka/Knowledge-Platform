import { oklch, mix, contrast, accentHues } from "./theme-color";
type FolderAppearance = {
  color: string;
  customColor?: string;
  intensity?: number;
  brightness?: number;
  tint?: number;
  style?: string;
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
  const onyx = a.style === "onyx";
  const iconSurface = onyx ? "#0b0d10" : surface;
  if (a.color === "neutral" && !a.customColor)
    return {
      color: onyx ? "#b4b9c2" : muted,
      iconColor: onyx ? "#b4b9c2" : muted,
      tinted: surface,
      iconBg: mix(iconSurface, onyx ? "#b4b9c2" : muted, 0.08),
      border: mix(iconSurface, onyx ? "#b4b9c2" : muted, 0.6),
      gradient: `linear-gradient(130deg, ${surface}, ${mix(surface, muted, 0.12)}, ${surface})`,
    };
  const custom = validHex(a.customColor) ? hueOf(a.customColor) : null;
  const intensity = a.intensity ?? 100,
    tint = a.tint ?? 50,
    hue = custom?.hue ?? folderHues[a.color] ?? 150;
  let L = Math.max(
      0.25,
      Math.min(
        0.94,
        (dark || onyx ? 0.74 : 0.4) + ((a.brightness ?? 100) - 100) * 0.0015,
      ),
    ),
    C = custom
      ? custom.chroma * (intensity / 100)
      : 0.006 + (intensity / 200) * 0.25;
  let color =
    a.color === "neutral" && !a.customColor ? muted : oklch(L, C, hue);
  const vivid = color;
  // Keep the original saturated pigment for skins and glow. Adjust only the
  // foreground for legibility, otherwise bright icons would wash out the skin.
  const readableSurface = (tone: string, amount: number) => {
    while (
      amount > 0.01 &&
      [text, muted].some((fg) => contrast(fg, mix(surface, tone, amount)) < 4.5)
    )
      amount *= 0.94;
    return mix(surface, tone, amount);
  };
  const strength = Math.min(
    0.7,
    ((0.08 + (intensity / 200) * 0.54) * tint) / 50,
  );
  const second = oklch(dark ? 0.64 : 0.48, C, hue + 38);
  const surfaceTint = readableSurface(
    vivid,
    Math.min(0.65, ((0.06 + (intensity / 200) * 0.48) * tint) / 50),
  );
  const start = readableSurface(vivid, strength);
  const end = readableSurface(second, strength * 0.72);
  const iconBg = mix(iconSurface, vivid, dark || onyx ? 0.13 : 0.07);
  const foregroundBackgrounds = onyx
    ? [iconSurface, iconBg]
    : [surfaceTint, start, end, elevated, iconBg];
  for (
    let i = 0;
    i < 100 && foregroundBackgrounds.some((bg) => contrast(color, bg) < 4.5);
    i++
  ) {
    L = Math.max(0.02, Math.min(0.98, L + (dark || onyx ? 0.006 : -0.006)));
    color = oklch(L, C, hue);
  }
  return {
    color: vivid,
    iconColor: color,
    tinted: surfaceTint,
    iconBg,
    border: mix(surface, vivid, 0.85),
    gradient: `linear-gradient(130deg, ${start}, ${end} 58%, ${surface})`,
  };
}
