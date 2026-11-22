import { useRef, useState, type FormEvent } from "react";
import type { Folder } from "../types";
import { Modal } from "../ui";
import { FolderAppearance as AppearanceControls } from "../atlas/FolderAppearance";
import { FolderCardPreview } from "../atlas/folder-card-preview";
import { resolvedFolderAppearance } from "../atlas/folder-style";
import { Select } from "../atlas/Select";
import { useAppearance } from "../atlas/provider";
import type { FolderAppearance } from "./preferences";
import { useLibraryPreferences } from "./preferences-context";

export function CustomizeDialog({
  folder,
  onClose,
  returnFocus,
}: {
  folder: Folder;
  onClose: () => void;
  returnFocus?: HTMLElement | null;
}) {
  const { preferences, dispatch } = useLibraryPreferences();
  const { preferences: visual } = useAppearance();
  const [draft, setDraft] = useState<FolderAppearance>(() =>
    structuredClone(preferences.folders[folder.id] || {}),
  );
  const initial = useRef(JSON.stringify(draft));
  const resolved = resolvedFolderAppearance(
    visual,
    folder.template_key,
    draft.categoryId,
    draft.color,
    draft.icon,
    draft.atlasAppearance,
  );
  function close() {
    if (
      JSON.stringify(draft) === initial.current ||
      window.confirm("Отменить несохранённые изменения оформления?")
    )
      onClose();
  }
  function save(e: FormEvent) {
    e.preventDefault();
    dispatch({ type: "folder", id: folder.id, patch: draft });
    onClose();
  }
  const id = `appearance-${folder.id}`;
  return (
    <Modal
      returnFocus={returnFocus}
      fidelity
      windTitle
      wide
      title="Оформление папки"
      onClose={close}
      footer={
        <>
          <button className="btn" type="button" onClick={close}>
            Отмена
          </button>
          <button className="btn primary" form={id} type="submit">
            Сохранить оформление
          </button>
        </>
      }
    >
      <div className="folder-editor-layout quick-appearance-editor">
        <form id={id} className="folder-editor-form" onSubmit={save}>
          <label>
            Секция
            <Select
              aria-label="Folder section"
              value={draft.categoryId || ""}
              onChange={(e) =>
                setDraft((d) => ({ ...d, categoryId: e.target.value || null }))
              }
            >
              <option value="">Без секции</option>
              {preferences.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </label>
          <AppearanceControls
            compact
            value={resolved}
            kind={
              folder.template_key === "english_words"
                ? "word"
                : folder.template_key === "formulas"
                  ? "formula"
                  : "question"
            }
            onChange={(value) =>
              setDraft((d) => ({ ...d, atlasAppearance: value }))
            }
          />
        </form>
        <aside
          className="folder-editor-preview"
          aria-label="Предпросмотр папки"
        >
          <FolderCardPreview
            folder={folder}
            appearance={{ ...draft, atlasAppearance: resolved }}
            section={
              preferences.categories.find((c) => c.id === draft.categoryId)
                ?.name || "Без секции"
            }
          />
          <p className="hint">{folder.title}</p>
        </aside>
      </div>
    </Modal>
  );
}
