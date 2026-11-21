import { LibraryPage } from "./library-page";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { MoreHorizontal, Search } from "lucide-react";
import { Empty, ErrorBox, Spinner } from "../ui";
import type { Category } from "./preferences";
import { selectFolders } from "./preferences";
import { CategoryDialog } from "./category-dialog";
import { FolderIcon } from "./appearance";
import { FolderBulkActions } from "./folder-bulk-actions";
import { FolderCard } from "./folder-card";
import { useLibrary } from "./context";
import { useLibraryPreferences } from "./preferences-context";
import { useLibraryScroll } from "./use-library-scroll";
export function SectionList({ query }: { query: string }) {
  const { data } = useLibrary();
  const { preferences } = useLibraryPreferences();
  const [editing, setEditing] = useState<Category | null>(null);
  const needle = query.trim().toLocaleLowerCase();
  const groups = [
    ...preferences.categories,
    { id: "uncategorized", name: "Uncategorized", collapsed: false },
  ];
  return (
    <>
      <div className="section-grid">
        {groups
          .filter((section) =>
            section.name.toLocaleLowerCase().includes(needle),
          )
          .map((section) => {
            const count = (data?.folders || []).filter(
              (f) =>
                (preferences.folders[f.id]?.categoryId || "uncategorized") ===
                section.id,
            ).length;
            return (
              <article
                className={`section-card folder-color-${section.color || "default"}`}
                key={section.id}
              >
                <Link
                  className="section-open"
                  to={`/sections/${encodeURIComponent(section.id)}`}
                >
                  <span className="folder-icon">
                    <FolderIcon
                      kind="section"
                      appearance={{ icon: section.icon || "folder" }}
                    />
                  </span>
                  <span className="section-card-text">
                    <strong title={section.name}>{section.name}</strong>
                    <small>{count} folders</small>
                  </span>
                </Link>
                {section.id !== "uncategorized" && (
                  <button
                    className="icon-button"
                    aria-label={`Edit section ${section.name}`}
                    onClick={() => setEditing(section)}
                  >
                    <MoreHorizontal size={20} />
                  </button>
                )}
              </article>
            );
          })}
      </div>
      {editing && (
        <CategoryDialog category={editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}
export function SectionPage() {
  const { sectionID = "" } = useParams();
  return <LibraryPage initialSection={sectionID} />;
}
