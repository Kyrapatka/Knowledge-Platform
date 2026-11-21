import type { Folder, Material } from "../types";
import { materialTitle, topicOf } from "../types";
import { Markdown } from "../ui";

/** Atlas content composition over the real folder schema; no fields are fabricated. */
export function MaterialContent({
  folder,
  material,
  full = true,
}: {
  folder: Folder;
  material: Material;
  full?: boolean;
}) {
  const fields = folder.config.schema.fields.filter(
    (f) => f.active && material.values[f.key],
  );
  const questionKeys = new Set(folder.config.card.question_fields);
  const answer = folder.config.card.answer_fields
    .map((key) => fields.find((f) => f.key === key))
    .find(Boolean);
  const kind =
    folder.template_key === "english_words"
      ? "Слова"
      : folder.template_key === "formulas"
        ? "Формулы"
        : "Вопросы";
  return (
    <div className="material-content">
      <span className="badge">
        {kind} · {topicOf(material) || "Без темы"}
      </span>
      <h2>{materialTitle(material, folder)}</h2>
      {answer && (
        <div className="answer-content">
          <Markdown value={material.values[answer.key]!} field={answer.key} />
        </div>
      )}
      {fields
        .filter(
          (f) =>
            !questionKeys.has(f.key) &&
            f.key !== answer?.key &&
            (full || !["answer", "full", "full_answer"].includes(f.key)),
        )
        .map((f) => (
          <section key={f.key}>
            <h3>
              {folder.template_key === "interview_questions" &&
              f.key === "answer" &&
              ["Answer", "Detailed Answer"].includes(f.label)
                ? "Полный ответ"
                : f.label}
            </h3>
            <div className="answer-content">
              <Markdown value={material.values[f.key]!} field={f.key} />
            </div>
          </section>
        ))}
    </div>
  );
}
