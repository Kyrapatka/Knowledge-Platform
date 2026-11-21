import { useId, useState } from "react";
import { Info } from "lucide-react";
export function HomeHelp({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const id = useId(),
    [position, setPosition] = useState({ left: 8, top: 80 });
  return (
    <>
      <button
        className="hp-help-trigger"
        type="button"
        aria-label={"О действии: " + title}
        popoverTarget={id}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setPosition({
            left: Math.max(8, Math.min(innerWidth - 296, r.left)),
            top: Math.max(8, Math.min(innerHeight - 210, r.bottom + 8)),
          });
        }}
      >
        <Info size={16} />
      </button>
      <div
        className="hp-help atlas-library-fidelity"
        id={id}
        popover="auto"
        role="dialog"
        aria-label={title}
        style={position}
      >
        <strong>{title}</strong>
        <p>{description}</p>
        <button
          type="button"
          className="btn"
          popoverTarget={id}
          popoverTargetAction="hide"
        >
          Закрыть
        </button>
      </div>
    </>
  );
}
