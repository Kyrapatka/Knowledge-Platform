import { animateContent, animateExit } from "./atlas/motion";
import {
  Children,
  cloneElement,
  isValidElement,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { AlertCircle, ArrowRight, Loader2, X } from "lucide-react";
import { SoftWindText } from "./atlas/SoftWindText";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="atlas-logo">
      <svg width="35" height="34" viewBox="0 0 40 36" aria-hidden="true">
        <path d="M1 32 18 3 25 16 15 32Z" fill="currentColor" />
        <path d="m20 32 9-15 10 15Z" fill="currentColor" opacity=".7" />
      </svg>
      {!compact && (
        <span>
          Atlas<small>Платформа знаний</small>
        </span>
      )}
    </span>
  );
}
export function Spinner({ label = "Loading your space…" }: { label?: string }) {
  return (
    <div className="loading" role="status">
      <Loader2 className="spin" size={22} />
      <span>{label}</span>
    </div>
  );
}
export function ErrorBox({
  error,
  retry,
}: {
  error: string;
  retry?: () => void;
}) {
  return (
    <div className="error-box" role="alert">
      <AlertCircle size={18} />
      <span>{error}</span>
      {retry && (
        <button className="text-button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
export function Empty({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon || <ArrowRight />}</div>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
  drawer = false,
  footer,
  fidelity = false,
  windTitle = false,
  returnFocus,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  drawer?: boolean;
  footer?: ReactNode;
  fidelity?: boolean;
  windTitle?: boolean;
  returnFocus?: HTMLElement | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closing = useRef(false),
    mounted = useRef(true),
    latestClose = useRef(onClose);
  latestClose.current = onClose;
  async function requestClose() {
    if (!fidelity) {
      latestClose.current();
      return;
    }
    if (closing.current) return;
    closing.current = true;
    const dialog = ref.current;
    if (dialog) dialog.dataset.closing = "true";
    await animateExit(dialog, drawer ? "drawer" : "panel");
    if (!mounted.current || !dialog?.isConnected) return;
    dialog.dataset.motionExitDone = "true";
    latestClose.current();
    requestAnimationFrame(() => {
      // A guarded close (unsaved changes or pending save) may keep the layer open.
      if (dialog.isConnected && dialog.open && !dialog.inert) {
        delete dialog.dataset.closing;
        delete dialog.dataset.motionExitDone;
        closing.current = false;
        animateContent(dialog, drawer ? "drawer" : "panel");
      }
    });
  }
  const closeFooter = (content: ReactNode): ReactNode =>
    Children.map(content, (child) => {
      if (
        !isValidElement<{ onClick?: () => void; children?: ReactNode }>(child)
      )
        return child;
      return cloneElement(child, {
        ...(child.props.onClick === onClose ? { onClick: requestClose } : {}),
        ...(child.props.children
          ? { children: closeFooter(child.props.children) }
          : {}),
      });
    });
  useEffect(() => {
    mounted.current = true;
    const dialog = ref.current!;
    const previous =
      returnFocus || (document.activeElement as HTMLElement | null);
    dialog.showModal();
    // Native showModal focuses the first field too. Start on the heading so
    // opening a searchable picker does not summon the mobile keyboard.
    dialog.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    animateContent(dialog, drawer ? "drawer" : "panel");
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const viewport = window.visualViewport;
    let frame = 0;
    const keepFieldVisible = () => {
      const content = dialog.querySelector<HTMLElement>(".dialog-content");
      const active = document.activeElement;
      if (
        !content ||
        !(active instanceof HTMLElement) ||
        !content.contains(active) ||
        !active.matches("input, textarea, select, [contenteditable='true']")
      )
        return;
      const bounds = content.getBoundingClientRect();
      const actions = content.querySelector<HTMLElement>(".dialog-actions");
      const top = bounds.top + (actions?.offsetHeight || 0) + 18;
      const bottom = bounds.bottom - 18;
      const field = active.getBoundingClientRect();
      if (field.bottom > bottom)
        content.scrollTop += Math.min(field.bottom - bottom, field.top - top);
      else if (field.top < top) content.scrollTop += field.top - top;
    };
    const fitViewport = () => {
      const height = viewport?.height ?? window.innerHeight;
      dialog.style.setProperty("--dialog-viewport-height", `${height}px`);
      dialog.style.setProperty(
        "--dialog-viewport-offset",
        `${viewport?.offsetTop || 0}px`,
      );
      dialog.classList.toggle(
        "keyboard-open",
        window.innerHeight - height > 120,
      );
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(keepFieldVisible);
    };
    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    window.addEventListener("resize", fitViewport);
    dialog.addEventListener("focusin", fitViewport);
    return () => {
      mounted.current = false;
      cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      window.removeEventListener("resize", fitViewport);
      dialog.removeEventListener("focusin", fitViewport);
      dialog.getAnimations().forEach((animation) => animation.cancel());
      dialog.close();
      document.body.style.overflow = original;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`${fidelity ? "atlas-editor-fidelity atlas-library-fidelity motion-layer" : "dialog"} keyboard-aware ${wide ? "wide" : ""} ${drawer ? "drawer" : ""}`}
      onCancel={(e) => {
        e.preventDefault();
        void requestClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            void requestClose();
        }
      }}
      aria-label={title}
    >
      <div className={fidelity ? "layer-head" : "dialog-header"}>
        <div>
          <h2 tabIndex={-1}>
            {windTitle ? <SoftWindText>{title}</SoftWindText> : title}
          </h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button
          className={fidelity ? "icon-btn" : "icon-button"}
          aria-label="Close dialog"
          onClick={() => void requestClose()}
        >
          <X size={20} />
        </button>
      </div>
      <div
        className={fidelity ? "dialog-content layer-body" : "dialog-content"}
      >
        {children}
      </div>
      {fidelity && footer ? (
        <footer className="layer-foot">{closeFooter(footer)}</footer>
      ) : (
        footer
      )}
    </dialog>
  );
}
export function Markdown({ value, field }: { value: string; field?: string }) {
  const text =
    field === "code_example" && !value.includes("```")
      ? "```\n" + value + "\n```"
      : field === "formula" && !value.includes("$")
        ? "$$\n" + value + "\n$$"
        : value;
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { trust: false, strict: "ignore" }]]}
        skipHtml
        components={{
          a: ({ children, ...props }) => (
            <a {...props} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
          img: ({ alt }) => (
            <span className="muted">[Image: {alt || "external image"}]</span>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
export function dateLabel(value?: string | null) {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  const now = new Date();
  if (date <= now) return "Ready now";
  const moscowDay = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Moscow",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  const day = moscowDay(date);
  const today = moscowDay(now);
  const time =
    date.toLocaleTimeString("en-GB", {
      timeZone: "Europe/Moscow",
      hour: "2-digit",
      minute: "2-digit",
    }) + " MSK";
  if (day === today) return `Today, ${time}`;
  if (day === moscowDay(new Date(now.getTime() + 86400000)))
    return `Tomorrow, ${time}`;
  return (
    date.toLocaleDateString("en-GB", {
      timeZone: "Europe/Moscow",
      month: "short",
      day: "numeric",
      year: "numeric",
    }) + `, ${time}`
  );
}
export function DateValue({ value }: { value?: string | null }) {
  return (
    <span
      title={
        value
          ? new Date(value).toLocaleString("en-GB", {
              timeZone: "Europe/Moscow",
            }) + " MSK"
          : undefined
      }
      className={value && new Date(value) <= new Date() ? "text-accent" : ""}
    >
      {dateLabel(value)}
    </span>
  );
}
