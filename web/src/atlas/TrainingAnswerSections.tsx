import { useState, useEffect, useId, type ReactNode } from "react";
function Expandable({
  id,
  label,
  content,
  open,
  onToggle,
}: {
  id: string;
  label: string;
  content: ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  const uid = useId();
  const [present, setPresent] = useState(open);
  useEffect(() => {
    if (open) {
      setPresent(true);
      return;
    }
    const timer = setTimeout(() => setPresent(false), 280);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <section className="training-answer-section" data-section-id={id}>
      <button
        type="button"
        className="detail-heading"
        id={uid + "-heading"}
        aria-expanded={open}
        aria-controls={uid + "-body"}
        onClick={onToggle}
      >
        <span aria-hidden="true" className="section-mark">
          {id === "code"
            ? "⌘"
            : id === "full"
              ? "≡"
              : id === "examples"
                ? "◈"
                : "·"}
        </span>
        <span>{label}</span>
        <svg
          className="chevron-morph"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path className="arrow-shaft" d="M4 12H18" />
          <path className="arrow-head" d="m10 6 6 6-6 6" />
        </svg>
      </button>
      <div
        className={"training-section-height " + (open ? "open" : "")}
        id={uid + "-body"}
        role="region"
        aria-labelledby={uid + "-heading"}
        inert={!open}
        aria-hidden={!open}
      >
        <div>
          {(open || present) && (
            <div className="training-section-copy">{content}</div>
          )}
        </div>
      </div>
    </section>
  );
}
export function TrainingAnswerSections({
  sections,
  open,
  onToggle,
}: {
  sections: { id: string; label: string; content: ReactNode }[];
  open: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="training-answer-sections">
      {sections.map((section) => (
        <Expandable
          key={section.id}
          {...section}
          open={open.includes(section.id)}
          onToggle={() => onToggle(section.id)}
        />
      ))}
    </div>
  );
}

export function safeSourceURL(source: string) {
  try {
    const url = new URL(source.trim());
    return (url.protocol === "http:" || url.protocol === "https:") &&
      url.hostname
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}
