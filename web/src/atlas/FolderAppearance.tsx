import { Select } from "./Select";

import { SoftWindText } from "./SoftWindText";
import { IntensityInput, magneticValue } from "./IntensityInput";
import { resolveColors, type Preferences } from "./appearance";
import { useAppearance } from "./provider";
import { folderVisual, folderHues, validHex } from "./folder-color-v6";
import { oklch } from "./theme-color";
import { useState, useId, useRef, type CSSProperties } from "react";
import {
  Code2,
  Terminal,
  GitBranch,
  Braces,
  Database,
  Server,
  Table2,
  Languages,
  Globe2,
  MessagesSquare,
  GraduationCap,
  Brain,
  Layers,
  Atom,
  FlaskConical,
  Microscope,
  Sigma,
  Calculator,
  ChartNoAxesCombined,
  BookOpen,
  Library,
  NotebookPen,
  Mic,
  Speech,
  Target,
  Folder,
  Compass,
  Lightbulb,
  Heart,
  Type,
  Check,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  folderIcons,
  folderColors,
  appearancePresets,
  defaultFolderAppearance,
  type FolderAppearance as Appearance,
} from "./folder-appearance";
import type { Kind } from "./folder-appearance";

const glyphs = {
  code: Code2,
  terminal: Terminal,
  git: GitBranch,
  braces: Braces,
  database: Database,
  server: Server,
  table: Table2,
  languages: Languages,
  globe: Globe2,
  messages: MessagesSquare,
  graduation: GraduationCap,
  brain: Brain,
  layers: Layers,
  atom: Atom,
  flask: FlaskConical,
  microscope: Microscope,
  sigma: Sigma,
  calculator: Calculator,
  chart: ChartNoAxesCombined,
  book: BookOpen,
  library: Library,
  notebook: NotebookPen,
  mic: Mic,
  speech: Speech,
  target: Target,
  folder: Folder,
  compass: Compass,
  lightbulb: Lightbulb,
  heart: Heart,
  monogram: Type,
};
export function FolderGlyph({
  appearance,
  size = 25,
}: {
  appearance: Appearance;
  size?: number;
}) {
  const Icon = glyphs[appearance.icon as keyof typeof glyphs] || Folder;
  return appearance.icon === "monogram" ? (
    <span className="folder-monogram">{appearance.monogram}</span>
  ) : (
    <Icon size={size} strokeWidth={1.75} aria-hidden="true" />
  );
}
const colorsMode = (p: Preferences) =>
  p.appearanceMode === "system"
    ? matchMedia("(prefers-color-scheme: dark)").matches
    : p.appearanceMode !== "light";
export function folderAppearanceStyle(
  appearance: Appearance,
  prefs?: Preferences,
): CSSProperties {
  const root =
    typeof document !== "undefined"
      ? getComputedStyle(document.documentElement)
      : null;
  const dark =
    typeof document === "undefined" ||
    (prefs
      ? colorsMode(prefs)
      : document.documentElement.dataset.theme !== "light");
  const read = (key: string, fallback: string) =>
    root?.getPropertyValue(key).trim() || fallback;
  const colors = prefs
    ? resolveColors(prefs, matchMedia("(prefers-color-scheme: dark)").matches)
    : null;
  const v = folderVisual(
    {
      ...appearance,
      brightness: appearance.brightness ?? prefs?.folderBrightness ?? 100,
      intensity: appearance.intensity ?? (prefs ? prefs.folderSaturation : 100),
    },
    dark,
    colors?.surface || read("--surface", dark ? "#17191c" : "#ffffff"),
    colors?.elevated || read("--elevated", dark ? "#22252a" : "#e9edf2"),
    colors?.muted || read("--muted", dark ? "#afb3bc" : "#505b69"),
    colors?.text || read("--text", dark ? "#ecedef" : "#20252d"),
  );
  return {
    "--folder-color": v.color,
    "--folder-icon-color": appearance.iconColor || v.iconColor,
    "--folder-mark-color": v.iconColor,
    "--folder-tinted": v.tinted,
    "--folder-gradient": v.gradient,
    "--folder-icon-bg": v.iconBg,
    "--folder-border": v.border,
  } as CSSProperties;
}
export function FolderAppearance({
  value,
  onChange,
  kind = "question",
  compact = false,
}: {
  value: Appearance;
  onChange: (value: Appearance) => void;
  kind?: Kind;
  compact?: boolean;
}) {
  const draggingIntensity = useRef(false);
  const [advanced, setAdvanced] = useState(false);
  const { preferences } = useAppearance();
  const effectiveIntensity = value.intensity ?? preferences.folderSaturation;
  const [query, setQuery] = useState("");
  const [hexDraft, setHexDraft] = useState(value.customColor || "#e5484d");
  const categoryId = useId();
  const [category, setCategory] = useState("Все");
  const patch = (next: Partial<Appearance>) =>
    onChange({
      ...value,
      ...next,
      standardOverrides: [
        ...new Set([
          ...(value.standardOverrides ?? [
            "style",
            ...(value.intensity !== undefined ? ["intensity"] : []),
            ...(value.brightness !== undefined ? ["brightness"] : []),
          ]),
          ...Object.keys(next).filter((k) =>
            ["style", "intensity", "brightness"].includes(k),
          ),
        ]),
      ],
    });
  const icons = folderIcons.filter(
    (icon) =>
      (category === "Все" || icon.category === category) &&
      `${icon.name} ${icon.id} ${icon.category}`
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <div
      className={
        "folder-appearance-controls " +
        (compact ? "appearance-compact " : "") +
        (advanced ? "appearance-advanced" : "")
      }
      data-testid="folder-appearance-controls"
    >
      {compact && (
        <button
          type="button"
          className="btn compact-advanced-toggle"
          aria-expanded={advanced}
          onClick={() => setAdvanced(!advanced)}
        >
          Дополнительно
        </button>
      )}
      <div className="appearance-section-heading">
        <h3>
          <SoftWindText>Оформление папки</SoftWindText>
        </h3>
        <button
          type="button"
          className="btn"
          onClick={() => onChange(defaultFolderAppearance(kind))}
        >
          <RotateCcw size={16} />
          Сбросить оформление
        </button>
      </div>
      <p className="hint">
        Локальный стиль этой папки. Палитра приложения и другие папки
        сохранятся.
      </p>
      <div
        className="appearance-preset-row"
        role="group"
        aria-label="Пресеты оформления"
      >
        {appearancePresets.map((preset) => (
          <button
            type="button"
            className="appearance-preset"
            key={preset.name}
            onClick={() => patch(preset.values)}
          >
            {preset.name}
          </button>
        ))}
      </div>
      <fieldset>
        <legend>
          <SoftWindText>Цвет папки</SoftWindText>
        </legend>
        <div className="folder-color-options">
          {folderColors.map(([color, label]) => (
            <button
              type="button"
              key={color}
              className="folder-color-option"
              aria-label={`Цвет: ${label}`}
              aria-pressed={value.color === color && !value.customColor}
              onClick={() => patch({ color, customColor: undefined })}
              style={
                {
                  "--swatch":
                    folderHues[color] !== undefined
                      ? oklch(0.72, 0.16, folderHues[color])
                      : "var(--muted)",
                } as CSSProperties
              }
            >
              <span>
                {value.color === color && !value.customColor && (
                  <Check size={16} />
                )}
              </span>
              <small>{label}</small>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>
          <SoftWindText>Стиль карточки</SoftWindText>
        </legend>
        <div
          className="folder-style-options"
          role="group"
          aria-label="Стиль карточки"
        >
          {[
            ["onyx", "Onyx", "Чёрная поверхность"],
            ["minimal", "Minimal", "Спокойная поверхность"],
            ["tinted", "Tinted", "Насыщенная поверхность"],
            ["outline", "Outline", "Цветной контур"],
            ["gradient", "Soft Gradient", "Выразительный градиент"],
          ].map(([style, name, note]) => (
            <button
              type="button"
              className={`folder-style-option style-${style}`}
              aria-pressed={value.style === style}
              key={style}
              onClick={() => patch({ style: style as Appearance["style"] })}
              style={folderAppearanceStyle(value, preferences)}
            >
              <span>{name}</span>
              <small>{note}</small>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>
          <SoftWindText>Насыщенность и яркость</SoftWindText>
        </legend>
        <label>
          Насыщенность цвета{" "}
          <output
            data-guide={[0, 50, 100, 150, 200].includes(effectiveIntensity)}
          >
            {effectiveIntensity}%
          </output>
          <input
            type="range"
            min="0"
            max="200"
            step="1"
            aria-label="Насыщенность цвета"
            value={effectiveIntensity}
            onPointerDown={() => {
              draggingIntensity.current = true;
            }}
            onPointerUp={() => {
              draggingIntensity.current = false;
            }}
            onPointerCancel={() => {
              draggingIntensity.current = false;
            }}
            onChange={(e) => {
              const n = Number(e.target.value);
              patch({
                intensity: draggingIntensity.current ? magneticValue(n) : n,
              });
            }}
          />
        </label>
        <IntensityInput
          value={effectiveIntensity}
          onChange={(intensity) => patch({ intensity })}
        />
        <label>
          Яркость цвета{" "}
          <output>{value.brightness ?? preferences.folderBrightness}%</output>
          <input
            type="range"
            aria-label="Яркость цвета папки"
            min="0"
            max="200"
            value={value.brightness ?? preferences.folderBrightness}
            onChange={(e) => patch({ brightness: Number(e.target.value) })}
          />
        </label>
        <fieldset>
          <legend>Цвет иконки</legend>
          <button
            type="button"
            className="btn"
            aria-pressed={!value.iconColor}
            onClick={() => patch({ iconColor: undefined })}
          >
            Авто
          </button>
          <label>
            Свой цвет
            <input
              type="color"
              aria-label="Цвет иконки"
              value={value.iconColor || "#a9b7c7"}
              onChange={(e) => patch({ iconColor: e.target.value })}
            />
          </label>
        </fieldset>
        <details>
          <summary>Тонирование поверхности</summary>
          <label>
            Тонирование поверхности
            <input
              type="range"
              min="0"
              max="100"
              aria-label="Тонирование поверхности"
              value={value.tint ?? 50}
              onChange={(e) => patch({ tint: Number(e.target.value) })}
            />
          </label>
        </details>
      </fieldset>
      <fieldset>
        <legend>
          <SoftWindText>Собственный цвет</SoftWindText>
        </legend>
        <div className="inline-actions">
          <input
            type="color"
            aria-label="Выбрать собственный цвет"
            value={validHex(hexDraft) ? hexDraft : "#e5484d"}
            onChange={(e) => {
              setHexDraft(e.target.value);
              patch({ customColor: e.target.value });
            }}
          />
          <input
            aria-label="HEX цвета папки"
            value={hexDraft}
            aria-invalid={!validHex(hexDraft)}
            onChange={(e) => {
              setHexDraft(e.target.value);
              if (validHex(e.target.value))
                patch({ customColor: e.target.value });
            }}
          />
        </div>
        {!validHex(hexDraft) && <p role="alert">Введите HEX вида #e5484d.</p>}
      </fieldset>
      <fieldset>
        <legend>
          <SoftWindText>Иконка</SoftWindText>
        </legend>
        <div className="folder-icon-toolbar">
          <SearchField
            label="Найти иконку"
            placeholder="Поиск по названию"
            value={query}
            onChange={setQuery}
          />
          <label className="sr-only" htmlFor={categoryId}>
            Категория иконок
          </label>
          <Select
            id={categoryId}
            aria-label="Категория иконок"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {["Все", ...new Set(folderIcons.map((i) => i.category))].map(
              (c) => (
                <option key={c}>{c}</option>
              ),
            )}
          </Select>
        </div>
        <div
          className="folder-icon-catalog"
          role="group"
          aria-label="Каталог иконок"
        >
          {icons.map((icon) => (
            <button
              type="button"
              title={`${icon.name} · ${icon.category}`}
              aria-label={`Иконка: ${icon.name}`}
              aria-pressed={value.icon === icon.id}
              className="folder-icon-option"
              key={icon.id}
              onClick={() => patch({ icon: icon.id })}
            >
              <FolderGlyph appearance={{ ...value, icon: icon.id }} size={22} />
              <span>{icon.name}</span>
              {value.icon === icon.id && <Check size={13} />}
            </button>
          ))}
        </div>
        {!icons.length && (
          <p role="status">Иконки не найдены. Измените запрос или категорию.</p>
        )}
        {value.icon === "monogram" && (
          <label className="monogram-input">
            Монограмма{" "}
            <input
              aria-label="Монограмма папки"
              value={value.monogram}
              maxLength={4}
              onChange={(e) =>
                patch({
                  monogram: Array.from(e.target.value).slice(0, 2).join(""),
                })
              }
            />
            <small>До двух символов. В карточке будет показан ваш текст.</small>
          </label>
        )}
        <button
          type="button"
          className="btn"
          onClick={() =>
            patch({
              icon: defaultFolderAppearance(kind).icon,
              monogram: defaultFolderAppearance(kind).monogram,
            })
          }
        >
          Стандартная иконка
        </button>
      </fieldset>
      <div className="form-grid">
        <label>
          Подложка иконки
          <Select
            aria-label="Подложка иконки"
            value={value.shape}
            onChange={(e) =>
              patch({ shape: e.target.value as Appearance["shape"] })
            }
          >
            <option value="rounded">Скруглённый квадрат</option>
            <option value="soft">Мягкая</option>
            <option value="circle">Круглая</option>
            <option value="bare">Без подложки</option>
          </Select>
        </label>
        <label>
          Обводка карточки
          <Select
            aria-label="Обводка карточки"
            value={value.border}
            onChange={(e) =>
              patch({ border: e.target.value as Appearance["border"] })
            }
          >
            <option value="subtle">Тонкая</option>
            <option value="strong">Выразительная</option>
          </Select>
        </label>
      </div>
    </div>
  );
}

function SearchField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="search-control">
      <label className="search-field">
        <Search size={18} />
        <input
          aria-label={label}
          placeholder={placeholder}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}
