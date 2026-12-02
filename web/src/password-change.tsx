import { useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  changePassword,
  confirmPasswordChangeFactor,
  errorText,
} from "./api";
import { ErrorBox, Modal } from "./ui";

export function PasswordChange({ onDone }: { onDone: () => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [factorRequired, setFactorRequired] = useState(false);
  const [factorConfirmed, setFactorConfirmed] = useState(false);

  function close() {
    if (pending.current) return;
    setOpen(false);
    setError("");
    setFactorRequired(false);
    setFactorConfirmed(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const input = new FormData(form);
    const replacement = String(input.get("new_password"));
    if (replacement !== input.get("confirmation")) {
      setError("Введите одинаковый новый пароль в обоих полях.");
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await changePassword(String(input.get("current_password")), replacement);
      form.reset();
      onDone();
    } catch (reason) {
      if (
        reason instanceof ApiError &&
        reason.code === "password_change_requires_passkey"
      ) {
        setFactorRequired(true);
        setFactorConfirmed(false);
        setError("Подтвердите смену пароля ключом доступа.");
      } else {
        setError(errorText(reason));
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function confirmFactor() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await confirmPasswordChangeFactor();
      setFactorConfirmed(true);
      setFactorRequired(false);
    } catch (reason) {
      setError(
        reason instanceof ApiError &&
          (reason.status === 403 || reason.status === 404)
          ? "Для смены пароля нужны активные ключи доступа."
          : errorText(reason),
      );
    } finally {
      pending.current = false;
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
        Сменить пароль
      </button>
      {open && (
        <Modal
          title="Смена пароля"
          onClose={close}
          returnFocus={trigger.current}
        >
          <form className="form-grid" onSubmit={submit}>
            <p>
              После смены пароля потребуется войти заново на всех устройствах.
            </p>
            <label>
              Текущий пароль
              <input
                name="current_password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <label>
              Новый пароль
              <input
                name="new_password"
                type="password"
                autoComplete="new-password"
                placeholder="От 15 символов"
                required
              />
            </label>
            <label>
              Повторите новый пароль
              <input
                name="confirmation"
                type="password"
                autoComplete="new-password"
                required
              />
            </label>
            {error && <ErrorBox error={error} />}
            {factorConfirmed && <p role="status">Ключ доступа подтверждён.</p>}
            {factorRequired && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void confirmFactor()}
              >
                Подтвердить ключом доступа
              </button>
            )}
            <button
              type="submit"
              className="btn"
              disabled={busy || factorRequired}
            >
              {busy ? "Подождите…" : "Сохранить новый пароль"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
