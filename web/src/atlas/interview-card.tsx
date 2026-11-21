import type { CardField } from "../types";
import { Markdown } from "../ui";
export function AtlasInterviewCard({
  question,
  answer,
  revealed,
  flip,
}: {
  question: CardField[];
  answer: CardField[];
  revealed: boolean;
  flip: () => void;
}) {
  return (
    <div className={`atlas-interview-card ${revealed ? "is-flipped" : ""}`}>
      <div className="atlas-interview-rotor">
        <article
          className="interview-question atlas-interview-face"
          aria-hidden={revealed}
          inert={revealed}
          role="button"
          tabIndex={revealed ? -1 : 0}
          aria-label="Flip interview to answer"
          onClick={(e) => {
            if (!(e.target as HTMLElement).closest("a,button")) flip();
          }}
          onKeyDown={(e) => {
            if (
              e.target === e.currentTarget &&
              (e.key === "Enter" || e.key === " ")
            ) {
              e.preventDefault();
              flip();
            }
          }}
        >
          {question.map((f) => (
            <Markdown key={f.key} value={f.value} field={f.key} />
          ))}
        </article>
        <section
          className="interview-reference atlas-interview-face atlas-interview-back"
          aria-hidden={!revealed}
          inert={!revealed}
        >
          {revealed &&
            answer
              .filter((f) =>
                ["short_answer", "answer", "sources"].includes(f.key),
              )
              .map((f) => (
                <div key={f.key} data-field={f.key}>
                  <h3>
                    {
                      {
                        short_answer: "Short Answer",
                        answer: "Detailed Answer",
                        sources: "Source",
                      }[f.key]
                    }
                  </h3>
                  <Markdown value={f.value} field={f.key} />
                </div>
              ))}
        </section>
      </div>
    </div>
  );
}
