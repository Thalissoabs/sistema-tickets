import { useCallback, useEffect, useId, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, createUser, listUsers, resetUserPassword, updateUser } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { ErrorState, LoadingState } from "../components/PageState";
import { roleLabel } from "../components/Badges";
import { t } from "../i18n/en";
import type { ManagedUser, Role } from "../types";

type Editor = { mode: "create" } | { mode: "edit"; user: ManagedUser } | null;

function errorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError && caught.status < 500) return caught.message;
  return fallback;
}

export function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [editor, setEditor] = useState<Editor>(null);
  const [passwordUser, setPasswordUser] = useState<ManagedUser | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      setUsers(await listUsers(true));
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function refreshAfterSave(message: string): Promise<void> {
    await load();
    setEditor(null);
    setPasswordUser(null);
    setNotice(message);
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t("users.title")}</h1>
          <p className="muted">{t("users.subtitle")}</p>
        </div>
        <button
          type="button"
          className="button button--primary"
          onClick={() => {
            setNotice(null);
            setPasswordUser(null);
            setEditor({ mode: "create" });
          }}
        >
          {t("users.new")}
        </button>
      </div>

      {notice ? (
        <p className="form__success" role="status">
          {notice}
        </p>
      ) : null}

      {editor ? (
        <UserEditor
          editor={editor}
          currentUserId={currentUser?.id ?? null}
          onCancel={() => setEditor(null)}
          onSaved={(message) => void refreshAfterSave(message)}
        />
      ) : null}

      {passwordUser ? (
        <ResetPasswordPanel
          user={passwordUser}
          onCancel={() => setPasswordUser(null)}
          onSaved={() => void refreshAfterSave(t("users.resetDone"))}
        />
      ) : null}

      {loading ? (
        <LoadingState label={t("common.loading")} />
      ) : loadError ? (
        <ErrorState message={t("users.loadError")} onRetry={() => void load()} />
      ) : users.length === 0 ? (
        <p className="state state--empty">{t("users.empty")}</p>
      ) : (
        <div className="table-wrap">
          <table className="table table--users">
            <caption className="sr-only">{t("users.title")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("users.columnName")}</th>
                <th scope="col">{t("users.columnRole")}</th>
                <th scope="col">{t("users.columnStatus")}</th>
                <th scope="col">{t("users.columnActions")}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((entry) => {
                const isSelf = entry.id === currentUser?.id;
                return (
                  <tr key={entry.id}>
                    <td data-label={t("users.columnName")} className="cell--title">
                      <div className="table__title">
                        {entry.name}
                        {isSelf ? <span className="muted"> ({t("users.you")})</span> : null}
                      </div>
                      <div className="table__sub">{entry.email}</div>
                    </td>
                    <td data-label={t("users.columnRole")}>{roleLabel(entry.role)}</td>
                    <td data-label={t("users.columnStatus")}>
                      <span className={`badge ${entry.isActive ? "badge--active" : "badge--inactive"}`}>
                        {entry.isActive ? t("users.statusActive") : t("users.statusInactive")}
                      </span>
                    </td>
                    <td data-label={t("users.columnActions")}>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="button button--secondary button--small"
                          onClick={() => {
                            setNotice(null);
                            setPasswordUser(null);
                            setEditor({ mode: "edit", user: entry });
                          }}
                        >
                          {t("users.edit")}
                        </button>
                        <button
                          type="button"
                          className="button button--secondary button--small"
                          onClick={() => {
                            setNotice(null);
                            setEditor(null);
                            setPasswordUser(entry);
                          }}
                        >
                          {t("users.reset")}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function UserEditor({
  editor,
  currentUserId,
  onCancel,
  onSaved,
}: {
  editor: Exclude<Editor, null>;
  currentUserId: string | null;
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const editing = editor.mode === "edit";
  const user = editing ? editor.user : null;
  const isSelf = user?.id === currentUserId;
  const headingId = useId();

  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState<Role>(user?.role ?? "REQUESTER");
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);

    if (!editing && password !== confirmPassword) {
      setError(t("users.passwordMismatch"));
      return;
    }

    setSubmitting(true);
    try {
      if (editing && user) {
        await updateUser(user.id, { name, role, isActive });
        onSaved(t("users.updated"));
      } else {
        await createUser({ name, email, password, role });
        onSaved(t("users.created"));
      }
    } catch (caught) {
      setError(errorMessage(caught, t("users.error")));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="panel" aria-labelledby={headingId}>
      <div className="panel__head">
        <h2 id={headingId}>{editing ? t("users.editTitle") : t("users.createTitle")}</h2>
        <button type="button" className="button button--ghost button--small" onClick={onCancel}>
          {t("users.cancel")}
        </button>
      </div>

      <form className="form" onSubmit={handleSubmit}>
        <div className="form__row">
          <div className="field">
            <label htmlFor="user-name">{t("users.name")}</label>
            <input
              id="user-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="user-email">{t("users.email")}</label>
            <input
              id="user-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={editing}
              required
            />
            {editing ? <p className="form__hint">{t("users.emailLocked")}</p> : null}
          </div>
        </div>

        <div className="form__row">
          <div className="field">
            <label htmlFor="user-role">{t("users.role")}</label>
            <select
              id="user-role"
              value={role}
              onChange={(event) => setRole(event.target.value as Role)}
              disabled={isSelf}
            >
              <option value="REQUESTER">{roleLabel("REQUESTER")}</option>
              <option value="AGENT">{roleLabel("AGENT")}</option>
              <option value="ADMIN">{roleLabel("ADMIN")}</option>
            </select>
          </div>

          {editing ? (
            <div className="field field--check">
              <label htmlFor="user-active">
                <input
                  id="user-active"
                  type="checkbox"
                  checked={isActive}
                  onChange={(event) => setIsActive(event.target.checked)}
                  disabled={isSelf}
                />
                {t("users.active")}
              </label>
              <p className="form__hint">{isSelf ? t("users.selfHint") : t("users.activeHint")}</p>
            </div>
          ) : (
            <div className="field">
              <label htmlFor="user-password">{t("users.password")}</label>
              <input
                id="user-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={10}
                required
              />
              <p className="form__hint">{t("users.passwordHint")}</p>
            </div>
          )}
        </div>

        {!editing ? (
          <div className="field">
            <label htmlFor="user-password-confirm">{t("users.confirmPassword")}</label>
            <input
              id="user-password-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={10}
              required
            />
          </div>
        ) : null}

        {error ? (
          <p className="form__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="form__actions">
          <button type="submit" className="button button--primary" disabled={submitting}>
            {submitting ? t("users.saving") : editing ? t("users.save") : t("users.create")}
          </button>
        </div>
      </form>
    </section>
  );
}

function ResetPasswordPanel({
  user,
  onCancel,
  onSaved,
}: {
  user: ManagedUser;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const headingId = useId();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError(t("users.passwordMismatch"));
      return;
    }

    setSubmitting(true);
    try {
      await resetUserPassword(user.id, password);
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught, t("users.error")));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="panel" aria-labelledby={headingId}>
      <div className="panel__head">
        <div>
          <h2 id={headingId}>
            {t("users.resetTitle")} — {user.name}
          </h2>
          <p className="muted">{t("users.resetHint")}</p>
        </div>
        <button type="button" className="button button--ghost button--small" onClick={onCancel}>
          {t("users.cancel")}
        </button>
      </div>

      <form className="form" onSubmit={handleSubmit}>
        <div className="form__row">
          <div className="field">
            <label htmlFor="reset-password">{t("users.newPassword")}</label>
            <input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={10}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="reset-password-confirm">{t("users.confirmPassword")}</label>
            <input
              id="reset-password-confirm"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={10}
              required
            />
          </div>
        </div>
        <p className="form__hint">{t("users.passwordHint")}</p>

        {error ? (
          <p className="form__error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="form__actions">
          <button type="submit" className="button button--primary" disabled={submitting}>
            {submitting ? t("users.saving") : t("users.resetSubmit")}
          </button>
        </div>
      </form>
    </section>
  );
}
