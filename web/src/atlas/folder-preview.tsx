import { createContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { api, errorText } from "../api";
import type { Folder, MaterialPage } from "../types";
import { materialTitle, topicOf } from "../types";
import { ErrorBox, Spinner, Markdown, Modal } from "../ui";
export const FolderPreviewContext = createContext<
  ((folder: Folder) => void) | null
>(null);

export function FolderPreview({
  folder,
  onClose,
}: {
  folder: Folder;
  onClose: () => void;
}) {
  const [narrow, setNarrow] = useState(
    () => matchMedia("(max-width:700px)").matches,
  );
  useEffect(() => {
    const m = matchMedia("(max-width:700px)");
    const change = () => setNarrow(m.matches);
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, []);
  const [data, setData] = useState<MaterialPage | null>(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setData(null);
    setError("");
    void api<MaterialPage>(
      `/library/folders/${folder.id}/materials?limit=10&offset=0`,
      { signal: request.signal },
    )
      .then((value) => {
        if (!request.signal.aborted) setData(value);
      })
      .catch((e) => {
        if (!request.signal.aborted) setError(errorText(e));
      });
    return () => request.abort();
  }, [folder.id, revision]);
  const content = (
    <aside
      className="atlas-folder-preview atlas-panel"
      aria-label="Folder preview"
    >
      <div className="section-title">
        <h2>{folder.title}</h2>
        <button
          className="icon-button"
          aria-label="Close folder preview"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <p>{folder.description}</p>
      <p>
        {folder.material_count} materials · {folder.due_count} ready to review
      </p>
      {error ? (
        <ErrorBox error={error} retry={() => setRevision((n) => n + 1)} />
      ) : !data ? (
        <Spinner label="Loading preview…" />
      ) : data.items.length ? (
        <div className="atlas-preview-materials">
          {data.items.map((m) => (
            <section key={m.id}>
              <small>{topicOf(m)}</small>
              <h3>{materialTitle(m, folder)}</h3>
              {folder.config.card.answer_fields.map((key) =>
                m.values[key] ? (
                  <Markdown key={key} value={m.values[key]!} field={key} />
                ) : null,
              )}
            </section>
          ))}
        </div>
      ) : (
        <p>No materials yet.</p>
      )}
      <Link className="button primary" to={`/folders/${folder.id}`}>
        Open collection
      </Link>
    </aside>
  );
  return narrow ? (
    <Modal fidelity title="Folder preview" onClose={onClose} drawer>
      {content}
    </Modal>
  ) : (
    content
  );
}
