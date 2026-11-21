import { useState, useRef, useEffect, useId } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useAuth } from "../auth";
type Phase =
  | "idle"
  | "pressing"
  | "filling"
  | "cancelling"
  | "completed"
  | "expanding"
  | "expanded"
  | "collapsing";
function savedAudio(key: string) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "null");
    if (
      v &&
      typeof v.muted === "boolean" &&
      Number.isFinite(v.volume) &&
      v.volume >= 0 &&
      v.volume <= 100
    )
      return v as { volume: number; muted: boolean };
  } catch {}
  return { volume: 50, muted: false };
}
export function TrainingAudio({
  question,
  lang = "ru-RU",
}: {
  question: string;
  lang?: string;
}) {
  const { user } = useAuth();
  const storageKey = `knowledge:training-audio:${user.id}`;
  const [error, setError] = useState("");
  const [audio, setAudio] = useState(() => savedAudio(storageKey)),
    [phase, setPhase] = useState<Phase>("idle"),
    current = useRef<Phase>("idle");
  const root = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null),
    water = useRef<SVGPathElement>(null),
    frame = useRef(0),
    timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    started = useRef(0),
    level = useRef(0),
    suppress = useRef(false),
    pointerActive = useRef(false),
    generation = useRef(0),
    id = useId();
  const expanded = ["completed", "expanding", "expanded"].includes(phase),
    present = expanded || phase === "collapsing";
  const reduced = () =>
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.motion === "minimal";
  const move = (p: Phase) => {
    current.current = p;
    setPhase(p);
  };
  const clear = () => {
    cancelAnimationFrame(frame.current);
    clearTimeout(timeout.current);
    generation.current++;
  };
  const draw = (v: number, now = 0, wiggle = false) => {
    level.current = v;
    if (!water.current) return;
    const y = 40 * (1 - v),
      amp = wiggle && !reduced() ? 1.2 * Math.sin(Math.PI * v) : 0,
      a = Math.sin(now / 65) * amp;
    water.current.setAttribute(
      "d",
      `M0 ${y} Q10 ${y + a} 20 ${y} T40 ${y} V40 H0Z`,
    );
  };
  const recede = () => {
    clear();
    const token = generation.current,
      from = level.current,
      start = performance.now();
    const tick = (t: number) => {
      if (token !== generation.current) return;
      const p = Math.min(1, (t - start) / (reduced() ? 1 : 260));
      draw(from * (1 - p) ** 2);
      if (p < 1) frame.current = requestAnimationFrame(tick);
      else move("idle");
    };
    frame.current = requestAnimationFrame(tick);
  };
  const collapse = (focus = false) => {
    if (["idle", "cancelling"].includes(current.current)) return;
    if (["pressing", "filling"].includes(current.current)) {
      release(true);
      return;
    }
    clear();
    suppress.current = pointerActive.current;
    move("collapsing");
    timeout.current = setTimeout(
      () => {
        move("cancelling");
        recede();
        if (focus) button.current?.focus({ preventScroll: true });
      },
      reduced() ? 0 : 330,
    );
  };
  const expand = () => {
    clear();
    draw(1);
    move("completed");
    timeout.current = setTimeout(
      () => {
        move("expanding");
        timeout.current = setTimeout(
          () => move("expanded"),
          reduced() ? 0 : 350,
        );
      },
      reduced() ? 0 : 55,
    );
  };
  const begin = () => {
    if (["expanding", "expanded", "completed"].includes(current.current))
      return;
    clear();
    suppress.current = false;
    pointerActive.current = true;
    const from = level.current;
    started.current = performance.now();
    move("pressing");
    const token = generation.current;
    const tick = (t: number) => {
      if (token !== generation.current) return;
      const progress = Math.min(1, (t - started.current) / 700);
      if (current.current === "pressing") move("filling");
      draw(from + (1 - from) * progress, t, true);
      if (progress < 1) frame.current = requestAnimationFrame(tick);
      else {
        suppress.current = true;
        expand();
      }
    };
    frame.current = requestAnimationFrame(tick);
  };
  const release = (cancel = false) => {
    if (!["pressing", "filling"].includes(current.current)) return;
    const elapsed = performance.now() - started.current;
    suppress.current = cancel || elapsed > 170;
    move("cancelling");
    recede();
  };
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(audio));
    } catch {
      setError("Настройки звука не удалось сохранить в этом браузере.");
    }
  }, [audio, storageKey]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) collapse();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && current.current !== "idle") {
        e.stopPropagation();
        collapse(true);
      }
    };
    const blur = () => {
      if (["pressing", "filling"].includes(current.current)) release(true);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    window.addEventListener("blur", blur);
    return () => {
      clear();
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      window.removeEventListener("blur", blur);
      window.speechSynthesis?.cancel();
    };
  }, []);
  useEffect(() => () => window.speechSynthesis?.cancel(), [question]);
  const speak = () => {
    if (
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance !== "function"
    ) {
      setError("Озвучивание недоступно в этом браузере.");
      return;
    }
    setError("");
    window.speechSynthesis.cancel();
    if (!audio.muted && audio.volume) {
      const u = new SpeechSynthesisUtterance(question);
      u.lang = lang;
      u.volume = audio.volume / 100;
      u.onerror = (event) => {
        if (event.error !== "canceled" && event.error !== "interrupted")
          setError("Не удалось озвучить вопрос. Проверьте голоса браузера.");
      };
      try {
        window.speechSynthesis.speak(u);
      } catch {
        setError("Не удалось озвучить вопрос.");
      }
    }
  };
  return (
    <div className="training-audio-slot">
      {error && (
        <small className="audio-error" role="alert">
          {error}
        </small>
      )}
      <div
        ref={root}
        className={"training-audio " + (expanded ? "is-open" : "")}
        data-phase={phase}
      >
        <button
          ref={button}
          type="button"
          className="icon-btn audio-main"
          aria-label={
            "Звук: " +
            (audio.muted ? "выключен" : "включён") +
            ". Удерживайте для громкости"
          }
          aria-expanded={expanded}
          aria-controls={id}
          title="Удерживайте 0,7 секунды. С клавиатуры: стрелка вниз."
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            begin();
          }}
          onPointerUp={() => {
            pointerActive.current = false;
            release();
          }}
          onPointerCancel={() => {
            pointerActive.current = false;
            release(true);
          }}
          onLostPointerCapture={() => {
            if (["pressing", "filling"].includes(current.current))
              release(true);
          }}
          onClick={() => {
            if (suppress.current) {
              suppress.current = false;
              return;
            }
            if (expanded) {
              collapse();
              return;
            }
            setAudio((a) => ({ ...a, muted: !a.muted }));
            window.speechSynthesis?.cancel();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              expand();
              requestAnimationFrame(() =>
                root.current?.querySelector<HTMLInputElement>("input")?.focus(),
              );
            }
          }}
        >
          <svg className="audio-liquid" viewBox="0 0 40 40" aria-hidden="true">
            <path ref={water} d="M0 40H40V40H0Z" />
          </svg>
          {audio.muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
        <div
          className="audio-expansion"
          aria-hidden={!expanded}
          inert={!expanded}
        >
          {present && (
            <div
              id={id}
              className="audio-panel"
              role={expanded ? "dialog" : undefined}
              aria-label="Громкость"
            >
              <label>
                Громкость {audio.volume}%
                <input
                  type="range"
                  aria-label="Громкость"
                  min="0"
                  max="100"
                  value={audio.volume}
                  onChange={(e) => {
                    setAudio((a) => ({ ...a, volume: Number(e.target.value) }));
                    window.speechSynthesis?.cancel();
                  }}
                />
              </label>
              <button
                type="button"
                className="audio-preview"
                aria-label="Озвучить вопрос"
                title="Голос браузера"
                disabled={
                  audio.muted || !audio.volume || !("speechSynthesis" in window)
                }
                onClick={speak}
              >
                ▶
              </button>
              <small>
                {"speechSynthesis" in window
                  ? "Голос браузера · зависит от системы"
                  : "Озвучивание недоступно"}
              </small>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
