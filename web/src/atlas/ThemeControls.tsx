import { SoftWindText } from "./SoftWindText";
import {
  palettes,
  selectPalette,
  resolvePalette,
  fonts,
  recommendedSaturation,
  type Preferences,
} from "./appearance";
import { ThemeThumbnail } from "./ThemePicker";
import { useAppearance, useSystemDark } from "./provider";
import { Check, RotateCcw } from "lucide-react";
export function ThemeChoices() {
  const { preferences, update } = useAppearance();
  const dark = useSystemDark();
  const active = resolvePalette(preferences, dark);
  return (
    <div
      className="curated-themes"
      role="group"
      aria-label="Палитры интерфейса"
    >
      {palettes.map((p) => (
        <button
          type="button"
          key={p.id}
          aria-pressed={active.id === p.id}
          className={active.id === p.id ? "chosen" : ""}
          onClick={() => update(selectPalette(preferences, p.id))}
        >
          <ThemeThumbnail palette={p} />
          <span>{p.name}</span>
          {active.id === p.id && <Check size={16} />}
        </button>
      ))}
    </div>
  );
}
export function ThemePersonalization() {
  const { preferences: p, update } = useAppearance();
  const set = (patch: Partial<Preferences>) => update({ ...p, ...patch });
  return (
    <>
      <section className="settings-section saturation-controls">
        <h3>
          <SoftWindText>Яркость и насыщенность</SoftWindText>
        </h3>
        <p>Яркость меняет светлоту, насыщенность — цветность.</p>
        {(
          [
            ["accentBrightness", "Яркость акцента"],
            ["accentSaturation", "Насыщенность акцента"],
            ["folderBrightness", "Яркость папок"],
            ["folderSaturation", "Насыщенность папок"],
          ] as const
        ).map(([key, label]) => (
          <div className="saturation-control" key={key}>
            <div>
              <label htmlFor={key}>{label}</label>
              <output htmlFor={key}>{p[key]}%</output>
              <button
                type="button"
                className="icon-btn"
                aria-label={"Сбросить " + label.toLocaleLowerCase()}
                title="Рекомендуется 100%"
                onClick={() => set({ [key]: recommendedSaturation })}
              >
                <RotateCcw size={16} />
              </button>
            </div>
            <div
              className="range-value-track"
              style={
                { "--range-value": p[key] / 2 } as import("react").CSSProperties
              }
            >
              <span className="range-value-bubble" aria-hidden="true">
                {p[key]}%
              </span>
              <input
                id={key}
                type="range"
                min="0"
                max="200"
                step="1"
                value={p[key]}
                onChange={(e) => set({ [key]: Number(e.target.value) })}
              />
            </div>
            <div className="range-labels">
              <small>Спокойнее</small>
              <small>Выразительнее</small>
            </div>
          </div>
        ))}
      </section>
      <section className="settings-section">
        <h3>
          <SoftWindText>Типографика</SoftWindText>
        </h3>
        <div
          className="font-choices"
          role="group"
          aria-label="Шрифт интерфейса"
        >
          {fonts.map((f) => (
            <button
              type="button"
              key={f.id}
              aria-pressed={p.fontFamily === f.id}
              className={p.fontFamily === f.id ? "chosen" : ""}
              onClick={() => set({ fontFamily: f.id })}
            >
              <span>{f.name}</span>
              {p.fontFamily === f.id && <Check size={16} />}
            </button>
          ))}
        </div>
        <p className="font-sample">
          Знания складываются в систему.
          <br />
          Learn a little, remember more. 0123456789
        </p>
        <p className="hint">
          Шрифты хранятся локально. Код сохраняет моноширинное начертание.
        </p>
      </section>
    </>
  );
}
