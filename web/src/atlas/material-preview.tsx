import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { Folder, Material } from "../types";
import { Modal } from "../ui";
import { MaterialContent } from "./material-content";
import { animateContent, animateExit } from "./motion";

export function MaterialPreview({
  folder,
  material,
  onClose,
  onOpen,
  onEdit,
}: {
  folder: Folder;
  material: Material;
  onClose: () => void;
  onOpen: () => void;
  onEdit: () => void;
}) {
  const [narrow, setNarrow] = useState(
    () => matchMedia("(max-width:980px)").matches,
  );
  const panel = useRef<HTMLElement>(null),
    content = useRef<HTMLDivElement>(null),
    epoch = useRef(0),
    opener = useRef(document.activeElement as HTMLElement | null);
  const latest = useRef(material.id);
  latest.current = material.id;
  useEffect(() => {
    const media = matchMedia("(max-width:980px)");
    const change = () => setNarrow(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    epoch.current++;
    const node = panel.current;
    animateContent(node, "drawer");
    return () => {
      epoch.current++;
      node?.getAnimations().forEach((a) => a.cancel());
    };
  }, [narrow]);
  useEffect(() => {
    const node = content.current;
    animateContent(node, "fade");
    return () => node?.getAnimations().forEach((a) => a.cancel());
  }, [material.id]);
  useEffect(
    () => () => {
      if (opener.current?.isConnected)
        opener.current.focus({ preventScroll: true });
    },
    [],
  );
  async function close() {
    const token = epoch.current,
      id = material.id;
    await animateExit(panel.current, "drawer");
    if (epoch.current === token && latest.current === id) onClose();
  }
  const body = (
    <div ref={content} data-testid="material-preview">
      <MaterialContent folder={folder} material={material} />
      <div className="preview-actions">
        <button className="btn primary" onClick={onOpen}>
          Открыть
        </button>
        <button className="btn" onClick={onEdit}>
          Редактировать
        </button>
      </div>
    </div>
  );
  return narrow ? (
    <Modal fidelity drawer title="Предпросмотр материала" onClose={onClose}>
      {body}
    </Modal>
  ) : (
    <aside
      className="material-preview panel"
      ref={panel}
      aria-label="Material preview"
    >
      <div className="preview-head">
        <span className="badge">Предпросмотр</span>
        <button
          className="icon-btn"
          aria-label="Close material preview"
          onClick={() => void close()}
        >
          <X size={19} />
        </button>
      </div>
      {body}
    </aside>
  );
}
