import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Home,
  BarChart3,
  Folder,
  Layers,
  LogOut,
  Menu,
  Mic,
  Settings,
  Search,
} from "lucide-react";
import { useAuth } from "../auth";
import { errorText } from "../api";
import { useLibrary } from "../library/context";
import { Logo, Modal } from "../ui";
import { ThemePicker } from "./ThemePicker";
import { useAppearance } from "./provider";
import { installMicroFeedback } from "./micro-feedback";

const nav = [
  ["/home", "Главная", Home],
  ["/", "My library", Folder],
  ["/training", "Training", Layers],
  ["/interview", "Mock interview", Mic],
  ["/statistics", "Statistics", BarChart3],
  ["/settings", "Настройки", Settings],
] as const;
const visibleLabels: Record<string, string> = {
  "My library": "Библиотека",
  Training: "Тренировка",
  "Mock interview": "Интервью",
  Statistics: "Статистика",
};

export function AtlasShell({ children }: { children: ReactNode }) {
  useEffect(() => installMicroFeedback(), []);
  const { preferences: visual } = useAppearance();
  const { user, signOut, passwordUpdateRecommended, dismissPasswordUpdate } =
    useAuth();
  const { data, notify } = useLibrary();
  const location = useLocation();
  const [mobile, setMobile] = useState(false);
  const [narrow, setNarrow] = useState(
    () => matchMedia("(max-width:700px)").matches,
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false),
    [searchQuery, setSearchQuery] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const main = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        visual.hotkeys &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !(e.target as HTMLElement).closest("input,textarea,select")
      ) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [visual.hotkeys]);
  const close = () => {
    setMobile(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  useEffect(() => {
    const media = matchMedia("(max-width:700px)");
    const resize = () => {
      setNarrow(media.matches);
      setMobile(false);
    };
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  useEffect(() => {
    setMobile(false);
  }, [location.key]);
  useEffect(() => {
    if (!mobile || !narrow) return;
    sidebar.current?.querySelector<HTMLAnchorElement>("a")?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setMobile(false);
        requestAnimationFrame(() => trigger.current?.focus());
      }
      if (e.key === "Tab") {
        const nodes = sidebar.current?.querySelectorAll<HTMLElement>(
          "a[href],button:not(:disabled)",
        );
        if (!nodes?.length) return;
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", key);
    };
  }, [mobile, narrow]);
  const libraryActive =
    location.pathname === "/" ||
    /^\/(folders|sections)\//.test(location.pathname);
  const rawTitle =
    nav.find(([path]) => path === location.pathname)?.[1] ||
    (location.pathname === "/train" ? "Training" : "My library");
  const title = visibleLabels[rawTitle] || rawTitle;
  return (
    <div className="atlas-shell">
      <a className="atlas-skip" href="#workspace-content">
        Перейти к содержимому
      </a>
      <aside
        id="primary-navigation"
        ref={sidebar}
        className={`atlas-sidebar ${mobile ? "open" : ""}`}
        inert={narrow && !mobile}
      >
        <Link
          className="atlas-brand-link"
          to="/"
          aria-label="Atlas — библиотека"
          onClick={close}
        >
          <Logo />
        </Link>
        <nav className="atlas-nav" aria-label="Main navigation">
          {nav.map(([path, label, Icon]) => {
            const active =
              path === "/"
                ? libraryActive
                : location.pathname === path ||
                  (path === "/training" && location.pathname === "/train");
            return (
              <Link
                key={path}
                to={path}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={active ? "active" : ""}
                onClick={() => {
                  setMobile(false);
                  if (narrow)
                    requestAnimationFrame(() =>
                      main.current?.querySelector<HTMLElement>("main")?.focus(),
                    );
                }}
              >
                <Icon size={21} />
                <span>{visibleLabels[label] || label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="atlas-sidebar-bottom">
          <button
            className="atlas-account"
            aria-label="Open profile"
            onClick={() => setProfileOpen(true)}
          >
            <span className="atlas-avatar">
              {user.nickname.slice(0, 1).toUpperCase()}
            </span>
            <span>
              {user.nickname}
              <small>Личное пространство</small>
            </span>
            <Settings size={17} />
          </button>
        </div>
      </aside>
      <div className="atlas-main" ref={main} inert={narrow && mobile}>
        <header className="atlas-topbar">
          <button
            ref={trigger}
            className="icon-button atlas-menu-trigger"
            aria-label="Открыть меню"
            aria-expanded={mobile}
            aria-controls="primary-navigation"
            onClick={() => setMobile(true)}
          >
            <Menu size={22} />
          </button>
          <span>{title}</span>
          <div className="atlas-topbar-actions">
            <button
              className="atlas-scoped-search"
              aria-label="Поиск по папкам"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={19} />
              <span>Поиск по папкам…</span>
              {visual.hotkeys && <kbd>⌘ K</kbd>}
            </button>
            <ThemePicker compact />
            <span className="atlas-account-badge">Аккаунт</span>
          </div>
        </header>
        <main
          id="workspace-content"
          tabIndex={-1}
          className={`main-content atlas-content${libraryActive ? " page-library" : ""}${["/train", "/training"].includes(location.pathname) ? " page-training" : ""}${location.pathname === "/interview" ? " page-interview" : ""}${location.pathname === "/home" ? " page-home" : ""}${location.pathname === "/statistics" ? " page-statistics" : ""}${location.pathname === "/settings" ? " page-settings" : ""}`}
          key={location.pathname}
        >
          {passwordUpdateRecommended && location.pathname !== "/settings" && (
            <aside
              className="atlas-panel inline-actions"
              aria-label="Безопасность аккаунта"
            >
              <span>
                Рекомендуем сменить старый пароль. Он больше не соответствует
                требованиям безопасности.
              </span>
              <Link className="btn" to="/settings?section=account">
                Сменить пароль
              </Link>
              <button
                className="btn"
                type="button"
                onClick={dismissPasswordUpdate}
              >
                Позже
              </button>
            </aside>
          )}
          {children}
        </main>
        <footer className="atlas-footer">
          Atlas
          <span>
            Knowledge Platform · Ваши данные и прогресс сохраняются в аккаунте.
          </span>
        </footer>
      </div>
      {mobile && narrow && (
        <button
          className="atlas-menu-backdrop"
          aria-label="Закрыть меню"
          onClick={close}
        />
      )}
      {profileOpen && (
        <Modal
          fidelity
          title="Your workspace"
          subtitle={user.nickname}
          onClose={() => setProfileOpen(false)}
        >
          <div className="fidelity-secondary-form">
            <p className="muted">
              Your library and learning progress are saved to your account.
            </p>
            <Link
              className="btn"
              to="/settings"
              onClick={() => setProfileOpen(false)}
            >
              Внешний вид
            </Link>
            <button
              className="btn"
              onClick={() => void signOut().catch((e) => notify(errorText(e)))}
            >
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        </Modal>
      )}
      {searchOpen && (
        <Modal
          fidelity
          title="Поиск по папкам"
          onClose={() => setSearchOpen(false)}
        >
          <div className="fidelity-secondary-form">
            <label>
              Найти папку
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>
            <p className="muted">Поиск в вашей библиотеке папок.</p>
            {(data?.folders || [])
              .filter((f) =>
                (f.title + " " + f.description)
                  .toLocaleLowerCase()
                  .includes(searchQuery.toLocaleLowerCase()),
              )
              .map((f) => (
                <Link
                  className="btn"
                  to={`/folders/${f.id}`}
                  key={f.id}
                  onClick={() => setSearchOpen(false)}
                >
                  {f.title}
                </Link>
              ))}
            {!(data?.folders || []).some((f) =>
              (f.title + " " + f.description)
                .toLocaleLowerCase()
                .includes(searchQuery.toLocaleLowerCase()),
            ) && <p>Папки не найдены.</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
