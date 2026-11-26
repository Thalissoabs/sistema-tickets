import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { t } from "../i18n/en";
import type { Category, CreateTicketInput, Priority } from "../types";

const priorities: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const categories: Category[] = ["HARDWARE", "SOFTWARE", "NETWORK", "ACCESS", "OTHER"];

interface TicketFormProps {
  onSubmit: (input: CreateTicketInput) => Promise<void>;
  submitting: boolean;
  error?: string | null;
  attachmentSlot?: ReactNode;
}

export function TicketForm({ onSubmit, submitting, error, attachmentSlot }: TicketFormProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [category, setCategory] = useState<Category>("OTHER");
  const [fieldErrors, setFieldErrors] = useState<{ title?: string; description?: string }>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const nextErrors: { title?: string; description?: string } = {};
    if (title.trim().length < 3) nextErrors.title = t("new.titleError");
    if (description.trim().length < 10) nextErrors.description = t("new.descriptionError");
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    await onSubmit({
      title: title.trim(),
      description: description.trim(),
      priority,
      category,
    });
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="ticket-title">
          {t("new.titleLabel")} <span className="field__required">*</span>
        </label>
        <input
          id="ticket-title"
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={t("new.titlePlaceholder")}
          aria-invalid={Boolean(fieldErrors.title)}
          aria-describedby={fieldErrors.title ? "ticket-title-error" : undefined}
          maxLength={120}
          required
        />
        {fieldErrors.title ? (
          <p className="field__error" id="ticket-title-error">
            {fieldErrors.title}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label htmlFor="ticket-description">
          {t("new.descriptionLabel")} <span className="field__required">*</span>
        </label>
        <textarea
          id="ticket-description"
          name="description"
          rows={6}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder={t("new.descriptionPlaceholder")}
          aria-invalid={Boolean(fieldErrors.description)}
          aria-describedby={fieldErrors.description ? "ticket-description-error" : undefined}
          maxLength={5000}
          required
        />
        {fieldErrors.description ? (
          <p className="field__error" id="ticket-description-error">
            {fieldErrors.description}
          </p>
        ) : null}
      </div>

      <div className="form__row">
        <div className="field">
          <label htmlFor="ticket-priority">{t("new.priorityLabel")}</label>
          <select
            id="ticket-priority"
            value={priority}
            onChange={(event) => setPriority(event.target.value as Priority)}
          >
            {priorities.map((value) => (
              <option key={value} value={value}>
                {t(`priority.${value}`)}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="ticket-category">{t("new.categoryLabel")}</label>
          <select
            id="ticket-category"
            value={category}
            onChange={(event) => setCategory(event.target.value as Category)}
          >
            {categories.map((value) => (
              <option key={value} value={value}>
                {t(`category.${value}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="form__hint">{t("new.slaHint")}</p>
      {attachmentSlot}
      {error ? (
        <p className="form__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="form__actions">
        <button type="submit" className="button button--primary" disabled={submitting}>
          {submitting ? t("new.submitting") : t("new.submit")}
        </button>
      </div>
    </form>
  );
}
