import { useId, useState } from "react";
import { Info } from "lucide-react";
import type { FolderAppearance } from "./folder-appearance";
import { resolvedFolderAppearance } from "./folder-style";
import { useAppearance } from "./provider";
import { useLibrary } from "../library/context";
import { useLibraryPreferences } from "../library/preferences-context";
import { Modal } from "../ui";

/** Donor standards panel wired only to the existing account-scoped local preferences. */
export function AppearanceStandards({
  appearance,
  sectionId,
}: {
  appearance: FolderAppearance;
  sectionId?: string | null;
}) {
  const { preferences: visual, update } = useAppearance();
  const { preferences, dispatch } = useLibraryPreferences();
  const { data, notify } = useLibrary();
  const help = useId();
  const [overwrite, setOverwrite] = useState(false),
    [pending, setPending] = useState<"global" | "section" | null>(null);
  const section = preferences.categories.find((c) => c.id === sectionId);
  const affected = (scope: "global" | "section") =>
    (data?.folders || []).filter(
      (f) =>
        scope === "global" ||
        preferences.folders[f.id]?.categoryId === sectionId,
    );
  function save(scope: "global" | "section") {
    if (scope === "section" && !section) return;
    const standard = {
      style: appearance.style,
      intensity: appearance.intensity ?? visual.folderSaturation,
      brightness: appearance.brightness ?? visual.folderBrightness,
    };
    update({
      ...visual,
      folderStandards: {
        ...visual.folderStandards,
        [scope === "global" ? "global" : section!.id]: standard,
      },
    });
    if (overwrite)
      for (const folder of affected(scope)) {
        const stored = preferences.folders[folder.id] || {};
        const current = resolvedFolderAppearance(
          visual,
          folder.template_key,
          stored.categoryId,
          stored.color,
          stored.icon,
          stored.atlasAppearance,
        );
        dispatch({
          type: "folder",
          id: folder.id,
          patch: {
            atlasAppearance: {
              ...current,
              ...standard,
              standardOverrides: ["style", "intensity", "brightness"],
            },
          },
        });
      }
    setPending(null);
    notify("Стандарт оформления сохранён в этом браузере для вашего аккаунта.");
  }
  return (
    <section className="appearance-standards">
      <header>
        <h4>Стандарт оформления</h4>
        <button
          type="button"
          className="icon-btn standards-help"
          aria-label="Как сохраняется оформление"
          popoverTarget={help}
        >
          <Info size={16} />
        </button>
      </header>
      <p>Только стиль карточки, яркость и насыщенность.</p>
      <div className="standards-actions">
        <button
          type="button"
          className="btn"
          onClick={() => (overwrite ? setPending("global") : save("global"))}
        >
          Сохранить для всех
        </button>
        <button
          type="button"
          className="btn"
          disabled={!section}
          title={!section ? "Сначала выберите существующую секцию" : undefined}
          onClick={() => (overwrite ? setPending("section") : save("section"))}
        >
          Сохранить для этой секции
        </button>
      </div>
      {!section && (
        <small>Секция не определена. Секционный стандарт недоступен.</small>
      )}
      <details>
        <summary>Индивидуальные настройки</summary>
        <label className="check">
          <input
            type="checkbox"
            className="atlas-checkbox"
            checked={overwrite}
            onChange={(e) => setOverwrite(e.target.checked)}
          />
          Также заменить индивидуальные значения
        </label>
        <p>
          По умолчанию индивидуальное оформление сохраняется. При замене
          потребуется подтверждение с числом затронутых папок.
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            update({ ...visual, folderStandards: {} });
            notify("Стандарты сброшены; индивидуальное оформление сохранено");
          }}
        >
          Сбросить стандарты
        </button>
      </details>
      <div
        id={help}
        className="standards-popover"
        popover="auto"
        role="dialog"
        aria-label="Наследование оформления"
      >
        <h4>Папка → секция → общий стандарт</h4>
        <p>
          Сохраняются только насыщенность, яркость и стиль карточки. Название,
          описание, цвет папки, иконка, её цвет, материалы и настройки
          тренировки не изменяются.
        </p>
        <p>
          Индивидуальные параметры папки приоритетнее стандарта секции; секция
          приоритетнее общего. Изменения хранятся локально в этом браузере.
        </p>
        <button
          type="button"
          className="btn"
          popoverTarget={help}
          popoverTargetAction="hide"
        >
          Закрыть
        </button>
      </div>
      {pending && (
        <Modal
          fidelity
          title="Заменить индивидуальное оформление?"
          onClose={() => setPending(null)}
        >
          <p>
            Будут изменены только стиль, яркость и насыщенность у{" "}
            {affected(pending).length} папок. Иконки и цвета папок сохранятся.
          </p>
          <div className="inline-actions">
            <button
              type="button"
              className="btn"
              onClick={() => setPending(null)}
            >
              Отмена
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={() => save(pending)}
            >
              Заменить оформление
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
