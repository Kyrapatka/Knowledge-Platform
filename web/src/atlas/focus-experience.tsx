import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { CardField, Presentation } from "../types";
import { Markdown } from "../ui";
import { WordExample } from "../example";
import { PronounceButton } from "../speech";
import { SoftWindText } from "./SoftWindText";
import { TrainingAnswerSections } from "./TrainingAnswerSections";
import { SupplementaryCarousel } from "./SupplementaryCarousel";
import { focusMotionQuiet as quiet } from "./focus-motion";
import { readMotionMs } from "./motion-time";
type Snapshot = {
  card: Presentation;
  algorithm: string;
  folder: string;
  revealed: boolean;
};

// A presentation adapter only. Snapshots are previously displayed server DTOs;
// they never form a local queue or change the server's current presentation.
export function FocusExperience({
  card,
  algorithm,
  folder,
  shown,
  flip,
  next,
  busy,
  carousel,
  onBrowsing,
  answered,
  automaticNext = true,
  mode = "Focus",
  metaControl,
}: {
  card: Presentation;
  algorithm: string;
  folder: string;
  shown: boolean;
  flip: () => void;
  next: () => void;
  busy: boolean;
  carousel: boolean;
  onBrowsing: (value: boolean) => void;
  answered: number;
  automaticNext?: boolean;
  mode?: string;
  metaControl?: ReactNode;
}) {
  const previous = useRef<Snapshot>({
    card,
    algorithm,
    folder,
    revealed: shown,
  });
  const sectionMemory = useRef(new Map<string, string[]>()),
    scrollMemory = useRef(new Map<string, number>());
  const [history, setHistory] = useState<Snapshot[]>([]),
    [browsing, setBrowsing] = useState<number | null>(null);
  const priorVisible = useRef<string[]>([]);
  const viewport = useRef<HTMLDivElement>(null),
    centre = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(320);
  useLayoutEffect(() => {
    if (previous.current.card.id !== card.id) {
      const prior = previous.current;
      setHistory((h) =>
        [
          ...h.filter(
            (s) => s.card.id !== prior.card.id && s.card.id !== card.id,
          ),
          prior,
        ].slice(-3),
      );
      setBrowsing(null);
      onBrowsing(false);
      scroll.current?.scrollTo(0, 0);
    }
    previous.current = { card, algorithm, folder, revealed: shown };
  }, [card.id, shown]);
  useEffect(() => {
    const retained = new Set([card.id, ...history.map((h) => h.card.id)]);
    for (const memory of [sectionMemory.current, scrollMemory.current])
      for (const id of memory.keys()) if (!retained.has(id)) memory.delete(id);
  }, [history]);
  useLayoutEffect(() => {
    const node = centre.current;
    if (!node) return;
    const displayedId =
      browsing === null ? card.id : history[browsing]?.card.id || card.id;
    if (scroll.current)
      scroll.current.scrollTop = scrollMemory.current.get(displayedId) || 0;
    const measure = () => {
      setHeight(node.offsetHeight);
      const top = viewport.current?.getBoundingClientRect().top || 0;
      viewport.current?.style.setProperty(
        "--training-scroll-room",
        Math.max(190, innerHeight - Math.max(0, top) - 230) + "px",
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [card.id, browsing]);
  const active = { card, algorithm, folder, revealed: shown },
    index = browsing ?? history.length;
  const displayed = browsing === null ? active : history[browsing] || active;
  const [historyShown, setHistoryShown] = useState(false);
  function go(direction: -1 | 1) {
    if (busy) return;
    if (direction === 1 && browsing === null) {
      if (shown && automaticNext) next();
      return;
    }
    const to = index + direction;
    if (to < 0 || to > history.length) return;
    setBrowsing(to === history.length ? null : to);
    setHistoryShown(history[to]?.revealed || false);
    onBrowsing(to !== history.length);
    requestAnimationFrame(() => {
      scroll.current?.focus({ preventScroll: true });
    });
  }
  const visible = [
    { slot: "current", snapshot: displayed },
    ...(carousel && index > 0
      ? [{ slot: "previous", snapshot: history[index - 1] }]
      : []),
    ...(carousel && browsing !== null
      ? [{ slot: "next", snapshot: history[index + 1] || active }]
      : []),
  ];
  useLayoutEffect(() => {
    const node = centre.current;
    if (
      quiet() ||
      !node ||
      !priorVisible.current.length ||
      priorVisible.current.includes(displayed.card.id)
    )
      return;
    const animation = node.animate(
      [
        { transform: "translateX(calc(-50% + 24px)) scale(1)", opacity: 0.7 },
        { transform: "translateX(-50%) scale(1)", opacity: 1 },
      ],
      { duration: 380, easing: "cubic-bezier(.22,.8,.25,1)" },
    );
    void animation.finished.catch(() => {});
    return () => animation.cancel();
  }, [displayed.card.id]);
  useLayoutEffect(() => {
    priorVisible.current = visible.map(({ snapshot }) => snapshot.card.id);
  });
  return (
    <section
      className={`training-spatial ${carousel ? "carousel-on" : "carousel-off"}`}
      data-carousel={carousel ? "on" : "off"}
      aria-label="Учебные карточки"
    >
      <p className="sr-only" aria-live="polite">
        {browsing === null
          ? "Текущая карточка"
          : "История просмотра, без изменения оценки"}
        : {displayed.card.question.map((f) => f.value).join(". ")}
      </p>
      <div
        className="training-carousel-viewport"
        ref={viewport}
        tabIndex={0}
        style={
          { height, "--training-card-height": `${height}px` } as CSSProperties
        }
        onKeyDown={(e) => {
          if (
            !e.repeat &&
            !e.altKey &&
            !e.ctrlKey &&
            !e.metaKey &&
            ["ArrowLeft", "ArrowRight"].includes(e.key) &&
            !(e.target as Element).closest(
              "input,textarea,select,button,a,[contenteditable=true]",
            ) &&
            !getSelection()?.toString()
          ) {
            e.preventDefault();
            go(e.key === "ArrowLeft" ? -1 : 1);
          }
        }}
      >
        {visible.map(({ slot, snapshot }) => (
          <div
            key={snapshot.card.id}
            ref={slot === "current" ? centre : undefined}
            className={`training-slide slot-${slot}`}
            data-material={snapshot.card.material_id}
          >
            {slot === "current" ? (
              <>
                <section
                  ref={scroll}
                  className="training-card-scroll question-card"
                  tabIndex={0}
                  aria-label="Содержимое учебной карточки"
                  onScroll={(e) =>
                    scrollMemory.current.set(
                      snapshot.card.id,
                      e.currentTarget.scrollTop,
                    )
                  }
                >
                  <FocusLearningCard
                    key={snapshot.card.id}
                    card={snapshot.card}
                    algorithm={snapshot.algorithm}
                    shown={browsing === null ? shown : historyShown}
                    busy={busy}
                    initialOpen={
                      sectionMemory.current.get(snapshot.card.id) || []
                    }
                    onOpenChange={(open) =>
                      sectionMemory.current.set(snapshot.card.id, open)
                    }
                    flip={
                      browsing === null
                        ? flip
                        : () => {
                            setHistoryShown((v) => !v);
                            setHistory((h) =>
                              h.map((s) =>
                                s.card.id === snapshot.card.id
                                  ? { ...s, revealed: !historyShown }
                                  : s,
                              ),
                            );
                          }
                    }
                  />
                </section>
                <footer className="training-card-meta">
                  <span>
                    {mode} · {snapshot.folder}
                  </span>
                  {browsing === null && metaControl ? (
                    metaControl
                  ) : (
                    <span>
                      {browsing === null
                        ? `Самооценка · Этап ${snapshot.card.stage}`
                        : "История просмотра · оценка сохранена"}
                    </span>
                  )}
                </footer>
              </>
            ) : (
              <button
                type="button"
                className="training-side"
                aria-label={
                  slot === "previous"
                    ? "Предыдущий просмотренный вопрос"
                    : "Вернуться к текущему вопросу"
                }
                disabled={busy}
                onClick={() => go(slot === "previous" ? -1 : 1)}
              >
                <div className="training-side-copy" aria-hidden="true" inert>
                  <span className="badge">Question</span>
                  <h3>
                    {snapshot.card.question.map((f) => f.value).join(" · ")}
                  </h3>
                </div>
              </button>
            )}
            <div className="training-progressive-blur" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          </div>
        ))}
      </div>
      <nav
        className="training-nav training-nav-bottom"
        aria-label="Навигация вопросов"
      >
        <button
          className="icon-btn"
          aria-label="Назад по вопросам"
          disabled={busy || index === 0}
          onClick={() => go(-1)}
          title="Просмотр предыдущей карточки без отмены оценки"
        >
          ←
        </button>
        <span>
          {browsing === null
            ? `Текущая карточка · Ответов: ${answered}`
            : "История просмотра"}
        </span>
        <button
          className="icon-btn"
          aria-label="Вперёд по вопросам"
          disabled={busy || (browsing === null && (!shown || !automaticNext))}
          title={
            browsing === null
              ? automaticNext
                ? "Раскрытая карточка будет засчитана как правильная"
                : "Оцените ответ, чтобы перейти к следующему вопросу"
              : "Следующий просмотренный вопрос"
          }
          onClick={() => go(1)}
        >
          →
        </button>
      </nav>
    </section>
  );
}

function FocusLearningCard({
  card,
  algorithm,
  shown,
  flip,
  busy,
  initialOpen,
  onOpenChange,
}: {
  card: Presentation;
  algorithm: string;
  shown: boolean;
  flip: () => void;
  busy: boolean;
  initialOpen: string[];
  onOpenChange: (open: string[]) => void;
}) {
  const rotor = useRef<HTMLDivElement>(null),
    previous = useRef(shown),
    animation = useRef<Animation | null>(null);
  const [open, setOpen] = useState<string[]>(initialOpen);
  const gesture = useRef({ since: 0, touchY: 0, bottom: false });
  const wheel = useRef({ time: 0, total: 0, fromBottom: false });
  useLayoutEffect(() => {
    gesture.current = { since: performance.now(), touchY: 0, bottom: false };
    wheel.current = { time: 0, total: 0, fromBottom: false };
  }, [card.id, shown]);
  function expandFull(node: HTMLElement, delta: number, deliberate: boolean) {
    if (
      !shown ||
      busy ||
      !card.answer.some((field) => field.key === "answer" && field.value) ||
      open.includes("full") ||
      delta < 12 ||
      performance.now() - gesture.current.since < 550
    )
      return;
    if (
      node.scrollHeight - node.clientHeight - node.scrollTop < 3 &&
      deliberate
    ) {
      const next = [...open, "full"];
      setOpen(next);
      onOpenChange(next);
    }
  }
  useLayoutEffect(() => {
    const node = rotor.current;
    if (!node) return;
    const from =
      animation.current?.playState === "running"
        ? getComputedStyle(node).transform
        : `rotateY(${previous.current ? 180 : 0}deg)`;
    animation.current?.cancel();
    if (previous.current !== shown && !quiet()) {
      animation.current = node.animate(
        [
          {
            transform:
              from === "none"
                ? `rotateY(${previous.current ? 180 : 0}deg)`
                : from,
          },
          { transform: `rotateY(${shown ? 180 : 0}deg) scale(1)` },
        ],
        {
          duration: readMotionMs("--motion-flip", 460),
          easing: "cubic-bezier(.3,.1,.2,1)",
        },
      );
      void animation.current.finished.catch(() => {});
    }
    previous.current = shown;
  }, [shown]);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      if (media.matches) animation.current?.cancel();
    };
    media.addEventListener("change", stop);
    return () => {
      animation.current?.cancel();
      media.removeEventListener("change", stop);
    };
  }, []);
  const english = algorithm.startsWith("english_");
  const word =
    card.foreign_word ||
    [...card.question, ...card.answer].find((f) => f.key === "foreign")
      ?.value ||
    "";
  const direction =
    card.direction ||
    (card.question[0]?.key === "native" ? "native" : "foreign");
  const pronunciation =
    english &&
    word &&
    (shown ? direction === "native" : direction === "foreign");
  const example =
    card.example ||
    (english ? card.answer.find((f) => f.key === "example")?.value : "");
  const fields = card.answer.filter((f) => !english || f.key !== "example");
  const lead =
    fields.find((f) => f.key === "exercise_answer") ||
    fields.find((f) => f.key === "short_answer") ||
    fields[0];
  const content = (field: CardField) => (
    <Markdown key={field.key} value={field.value} field={field.key} />
  );
  const sections = fields
    .filter((f) => f !== lead)
    .map((f) => ({
      id:
        f.key === "answer" ? "full" : f.key === "code_example" ? "code" : f.key,
      label: f.key === "answer" ? "Полный ответ" : f.label,
      content: (
        <div className={f.key === "answer" ? "answer-content" : undefined}>
          {content(f)}
        </div>
      ),
    }));
  if (example)
    sections.push({
      id: "examples",
      label: "Примеры",
      content: (
        <SupplementaryCarousel
          items={[
            <blockquote key="example">
              <WordExample embedded example={example} word={word} />
            </blockquote>,
          ]}
        />
      ),
    });
  return (
    <section
      className="learning-card"
      data-material-id={card.material_id}
      data-side={shown ? "answer" : "question"}
      onWheel={(event) => {
        if (
          (event.target as Element).closest(
            ".supplementary-carousel,.code-block",
          )
        )
          return;
        const node = event.currentTarget.closest<HTMLElement>(
          ".training-card-scroll",
        );
        if (!node) return;
        const now = performance.now(),
          burst = wheel.current;
        if (now - burst.time > 160) {
          burst.total = 0;
          burst.fromBottom =
            node.scrollHeight - node.clientHeight - node.scrollTop < 3;
        }
        burst.time = now;
        burst.total += Math.max(0, event.deltaY);
        expandFull(node, burst.total, burst.fromBottom);
      }}
      onTouchStart={(event) => {
        const node = event.currentTarget.closest<HTMLElement>(
          ".training-card-scroll",
        );
        gesture.current.touchY = event.touches[0]?.clientY || 0;
        gesture.current.bottom =
          !!node && node.scrollHeight - node.clientHeight - node.scrollTop < 3;
      }}
      onTouchEnd={(event) => {
        if (
          (event.target as Element).closest(
            ".supplementary-carousel,.code-block",
          )
        )
          return;
        const node = event.currentTarget.closest<HTMLElement>(
          ".training-card-scroll",
        );
        if (node)
          expandFull(
            node,
            gesture.current.touchY - (event.changedTouches[0]?.clientY || 0),
            gesture.current.bottom,
          );
      }}
    >
      <div
        className="learning-stage"
        role="button"
        tabIndex={busy ? -1 : 0}
        aria-label={shown ? "Flip to question" : "Flip to answer"}
        aria-pressed={shown}
        aria-disabled={busy}
        onClick={(e) => {
          if (
            !busy &&
            !(e.target as Element).closest(
              "button,a,input,textarea,select,summary",
            ) &&
            !getSelection()?.toString()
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
            if (!busy && !e.repeat) flip();
          }
        }}
      >
        <div
          className="learning-rotor"
          ref={rotor}
          style={{ transform: `rotateY(${shown ? 180 : 0}deg)` }}
        >
          <div
            className="learning-face learning-front"
            aria-hidden={shown}
            inert={shown}
          >
            <span className="badge">
              Question ·{" "}
              {english
                ? "Слово"
                : algorithm.startsWith("interview_")
                  ? "Вопрос"
                  : "Формула"}
            </span>
            {pronunciation && !shown && (
              <PronounceButton text={word} className="focus-pronunciation" />
            )}
            {card.question.map((f, i) => (
              <div key={f.key} data-field={f.key}>
                {i === 0 ? (
                  f.key === "formula" ||
                  f.key === "code_example" ||
                  /[\n$`*_#<>\[\]]/.test(f.value) ? (
                    <div
                      className="focus-question-rich"
                      role="heading"
                      aria-level={2}
                    >
                      {content(f)}
                    </div>
                  ) : (
                    <h2>
                      <SoftWindText>{f.value}</SoftWindText>
                    </h2>
                  )
                ) : (
                  <>
                    <span className="hint">{f.label}</span>
                    {content(f)}
                  </>
                )}
              </div>
            ))}
            <p className="question-caption">
              {english
                ? "Вспомните перевод и употребление"
                : "Сформулируйте ответ своими словами"}
            </p>
            <small>Нажмите, чтобы открыть короткий ответ</small>
          </div>
          <div
            className="learning-face learning-back"
            aria-hidden={!shown}
            inert={!shown}
          >
            <span className="badge">Answer</span>
            {pronunciation && shown && (
              <PronounceButton text={word} className="focus-pronunciation" />
            )}
            <h3>Short Answer</h3>
            <div className="answer-content">
              {lead ? content(lead) : "Ответ не добавлен."}
            </div>
            <small>Нажмите, чтобы вернуться к вопросу</small>
          </div>
        </div>
      </div>
      {(shown || example) && (
        <TrainingAnswerSections
          sections={
            shown
              ? sections
              : sections.filter((section) => section.id === "examples")
          }
          open={open}
          onToggle={(id) => {
            const next = open.includes(id)
              ? open.filter((s) => s !== id)
              : [...open, id];
            setOpen(next);
            onOpenChange(next);
          }}
        />
      )}
    </section>
  );
}
