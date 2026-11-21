// OKLCH primitives are converted to gamut-mapped sRGB once per preference update.
// No CSS Color 4 support is required by the runtime/browser fallback.
export const accentHues: Record<string, number> = {
  green: 150,
  lavender: 295,
  blue: 250,
  sand: 78,
  pink: 355,
  teal: 185,
};
const rgb = (hex: string) =>
  hex.match(/[a-f\d]{2}/gi)!.map((n) => parseInt(n, 16) / 255);
const linear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const gamma = (v: number) =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055;
const hex = (v: number[]) =>
  "#" +
  v
    .map((n) =>
      Math.round(Math.min(1, Math.max(0, n)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
export function contrast(a: string, b: string) {
  const lum = (s: string) => {
    const v = rgb(s).map(linear);
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  };
  const x = lum(a),
    y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function mix(a: string, b: string, amount: number) {
  const x = rgb(a),
    y = rgb(b);
  return hex(x.map((v, i) => v * (1 - amount) + y[i] * amount));
}
function raw(L: number, C: number, h: number) {
  const a = C * Math.cos((h * Math.PI) / 180),
    b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
export function oklch(L: number, C: number, h: number) {
  let lo = 0,
    hi = C;
  for (let i = 0; i < 15; i++) {
    const mid = (lo + hi) / 2;
    const v = raw(L, mid, h);
    if (v.every((x) => x >= 0 && x <= 1)) lo = mid;
    else hi = mid;
  }
  return hex(raw(L, lo, h).map(gamma));
}
export function accessibleTone(
  h: number,
  saturation: number,
  dark: boolean,
  backgrounds: string[],
  folder = false,
  brightness = 100,
) {
  const C = (saturation / 100) * (folder ? 0.09 : dark ? 0.085 : 0.075);
  let L = Math.max(
    0.25,
    Math.min(0.94, (dark ? 0.74 : 0.4) + (brightness - 100) * 0.0015),
  );
  let value = oklch(L, C, h);
  for (
    let i = 0;
    i < 30 && backgrounds.some((bg) => contrast(value, bg) < 4.5);
    i++
  ) {
    L += dark ? 0.006 : -0.006;
    value = oklch(L, C, h);
  }
  return value;
}
export function accentTokens(
  key: string,
  saturation: number,
  dark: boolean,
  surface: string,
  elevated: string,
  brightness = 100,
) {
  const accent = accessibleTone(
    accentHues[key] ?? 150,
    saturation,
    dark,
    [surface, elevated],
    false,
    brightness,
  );
  const soft = mix(surface, accent, dark ? 0.14 : 0.085);
  return {
    accent,
    "accent-solid": accent,
    "accent-hover": mix(accent, dark ? "#ffffff" : "#000000", 0.09),
    "accent-soft": soft,
    "accent-subtle": soft,
    "accent-border": mix(surface, accent, 0.65),
    "on-accent": contrast(accent, "#101214") >= 4.5 ? "#101214" : "#ffffff",
    "accent-foreground":
      contrast(accent, "#101214") >= 4.5 ? "#101214" : "#ffffff",
    focus: accent,
    selected: soft,
    chart: accent,
  };
}
