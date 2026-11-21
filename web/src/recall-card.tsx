import { MaterialDifficulty } from "./atlas/material-difficulty";
import { Check, RotateCcw, Rotate3D } from "lucide-react";
import { useEffect, useState } from "react";
import type { Presentation } from "./types";
import { algorithmNames } from "./types";
import { Markdown } from "./ui";
import { WordExample } from "./example";
import { PronounceButton } from "./speech";

export function RecallCard({
  card,
  algorithm,
  shown,
  flip,
  answer,
  busy,
  swipe,
  skipRehab,
  onDifficultyPending,
}: {
  card: Presentation;
  algorithm: string;
  shown: boolean;
  flip: () => void;
  answer: (action: string) => void;
  busy: boolean;
  swipe: string;
  skipRehab: () => void;
  onDifficultyPending?: (busy: boolean) => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [answerMode, setAnswerMode] = useState("all");
  useEffect(() => {
    if (shown) setRevealed(true);
  }, [shown]);
  const english = algorithm.startsWith("english_");
  // Older unanswered snapshots can still carry their example in answer fields.
  const example =
    card.example ||
    (english ? card.answer.find((f) => f.key === "example")?.value : "");
  const word =
    card.foreign_word ||
    [...card.question, ...card.answer].find((f) => f.key === "foreign")
      ?.value ||
    "";
  const answerFields = card.answer.filter(
    (f) => !english || f.key !== "example",
  );
  const direction =
    card.direction ||
    (card.question[0]?.key === "native" ? "native" : "foreign");
  return (
    <article
      data-difficulty={card.difficulty}
      className={`atlas-focus-stage training-card recall-card ${english ? "word-card" : algorithm.startsWith("interview_") ? "interview-card" : ""} ${swipe ? `swipe-${swipe}` : ""}`}
    >
      <div className="atlas-focus-card-heading">
        <span>Focus</span>
        <MaterialDifficulty
          folderId={card.folder_id}
          materialId={card.material_id}
          initial={card.difficulty}
          disabled={busy}
          onPending={onDifficultyPending}
        />
        <span>Stage {card.stage}</span>
      </div>
      <div className="recall-top">
        <span className="recall-language">
          {english
            ? shown
              ? direction === "foreign"
                ? "Native"
                : "Foreign"
              : direction === "foreign"
                ? "Foreign"
                : "Native"
            : shown
              ? "Answer"
              : "Question"}
        </span>
        <div className="recall-tools">
          {english &&
            word &&
            (shown ? direction === "native" : direction === "foreign") && (
              <PronounceButton text={word} />
            )}
          <span className="recall-flip-hint">
            <Rotate3D size={15} /> Tap to flip
          </span>
        </div>
      </div>
      {shown && answerFields.some((f) => f.key === "short_answer") && (
        <div
          className="button-row recall-answer-switch"
          role="group"
          aria-label="Answer detail"
        >
          {[
            ["short", "Краткий ответ"],
            ["full", "Подробный ответ"],
            ["all", "Все поля"],
          ].map(([v, label]) => (
            <button
              key={v}
              className="button small"
              aria-pressed={answerMode === v}
              onClick={() => setAnswerMode(v)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className={`flip-scene ${shown ? "is-flipped" : ""}`}>
        <div className="flip-inner">
          {[false, true].map((back) => (
            <div
              key={String(back)}
              className={`flip-face ${back ? "flip-back answer-fields" : "flip-front question-fields"}`}
              role="button"
              aria-label={back ? "Flip to question" : "Flip to answer"}
              aria-hidden={shown !== back}
              inert={shown !== back}
              tabIndex={busy || shown !== back ? -1 : 0}
              onClick={(e) => {
                if (
                  !busy &&
                  !(e.target as HTMLElement).closest(
                    "a, button, input, summary",
                  )
                )
                  flip();
              }}
              onKeyDown={(e) => {
                if (
                  e.target === e.currentTarget &&
                  (e.key === "Enter" || e.code === "Space")
                ) {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!busy) flip();
                }
              }}
            >
              {(!back || shown || revealed) &&
                (back
                  ? answerFields.filter(
                      (f) =>
                        answerMode === "all" ||
                        (answerMode === "short"
                          ? f.key === "short_answer"
                          : f.key !== "short_answer"),
                    )
                  : card.question
                ).map((field, index) => (
                  <div
                    key={`${field.key}-${index}`}
                    data-field={field.key}
                    className={`${back ? "answer-field" : "question-field"} ${index === 0 ? "recall-lead" : "recall-detail"} ${!back && index === 0 ? "lead-question" : ""}`}
                  >
                    {index > 0 && (
                      <span className="eyebrow">
                        {field.key === "answer" &&
                        answerFields.some((f) => f.key === "short_answer")
                          ? "Detailed answer"
                          : field.label}
                      </span>
                    )}
                    <Markdown value={field.value} field={field.key} />
                  </div>
                ))}
            </div>
          ))}
        </div>
      </div>
      {example && <WordExample example={example} word={word} />}
      <div className="recall-meta">
        <span>{algorithmNames[algorithm]}</span>
        <span>
          {card.kind === "rehab"
            ? card.rehab_consecutive_correct
            : card.consecutive_correct}{" "}
          / {card.required_correct} correct
        </span>
      </div>
      <div className="answer-buttons">
        <button
          className="button answer-wrong"
          disabled={busy}
          onClick={() => answer("wrong")}
        >
          <RotateCcw size={22} />
          <span aria-hidden="true">Не помню</span>
          <span className="sr-only">Wrong</span>
        </button>
        <button
          className="button answer-correct"
          disabled={busy}
          onClick={() => answer("correct")}
        >
          <Check size={24} />
          <span aria-hidden="true">Помню</span>
          <span className="sr-only">Correct</span>
        </button>
      </div>
      {(card.kind === "rehab" || card.kind === "extra") && (
        <button
          className="text-button recall-skip"
          disabled={busy}
          onClick={skipRehab}
        >
          Skip rehab
        </button>
      )}
    </article>
  );
}
