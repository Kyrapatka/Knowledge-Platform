import { useAppearance } from "../atlas/provider";
import { FolderGlyph } from "../atlas/FolderAppearance";
import {
  BookOpen,
  Brain,
  Code2,
  Database,
  Folder,
  GraduationCap,
  Languages,
  Rocket,
  Sigma,
} from "lucide-react";
import type { FolderAppearance } from "./preferences";
import { TypeIcon } from "./presentation";
const iconMap = {
  folder: Folder,
  code: Code2,
  brain: Brain,
  book: BookOpen,
  language: Languages,
  database: Database,
  math: Sigma,
  graduation: GraduationCap,
  rocket: Rocket,
};
export function FolderIcon({
  kind,
  appearance,
  size = 23,
}: {
  kind: string;
  appearance?: FolderAppearance;
  size?: number;
}) {
  const { preferences } = useAppearance();
  if (appearance?.atlasAppearance)
    return <FolderGlyph appearance={appearance.atlasAppearance} size={size} />;
  const key =
    appearance?.icon && appearance.icon !== "default"
      ? appearance.icon
      : preferences.folderIcon;
  const Icon =
    key && key !== "default"
      ? iconMap[key as keyof typeof iconMap]
      : preferences.folderIcons === "outline"
        ? Folder
        : kind === "english_words"
          ? Languages
          : kind === "formulas"
            ? Sigma
            : Code2;
  return Icon ? <Icon size={size} /> : <TypeIcon kind={kind} size={size} />;
}
