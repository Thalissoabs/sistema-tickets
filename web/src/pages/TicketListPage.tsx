import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import * as api from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { t } from "../i18n/en";
import { formatDateTime, isOverdue } from "../lib/format";
import { Pagination } from "../components/Pagination";
import { EmptyState, ErrorState, LoadingState } from "../components/PageState";
import { PriorityBadge, StatusBadge } from "../components/Badges";
import type { Paginated, Priority, Status, Ticket } from "../types";

function parseStatus(value: string | null): Status | "" {
  return value === "OPEN" || value === "IN_PROGRESS" || value === "RESOLVED" || value === "CLOSED"
    ? value
    : "";
}

function parsePriority(value: string | null): Priority | "" {
  return value === "LOW" || value === "MEDIUM" || value === "HIGH" || value === "URGENT"
    ? value
    : "";
}

export function TicketListPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tickets, setTickets] = useState<Paginated<Ticket> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | "">(() => parseStatus(searchParams.get("status")));
  const [priority, setPriority] = useState<Priority | "">(() =>
    parsePriority(searchParams.get("priority")),
  );
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const statusParam = searchParams.get("status");
  const priorityParam = searchParams.get("priority");

  useEffect(() => {
    setStatus(parseStatus(statusParam));
    setPriority(parsePriority(priorityParam));
    setPage(1);
  }, [statusParam, priorityParam]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    api
      .listTickets({
        page,
        pageSize: 10,
        status: status || undefined,
        priority: priority || undefined,
        q: debouncedQuery || undefined,
        sort: "dueAt",
        order: "asc",
      })
      .then((data) => {
        if (active) setTickets(data);
      })
      .catch(() => {
        if (active) setError(t("tickets.error"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, status, priority, debouncedQuery, reloadKey]);

  const isRequester = user?.role === "REQUESTER";
  const hasFilters = Boolean(status || priority || query);

  function clearFilters(): void {
    setStatus("");
    setPriority("");
    setQuery("");
    setPage(1);
    syncFilters("", "");
  }

  function syncFilters(nextStatus: Status | "", nextPriority: Priority | ""): void {
    const params = new URLSearchParams();
    if (nextStatus) params.set("status", nextStatus);
    if (nextPriority) params.set("priority", nextPriority);
    setSearchParams(params, { replace: true });
  }

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <h1>{isRequester ? t("tickets.mine") : t("tickets.title")}</h1>
          <p className="muted">{t("tickets.subtitle")}</p>
        </div>
      </header>

      <section className="filters" aria-label="Filters">
        <div className="field field--search">
          <label htmlFor="search">{t("tickets.search")}</label>
          <input
            id="search"
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder={t("tickets.searchPlaceholder")}
          />
        </div>

        <div className="field">
          <label htmlFor="filter-status">{t("tickets.filterStatus")}</label>
          <select
            id="filter-status"
            value={status}
            onChange={(event) => {
              const next = event.target.value as Status | "";
              setStatus(next);
              setPage(1);
              syncFilters(next, priority);
            }}
          >
            <option value="">{t("tickets.all")}</option>
            <option value="OPEN">{t("status.OPEN")}</option>
            <option value="IN_PROGRESS">{t("status.IN_PROGRESS")}</option>
            <option value="RESOLVED">{t("status.RESOLVED")}</option>
            <option value="CLOSED">{t("status.CLOSED")}</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="filter-priority">{t("tickets.filterPriority")}</label>
          <select
            id="filter-priority"
            value={priority}
            onChange={(event) => {
              const next = event.target.value as Priority | "";
              setPriority(next);
              setPage(1);
              syncFilters(status, next);
            }}
          >
            <option value="">{t("tickets.all")}</option>
            <option value="LOW">{t("priority.LOW")}</option>
            <option value="MEDIUM">{t("priority.MEDIUM")}</option>
            <option value="HIGH">{t("priority.HIGH")}</option>
            <option value="URGENT">{t("priority.URGENT")}</option>
          </select>
        </div>

        {hasFilters ? (
          <button type="button" className="button button--ghost" onClick={clearFilters}>
            {t("tickets.clear")}
          </button>
        ) : null}
      </section>

      {loading ? <LoadingState label={t("tickets.loading")} /> : null}
      {error ? <ErrorState message={error} onRetry={() => setReloadKey((key) => key + 1)} /> : null}

      {!loading && !error && tickets ? (
        <>
          <p className="muted" aria-live="polite">
            {tickets.meta.total === 1
              ? t("tickets.countOne")
              : t("tickets.count", { count: tickets.meta.total })}
          </p>

          {tickets.data.length === 0 ? (
            <EmptyState
              title={t("tickets.empty")}
              hint={t("tickets.emptyHint")}
              action={
                <Link to="/tickets/new" className="button button--primary">
                  {t("nav.newTicket")}
                </Link>
              }
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <caption className="sr-only">{t("tickets.title")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("tickets.columnReference")}</th>
                    <th scope="col">{t("tickets.columnTitle")}</th>
                    <th scope="col">{t("tickets.columnStatus")}</th>
                    <th scope="col">{t("tickets.columnPriority")}</th>
                    <th scope="col">{t("tickets.columnAssignee")}</th>
                    <th scope="col" aria-sort="ascending" className="th--sorted">
                      {t("tickets.columnDue")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.data.map((ticket) => (
                    <tr key={ticket.id}>
                      <td data-label={t("tickets.columnReference")}>
                        <Link className="table__ref" to={`/tickets/${ticket.id}`}>
                          {ticket.reference}
                        </Link>
                      </td>
                      <td data-label={t("tickets.columnTitle")} className="cell--title">
                        <Link className="table__title" to={`/tickets/${ticket.id}`}>
                          {ticket.title}
                        </Link>
                      </td>
                      <td data-label={t("tickets.columnStatus")}>
                        <StatusBadge status={ticket.status} />
                      </td>
                      <td data-label={t("tickets.columnPriority")}>
                        <PriorityBadge priority={ticket.priority} />
                      </td>
                      <td data-label={t("tickets.columnAssignee")}>
                        {ticket.assignedTo?.name ?? t("tickets.unassigned")}
                      </td>
                      <td data-label={t("tickets.columnDue")}>
                        <span className={isOverdue(ticket.dueAt, ticket.status) ? "due due--overdue" : "due"}>
                          {formatDateTime(ticket.dueAt)}
                        </span>
                        {isOverdue(ticket.dueAt, ticket.status) ? (
                          <span className="badge badge--overdue">{t("tickets.overdue")}</span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tickets.meta.totalPages > 1 ? (
            <Pagination meta={tickets.meta} onPage={setPage} />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
