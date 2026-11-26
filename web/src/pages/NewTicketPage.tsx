import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import * as api from "../api/client";
import { TicketForm } from "../components/TicketForm";
import { t } from "../i18n/en";
import type { CreateTicketInput } from "../types";

export function NewTicketPage() {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(input: CreateTicketInput): Promise<void> {
    setSubmitting(true);
    setError(null);
    try {
      const ticket = await api.createTicket(input);
      navigate(`/tickets/${ticket.id}`);
    } catch {
      setError(t("new.error"));
      setSubmitting(false);
    }
  }

  return (
    <div className="narrow stack">
      <Link to="/" className="back-link">
        ← {t("ticket.back")}
      </Link>
      <header className="page-head">
        <div>
          <h1>{t("new.title")}</h1>
          <p className="muted">{t("new.subtitle")}</p>
        </div>
      </header>

      <div className="card">
        <TicketForm onSubmit={handleSubmit} submitting={submitting} error={error} />
      </div>
    </div>
  );
}
