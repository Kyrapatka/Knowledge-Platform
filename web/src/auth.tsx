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
  passwordRecoveryEnabled,
  recoverPassword,
  refreshAuth,
  type User,
  ApiError,
} from "./api";
import { ErrorBox, Logo, Spinner } from "./ui";

const AuthContext = createContext<{
  user: User;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<void>;
  passwordUpdateRecommended: boolean;
  dismissPasswordUpdate: () => void;
  finishPasswordChange: () => void;
} | null>(null);
export const useAuth = () => useContext(AuthContext)!;
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [passwordUpdateRecommended, setPasswordUpdateRecommended] =
    useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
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
    const unsubscribe = onAuthLost((accountChanged) => {
      setUser(null);
      setPasswordUpdateRecommended(false);
      setPasswordChanged(false);
      if (accountChanged) void restore();
    });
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
  if (!user) {
    return (
      <AuthPage
        passwordChanged={passwordChanged}
        onLogin={(account, passwordUpdate) => {
          setUser(account);
          setPasswordUpdateRecommended(passwordUpdate);
          setPasswordChanged(false);
        }}
      />
    );
  }
  return (
    <AuthContext.Provider
      value={{
        user,
        passwordUpdateRecommended,
        dismissPasswordUpdate: () => setPasswordUpdateRecommended(false),
        finishPasswordChange: () => {
          setPasswordUpdateRecommended(false);
          setPasswordChanged(true);
          setUser(null);
        },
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
function AuthPage({
  onLogin,
  passwordChanged,
}: {
  onLogin: (u: User, passwordUpdate: boolean) => void;
  passwordChanged: boolean;
}) {
  const guard = useRef(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resetView, setResetView] = useState(false);
  const [resetNotice, setResetNotice] = useState(false);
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
      onLogin(result.user, result.password_update_recommended === true);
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
        {resetView ? (
          <ResetPasswordForm
            onCancel={() => setResetView(false)}
            onDone={() => {
              setResetView(false);
              setMode("login");
              setResetNotice(true);
            }}
          />
        ) : (
          <form className="auth-form" lang="en" onSubmit={submit}>
            <span className="eyebrow">YOUR LEARNING SPACE</span>
            <h2>
              {mode === "login"
                ? "Good to see you."
                : "Start something lasting."}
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
                  placeholder={
                    mode === "register"
                      ? "At least 15 characters"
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
            {(resetNotice || (passwordChanged && mode === "login")) && (
              <p role="status">
                Password changed. Sign in with your new password.
              </p>
            )}
            {error && <ErrorBox error={error} />}
            <button className="button primary full" disabled={busy}>
              {busy
                ? "Just a moment…"
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
              <ArrowRight size={18} />
            </button>
            {mode === "login" && passwordRecoveryEnabled() && (
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setResetNotice(false);
                  setVisible(false);
                  setResetView(true);
                }}
              >
                Use a recovery code
              </button>
            )}
            <p className="auth-switch">
              {mode === "login" ? "New around here?" : "Already have a space?"}{" "}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError("");
                  setResetNotice(false);
                }}
              >
                {mode === "login" ? "Create an account" : "Sign in"}
              </button>
            </p>
          </form>
        )}
      </section>
    </main>
  );
}

function ResetPasswordForm({
  onCancel,
  onDone,
}: {
  onCancel: () => void;
  onDone: () => void;
}) {
  const guard = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (guard.current) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password"));
    if (password !== data.get("confirmation")) {
      setError("Enter the same new password in both fields.");
      return;
    }
    guard.current = true;
    setBusy(true);
    setError("");
    try {
      await recoverPassword(String(data.get("code")).trim(), password);
      onDone();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="auth-form" lang="en" onSubmit={submit}>
      <h2>Reset your password</h2>
      <p>Use one saved recovery code. This signs you out on all devices.</p>
      <label>
        Recovery code
        <input
          name="code"
          type="password"
          autoComplete="off"
          autoFocus
          required
        />
      </label>
      <label>
        New password
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 15 characters"
          required
        />
      </label>
      <label>
        Confirm new password
        <input
          name="confirmation"
          type="password"
          autoComplete="new-password"
          required
        />
      </label>
      {error && <ErrorBox error={error} />}
      <button className="button primary full" disabled={busy}>
        {busy ? "Changing password…" : "Change password"}
      </button>
      <button
        className="text-button"
        type="button"
        disabled={busy}
        onClick={onCancel}
      >
        Back to sign in
      </button>
    </form>
  );
}
