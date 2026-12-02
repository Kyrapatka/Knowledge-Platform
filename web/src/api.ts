export type User = { id: string; nickname: string; status: string };
type AuthResult = {
  user: User;
  access_token?: string;
  expires_at?: string;
  password_update_recommended?: boolean;
};
type AuthTransport = "bearer" | "cookie";
type BrowserAuthAction = "login" | "register" | "refresh" | "logout";
type CsrfPurpose = BrowserAuthAction | "write" | "password_reset";
type AuthProfile = {
  transport: AuthTransport;
  csrf_token?: string;
  user_id?: string;
  password_recovery?: boolean;
  password_change?: boolean;
};
let accessToken = "";
let authTransport: AuthTransport | null = null;
let passwordRecovery = false;
let passwordChange = false;
let transportRequest: Promise<AuthTransport> | null = null;
let activeAccount = "";
let writeToken = "";
let authVersion = 0;
let refreshRequest: Promise<AuthResult> | null = null;
let authLost: ((accountChanged: boolean) => void) | null = null;
const authChannel =
  typeof window !== "undefined" && typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("knowledge-auth")
    : null;
authChannel?.addEventListener("message", (event) => {
  if (event.data === "logout" || event.data === "session-changed") {
    clearSession();
    authLost?.(event.data === "session-changed");
  }
});
export const onAuthLost = (fn: (accountChanged: boolean) => void) => {
  authLost = fn;
  return () => {
    if (authLost === fn) authLost = null;
  };
};

const messages: Record<string, string> = {
  invalid_credentials: "The username or password is incorrect.",
  nickname_taken: "This username is already taken.",
  invalid_nickname: "Please use a username between 3 and 16 characters.",
  invalid_password: "Please use a password between 15 and 128 characters.",
  password_blocklisted:
    "This password is commonly used or has been exposed. Choose a different password.",
  invalid_recovery_code:
    "This recovery code is invalid or has already been used.",
  password_change_conflict:
    "Пароль изменился во время проверки. Повторите попытку с текущим паролем.",
  training_conflict: "The training state has changed. Refresh and try again.",
  folder_not_found: "This folder is no longer available.",
  invalid_values: "Please complete the required material fields.",
  invalid_metadata: "Please check the topic and metadata fields.",
  internal_error: "Something went wrong on the server. Please try again.",
  invalid_request: "Please check the information and try again.",
  session_limit: "Sign out of another session before trying again.",
  session_changed:
    "Your session changed. Open the current session and try again.",
  invalid_csrf: "Your session changed. Refresh and try again.",
  rate_limited: "Too many requests. Wait a moment and try again.",
};
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
    public data?: Record<string, unknown>,
    public retryAfterSeconds?: number,
  ) {
    super(message || messages[code] || code.replaceAll("_", " "));
  }
}
async function decode<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new ApiError(
      response.status,
      data.error || "request_failed",
      data.message || messages[data.error],
      data,
      Number(response.headers.get("Retry-After")),
    );
  return data as T;
}
function clearSession() {
  authVersion++;
  accessToken = "";
  activeAccount = "";
  writeToken = "";
  refreshRequest = null;
}

async function getAuthProfile(purpose?: CsrfPurpose): Promise<AuthProfile> {
  const response = await fetch(
    `/api/v1/auth/csrf${purpose ? `?purpose=${purpose}` : ""}`,
    {
      credentials: "same-origin",
      cache: "no-store",
    },
  );
  return decode<AuthProfile>(response);
}

function getAuthTransport(): Promise<AuthTransport> {
  if (authTransport) return Promise.resolve(authTransport);
  if (!transportRequest) {
    transportRequest = getAuthProfile()
      .then(({ transport, password_recovery, password_change }) => {
        if (transport !== "cookie" && transport !== "bearer")
          throw new ApiError(503, "service_unavailable");
        passwordRecovery = transport === "cookie" && password_recovery === true;
        passwordChange = transport === "cookie" && password_change === true;
        return (authTransport = transport);
      })
      .finally(() => {
        transportRequest = null;
      });
  }
  return transportRequest;
}

async function csrfProof(
  purpose: CsrfPurpose,
): Promise<AuthProfile & { csrf_token: string }> {
  const proof = await getAuthProfile(purpose);
  if (proof.transport !== "cookie" || !proof.csrf_token)
    throw new ApiError(503, "service_unavailable");
  return { ...proof, csrf_token: proof.csrf_token };
}

async function rawAuth(
  kind: BrowserAuthAction,
  body?: unknown,
): Promise<AuthResult> {
  const transport = await getAuthTransport();
  const proof = transport === "cookie" ? await csrfProof(kind) : null;
  const data = await decode<AuthResult>(
    await fetch(`/api/v1/auth/browser/${kind}`, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(proof ? { "X-CSRF-Token": proof.csrf_token } : {}),
      },
      body: JSON.stringify(body || {}),
    }),
  );
  if (transport === "bearer") accessToken = data?.access_token || "";
  return data;
}

export function passwordRecoveryEnabled() {
  return passwordRecovery;
}

export function passwordChangeEnabled() {
  return passwordChange;
}

export async function changePassword(current: string, replacement: string) {
  await post<void>("/auth/browser/password-change", {
    current_password: current,
    new_password: replacement,
  });
  clearSession();
  authChannel?.postMessage("logout");
}

export async function confirmPasswordChangeFactor() {
  if (
    typeof PublicKeyCredential === "undefined" ||
    typeof PublicKeyCredential.parseRequestOptionsFromJSON !== "function"
  ) {
    throw new Error("Подтверждение ключом доступа недоступно в этом браузере.");
  }
  const { publicKey } = await api<{
    publicKey: PublicKeyCredentialRequestOptionsJSON;
  }>("/auth/passkeys/elevation/options", { method: "POST" });
  const assertion = await navigator.credentials.get({
    publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(publicKey),
  });
  if (!(assertion instanceof PublicKeyCredential)) {
    throw new Error("Подтверждение ключом доступа не завершено.");
  }
  await post("/auth/passkeys/elevation/verify", assertion.toJSON());
}

export async function recoverPassword(code: string, password: string) {
  await acrossTabs(async () => {
    const proof = await csrfProof("password_reset");
    await decode<void>(
      await fetch("/api/v1/auth/browser/password-reset", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": proof.csrf_token,
        },
        body: JSON.stringify({ code, new_password: password }),
      }),
    );
  });
}

async function readCurrentSession(): Promise<AuthResult> {
  return decode<AuthResult>(
    await fetch("/api/v1/auth/browser/session", {
      credentials: "same-origin",
      cache: "no-store",
    }),
  );
}

async function restoreSession(): Promise<AuthResult> {
  if ((await getAuthTransport()) === "bearer") return rawAuth("refresh");
  try {
    return await readCurrentSession();
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
  try {
    return await rawAuth("refresh");
  } catch (error) {
    if (!(
      error instanceof ApiError &&
      (error.code === "refresh_conflict" || error.status === 401)
    ))
      throw error;
    // A sibling tab may have just rotated the shared cookie.
    await new Promise((resolve) => setTimeout(resolve, 150));
    return readCurrentSession();
  }
}

function acrossTabs<T>(run: () => Promise<T>): Promise<T> {
  return navigator.locks
    ? navigator.locks.request("knowledge-auth-refresh", run)
    : run();
}

export function refreshAuth() {
  if (!refreshRequest) {
    const version = authVersion;
    const request = acrossTabs(restoreSession)
      .then((result) => {
        if (version !== authVersion) throw new ApiError(401, "session_changed");
        if (activeAccount && activeAccount !== result.user.id) writeToken = "";
        activeAccount = result.user.id;
        return result;
      })
      .finally(() => {
        if (refreshRequest === request) refreshRequest = null;
      });
    refreshRequest = request;
  }
  return refreshRequest;
}
export const authenticate = async (
  kind: "login" | "register",
  nickname: string,
  password: string,
) => {
  const result = await acrossTabs(() => rawAuth(kind, { nickname, password }));
  authVersion++;
  writeToken = "";
  activeAccount = result.user.id;
  if (authTransport === "cookie") authChannel?.postMessage("session-changed");
  return result;
};
export async function logout() {
  try {
    await acrossTabs(() => rawAuth("logout"));
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
  clearSession();
  authChannel?.postMessage("logout");
}
export async function logoutAll() {
  await api<void>("/auth/logout-all", { method: "POST" });
  clearSession();
  authChannel?.postMessage("logout");
}
async function credentialHeaders(
  method: string,
  version: number,
): Promise<Record<string, string>> {
  if ((await getAuthTransport()) === "bearer")
    return { Authorization: `Bearer ${accessToken}` };
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return {};
  if (!writeToken) {
    const proof = await csrfProof("write");
    if (
      version !== authVersion ||
      (activeAccount !== "" && proof.user_id !== activeAccount)
    ) {
      authLost?.(true);
      throw new ApiError(401, "session_changed");
    }
    writeToken = proof.csrf_token;
  }
  return { "X-CSRF-Token": writeToken };
}

async function waitForAdmission(seconds: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => {
        signal?.removeEventListener("abort", cancel);
        resolve();
      },
      seconds * 1000 + Math.floor(Math.random() * 200),
    );
    function cancel() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

async function withRenewal<T>(
  send: (version: number) => Promise<Response>,
  retried: boolean,
  signal?: AbortSignal,
  rateRetried = false,
): Promise<T> {
  const version = authVersion;
  const account = activeAccount;
  try {
    return await decode<T>(await send(version));
  } catch (error) {
    const retryAfter =
      error instanceof ApiError ? error.retryAfterSeconds : undefined;
    if (
      !rateRetried &&
      error instanceof ApiError &&
      error.status === 429 &&
      error.code === "rate_limited" &&
      typeof retryAfter === "number" &&
      Number.isInteger(retryAfter) &&
      retryAfter >= 1 &&
      retryAfter <= 3
    ) {
      await waitForAdmission(retryAfter, signal);
      if (version !== authVersion) throw new ApiError(401, "session_changed");
      return withRenewal<T>(send, retried, signal, true);
    }
    if (error instanceof ApiError && error.code === "invalid_csrf")
      writeToken = "";
    if (
      retried ||
      !(error instanceof ApiError && error.status === 401) ||
      error.code === "session_changed" ||
      error.code === "invalid_credentials"
    )
      throw error;
    try {
      const restored = await refreshAuth();
      if (
        version !== authVersion ||
        (account && restored.user.id !== account)
      ) {
        authLost?.(true);
        throw new ApiError(401, "session_changed");
      }
    } catch (refreshError) {
      if (
        refreshError instanceof ApiError &&
        refreshError.status === 401 &&
        refreshError.code !== "session_changed"
      ) {
        clearSession();
        authLost?.(false);
      }
      throw refreshError;
    }
    return withRenewal<T>(send, true, signal, rateRetried);
  }
}

export function api<T>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
  retried = false,
): Promise<T> {
  const method = options.method || "GET";
  const body =
    options.body === undefined ? undefined : JSON.stringify(options.body);
  return withRenewal<T>(
    async (version) =>
      fetch(`/api/v1${path}`, {
        method,
        signal: options.signal,
        credentials: "same-origin",
        headers: {
          ...(await credentialHeaders(method, version)),
          ...(options.body !== undefined
            ? { "Content-Type": "application/json" }
            : {}),
        },
        body,
      }),
    retried,
    options.signal,
  );
}
export const post = <T>(path: string, body: unknown = {}) =>
  api<T>(path, { method: "POST", body });
export function upload<T>(
  path: string,
  file: File,
  retried = false,
): Promise<T> {
  const form = new FormData();
  form.append("file", file, file.name);
  return withRenewal<T>(
    async (version) =>
      fetch(`/api/v1${path}`, {
        method: "POST",
        credentials: "same-origin",
        headers: await credentialHeaders("POST", version),
        body: form,
      }),
    retried,
  );
}
export function errorText(error: unknown) {
  return error instanceof TypeError
    ? "Could not reach the server. Check your connection and try again."
    : error instanceof Error
      ? error.message
      : "Something went wrong. Please try again.";
}
export function readStored<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}
export function saveStored(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
