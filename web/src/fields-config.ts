import type { Field, FolderConfig } from "./types";

export function initialConfig(kind: string): FolderConfig {
  const keys =
    kind === "interview_questions"
      ? [
          "question",
          "answer",
          "short_answer",
          "explanation",
          "code_example",
          "common_mistakes",
          "note",
          "sources",
        ]
      : kind === "formulas"
        ? [
            "name",
            "formula",
            "explanation",
            "variables",
            "units",
            "example",
            "conditions",
            "note",
            "sources",
          ]
        : [
            "foreign",
            "native",
            "transcription",
            "definition",
            "example",
            "example_translation",
            "note",
            "sources",
          ];
  const field = (key: string, i: number): Field => ({
    key,
    label:
      key === "short_answer"
        ? "Short Answer"
        : key === "answer"
          ? "Detailed Answer"
          : key === "sources" && kind === "interview_questions"
            ? "Source"
            : key
                .split("_")
                .map((s) => s[0].toUpperCase() + s.slice(1))
                .join(" "),
    active: true,
    required: kind === "interview_questions" ? i === 0 : i < 2,
  });
  return {
    schema: { fields: keys.map(field) },
    metadata_schema: {
      fields: (kind === "interview_questions"
        ? ["topic", "company", "level", "category", "keywords", "concepts"]
        : ["topic"]
      ).map((key) => ({
        ...field(key, 2),
        active: !["category", "keywords", "concepts"].includes(key),
      })),
    },
    card: {
      question_fields: [keys[0]],
      answer_fields:
        kind === "interview_questions"
          ? ["short_answer", "answer", ...keys.slice(3)]
          : keys.slice(1),
    },
  };
}
