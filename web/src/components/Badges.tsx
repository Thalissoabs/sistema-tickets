import type { Priority, Status } from "../types";
import { t } from "../i18n/en";
import type { TranslationKey } from "../i18n/en";

const statusClass: Record<Status, string> = {
  OPEN: "open",
  IN_PROGRESS: "progress",
  RESOLVED: "resolved",
  CLOSED: "closed",
};

const priorityClass: Record<Priority, string> = {
  LOW: "low",
  MEDIUM: "medium",
  HIGH: "high",
  URGENT: "urgent",
};

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`badge badge--status badge--${statusClass[status]}`}>
      {t(`status.${status}` as TranslationKey)}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`badge badge--priority badge--${priorityClass[priority]}`}>
      {t(`priority.${priority}` as TranslationKey)}
    </span>
  );
}

export function statusLabel(status: Status): string {
  return t(`status.${status}` as TranslationKey);
}

export function priorityLabel(priority: Priority): string {
  return t(`priority.${priority}` as TranslationKey);
}

export function categoryLabel(category: string): string {
  return t(`category.${category}` as TranslationKey);
}

export function roleLabel(role: string): string {
  return t(`role.${role}` as TranslationKey);
}
