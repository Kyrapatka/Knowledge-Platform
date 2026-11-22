import type { CSSProperties } from "react";
import { resolveColors, resolvePalette, type Preferences } from "./appearance";
import { folderVisual } from "./folder-color-v6";
import {
  normalizeFolderAppearance,
  type FolderAppearance,
} from "./folder-appearance";
const colorCache = new WeakMap<
  Preferences,
  Map<string, ReturnType<typeof resolveColors>>
>();
export function folderVisualStyle(
  p: Preferences,
  kind: string,
  section?: string | null,
  color?: string,
  systemDark = true,
  appearance?: FolderAppearance,
): CSSProperties {
  const standard = p.folderStandards[section || ""] || p.folderStandards.global;
  let cached = colorCache.get(p);
  if (!cached) {
    cached = new Map();
    colorCache.set(p, cached);
  }
  const cacheKey = `${systemDark}:${section || "global"}`;
  let colors = cached.get(cacheKey);
  if (!colors) {
    colors = resolveColors(
      standard
        ? {
            ...p,
            folderSaturation: standard.intensity,
            folderBrightness: standard.brightness,
          }
        : p,
      systemDark,
    );
    cached.set(cacheKey, colors);
  }
  const tone =
    p.folderColors === "neutral"
      ? "neutral"
      : appearance?.color ||
        (color && color !== "default"
          ? (
              {
                purple: "lavender",
                yellow: "sand",
                orange: "sand",
                gray: "neutral",
                cyan: "teal",
                red: "pink",
              } as Record<string, string>
            )[color] || color
          : kind === "english_words"
            ? "sand"
            : kind === "formulas"
              ? "blue"
              : "green");
  const v = folderVisual(
    {
      ...appearance,
      color: tone,
      intensity:
        appearance?.intensity ?? standard?.intensity ?? p.folderSaturation,
      brightness:
        appearance?.brightness ?? standard?.brightness ?? p.folderBrightness,
    },
    resolvePalette(p, systemDark).mode === "dark",
    colors.surface,
    colors.elevated,
    colors.muted,
    colors.text,
  );
  return {
    "--folder-tone": v.color,
    "--folder-color": v.color,
    "--folder-icon-color": appearance?.iconColor || v.iconColor,
    "--folder-mark-color": v.iconColor,
    "--folder-icon-bg": v.iconBg,
    "--folder-tinted": v.tinted,
    "--folder-gradient": v.gradient,
    "--folder-border": v.border,
    "--folder-tint": `${Math.min(200, standard?.intensity ?? p.folderSaturation) / 10}%`,
    "--folder-icon-radius":
      (appearance?.shape || p.folderShape) === "circle"
        ? "50%"
        : (appearance?.shape || p.folderShape) === "soft"
          ? "18px"
          : (appearance?.shape || p.folderShape) === "bare"
            ? "0"
            : "10px",
  } as CSSProperties;
}

export function resolvedFolderAppearance(
  p: Preferences,
  kind: string,
  section?: string | null,
  color?: string,
  icon?: string,
  raw?: FolderAppearance,
): FolderAppearance {
  const template =
    kind === "english_words"
      ? "word"
      : kind === "formulas"
        ? "formula"
        : "question";
  const colors: Record<string, string> = {
    purple: "lavender",
    yellow: "sand",
    orange: "sand",
    gray: "neutral",
    cyan: "teal",
    red: "pink",
  };
  const icons: Record<string, string> = {
    language: "languages",
    math: "sigma",
    default: "",
  };
  const result = normalizeFolderAppearance(
    raw,
    template,
    colors[color || ""] || color,
    icons[icon || ""] || icon,
  );
  const standard = p.folderStandards[section || ""] || p.folderStandards.global;
  const overrides =
    raw?.standardOverrides ??
    (raw
      ? [
          "style",
          ...(raw.intensity !== undefined ? ["intensity"] : []),
          ...(raw.brightness !== undefined ? ["brightness"] : []),
        ]
      : []);
  if (!overrides.includes("style"))
    result.style = standard?.style || p.folderStyle;
  if (!overrides.includes("intensity"))
    result.intensity = standard?.intensity ?? p.folderSaturation;
  if (!overrides.includes("brightness"))
    result.brightness = standard?.brightness ?? p.folderBrightness;
  if (!raw) result.shape = p.folderShape;
  return result;
}
