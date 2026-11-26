import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as api from "../api/client";
import { PriorityBadge, StatusBadge } from "../components/Badges";
import { ErrorState, LoadingState } from "../components/PageState";
import { useAuth } from "../auth/AuthContext";
import { t } from "../i18n";
import type { TranslationKey } from "../i18n";
import { activeCount, mergeAttention, percentOf, statusOrder } from "../lib/dashboard";
import { formatDateTime, formatRelative, isOverdue } from "../lib/format";
import type { Priority, Stats, Ticket } from "../types";

const slaTargets: { priority: Priority; hours: number }[] = [
  { priority: "URGENT", hours: 4 },
  { priority: "HIGH", hours: 8 },
  { priority: "MEDIUM", hours: 24 },
  { priority: "LOW", hours: 72 },
];

export function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [attention, setAttention] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      api.getStats(),
      api.listTickets({ status: "OPEN", pageSize: 5, sort: "dueAt", order: "asc" }),
      api.listTickets({ status: "IN_PROGRESS", pageSize: 5, sort: "dueAt", order: "asc" }),
    ])
      .then(([loadedStats, open, inProgress]) => {
        if (!active) return;
        setStats(loadedStats);
        setAttention(mergeAttention(open.data, inProgress.data));
      })
      .catch(() => {
        if (active) setError(t("dashboard.error"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{t("dashboard.title")}</h1>
          <p className="muted">{t("dashboard.subtitle")}</p>
        </div>
      </header>

      {user?.role === "ADMIN" && !user.mfaEnabled ? (
        <div className="callout callout--warning">
          <strong>{t("security.adminReminderTitle")}</strong>{" "}
          {t("security.adminReminderBody")}{" "}
          <Link to="/account/security">{t("security.adminReminderLink")}</Link>
        </div>
      ) : null}

      {loading ? <LoadingState label={t("common.loading")} /> : null}
      {error ? <ErrorState message={error} onRetry={() => setReloadKey((key) => key + 1)} /> : null}

      {!loading && !error && stats ? (
        <>
          <dl className="kpi-grid">
            <div className="kpi">
              <dt>{t("dashboard.total")}</dt>
              <dd>
                {stats.total}
                <small>{t("dashboard.totalHint")}</small>
              </dd>
            </div>
            <div className="kpi">
              <dt>{t("dashboard.active")}</dt>
              <dd>
                {activeCount(stats)}
                <small>{t("dashboard.activeHint")}</small>
              </dd>
            </div>
            <div className={stats.overdue > 0 ? "kpi kpi--alert" : "kpi"}>
              <dt>{t("dashboard.overdue")}</dt>
              <dd>
                {stats.overdue}
                <small>{t("dashboard.overdueHint")}</small>
              </dd>
            </div>
            <div className="kpi">
              <dt>{t("dashboard.avgResolution")}</dt>
              <dd>
                {stats.avgResolutionHours === null
                  ? t("dashboard.noData")
                  : t("dashboard.hours", { hours: stats.avgResolutionHours })}
                <small>
                  {stats.avgResolutionHours === null
                    ? t("dashboard.noResolved")
                    : t("dashboard.avgHint")}
                </small>
              </dd>
            </div>
          </dl>

          <div className="dashboard-grid">
            <div className="stack stack--tight">
              <section className="card" aria-labelledby="status-heading">
                <div className="card__head">
                  <h2 id="status-heading">{t("dashboard.byStatus")}</h2>
                  <Link to="/tickets">{t("dashboard.viewAll")}</Link>
                </div>
                <ul className="status-list">
                  {statusOrder.map((status) => {
                    const count = stats.byStatus[status];
                    const percent = percentOf(count, stats.total);
                    return (
                      <li key={status}>
                        <Link
                          to={`/tickets?status=${status}`}
                          className="status-row"
                          title={t("dashboard.statusAria", {
                            status: t(`status.${status}` as TranslationKey),
                            count,
                            percent,
                          })}
                        >
                          <span className="status-row__label">
                            <StatusBadge status={status} />
                            <span className="status-row__count">{count}</span>
                          </span>
                          <span className="status-row__bar" aria-hidden="true">
                            <span
                              className={`status-row__fill status-row__fill--${status}`}
                              style={{ width: `${percent}%` }}
                            />
                          </span>
                          <span className="status-row__pct">{percent}%</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="card" aria-labelledby="sla-heading">
                <div className="card__head">
                  <h2 id="sla-heading">{t("dashboard.slaTitle")}</h2>
                </div>
                <p className="muted card__hint">{t("dashboard.slaHint")}</p>
                <ul className="sla-list">
                  {slaTargets.map(({ priority, hours }) => (
                    <li className="sla-row" key={priority}>
                      <PriorityBadge priority={priority} />
                      <span>{t("dashboard.hours", { hours })}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <section className="card" aria-labelledby="attention-heading">
              <div className="card__head">
                <h2 id="attention-heading">
                  {t("dashboard.needsAttentionCount", { count: attention.length })}
                </h2>
              </div>
              <p className="muted card__hint">{t("dashboard.needsAttentionHint")}</p>
              {attention.length === 0 ? (
                <p className="muted">{t("dashboard.emptyAttention")}</p>
              ) : (
                <ul className="attention-list">
                  {attention.map((ticket) => {
                    const overdue = isOverdue(ticket.dueAt, ticket.status);
                    return (
                      <li className="attention-item" key={ticket.id}>
                        <Link
                          className="attention-item__link"
                          to={`/tickets/${ticket.id}`}
                        >
                          <span className="attention-item__ref">{ticket.reference}</span>
                          <span className="attention-item__title">{ticket.title}</span>
                        </Link>
                        <div className="attention-item__meta">
                          <StatusBadge status={ticket.status} />
                          <PriorityBadge priority={ticket.priority} />
                          <span className={overdue ? "due due--overdue" : "due"}>
                            {formatDateTime(ticket.dueAt)} · {formatRelative(ticket.dueAt)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
