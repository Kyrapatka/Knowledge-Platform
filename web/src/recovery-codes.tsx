import { useRef, useState, type FormEvent } from "react";
import { ApiError, errorText, post } from "./api";
import { ErrorBox, Modal } from "./ui";

export function RecoveryCodes() {
  const trigger = useRef<HTMLButtonElement>(null);
  const guard = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  function close() {
    if (guard.current) return;
    setOpen(false);
    setError("");
    setCodes([]);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (guard.current) return;
    guard.current = true;
    const form = event.currentTarget;
    const password = new FormData(form).get("password");
    form.reset();
    setBusy(true);
    setError("");
    try {
      const result = await post<{ codes: string[] }>(
        "/auth/browser/recovery-codes",
        { password },
      );
      setCodes(result.codes);
    } catch (reason) {
      setError(
        reason instanceof ApiError && reason.code === "recovery_unavailable"
          ? "Для этого аккаунта доступно только восстановление через оператора."
          : errorText(reason),
      );
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <button
        ref={trigger}
        className="btn"
        type="button"
        onClick={() => setOpen(true)}
      >
        Коды восстановления
      </button>
      {open && (
        <Modal
          title="Коды восстановления"
          onClose={close}
          returnFocus={trigger.current}
        >
          {codes.length > 0 ? (
            <div className="form-grid">
              <p>
                Сохраните коды до закрытия окна. Каждый код можно использовать
                один раз.
              </p>
              <label>
                Одноразовые коды
                <textarea
                  value={codes.join("\n")}
                  rows={8}
                  spellCheck={false}
                  readOnly
                />
              </label>
              <button type="button" className="btn" onClick={close}>
                Готово
              </button>
            </div>
          ) : (
            <form className="form-grid" onSubmit={submit}>
              <p>
                Введите текущий пароль, чтобы получить восемь кодов. Предыдущий
                набор перестанет действовать.
              </p>
              <label>
                Текущий пароль
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  disabled={busy}
                />
              </label>
              {error && <ErrorBox error={error} />}
              <button type="submit" className="btn" disabled={busy}>
                {busy ? "Создаём коды…" : "Создать коды"}
              </button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
