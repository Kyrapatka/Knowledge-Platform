// Donor presentation defaults and validation; no donor store or business state.
export type Kind = "question" | "word" | "formula";
export const folderColors = [
  ["green", "Зелёный"],
  ["blue", "Синий"],
  ["lavender", "Лавандовый"],
  ["pink", "Розовый"],
  ["sand", "Песочный"],
  ["teal", "Бирюзовый"],
  ["red", "Красный"],
  ["scarlet", "Алый"],
  ["coral", "Коралловый"],
  ["orange", "Оранжевый"],
  ["amber", "Янтарный"],
  ["yellow", "Жёлтый"],
  ["lime", "Лаймовый"],
  ["emerald", "Изумрудный"],
  ["sky", "Голубой"],
  ["indigo", "Индиго"],
  ["violet", "Фиолетовый"],
  ["raspberry", "Малиновый"],
  ["neutral", "Нейтральный"],
] as const;
export type FolderColor = (typeof folderColors)[number][0];
export type FolderAppearance = {
  standardOverrides?: string[];
  customColor?: string;
  intensity?: number;
  brightness?: number;
  iconColor?: string;
  tint?: number;
  icon: string;
  monogram: string;
  color: FolderColor;
  style: "minimal" | "tinted" | "outline" | "gradient" | "onyx";
  shape: "rounded" | "soft" | "circle" | "bare";
  border: "subtle" | "strong";
};
export const folderIcons = [
  { id: "code", name: "Код", category: "Разработка" },
  { id: "terminal", name: "Терминал", category: "Разработка" },
  { id: "git", name: "Ветки Git", category: "Разработка" },
  { id: "braces", name: "Алгоритмы", category: "Разработка" },
  { id: "database", name: "База данных", category: "Базы данных" },
  { id: "server", name: "Сервер", category: "Базы данных" },
  { id: "table", name: "Таблица", category: "Базы данных" },
  { id: "languages", name: "Языки", category: "Языки" },
  { id: "globe", name: "Мир", category: "Языки" },
  { id: "messages", name: "Диалог", category: "Языки" },
  { id: "graduation", name: "Обучение", category: "Обучение" },
  { id: "brain", name: "Знания", category: "Обучение" },
  { id: "layers", name: "Карточки", category: "Обучение" },
  { id: "atom", name: "Атом", category: "Наука" },
  { id: "flask", name: "Эксперимент", category: "Наука" },
  { id: "microscope", name: "Исследование", category: "Наука" },
  { id: "sigma", name: "Сумма", category: "Математика" },
  { id: "calculator", name: "Вычисления", category: "Математика" },
  { id: "chart", name: "График", category: "Математика" },
  { id: "book", name: "Книга", category: "Книги" },
  { id: "library", name: "Библиотека", category: "Книги" },
  { id: "notebook", name: "Заметки", category: "Книги" },
  { id: "mic", name: "Интервью", category: "Интервью" },
  { id: "speech", name: "Выступление", category: "Интервью" },
  { id: "target", name: "Цель", category: "Интервью" },
  { id: "folder", name: "Папка", category: "Общие" },
  { id: "compass", name: "Направление", category: "Общие" },
  { id: "lightbulb", name: "Идея", category: "Общие" },
  { id: "heart", name: "Интересы", category: "Общие" },
  { id: "monogram", name: "Своя монограмма", category: "Монограммы" },
] as const;
const allowed = <T extends string>(
  value: unknown,
  values: readonly T[],
  fallback: T,
): T =>
  typeof value === "string" && values.includes(value as T)
    ? (value as T)
    : fallback;
export function defaultFolderAppearance(
  kind: Kind = "question",
): FolderAppearance {
  return {
    standardOverrides: [],
    icon: kind === "word" ? "languages" : kind === "formula" ? "sigma" : "code",
    monogram: "Aa",
    color: kind === "word" ? "sand" : kind === "formula" ? "blue" : "green",
    style: "minimal",
    shape: "rounded",
    border: "subtle",
  };
}
export function normalizeFolderAppearance(
  value: unknown,
  kind: Kind = "question",
  legacyColor?: string,
  legacyIcon?: string,
): FolderAppearance {
  const defaults = defaultFolderAppearance(kind);
  const raw =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const legacy: Record<string, string> = {
    "⌘": "code",
    "{}": "sigma",
    Aa: "languages",
    DB: "database",
    database: "database",
    book: "book",
  };
  const icon = allowed(
    raw.icon ?? legacy[legacyIcon || ""] ?? legacyIcon,
    folderIcons.map((i) => i.id),
    defaults.icon as (typeof folderIcons)[number]["id"],
  );
  const monogram =
    typeof raw.monogram === "string"
      ? Array.from(raw.monogram.trim()).slice(0, 2).join("")
      : defaults.monogram;
  return {
    ...(Array.isArray(raw.standardOverrides)
      ? {
          standardOverrides: raw.standardOverrides
            .filter((k) =>
              ["style", "intensity", "brightness"].includes(String(k)),
            )
            .map(String),
        }
      : {}),
    ...(typeof raw.customColor === "string" &&
    /^#[0-9a-f]{6}$/i.test(raw.customColor)
      ? { customColor: raw.customColor.toLowerCase() }
      : {}),
    ...(typeof raw.intensity === "number" && Number.isFinite(raw.intensity)
      ? { intensity: Math.max(0, Math.min(200, raw.intensity)) }
      : {}),
    ...(typeof raw.tint === "number" && Number.isFinite(raw.tint)
      ? { tint: Math.max(0, Math.min(100, raw.tint)) }
      : {}),
    ...(typeof raw.brightness === "number" && Number.isFinite(raw.brightness)
      ? { brightness: Math.max(0, Math.min(200, raw.brightness)) }
      : {}),
    ...(typeof raw.iconColor === "string" &&
    /^#[0-9a-f]{6}$/i.test(raw.iconColor)
      ? { iconColor: raw.iconColor }
      : {}),
    icon,
    monogram: monogram || defaults.monogram,
    color: allowed(
      raw.color ?? legacyColor,
      folderColors.map((c) => c[0]),
      defaults.color,
    ),
    style: allowed(
      raw.style,
      ["minimal", "tinted", "outline", "gradient", "onyx"] as const,
      defaults.style,
    ),
    shape: allowed(
      raw.shape,
      ["rounded", "soft", "circle", "bare"] as const,
      defaults.shape,
    ),
    border: allowed(raw.border, ["subtle", "strong"] as const, defaults.border),
  };
}
export const appearancePresets: {
  name: string;
  values: Partial<FolderAppearance>;
}[] = [
  {
    name: "Спокойный",
    values: { style: "minimal", shape: "soft", border: "subtle" },
  },
  {
    name: "Контрастный",
    values: { style: "outline", shape: "rounded", border: "strong" },
  },
  {
    name: "Акцентный",
    values: { style: "tinted", shape: "circle", border: "subtle" },
  },
  {
    name: "Минималистичный",
    values: { style: "minimal", shape: "bare", border: "subtle" },
  },
];
