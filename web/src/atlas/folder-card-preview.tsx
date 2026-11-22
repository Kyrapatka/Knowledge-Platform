import type { Folder } from "../types";
import type { FolderAppearance } from "../library/preferences";
import { FolderIcon } from "../library/appearance";
import { useAppearance, useSystemDark } from "./provider";
import { folderVisualStyle, resolvedFolderAppearance } from "./folder-style";

export function FolderCardPreview({
  folder,
  appearance,
  section,
}: {
  folder: Pick<Folder, "title" | "template_key" | "material_count">;
  appearance: FolderAppearance;
  section?: string;
}) {
  const { preferences } = useAppearance(),
    dark = useSystemDark();
  const value = resolvedFolderAppearance(
    preferences,
    folder.template_key,
    appearance.categoryId,
    appearance.color,
    appearance.icon,
    appearance.atlasAppearance,
  );
  const style = folderVisualStyle(
    preferences,
    folder.template_key,
    appearance.categoryId,
    appearance.color,
    dark,
    value,
  );
  return (
    <div
      className={`fidelity-folder-surface folder-style-${value.style} folder-border-${value.border}`}
      style={style}
      tabIndex={0}
      role="img"
      aria-label={`Предпросмотр: ${folder.title}`}
    >
      <span className="folder-native-surface" aria-hidden="true" />
      <span className={`folder-symbol shape-${value.shape}`}>
        <FolderIcon
          kind={folder.template_key}
          appearance={
            appearance.atlasAppearance
              ? { ...appearance, atlasAppearance: value }
              : appearance
          }
          size={25}
        />
      </span>
      <span className="folder-card-copy">
        <strong>{folder.title}</strong>
        <small>
          {folder.material_count} материалов ·{" "}
          {folder.template_key === "english_words"
            ? "Слова"
            : folder.template_key === "formulas"
              ? "Формулы"
              : "Вопросы"}
        </small>
        {section && <small className="folder-section">{section}</small>}
      </span>
    </div>
  );
}
