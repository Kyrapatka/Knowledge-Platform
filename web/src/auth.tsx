import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Eye,
  EyeOff,
  Layers3,
  Sparkles,
  Check,
} from "lucide-react";
import {
  authenticate,
  errorText,
  logout,
  logoutAll,
  onAuthLost,
  refreshAuth,
  type User,
  ApiError,
} from "./api";
import { ErrorBox, Logo, Spinner } from "./ui";

const AuthContext = createContext<{
  user: User;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<void>;
} | null>(null);
export const useAuth = () => useContext(AuthContext)!;
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function restore() {
    setLoading(true);
    setError("");
    try {
      setUser((await refreshAuth()).user);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    const unsubscribe = onAuthLost(() => setUser(null));
    void restore();
    return unsubscribe;
  }, []);
  if (loading)
    return (
      <div className="boot">
        <Logo />
        <Spinner />
      </div>
    );
  if (error)
    return (
      <div className="boot">
        <Logo />
        <ErrorBox error={error} retry={restore} />
      </div>
    );
  if (!user) return <AuthPage onLogin={setUser} />;
  return (
    <AuthContext.Provider
      value={{
        user,
        signOut: async () => {
          await logout();
          setUser(null);
        },
        signOutAll: async () => {
          await logoutAll();
          setUser(null);
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
function AuthPage({ onLogin }: { onLogin: (u: User) => void }) {
  const guard = useRef(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (guard.current) return;
    guard.current = true;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await authenticate(
        mode,
        String(data.get("nickname")),
        String(data.get("password")),
      );
      onLogin(result.user);
    } catch (err) {
      setError(errorText(err));
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }
  return (
    <main className="atlas-auth-page">
      <section className="atlas-auth-panel atlas-panel">
        <Logo />
        <h1>Ваше пространство знаний</h1>
        <p>Сохраняйте важное. Возвращайтесь к знаниям в своём ритме.</p>{" "}
        <form className="auth-form" lang="en" onSubmit={submit}>
          <span className="eyebrow">YOUR LEARNING SPACE</span>
          <h2>
            {mode === "login" ? "Good to see you." : "Start something lasting."}
          </h2>
          <p>
            {mode === "login"
              ? "Pick up where your curiosity left off."
              : "Your next chapter starts with a little curiosity."}
          </p>
          <label>
            Username
            <input
              name="nickname"
              autoComplete="username"
              autoFocus
              required
              minLength={3}
              maxLength={16}
              placeholder="Your username"
            />
          </label>
          <label>
            Password
            <div className="password-input">
              <input
                name="password"
                type={visible ? "text" : "password"}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={mode === "register" ? 8 : 1}
                maxLength={128}
                placeholder={
                  mode === "register"
                    ? "At least 8 characters"
                    : "Your password"
                }
              />
              <button
                type="button"
                className="icon-button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {error && <ErrorBox error={error} />}
          <button className="button primary full" disabled={busy}>
            {busy
              ? "Just a moment…"
              : mode === "login"
                ? "Sign in"
                : "Create account"}
            <ArrowRight size={18} />
          </button>
          <p className="auth-switch">
            {mode === "login" ? "New around here?" : "Already have a space?"}{" "}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setMode(mode === "login" ? "register" : "login");
                setError("");
              }}
            >
              {mode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}
