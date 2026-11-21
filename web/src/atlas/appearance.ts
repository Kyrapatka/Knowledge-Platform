// Adapted from Atlas appearance.ts. Visual preferences only; no donor domain model.
import {
  normalizeFolderAppearance,
  type FolderAppearance,
} from "./folder-appearance";
import {
  accentTokens,
  accessibleTone,
  accentHues,
  mix,
  contrast,
} from "./theme-color";
export type Mode = "dark" | "light" | "system";
export type Palette = {
  id: string;
  name: string;
  group: "Свои" | "Классика" | "Светлые";
  mode: "dark" | "light";
  colors: Record<string, string>;
};
// Full semantic roles, shared by preview, application and bootstrap.
function palette(
  id: string,
  name: string,
  group: Palette["group"],
  bg: string,
  surface: string,
  elevated: string,
  text: string,
  muted: string,
  accent: string,
  soft: string,
  mode: Palette["mode"] = "dark",
): Palette {
  return {
    id,
    name,
    group,
    mode,
    colors: {
      bg,
      surface,
      elevated,
      sidebar: bg,
      line: mode === "dark" ? "#48515c" : "#bdc7d0",
      "control-border": mode === "dark" ? "#9aa5b1" : "#74818c",
      text,
      muted,
      accent,
      "accent-soft": soft,
      "on-accent": mode === "dark" ? "#13191e" : "#ffffff",
      success: mode === "dark" ? "#addbb6" : "#28673a",
      warning: mode === "dark" ? "#efd49a" : "#715014",
      error: mode === "dark" ? "#ffc0c2" : "#982d38",
      "danger-bg": mode === "dark" ? "#493038" : "#f6e2e5",
      focus: accent,
      "code-bg": bg,
      "code-text": text,
      hover: elevated,
      selected: soft,
      chart: accent,
      "folder-green": mode === "dark" ? "#b5dfbe" : "#346746",
      "folder-lavender": mode === "dark" ? "#d6c7f3" : "#665184",
      "folder-blue": mode === "dark" ? "#bad7ef" : "#365f7b",
      "folder-sand": mode === "dark" ? "#ecd5a8" : "#725c27",
      "folder-pink": mode === "dark" ? "#edc6d7" : "#81465e",
      "folder-teal": mode === "dark" ? "#afe2de" : "#286a69",
      "folder-neutral": muted,
    },
  };
}
export const palettes: Palette[] = [
  palette(
    "onyx",
    "Чёрная",
    "Свои",
    "#08090b",
    "#17191c",
    "#22252a",
    "#ecedef",
    "#afb3bc",
    "#dec08f",
    "#3a3226",
  ),
  palette(
    "graphite",
    "Графит",
    "Свои",
    "#191b1f",
    "#23262b",
    "#30343b",
    "#e9eaed",
    "#b4b9c2",
    "#a3cba8",
    "#2b4238",
  ),
  palette(
    "taiga",
    "Тайга",
    "Свои",
    "#101b17",
    "#1a2922",
    "#26392e",
    "#e5eee7",
    "#afc1b5",
    "#a3cba8",
    "#28493c",
  ),
  palette(
    "amber",
    "Янтарь",
    "Свои",
    "#1c1712",
    "#2b231b",
    "#393026",
    "#f0e7da",
    "#c8b8a5",
    "#dec08f",
    "#4c3920",
  ),
  palette(
    "nord",
    "Nord",
    "Классика",
    "#242d3a",
    "#303c4b",
    "#3e4c5e",
    "#e9eef5",
    "#c1ccda",
    "#a1c6df",
    "#354e5c",
  ),
  palette(
    "tokyo-night",
    "Tokyo Night",
    "Классика",
    "#161824",
    "#212538",
    "#2d334a",
    "#e7e9f6",
    "#bac1d9",
    "#c3b5dd",
    "#403754",
  ),
  palette(
    "white",
    "Белая",
    "Светлые",
    "#f5f6f8",
    "#ffffff",
    "#e9edf2",
    "#20252d",
    "#505b69",
    "#365f7b",
    "#dae9f4",
    "light",
  ),
];
export const paletteAliases: Record<string, string> = {
  lamp: "amber",
  gruvbox: "amber",
  "github-dark": "graphite",
  "github-dimmed": "graphite",
  "one-dark": "nord",
};
export const fonts = [
  { id: "inter", name: "Inter" },
  { id: "manrope", name: "Manrope" },
  { id: "ibm-plex-sans", name: "IBM Plex Sans" },
] as const;
export const fontStacks: Record<string, string> = {
  inter: 'Inter, "Segoe UI", Arial, sans-serif',
  manrope: 'Manrope, "Segoe UI", Arial, sans-serif',
  "ibm-plex-sans": '"IBM Plex Sans", "Segoe UI", Arial, sans-serif',
};
export const recommendedSaturation = 100;
export const paletteById = (key: string) =>
  palettes.find((p) => p.id === key) || palettes[0];
export type FolderStandard = {
  style: "minimal" | "tinted" | "outline" | "gradient" | "onyx";
  intensity: number;
  brightness: number;
};
export type Preferences = {
  folderStyle: FolderStandard["style"];
  folderShape: "rounded" | "soft" | "circle" | "bare";
  folderIcon: string;
  folderIcons: "symbols" | "outline";
  folderColors: "type" | "neutral";
  folderStandards: Record<string, FolderStandard>;
  libraryView: "grid" | "compact" | "dense" | "list";
  fontFamily: string;
  accentBrightness: number;
  folderBrightness: number;
  accentSaturation: number;
  folderSaturation: number;
  theme: Mode;
  appearanceMode: Mode;
  themePreset: string;
  lastDarkPreset: string;
  lastLightPreset: string;
  accentOverride: string | null;
  density: string;
  motionMode: "minimal" | "balanced" | "expressive";
  trainingCarouselEnabled: boolean;
  hotkeys: boolean;
  folderDefaults?: FolderAppearance;
};
export const defaults: Preferences = {
  folderStyle: "minimal",
  folderShape: "rounded",
  folderIcon: "default",
  folderIcons: "symbols",
  folderColors: "type",
  folderStandards: {},
  libraryView: "grid",
  fontFamily: "inter",
  accentBrightness: 100,
  folderBrightness: 100,
  accentSaturation: 100,
  folderSaturation: 100,
  theme: "dark",
  appearanceMode: "dark",
  themePreset: "onyx",
  lastDarkPreset: "onyx",
  lastLightPreset: "white",
  accentOverride: null,
  density: "normal",
  motionMode: "balanced",
  trainingCarouselEnabled: true,
  hotkeys: true,
};
export function normalizePreferences(input: unknown): Preferences {
  const p =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const member = (key: string, allowed: string[], fallback: string) =>
    typeof p[key] === "string" && allowed.includes(p[key] as string)
      ? (p[key] as string)
      : fallback;
  const percent = (key: string) =>
    typeof p[key] === "number" && Number.isFinite(p[key])
      ? Math.round(Math.max(0, Math.min(200, p[key] as number)))
      : 100;
  const mode = member(
    "appearanceMode",
    ["dark", "light", "system"],
    "dark",
  ) as Mode;
  const lastDarkPreset = member(
    "lastDarkPreset",
    palettes.filter((p) => p.mode === "dark").map((p) => p.id),
    "onyx",
  );
  const lastLightPreset = "white";
  let themePreset = member(
    "themePreset",
    palettes.map((p) => p.id),
    mode === "light" ? "white" : lastDarkPreset,
  );
  if (mode !== "system" && paletteById(themePreset).mode !== mode)
    themePreset = mode === "light" ? lastLightPreset : lastDarkPreset;
  return {
    folderStyle: member(
      "folderStyle",
      ["minimal", "tinted", "outline", "gradient", "onyx"],
      "minimal",
    ) as Preferences["folderStyle"],
    folderShape: member(
      "folderShape",
      ["rounded", "soft", "circle", "bare"],
      "rounded",
    ) as Preferences["folderShape"],
    folderIcon: member(
      "folderIcon",
      [
        "default",
        "folder",
        "code",
        "brain",
        "book",
        "language",
        "database",
        "math",
        "graduation",
        "rocket",
      ],
      "default",
    ),
    folderIcons: member(
      "folderIcons",
      ["symbols", "outline"],
      "symbols",
    ) as Preferences["folderIcons"],
    folderColors: member(
      "folderColors",
      ["type", "neutral"],
      "type",
    ) as Preferences["folderColors"],
    folderStandards: Object.fromEntries(
      Object.entries(
        p.folderStandards && typeof p.folderStandards === "object"
          ? p.folderStandards
          : {},
      )
        .slice(0, 2000)
        .flatMap(([key, v]) => {
          if (
            !v ||
            typeof v !== "object" ||
            ["__proto__", "constructor", "prototype"].includes(key)
          )
            return [];
          const raw = v as Record<string, unknown>;
          return [
            [
              key,
              {
                style: [
                  "minimal",
                  "tinted",
                  "outline",
                  "gradient",
                  "onyx",
                ].includes(String(raw.style))
                  ? raw.style
                  : "minimal",
                intensity:
                  typeof raw.intensity === "number" &&
                  Number.isFinite(raw.intensity)
                    ? Math.max(0, Math.min(200, raw.intensity))
                    : 100,
                brightness:
                  typeof raw.brightness === "number" &&
                  Number.isFinite(raw.brightness)
                    ? Math.max(0, Math.min(200, raw.brightness))
                    : 100,
              } as FolderStandard,
            ],
          ];
        }),
    ),
    libraryView: member(
      "libraryView",
      ["grid", "compact", "dense", "list"],
      "grid",
    ) as Preferences["libraryView"],
    fontFamily: member(
      "fontFamily",
      fonts.map((f) => f.id),
      "inter",
    ),
    accentBrightness: percent("accentBrightness"),
    folderBrightness: percent("folderBrightness"),
    accentSaturation: percent("accentSaturation"),
    folderSaturation: percent("folderSaturation"),
    theme: mode,
    appearanceMode: mode,
    themePreset,
    lastDarkPreset,
    lastLightPreset,
    accentOverride:
      member(
        "accentOverride",
        ["green", "lavender", "blue", "sand", "pink"],
        "",
      ) || null,
    density: member("density", ["compact", "normal", "comfortable"], "normal"),
    motionMode: member(
      "motionMode",
      ["minimal", "balanced", "expressive"],
      "balanced",
    ) as Preferences["motionMode"],
    trainingCarouselEnabled: p.trainingCarouselEnabled !== false,
    hotkeys: p.hotkeys !== false,
    folderDefaults:
      p.folderDefaults &&
      typeof p.folderDefaults === "object" &&
      !Array.isArray(p.folderDefaults)
        ? normalizeFolderAppearance(
            p.folderDefaults as FolderAppearance,
            "question",
          )
        : undefined,
  };
}
export function selectPalette(p: Preferences, key: string): Preferences {
  const palette = paletteById(key);
  return {
    ...p,
    themePreset: palette.id,
    appearanceMode: palette.mode,
    theme: palette.mode,
    ...(palette.mode === "dark"
      ? { lastDarkPreset: palette.id }
      : { lastLightPreset: palette.id }),
  };
}
export function selectMode(p: Preferences, mode: Mode): Preferences {
  return {
    ...p,
    theme: mode,
    appearanceMode: mode,
    themePreset:
      mode === "light"
        ? p.lastLightPreset
        : mode === "dark"
          ? p.lastDarkPreset
          : p.themePreset,
  };
}
export function resolvePalette(p: Preferences, systemDark: boolean) {
  return paletteById(
    p.appearanceMode === "system"
      ? systemDark
        ? p.lastDarkPreset
        : p.lastLightPreset
      : p.themePreset,
  );
}
export const defaultAccents: Record<string, string> = {
  onyx: "sand",
  graphite: "green",
  taiga: "green",
  amber: "sand",
  nord: "blue",
  "tokyo-night": "lavender",
  white: "blue",
};
export function resolveColors(p: Preferences, systemDark: boolean) {
  const palette = resolvePalette(p, systemDark),
    dark = palette.mode === "dark",
    c = { ...palette.colors };
  c.floating = mix(c.elevated, c.text, dark ? 0.025 : 0.012);
  Object.assign(
    c,
    accentTokens(
      p.accentOverride || defaultAccents[palette.id],
      p.accentSaturation,
      dark,
      c.surface,
      c.floating,
      p.accentBrightness,
    ),
  );
  c.sidebar = mix(c.bg, c.surface, 0.25);
  c["secondary-navigation"] = c.surface;
  c.raised = c.elevated;
  c.floating = mix(c.elevated, c.text, dark ? 0.025 : 0.012);
  c.modal = c.floating;
  c.dropdown = c.floating;
  c.input = c.bg;
  c["text-secondary"] = c.muted;
  c["text-disabled"] = mix(c.surface, c.muted, 0.65);
  c.line = mix(c.surface, c.text, dark ? 0.2 : 0.22);
  c["border-subtle"] = mix(c.surface, c.text, 0.12);
  c["border-strong"] = mix(c.surface, c.text, dark ? 0.45 : 0.5);
  c["control-border"] = dark ? "#949ca8" : "#75808c";
  c.pressed = c.selected;
  c.disabled = c.elevated;
  c.info = dark ? "#b3d6f5" : "#235c87";
  for (const [key, hue] of Object.entries(accentHues))
    c["folder-" + key] = accessibleTone(
      hue,
      p.folderSaturation,
      dark,
      [c.surface, c.floating],
      true,
      p.folderBrightness,
    );
  c["difficulty-easy"] = accessibleTone(
    150,
    p.accentSaturation,
    dark,
    [c.surface],
    false,
    p.accentBrightness,
  );
  c["difficulty-medium"] = accessibleTone(
    65,
    p.accentSaturation,
    dark,
    [c.surface],
    false,
    p.accentBrightness,
  );
  c["difficulty-hard"] = accessibleTone(
    25,
    p.accentSaturation,
    dark,
    [c.surface],
    false,
    p.accentBrightness,
  );
  let borderMix = dark ? 0.35 : 0.4;
  while (
    borderMix < 0.9 &&
    contrast(mix(c.surface, c.text, borderMix), c.surface) < 3.1
  )
    borderMix += 0.02;
  c["polish-idle-border"] = mix(c.surface, c.text, borderMix);
  c["polish-hover-border"] = mix(c["polish-idle-border"], c.text, 0.15);
  c["practice-primary"] = mix(
    c["difficulty-easy"],
    c.surface,
    dark ? 0.26 : 0.1,
  );
  c["practice-ink"] =
    contrast(c["practice-primary"], "#101214") >= 4.5
      ? "#101214"
      : contrast(c["practice-primary"], "#ffffff") >= 4.5
        ? "#ffffff"
        : "#000000";
  c["practice-hover"] = mix(
    c["practice-primary"],
    c["practice-ink"] !== "#ffffff" ? "#ffffff" : "#101214",
    0.04,
  );
  c["folder-neutral"] = c.muted;
  return c;
}
export function applyAppearance(p: Preferences) {
  const systemDark = matchMedia("(prefers-color-scheme: dark)").matches;
  const palette = resolvePalette(p, systemDark);
  const root = document.documentElement;
  root.dataset.theme = palette.mode;
  root.dataset.palette = palette.id;
  root.dataset.accent = p.accentOverride || "palette";
  root.dataset.font = p.fontFamily;
  root.style.setProperty(
    "--font-ui",
    fontStacks[p.fontFamily] || fontStacks.inter,
  );
  root.dataset.density = p.density;
  root.dataset.motion = p.motionMode;
  for (const [key, value] of Object.entries(resolveColors(p, systemDark)))
    root.style.setProperty("--" + key, value);
  root.style.colorScheme = palette.mode;
  root
    .querySelector("meta[name=theme-color]")
    ?.setAttribute("content", palette.colors.bg);
}
