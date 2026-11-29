import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { CardField, Presentation, TrainingPoolPreview } from "../types";
import { Markdown } from "../ui";
import { WordExample } from "../example";
import { PronounceButton } from "../speech";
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
type PreviewSnapshot = {
  card: TrainingPoolPreview;
  algorithm: string;
  folder: string;
  preview: true;
};
type LearningCardData = Pick<
  Presentation,
  | "id"
  | "material_id"
  | "question"
  | "answer"
  | "foreign_word"
  | "direction"
  | "example"
>;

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
  mode = "Focus",
  metaControl,
  desktopAudioHost,
  cardAudio,
  navActions,
  previews,
  undo,
}: {
  card: Presentation;
  algorithm: string;
  folder: string;
  shown: boolean;
  flip: () => void;
  next?: (preview?: TrainingPoolPreview) => void;
  busy: boolean;
  carousel: boolean;
  onBrowsing: (
    value: boolean,
    card?: Presentation | TrainingPoolPreview,
  ) => void;
  answered: number;
  mode?: string;
  metaControl?: ReactNode;
  desktopAudioHost?: HTMLDivElement | null;
  cardAudio?: (snapshot: {
    card: LearningCardData;
    algorithm: string;
    revealed: boolean;
  }) => ReactNode;
  navActions?: ReactNode;
  previews?: (TrainingPoolPreview & { folder: string; algorithm: string })[];
  undo?: { disabled: boolean; remaining?: number; onUndo: () => void };
}) {
  const previous = useRef<Snapshot>({
    card,
    algorithm,
    folder,
    revealed: shown,
  });
  const previousAnswered = useRef(answered);
  const previousPreview = useRef<Snapshot | null>(null);
  const advancing = useRef<{ snapshot: Snapshot; targetId?: string } | null>(
    null,
  );
  const sectionMemory = useRef(new Map<string, string[]>()),
    closedMemory = useRef(new Map<string, string[]>()),
    scrollMemory = useRef(new Map<string, number>());
  const [history, setHistory] = useState<Snapshot[]>([]),
    [browsedId, setBrowsedId] = useState<string | null>(null);
  const [historyShown, setHistoryShown] = useState(false);
  const [back, setBack] = useState({ browsed: 0, depth: 0 });
  const priorVisible = useRef<string[]>([]);
  const moveDirection = useRef<-1 | 1>(1);
  const viewport = useRef<HTMLDivElement>(null),
    centre = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(320);
  const [mobileAudioHost, setMobileAudioHost] = useState<HTMLDivElement | null>(
    null,
  );
  const active = { card, algorithm, folder, revealed: shown };
  const activeIndex = history.length;
  const pool: PreviewSnapshot[] = carousel
    ? (previews ?? []).map(({ folder, algorithm, ...preview }) => ({
        card: preview,
        folder,
        algorithm,
        preview: true,
      }))
    : [];
  const snapshots = [...history, active, ...pool];
  const browsing = browsedId
    ? snapshots.findIndex((snapshot) => snapshot.card.id === browsedId)
    : -1;
  const index = browsing >= 0 ? browsing : activeIndex;
  const displayed = snapshots[index];
  const preview = "preview" in displayed ? displayed.card : undefined;
  const viewingCurrent = index === activeIndex;
  useLayoutEffect(() => {
    const changedCard = previous.current.card.id !== card.id;
    const changedScore = previousAnswered.current !== answered;
    if (changedCard || changedScore) {
      const graded = answered > previousAnswered.current;
      const undone = answered < previousAnswered.current;
      const advance = graded ? advancing.current : null;
      const prior =
        advance?.snapshot ??
        (graded ? previousPreview.current : null) ??
        previous.current;
      if (undo)
        setBack(({ depth }) => ({
          browsed: 0,
          depth: undone ? Math.min(3, depth + 1) : 0,
        }));
      const liveIds = new Set([
        card.id,
        ...pool.map((preview) => preview.card.id),
      ]);
      const nextHistory = history.filter(
        (s) =>
          !liveIds.has(s.card.id) &&
          s.card.id !== prior.card.id &&
          !(undone && s.card.material_id === card.material_id),
      );
      if (!undone && !liveIds.has(prior.card.id)) nextHistory.push(prior);
      setHistory(nextHistory);
      const target = [...nextHistory, ...pool].find(
        (snapshot) => snapshot.card.id === advance?.targetId,
      );
      setBrowsedId(target?.card.id ?? null);
      setHistoryShown(
        target && !("preview" in target) ? target.revealed : false,
      );
      advancing.current = null;
      onBrowsing(!!target, target?.card);
      scroll.current?.scrollTo(0, 0);
    } else if (browsedId && browsing < 0) {
      setBrowsedId(null);
      onBrowsing(false);
    }
    previous.current = { card, algorithm, folder, revealed: shown };
    previousPreview.current = preview
      ? {
          card: preview,
          algorithm: displayed.algorithm,
          folder: displayed.folder,
          revealed: historyShown,
        }
      : null;
    previousAnswered.current = answered;
  }, [card.id, shown, answered, browsedId, browsing, historyShown]);
  useEffect(() => {
    if (!busy) advancing.current = null;
  }, [busy]);
  useEffect(() => {
    const retained = new Set([card.id, ...history.map((h) => h.card.id)]);
    for (const memory of [
      sectionMemory.current,
      scrollMemory.current,
      closedMemory.current,
    ])
      for (const id of memory.keys()) if (!retained.has(id)) memory.delete(id);
  }, [history]);
  useLayoutEffect(() => {
    const node = centre.current;
    if (!node) return;
    const displayedId = displayed.card.id;
    if (scroll.current)
      scroll.current.scrollTop = scrollMemory.current.get(displayedId) || 0;
    const measure = () => {
      setHeight(node.offsetHeight);
      // Keep card height stable when the outer page scrolls to a long answer.
      // Viewport-relative top alone would grow the card behind sticky ratings.
      const stage = viewport.current;
      if (!stage) return;
      const top = stage.getBoundingClientRect().top + window.scrollY;
      const page = stage.closest(".focus-page, .interview-session");
      const reserved = [
        stage.parentElement?.querySelector(".training-nav"),
        node.querySelector(".training-card-meta"),
        page?.querySelector(".rating-row"),
      ].reduce(
        (height, control) =>
          height + (control?.getBoundingClientRect().height || 0),
        20,
      );
      stage.style.setProperty(
        "--training-scroll-room",
        Math.max(
          180,
          (window.visualViewport?.height || innerHeight) -
            Math.max(0, top) -
            reserved,
        ) + "px",
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    const header = viewport.current
      ?.closest(".atlas-focus-fidelity")
      ?.querySelector(":scope > .page-header");
    if (header) observer.observe(header);
    measure();
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [displayed.card.id]);
  const audioHost = desktopAudioHost ?? mobileAudioHost;
  const canAdvance =
    !!next && (viewingCurrent ? shown : !!preview && historyShown);
  const neighbour = (direction: -1 | 1) =>
    snapshots.length > 1
      ? (index + direction + snapshots.length) % snapshots.length
      : -1;
  const canBrowseBack = back.browsed > 0 && neighbour(-1) >= 0;
  const backRemaining = undo
    ? Math.min(3 - back.depth, back.browsed + (undo.remaining ?? 0))
    : 0;
  function canGo(direction: -1 | 1) {
    if (busy) return false;
    if (direction === -1 && undo)
      return back.depth < 3 && (canBrowseBack || !undo.disabled);
    return (
      (direction === 1 && (canAdvance || !!undo)) || neighbour(direction) >= 0
    );
  }
  function go(direction: -1 | 1) {
    if (!canGo(direction)) return;
    moveDirection.current = direction;
    if (direction === -1 && undo) {
      if (canBrowseBack) {
        setBack(({ browsed, depth }) => ({
          browsed: browsed - 1,
          depth: depth + 1,
        }));
        viewAt(neighbour(-1));
      } else undo.onUndo();
    } else if (direction === 1 && canAdvance) {
      advancing.current = {
        snapshot: {
          card: displayed.card,
          algorithm: displayed.algorithm,
          folder: displayed.folder,
          revealed: true,
        },
        targetId: undo ? snapshots[neighbour(1)]?.card.id : undefined,
      };
      next?.(preview);
    } else {
      const target = neighbour(direction);
      if (undo && target >= 0)
        setBack(({ browsed, depth }) => ({
          browsed: Math.min(3, browsed + 1),
          depth: Math.max(0, depth - 1),
        }));
      viewAt(target);
    }
  }
  function viewAt(to: number) {
    if (busy) return;
    const target = snapshots[to];
    if (!target) return;
    setBrowsedId(to === activeIndex ? null : target.card.id);
    setHistoryShown("preview" in target ? false : target.revealed);
    onBrowsing(to !== activeIndex, target.card);
    requestAnimationFrame(() => {
      scroll.current?.focus({ preventScroll: true });
    });
  }
  const previousIndex =
    undo && !canBrowseBack ? history.length - 1 : neighbour(-1);
  const nextIndex = neighbour(1);
  const visible = [
    { slot: "current", snapshot: displayed, target: index },
    ...(carousel
      ? [
          {
            slot: "previous",
            snapshot: snapshots[previousIndex],
            target: previousIndex,
          },
          { slot: "next", snapshot: snapshots[nextIndex], target: nextIndex },
        ]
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
        {
          transform: `translateX(calc(-50% + ${24 * moveDirection.current}px)) scale(1)`,
          opacity: 0.7,
        },
        { transform: "translateX(-50%) scale(1)", opacity: 1 },
      ],
      { duration: undo ? 160 : 380, easing: "cubic-bezier(.22,.8,.25,1)" },
    );
    void animation.finished.catch(() => {});
    return () => animation.cancel();
  }, [displayed.card.id]);
  useLayoutEffect(() => {
    priorVisible.current = visible.flatMap(({ snapshot }) =>
      snapshot ? [snapshot.card.id] : [],
    );
  });
  return (
    <section
      className={`training-spatial ${carousel ? "carousel-on" : "carousel-off"}`}
      data-carousel={carousel ? "on" : "off"}
      aria-label="Учебные карточки"
    >
      {cardAudio &&
        audioHost &&
        createPortal(
          cardAudio({
            ...displayed,
            revealed: viewingCurrent ? shown : historyShown,
          }),
          audioHost,
        )}
      <p className="sr-only" aria-live="polite">
        {viewingCurrent
          ? "Текущая карточка"
          : preview
            ? "Карточка карусели"
            : "Просмотр без оценки"}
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
        {visible.map(({ slot, snapshot, target }) =>
          !snapshot &&
          ((slot === "next" && canGo(1)) ||
            (slot === "previous" && undo && canGo(-1))) ? (
            <div
              key={slot}
              className={`training-slide slot-${slot} training-advance-edge`}
            >
              <button
                className="training-side"
                type="button"
                aria-label={
                  slot === "previous"
                    ? "Назад по карусели"
                    : canAdvance
                      ? "Помню и перейти вперёд"
                      : "Следующая карточка"
                }
                disabled={busy}
                onClick={() => go(slot === "previous" ? -1 : 1)}
              >
                <span aria-hidden="true">
                  {slot === "previous" ? "←" : "→"}
                </span>
              </button>
            </div>
          ) : !snapshot ? (
            <div
              key={slot}
              className={`training-slide slot-${slot} training-empty-edge`}
              aria-hidden="true"
              inert
            />
          ) : (
            <div
              key={
                slot !== "current" &&
                (target === index ||
                  (slot === "next" && nextIndex === previousIndex))
                  ? `${slot}-${snapshot.card.id}`
                  : snapshot.card.id
              }
              ref={slot === "current" ? centre : undefined}
              className={`training-slide slot-${slot}`}
              data-material={snapshot.card.material_id}
              data-presentation={
                "preview" in snapshot ? undefined : snapshot.card.id
              }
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
                    {cardAudio && (
                      <div
                        className="focus-mobile-audio"
                        ref={setMobileAudioHost}
                      />
                    )}
                    <FocusLearningCard
                      key={snapshot.card.id}
                      card={snapshot.card}
                      algorithm={snapshot.algorithm}
                      focusTraining={mode === "Focus"}
                      shown={viewingCurrent ? shown : historyShown}
                      busy={busy}
                      initialOpen={
                        sectionMemory.current.get(snapshot.card.id) || []
                      }
                      initialClosed={
                        closedMemory.current.get(snapshot.card.id) || []
                      }
                      onClosedChange={(ids) =>
                        closedMemory.current.set(snapshot.card.id, ids)
                      }
                      onOpenChange={(open) =>
                        sectionMemory.current.set(snapshot.card.id, open)
                      }
                      flip={
                        viewingCurrent
                          ? flip
                          : () => {
                              setHistoryShown((v) => !v);
                              if ("preview" in snapshot) return;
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
                    {viewingCurrent && metaControl ? (
                      metaControl
                    ) : (
                      <span>
                        {"preview" in snapshot
                          ? "Карточка карусели"
                          : viewingCurrent
                            ? `Самооценка · Этап ${snapshot.card.stage}`
                            : "История просмотра · без оценки"}
                      </span>
                    )}
                  </footer>
                </>
              ) : (
                <button
                  type="button"
                  className="training-side"
                  aria-label={
                    slot === "previous" && undo
                      ? "Назад по карусели"
                      : slot === "next" && canAdvance
                        ? "Помню и перейти вперёд"
                        : target === activeIndex
                          ? "Вернуться к текущему вопросу"
                          : slot === "previous"
                            ? "Предыдущий просмотренный вопрос"
                            : "Следующий просмотренный вопрос"
                  }
                  disabled={!canGo(slot === "previous" ? -1 : 1)}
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
          ),
        )}
      </div>
      <nav
        className="training-nav training-nav-bottom"
        aria-label="Навигация вопросов"
      >
        <button
          className="icon-btn"
          aria-label="Назад по вопросам"
          disabled={!canGo(-1)}
          onClick={() => go(-1)}
          title={
            undo
              ? `Назад по карусели · осталось ${backRemaining}`
              : "Просмотр предыдущей карточки без отмены оценки"
          }
        >
          ←{undo && <small aria-hidden="true">{backRemaining}</small>}
        </button>
        <span>
          {viewingCurrent
            ? `Текущая карточка · Ответов: ${answered}`
            : "preview" in displayed
              ? `Карточка · ${index - activeIndex + 1} / ${pool.length + 1}`
              : "История просмотра"}
        </span>
        <button
          className="icon-btn"
          aria-label="Вперёд по вопросам"
          disabled={!canGo(1)}
          title={
            canAdvance
              ? "Раскрытая карточка будет засчитана как правильная"
              : canGo(1)
                ? "Следующий просмотренный вопрос"
                : "Откройте ответ или выставьте оценку, чтобы продолжить"
          }
          onClick={() => go(1)}
        >
          →
        </button>
        {navActions}
      </nav>
    </section>
  );
}

function FocusLearningCard({
  card,
  algorithm,
  focusTraining,
  shown,
  flip,
  busy,
  initialOpen,
  onOpenChange,
  initialClosed,
  onClosedChange,
}: {
  card: LearningCardData;
  algorithm: string;
  focusTraining: boolean;
  shown: boolean;
  flip: () => void;
  busy: boolean;
  initialOpen: string[];
  onOpenChange: (open: string[]) => void;
  initialClosed: string[];
  onClosedChange: (ids: string[]) => void;
}) {
  const rotor = useRef<HTMLDivElement>(null),
    previous = useRef(shown),
    animation = useRef<Animation | null>(null);
  const [open, setOpen] = useState<string[]>(initialOpen);
  const closed = useRef(new Set(initialClosed));
  const visibleSince = useRef(new Map<string, number>());
  const travel = useRef(0);
  const lastReveal = useRef(0);
  const gesture = useRef({ since: 0, touchY: 0, bottom: false });
  const wheel = useRef({ time: 0, total: 0, fromBottom: false });
  const intent = useRef({ topic: "", distance: 0, consumed: false, last: 0 });
  const fingers = useRef<{ x: number; y: number; eligible: boolean } | null>(
    null,
  );
  const freshGesture = () => {
    intent.current = {
      topic: "",
      distance: 0,
      consumed: false,
      last: performance.now(),
    };
  };
  const nestedControl = (target: EventTarget) =>
    target instanceof Element &&
    !!target.closest(
      ".supplementary-carousel,.code-block,button,input,textarea,select,a,summary",
    );
  function approach(node: HTMLElement, delta: number) {
    const state = intent.current;
    if (busy || state.consumed || delta <= 0) return;
    const bounds = node.getBoundingClientRect();
    const heading = Array.from(
      node.querySelectorAll<HTMLElement>(
        '[data-section-id="full"] > .detail-heading,[data-section-id="examples"] > .detail-heading',
      ),
    ).find((button) => {
      const rect = button.getBoundingClientRect();
      return (
        button.getAttribute("aria-expanded") === "false" &&
        rect.top >= Math.max(0, bounds.top) &&
        rect.bottom <= Math.min(innerHeight, bounds.bottom) + 1
      );
    });
    const topic = heading?.parentElement?.dataset.sectionId ?? "";
    if (topic !== state.topic) {
      state.topic = topic;
      state.distance = 0;
    }
    if (!topic) return;
    state.distance += delta;
    if (state.distance < 64) return;
    state.consumed = true;
    const next = [...open, topic];
    setOpen(next);
    onOpenChange(next);
  }
  useLayoutEffect(() => {
    gesture.current = { since: performance.now(), touchY: 0, bottom: false };
    wheel.current = { time: 0, total: 0, fromBottom: false };
    freshGesture();
    fingers.current = null;
  }, [card.id, shown]);
  function expandFull(node: HTMLElement, delta: number, deliberate: boolean) {
    if (!shown || busy || delta <= 0) return;
    travel.current += Math.min(delta, 80);
    const bounds = node.getBoundingClientRect();
    const headings = [...node.querySelectorAll<HTMLElement>(".detail-heading")];
    for (const heading of headings) {
      const id =
        heading.closest<HTMLElement>("[data-section-id]")?.dataset.sectionId;
      const r = heading.getBoundingClientRect();
      if (!id || r.bottom <= bounds.top || r.top >= bounds.bottom) continue;
      if (!visibleSince.current.has(id)) {
        visibleSince.current.set(id, travel.current);
        continue;
      }
      if (open.includes(id) || closed.current.has(id)) continue;
      if (
        travel.current - visibleSince.current.get(id)! < 64 ||
        performance.now() - lastReveal.current < 350
      )
        return;
      const next = [...open, id];
      lastReveal.current = performance.now();
      setOpen(next);
      onOpenChange(next);
      return;
    }
  }
  useEffect(() => {
    const node = rotor.current?.closest<HTMLElement>(".training-card-scroll");
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest("button,input,textarea,select,a"))
        return;
      if (!node || (e.key !== "ArrowDown" && e.key !== "PageDown")) return;
      if (focusTraining) {
        if (nestedControl(e.target!)) return;
        if (!e.repeat) freshGesture();
        approach(node, e.key === "PageDown" ? 80 : 32);
      } else {
        expandFull(node, e.key === "PageDown" ? 80 : 32, true);
      }
    };
    node?.addEventListener("keydown", key);
    return () => node?.removeEventListener("keydown", key);
  }, [shown, busy, open, focusTraining]);
  useLayoutEffect(() => {
    const node = rotor.current;
    if (!node) return;
    const from =
      animation.current?.playState === "running"
        ? getComputedStyle(node).transform
        : `rotateY(${previous.current ? 180 : 0}deg)`;
    animation.current?.cancel();
    const flipped = previous.current !== shown;
    if (focusTraining && flipped)
      node.closest(".training-card-scroll")?.scrollTo(0, 0);
    if (flipped && !quiet()) {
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
  }, [shown, focusTraining]);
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
    !focusTraining &&
    english &&
    word &&
    (shown ? direction === "native" : direction === "foreign");
  const example =
    card.example ||
    (english ? card.answer.find((f) => f.key === "example")?.value : "");
  const hiddenAnswer =
    card.answer.find(
      (field) => field.key === (direction === "native" ? "foreign" : "native"),
    )?.value || (direction === "native" ? word : "");
  const fields = card.answer.filter((f) => !english || f.key !== "example");
  const lead =
    fields.find((f) => f.key === "exercise_answer") ||
    fields.find((f) => f.key === "short_answer") ||
    fields[0];
  const content = (field: CardField) => (
    <Markdown key={field.key} value={field.value} field={field.key} />
  );
  const sections = fields
    .filter((f) => f !== lead && f.value.trim())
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
              <WordExample
                embedded
                example={example}
                word={focusTraining ? (shown ? "" : hiddenAnswer) : word}
                conceal={focusTraining && !shown}
              />
            </blockquote>,
          ]}
        />
      ),
    });
  return (
    <section
      className="learning-card"
      data-material-id={card.material_id}
      data-word-card={english || undefined}
      data-side={shown ? "answer" : "question"}
      onWheel={(event) => {
        if (focusTraining) {
          if (
            nestedControl(event.target) ||
            Math.abs(event.deltaX) >= Math.abs(event.deltaY)
          )
            return;
          const node = event.currentTarget.closest<HTMLElement>(
            ".training-card-scroll",
          );
          if (!node) return;
          const now = performance.now();
          if (now - intent.current.last > 220) freshGesture();
          intent.current.last = now;
          if (event.deltaY < 0) {
            intent.current.topic = "";
            intent.current.distance = 0;
          } else {
            const unit =
              event.deltaMode === 1
                ? 16
                : event.deltaMode === 2
                  ? node.clientHeight
                  : 1;
            approach(node, event.deltaY * unit);
          }
          return;
        }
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
        if (focusTraining) {
          const touch = event.touches[0];
          freshGesture();
          fingers.current = touch && {
            x: touch.clientX,
            y: touch.clientY,
            eligible:
              event.touches.length === 1 && !nestedControl(event.target),
          };
          return;
        }
        const node = event.currentTarget.closest<HTMLElement>(
          ".training-card-scroll",
        );
        gesture.current.touchY = event.touches[0]?.clientY || 0;
        gesture.current.bottom =
          !!node && node.scrollHeight - node.clientHeight - node.scrollTop < 3;
      }}
      onTouchMove={(event) => {
        if (!focusTraining) return;
        const start = fingers.current;
        const touch = event.touches[0];
        if (!start?.eligible || !touch || event.touches.length !== 1) return;
        const node = event.currentTarget.closest<HTMLElement>(
          ".training-card-scroll",
        );
        const dx = touch.clientX - start.x;
        const dy = start.y - touch.clientY;
        start.x = touch.clientX;
        start.y = touch.clientY;
        if (node && Math.abs(dy) > Math.abs(dx)) {
          if (dy < 0) {
            intent.current.topic = "";
            intent.current.distance = 0;
          } else approach(node, dy);
        }
      }}
      onTouchCancel={() => {
        fingers.current = null;
      }}
      onTouchEnd={(event) => {
        if (focusTraining) {
          fingers.current = null;
          return;
        }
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
                    <h2>{f.value}</h2>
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
            if (focusTraining) {
              intent.current.consumed = true;
              intent.current.last = performance.now();
            } else if (open.includes(id)) {
              closed.current.add(id);
              onClosedChange([...closed.current]);
            }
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
