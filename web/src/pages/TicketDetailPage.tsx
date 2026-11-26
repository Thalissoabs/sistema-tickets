import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import * as api from "../api/client";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { ActivityTimeline } from "../components/ActivityTimeline";
import { AttachmentList } from "../components/AttachmentList";
import { AttachmentPicker } from "../components/AttachmentPicker";
import { categoryLabel, PriorityBadge, StatusBadge } from "../components/Badges";
import { ErrorState, LoadingState } from "../components/PageState";
import { t } from "../i18n/en";
import type { TranslationKey } from "../i18n/en";
import { MAX_ATTACHMENTS } from "../lib/attachments";
import { formatDateTime, formatRelative, initials, isOverdue } from "../lib/format";
import type {
  Activity,
  Comment,
  Priority,
  Status,
  Ticket,
  UpdateTicketInput,
  User,
} from "../types";

const nextStatuses: Record<Status, Status[]> = {
  OPEN: ["IN_PROGRESS"],
  IN_PROGRESS: ["RESOLVED"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: [],
};

export function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const location = useLocation();
  const attachmentWarning = Boolean(
    (location.state as { attachmentError?: boolean } | null)?.attachmentError,
  );

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [agents, setAgents] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pendingStatus, setPendingStatus] = useState<Status | "">("");
  const [pendingPriority, setPendingPriority] = useState<Priority>("MEDIUM");
  const [pendingAssignee, setPendingAssignee] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [commentText, setCommentText] = useState("");
  const [commentFiles, setCommentFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);

  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [uploadingAttachments, setUploadingAttachments] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [loadedTicket, loadedComments, loadedActivities] = await Promise.all([
        api.getTicket(id),
        api.listComments(id),
        api.listActivity(id),
      ]);
      setTicket(loadedTicket);
      setComments(loadedComments);
      setActivities(loadedActivities);
      setPendingPriority(loadedTicket.priority);
      setPendingAssignee(loadedTicket.assignedTo?.id ?? "");
    } catch {
      setError(t("ticket.error"));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!user || user.role === "REQUESTER") return;
    let active = true;
    api
      .listAssignableUsers()
      .then((users) => {
        if (active) setAgents(users);
      })
      .catch(() => {
        if (active) setAgents([]);
      });
    return () => {
      active = false;
    };
  }, [user]);

  async function saveChanges(): Promise<void> {
    if (!ticket) return;
    const input: UpdateTicketInput = {};
    if (pendingStatus && pendingStatus !== ticket.status) input.status = pendingStatus;
    if (pendingPriority !== ticket.priority) input.priority = pendingPriority;
    const currentAssignee = ticket.assignedTo?.id ?? "";
    if (pendingAssignee !== currentAssignee) input.assignedToId = pendingAssignee || null;
    if (Object.keys(input).length === 0) return;

    setSaving(true);
    setActionError(null);
    try {
      const updated = await api.updateTicket(ticket.id, input);
      setTicket(updated);
      setPendingStatus("");
      setPendingPriority(updated.priority);
      setPendingAssignee(updated.assignedTo?.id ?? "");
      setActivities(await api.listActivity(ticket.id));
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : t("ticket.updateError"));
    } finally {
      setSaving(false);
    }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!ticket || commentText.trim().length === 0) return;

    setSending(true);
    setCommentError(null);
    try {
      const created = await api.addComment(ticket.id, commentText.trim());
      let comment = created;
      if (commentFiles.length > 0) {
        try {
          const uploaded = await api.uploadAttachments(ticket.id, commentFiles, created.id);
          comment = { ...created, attachments: uploaded };
        } catch {
          setCommentError(t("comments.attachmentError"));
        }
        setCommentFiles([]);
      }
      setComments((current) => [...current, comment]);
      setCommentText("");
      setActivities(await api.listActivity(ticket.id));
    } catch {
      setCommentError(t("comments.error"));
    } finally {
      setSending(false);
    }
  }

  async function uploadTicketAttachments(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!ticket || attachmentFiles.length === 0) return;

    setUploadingAttachments(true);
    setAttachmentError(null);
    setAttachmentNotice(null);
    try {
      const uploaded = await api.uploadAttachments(ticket.id, attachmentFiles);
      setTicket((current) =>
        current
          ? { ...current, attachments: [...(current.attachments ?? []), ...uploaded] }
          : current,
      );
      setAttachmentFiles([]);
      setAttachmentNotice(t("ticket.uploaded"));
      setActivities(await api.listActivity(ticket.id));
    } catch (caught) {
      setAttachmentError(
        caught instanceof ApiError ? caught.message : t("ticket.uploadError"),
      );
    } finally {
      setUploadingAttachments(false);
    }
  }

  if (loading) return <LoadingState label={t("ticket.loading")} />;
  if (error || !ticket) {
    return <ErrorState message={error ?? t("ticket.error")} onRetry={() => void load()} />;
  }

  const overdue = isOverdue(ticket.dueAt, ticket.status);
  const canManage = user?.role === "AGENT" || user?.role === "ADMIN";
  const isClosed = ticket.status === "CLOSED";
  const attachmentCount =
    (ticket.attachments?.length ?? 0) +
    comments.reduce((total, comment) => total + (comment.attachments?.length ?? 0), 0);
  const remainingAttachmentSlots = Math.max(0, MAX_ATTACHMENTS - attachmentCount);

  return (
    <div className="stack">
      <Link to="/" className="back-link">
        ← {t("ticket.back")}
      </Link>

      <header className="ticket-head">
        <div className="ticket-head__meta">
          <span className="ticket-ref">{ticket.reference}</span>
          <StatusBadge status={ticket.status} />
          <PriorityBadge priority={ticket.priority} />
          {overdue ? <span className="badge badge--overdue">{t("tickets.overdue")}</span> : null}
        </div>
        <h1>{ticket.title}</h1>
      </header>

      {attachmentWarning ? (
        <p className="callout callout--warning" role="status">
          {t("ticket.attachmentWarning")}
        </p>
      ) : null}

      <div className="detail-grid">
        <div className="stack">
          <section className="card" aria-labelledby="description-title">
            <h2 id="description-title">{t("ticket.description")}</h2>
            <p className="prose">{ticket.description}</p>
          </section>

          <section className="card" aria-labelledby="attachments-title">
            <h2 id="attachments-title">{t("ticket.attachments")}</h2>
            <p className="muted">{t("ticket.attachmentsHint")}</p>
            {(ticket.attachments ?? []).length > 0 ? (
              <AttachmentList attachments={ticket.attachments ?? []} />
            ) : (
              <p className="muted">{t("ticket.noAttachments")}</p>
            )}

            {!isClosed && remainingAttachmentSlots > 0 ? (
              <form className="attachment-form" onSubmit={uploadTicketAttachments}>
                <AttachmentPicker
                  id="ticket-attachments"
                  files={attachmentFiles}
                  onChange={setAttachmentFiles}
                  disabled={uploadingAttachments}
                  maxFiles={remainingAttachmentSlots}
                />
                {attachmentError ? (
                  <p className="form__error" role="alert">
                    {attachmentError}
                  </p>
                ) : null}
                {attachmentNotice ? (
                  <p className="form__success" role="status">
                    {attachmentNotice}
                  </p>
                ) : null}
                <button
                  type="submit"
                  className="button button--secondary"
                  disabled={uploadingAttachments || attachmentFiles.length === 0}
                >
                  {uploadingAttachments ? t("ticket.uploading") : t("ticket.upload")}
                </button>
              </form>
            ) : null}
            {!isClosed && remainingAttachmentSlots === 0 ? (
              <p className="form__hint">{t("ticket.attachmentLimit", { count: MAX_ATTACHMENTS })}</p>
            ) : null}
          </section>

          <section className="card" aria-labelledby="comments-title">
            <h2 id="comments-title">{t("comments.title")}</h2>
            {comments.length === 0 ? (
              <p className="muted">{t("comments.empty")}</p>
            ) : (
              <div className="comments">
                {comments.map((comment) => (
                  <article key={comment.id} className="comment">
                    <span className="avatar avatar--small" aria-hidden="true">
                      {initials(comment.author.name)}
                    </span>
                    <div className="comment__body">
                      <header className="comment__head">
                        <strong>{comment.author.name}</strong>
                        <time dateTime={comment.createdAt}>{formatRelative(comment.createdAt)}</time>
                      </header>
                      <p>{comment.body}</p>
                      <AttachmentList attachments={comment.attachments ?? []} />
                    </div>
                  </article>
                ))}
              </div>
            )}

            {isClosed ? (
              <p className="muted">{t("comments.closed")}</p>
            ) : (
              <form className="comment-form" onSubmit={submitComment}>
                <div className="field">
                  <label htmlFor="comment-body">{t("comments.placeholder")}</label>
                  <textarea
                    id="comment-body"
                    rows={3}
                    value={commentText}
                    onChange={(event) => setCommentText(event.target.value)}
                    maxLength={5000}
                    required
                  />
                </div>
                {remainingAttachmentSlots > 0 ? (
                  <AttachmentPicker
                    id="comment-attachments"
                    files={commentFiles}
                    onChange={setCommentFiles}
                    disabled={sending}
                    maxFiles={remainingAttachmentSlots}
                  />
                ) : null}
                {remainingAttachmentSlots === 0 ? (
                  <p className="form__hint">
                    {t("ticket.attachmentLimit", { count: MAX_ATTACHMENTS })}
                  </p>
                ) : null}
                {commentError ? (
                  <p className="form__error" role="alert">
                    {commentError}
                  </p>
                ) : null}
                <p className="form__hint">{t("comments.visibility")}</p>
                <button
                  type="submit"
                  className="button button--primary"
                  disabled={sending || commentText.trim().length === 0}
                >
                  {sending ? t("comments.submitting") : t("comments.submit")}
                </button>
              </form>
            )}
          </section>

          <section className="card" aria-labelledby="history-title">
            <h2 id="history-title">{t("activity.title")}</h2>
            <ActivityTimeline activities={activities} />
          </section>
        </div>

        <aside className="stack">
          <section className="card" aria-labelledby="details-title">
            <h2 id="details-title">{t("ticket.details")}</h2>
            <dl className="details">
              <div>
                <dt>{t("ticket.createdBy")}</dt>
                <dd>{ticket.createdBy.name}</dd>
              </div>
              <div>
                <dt>{t("ticket.assignedTo")}</dt>
                <dd>{ticket.assignedTo?.name ?? t("tickets.unassigned")}</dd>
              </div>
              <div>
                <dt>{t("ticket.category")}</dt>
                <dd>{categoryLabel(ticket.category)}</dd>
              </div>
              <div>
                <dt>{t("ticket.createdAt")}</dt>
                <dd>{formatDateTime(ticket.createdAt)}</dd>
              </div>
              <div>
                <dt>{t("ticket.dueAt")}</dt>
                <dd className={overdue ? "due due--overdue" : undefined}>
                  {formatDateTime(ticket.dueAt)}
                  {ticket.status !== "CLOSED" && ticket.status !== "RESOLVED" ? (
                    <span className="muted"> · {formatRelative(ticket.dueAt)}</span>
                  ) : null}
                </dd>
              </div>
              {ticket.resolvedAt ? (
                <div>
                  <dt>{t("ticket.resolvedAt")}</dt>
                  <dd>{formatDateTime(ticket.resolvedAt)}</dd>
                </div>
              ) : null}
              {ticket.closedAt ? (
                <div>
                  <dt>{t("ticket.closedAt")}</dt>
                  <dd>{formatDateTime(ticket.closedAt)}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          {canManage ? (
            <section className="card" aria-labelledby="actions-title">
              <h2 id="actions-title">{t("ticket.actions")}</h2>
              {isClosed ? (
                <p className="muted">{t("ticket.closedNotice")}</p>
              ) : (
                <div className="stack stack--tight">
                  {nextStatuses[ticket.status].length > 0 ? (
                    <div className="field">
                      <label htmlFor="action-status">{t("ticket.changeStatus")}</label>
                      <select
                        id="action-status"
                        value={pendingStatus || ticket.status}
                        onChange={(event) => setPendingStatus(event.target.value as Status | "")}
                      >
                        <option value={ticket.status}>
                          {t(`status.${ticket.status}` as TranslationKey)}
                        </option>
                        {nextStatuses[ticket.status].map((status) => (
                          <option key={status} value={status}>
                            {t(`status.${status}` as TranslationKey)}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div className="field">
                    <label htmlFor="action-priority">{t("ticket.changePriority")}</label>
                    <select
                      id="action-priority"
                      value={pendingPriority}
                      onChange={(event) => setPendingPriority(event.target.value as Priority)}
                    >
                      <option value="LOW">{t("priority.LOW")}</option>
                      <option value="MEDIUM">{t("priority.MEDIUM")}</option>
                      <option value="HIGH">{t("priority.HIGH")}</option>
                      <option value="URGENT">{t("priority.URGENT")}</option>
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="action-assignee">{t("ticket.assign")}</label>
                    <select
                      id="action-assignee"
                      value={pendingAssignee}
                      onChange={(event) => setPendingAssignee(event.target.value)}
                    >
                      <option value="">{t("tickets.unassigned")}</option>
                      {agents.map((agent) => (
                        <option key={agent.id} value={agent.id}>
                          {agent.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {actionError ? (
                    <p className="form__error" role="alert">
                      {actionError}
                    </p>
                  ) : null}
                  {saved ? (
                    <p className="form__success" role="status">
                      {t("ticket.saved")}
                    </p>
                  ) : null}

                  <button
                    type="button"
                    className="button button--primary button--block"
                    onClick={() => void saveChanges()}
                    disabled={saving}
                  >
                    {saving ? t("ticket.saving") : t("ticket.save")}
                  </button>
                </div>
              )}
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
